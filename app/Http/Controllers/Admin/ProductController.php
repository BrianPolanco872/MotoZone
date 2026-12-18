<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ProductRequest;
use App\Models\Category;
use App\Models\Product;
use App\Models\StockMovement;
use App\Services\AuditLogService;
use App\Support\Quantity;
use App\Support\XlsxExport;
use Illuminate\Contracts\View\View;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class ProductController extends Controller
{
    public function index(Request $request): View
    {
        $search = trim((string) $request->query('search', ''));
        $stockFilter = (string) $request->query('stock', '');
        $reviewFilter = (string) $request->query('revision', '');

        $products = Product::query()
            ->with('kitItems')
            ->when($stockFilter === 'bajo', fn (Builder $query) => $query->active()->lowStock())
            ->when($stockFilter === 'agotado', fn (Builder $query) => $query->active()->outOfStock())
            ->when($reviewFilter === 'sin-foto', fn (Builder $query) => $query->active()->missingPhoto())
            ->when($reviewFilter === 'sin-precio', fn (Builder $query) => $query->active()->missingPrice())
            ->searchExactCodes($search, includeSku: true)
            ->orderBy('name')
            ->paginate(15)
            ->withQueryString();

        return view('admin.products.index', [
            'products' => $products,
            'search' => $search,
            'stockFilter' => $stockFilter,
            'reviewFilter' => $reviewFilter,
        ]);
    }

    public function destroy(Product $product): RedirectResponse
    {
        return DB::transaction(function () use ($product): RedirectResponse {
            $product = Product::query()->whereKey($product->id)->lockForUpdate()->firstOrFail();

            if ($product->usedInKits()->exists()) {
                return redirect()->route('admin.products.index')
                    ->with('error', "No se puede eliminar «{$product->name}» porque forma parte de un paquete. Quita primero el componente de sus recetas.");
            }

            if ($product->saleItems()->exists() || $product->stockMovements()->exists()) {
                return redirect()
                    ->route('admin.products.index')
                    ->with('error', "No se puede eliminar «{$product->name}» porque tiene ventas o movimientos registrados.");
            }

            $name = $product->name;
            $product->delete();

            return redirect()
                ->route('admin.products.index')
                ->with('status', "Producto «{$name}» eliminado correctamente.");
        }, 3);
    }

    public function massUpdate(Request $request): RedirectResponse
    {
        $request->validate([
            'tax_rate' => ['required', 'numeric', 'min:0', 'max:100'],
            'margin_percentage' => ['required', 'numeric', 'min:0'],
        ]);

        $taxRate = round(((float) $request->input('tax_rate')) / 100, 4);
        $margin = (float) $request->input('margin_percentage');

        Product::query()->each(function ($product) use ($taxRate, $margin) {
            if ($product->cost > 0) {
                $price = round($product->cost * (1 + $margin / 100) * (1 + $taxRate), 2);
                $product->update([
                    'price' => $price,
                    'margin_percentage' => $margin,
                    'tax_rate' => $taxRate,
                ]);
            } else {
                $product->update(['tax_rate' => $taxRate]);
            }
        });

        return redirect()
            ->route('admin.products.index')
            ->with('status', 'Se actualizaron los precios e IVA de todos los productos con costo capturado.');
    }

    public function clearInventory(): RedirectResponse
    {
        try {
            $deletedProducts = DB::transaction(function (): int {
                $deletedProducts = 0;
                $lastProductId = Product::query()->max('id') ?? 0;

                Product::query()
                    ->select(['id', 'name', 'sku', 'barcode', 'barcode2'])
                    ->where('id', '<=', $lastProductId)
                    ->lockForUpdate()
                    ->chunkById(200, function (Collection $products) use (&$deletedProducts): void {
                        foreach ($products as $product) {
                            StockMovement::query()
                                ->where('product_id', $product->id)
                                ->whereNull('product_snapshot')
                                ->toBase()
                                ->update([
                                    'product_snapshot' => json_encode($product->only([
                                        'id', 'name', 'sku', 'barcode', 'barcode2',
                                    ]), JSON_THROW_ON_ERROR),
                                ]);
                        }

                        $deletedProducts += $products->toQuery()->delete();
                    });

                return $deletedProducts;
            }, 3);
        } catch (QueryException $exception) {
            if ($exception->getCode() !== '23000') {
                throw $exception;
            }

            report($exception);

            return redirect()
                ->route('admin.products.index')
                ->with('error', 'No se pudo limpiar el inventario por una restricción de integridad. No se aplicó ningún cambio.');
        }

        return redirect()
            ->route('admin.products.index')
            ->with('status', "Se eliminaron {$deletedProducts} productos del inventario.");
    }

    /**
     * Exporta el inventario completo como libro de Excel (.xlsx).
     */
    public function export(): BinaryFileResponse
    {
        $headers = [
            'Código', 'Código de barras', 'Segundo código', 'Nombre', 'Marca', 'Descripción',
            'Categoría', 'Precio de venta', 'Precio mayoreo', 'Costo', 'IVA (%)', 'Stock',
            'Almacén', 'Tienda 2', 'Stock mínimo', 'Activo', 'Modo de venta', 'Visible en inicio',
        ];

        $rows = [];

        Product::query()->with('category')->chunkById(500, function (Collection $products) use (&$rows): void {
            foreach ($products as $product) {
                $rows[] = [
                    $product->sku,
                    $product->barcode,
                    $product->barcode2,
                    $product->name,
                    $product->brand,
                    $product->description,
                    $product->category?->name,
                    (float) $product->price,
                    $product->wholesale_price === null ? null : (float) $product->wholesale_price,
                    (float) $product->cost,
                    round(((float) $product->tax_rate) * 100, 2),
                    $product->stock,
                    (float) $product->warehouse_stock,
                    (float) $product->store_2_stock,
                    $product->min_stock,
                    $product->is_active ? 'Sí' : 'No',
                    $product->sale_mode === Product::MODE_KIT ? 'Paquete' : ($product->sale_mode === Product::MODE_BULK ? 'Granel' : 'Unidad'),
                    $product->home_visible ? 'Sí' : 'No',
                ];
            }
        });

        $path = sys_get_temp_dir().DIRECTORY_SEPARATOR.'inventario_'.Str::random(12).'.xlsx';

        XlsxExport::store($path, 'Inventario', $headers, $rows);

        return response()
            ->download($path, 'inventario_'.now()->format('Ymd_His').'.xlsx', [
                'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            ])
            ->deleteFileAfterSend(true);
    }

    public function import(Request $request, AuditLogService $audit): RedirectResponse
    {
        $request->validate([
            'import_file' => ['required', 'file', 'mimes:csv,txt'],
        ], [
            'import_file.required' => 'Selecciona un archivo CSV para importar.',
            'import_file.file' => 'El archivo seleccionado no es válido.',
            'import_file.mimes' => 'Solo se aceptan archivos CSV o TXT, no archivos de Excel XLS/XLSX.',
            'import_file.uploaded' => 'No se pudo subir el archivo. Revisa el límite de tamaño del servidor.',
        ]);

        if (! function_exists('set_time_limit') || ! set_time_limit(300)) {
            throw ValidationException::withMessages([
                'import_file' => 'El servidor no permite ampliar el tiempo de importación. Solicita habilitar set_time_limit en PHP antes de reintentar.',
            ]);
        }

        $handle = fopen($request->file('import_file')->getRealPath(), 'r');
        $headerOffset = fread($handle, 3) === "\xEF\xBB\xBF" ? 3 : 0;
        fseek($handle, $headerOffset);
        $headerLine = fgets($handle) ?: '';
        $delimiter = count(str_getcsv($headerLine, ';')) > count(str_getcsv($headerLine, ',')) ? ';' : ',';
        fseek($handle, $headerOffset);
        $header = null;
        $rows = [];
        $line = 1;

        while (($row = fgetcsv($handle, 0, $delimiter)) !== false) {
            if ($header === null) {
                $header = array_map(
                    fn ($name): string => ltrim(strtolower(trim((string) $name)), "\u{FEFF}"),
                    $row,
                );

                continue;
            }

            $line++;
            $rows[] = ['line' => $line, 'data' => $this->importRow($header, $row)];
        }

        fclose($handle);

        $this->assertImportHeader($header ?? []);

        $created = 0;
        $completed = 0;
        $skipped = 0;
        $rules = $this->importRules();
        $messages = [
            'barcode.unique' => 'El código principal ya está registrado en el primer o segundo campo de un producto. Revisa el conflicto; no se moverá ningún segundo código automáticamente.',
            'barcode2.unique' => 'El segundo código ya está registrado en el primer o segundo campo de un producto.',
            'barcode2.different' => 'El segundo código debe ser diferente del principal.',
        ];
        $validator = Validator::make([], $rules, $messages);
        $barcodeValidator = Validator::make([], ['barcode' => $rules['barcode']], $messages);

        DB::transaction(function () use ($rows, $validator, $barcodeValidator, $audit, &$created, &$completed, &$skipped): void {
            foreach ($rows as $row) {
                $sku = (string) ($row['data']['sku'] ?? $row['data']['codigo'] ?? '');

                if ($sku === '') {
                    $skipped++;

                    continue;
                }

                $product = Product::query()->where('sku', $sku)->lockForUpdate()->first();

                if ($product !== null && $product->barcode !== null && $product->barcode !== '') {
                    $skipped++;

                    continue;
                }

                $explicitBarcode = $row['data']['codigo_barras'] ?? $row['data']['barcode'] ?? null;
                $ambiguousCode = isset($row['data']['sku'], $row['data']['codigo'])
                    && $row['data']['sku'] !== $row['data']['codigo'];
                $generatedSku = Str::startsWith($sku, 'AUTO-') && Str::isUuid(substr($sku, 5));

                if ($explicitBarcode === null && ($ambiguousCode || $generatedSku)) {
                    throw ValidationException::withMessages([
                        'import_file' => "Fila {$row['line']}: indica codigo_barras explícitamente; el SKU es interno o las columnas sku y codigo son distintas.",
                    ]);
                }

                $rowValidator = $product === null ? $validator : $barcodeValidator;
                $rowValidator->setData($this->importAttributes($row['data']));

                if ($rowValidator->fails()) {
                    throw ValidationException::withMessages([
                        'import_file' => array_map(
                            fn (string $message): string => "Fila {$row['line']}: {$message}",
                            $rowValidator->errors()->all(),
                        ),
                    ]);
                }

                $validated = $rowValidator->validated();

                if ($product !== null) {
                    $before = $product->only(['barcode']);
                    $product->update(['barcode' => $validated['barcode']]);
                    $audit->log([
                        'action' => 'completar_codigo_barras',
                        'entity_type' => 'product',
                        'entity_id' => $product->id,
                        'before' => $before,
                        'after' => $product->only(['barcode']),
                    ]);
                    $completed++;

                    continue;
                }

                Product::create([
                    ...$validated,
                    'sku' => $sku,
                    'tax_rate' => round(((float) $validated['tax_rate']) / 100, 4),
                    'track_inventory' => true,
                    'slug' => Str::slug($sku).'-'.uniqid(),
                    'is_active' => true,
                ]);

                $created++;
            }
        });

        return redirect()
            ->route('admin.products.index')
            ->with('status', "Importación completada: {$created} productos creados, {$completed} códigos principales completados, {$skipped} omitidos (sin SKU o con código principal existente).");
    }

    /**
     * @param  list<string>  $header
     * @param  array<int, string|null>  $values
     * @return array<string, string|null>
     */
    private function importRow(array $header, array $values): array
    {
        $data = [];

        foreach ($header as $index => $column) {
            $value = $values[$index] ?? null;
            $value = is_string($value) ? trim($value) : $value;
            $data[$column] = $value === '' ? null : $value;
        }

        return $data;
    }

    /**
     * @param  list<string>  $header
     */
    private function assertImportHeader(array $header): void
    {
        $hasSku = in_array('sku', $header, true) || in_array('codigo', $header, true);
        $hasName = array_intersect(['nombre', 'producto', 'descripcion'], $header) !== [];

        if (! $hasSku || ! $hasName) {
            throw ValidationException::withMessages([
                'import_file' => 'El encabezado del archivo debe incluir las columnas «sku» (o «codigo») y «nombre» (o «producto»).',
            ]);
        }
    }

    /**
     * @param  array<string, string|null>  $data
     * @return array<string, mixed>
     */
    private function importAttributes(array $data): array
    {
        return [
            'name' => $data['nombre'] ?? $data['producto'] ?? $data['descripcion'] ?? null,
            'barcode' => $data['codigo_barras'] ?? $data['barcode'] ?? $data['sku'] ?? $data['codigo'] ?? null,
            'barcode2' => $data['codigo_barras_2'] ?? $data['barcode2'] ?? null,
            'brand' => $data['marca'] ?? $data['brand'] ?? '',
            'description' => $data['descripcion'] ?? '',
            'price' => $data['precio_venta'] ?? $data['price'] ?? $data['precio venta'] ?? null,
            'cost' => $data['costo'] ?? $data['cost'] ?? $data['precio costo'] ?? 0,
            'wholesale_price' => $data['precio_mayoreo'] ?? $data['wholesale_price'] ?? $data['precio mayoreo'] ?? null,
            'stock' => $data['stock'] ?? $data['inventario'] ?? 0,
            'min_stock' => $data['min_stock'] ?? $data['inventario minio'] ?? $data['inventario mínimo'] ?? 0,
            'tax_rate' => $data['iva'] ?? $data['tax_rate'] ?? 16,
        ];
    }

    /**
     * Reglas de importación; marca y descripción pueden completarse después.
     *
     * @return array<string, array<int, mixed>>
     */
    private function importRules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'brand' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'barcode' => [
                'required',
                'string',
                'max:255',
                Rule::unique('products', 'barcode'),
                Rule::unique('products', 'barcode2'),
            ],
            'barcode2' => [
                'nullable',
                'string',
                'max:255',
                'different:barcode',
                Rule::unique('products', 'barcode2'),
                Rule::unique('products', 'barcode'),
            ],
            'price' => ['required', 'numeric', 'min:0'],
            'cost' => ['nullable', 'numeric', 'min:0'],
            'wholesale_price' => ['nullable', 'numeric', 'min:0'],
            'stock' => ['required', 'integer', 'min:0'],
            'min_stock' => ['nullable', 'integer', 'min:0'],
            'tax_rate' => ['required', 'numeric', 'between:0,100'],
        ];
    }

    public function create(Request $request): View
    {
        $product = new Product([
            'barcode' => trim((string) $request->query('barcode', '')),
        ]);

        return view('admin.products.create', [
            'product' => $product,
            'kitRows' => $this->kitRows($product),
            'categories' => $this->categoryNames(),
        ]);
    }

    public function store(ProductRequest $request): RedirectResponse
    {
        $product = DB::transaction(function () use ($request): Product {
            $components = $this->lockProducts($request);
            $request->validateSaleConfiguration(null, $components);
            $data = $this->productData($request);

            if ($request->hasFile('image')) {
                $data['image_path'] = $request->file('image')->store('products', 'public');
            }

            $product = Product::create($data);
            $this->syncKitItems($request, $product);

            return $product;
        }, 3);

        return redirect()
            ->route('admin.products.index')
            ->with('status', "Producto «{$product->name}» creado correctamente.");
    }

    public function edit(Product $product): View
    {
        return view('admin.products.edit', [
            'product' => $product->load('category'),
            'kitRows' => $this->kitRows($product),
            'categories' => $this->categoryNames(),
        ]);
    }

    public function update(ProductRequest $request, Product $product): RedirectResponse
    {
        $oldImage = $product->image_path;
        $product = DB::transaction(function () use ($request, $product): Product {
            $products = $this->lockProducts($request, $product);
            $lockedProduct = $products->get($product->id);
            abort_if($lockedProduct === null, 404);

            if ($lockedProduct->saleMode() !== $product->saleMode()) {
                throw ValidationException::withMessages(['sale_mode' => 'La modalidad cambió mientras editabas. Recarga el producto antes de guardar.']);
            }

            $request->validateSaleConfiguration($lockedProduct, $products);
            $data = $this->productData($request, $lockedProduct);

            if (array_key_exists('stock', $data) && Quantity::milli($lockedProduct->stock) !== Quantity::milli($request->validated('original_stock', $product->stock))) {
                throw ValidationException::withMessages(['stock' => 'Las existencias cambiaron desde que abriste el producto. Recarga la ficha y revisa la cantidad antes de guardar.']);
            }

            if ($request->hasFile('image')) {
                $data['image_path'] = $request->file('image')->store('products', 'public');
            }

            $lockedProduct->update($data);
            $this->syncKitItems($request, $lockedProduct);

            return $lockedProduct;
        }, 3);

        if ($request->hasFile('image') && $oldImage) {
            Storage::disk('public')->delete($oldImage);
        }

        return redirect()
            ->route('admin.products.index')
            ->with('status', "Producto «{$product->name}» actualizado correctamente.");
    }

    public function components(Request $request): JsonResponse
    {
        $data = $request->validate([
            'q' => ['nullable', 'string', 'max:255'],
            'exclude' => ['nullable', 'integer', 'min:1'],
        ]);
        $term = trim($data['q'] ?? '');

        if ($term === '') {
            return response()->json(['products' => []]);
        }

        $products = Product::query()->active()->where('sale_mode', '!=', Product::MODE_KIT)
            ->when($data['exclude'] ?? null, fn (Builder $query, mixed $id) => $query->whereKeyNot($id))
            ->where(fn (Builder $query) => $query->where('name', 'like', "%{$term}%")
                ->orWhere('barcode', 'like', "%{$term}%")->orWhere('barcode2', 'like', "%{$term}%"))
            ->orderBy('name')->orderBy('id')->limit(12)
            ->get(['id', 'name', 'barcode', 'barcode2', 'sale_mode', 'track_inventory']);

        return response()->json(['products' => $products]);
    }

    /** @return Collection<int, Product> */
    private function lockProducts(ProductRequest $request, ?Product $product = null): Collection
    {
        $ids = array_column($request->validated('kit_items', []), 'product_id');

        if ($product !== null) {
            $ids[] = $product->id;
        }

        return Product::query()->whereKey($ids)->orderBy('id')->lockForUpdate()->get()->keyBy('id');
    }

    private function syncKitItems(ProductRequest $request, Product $product): void
    {
        $items = [];

        if ($product->isKit()) {
            foreach ($request->validated('kit_items', []) as $item) {
                $items[$item['product_id']] = ['quantity' => Quantity::number(Quantity::milli($item['quantity']))];
            }
        }

        $product->kitItems()->sync($items);
    }

    /** @return list<array<string, mixed>> */
    private function kitRows(Product $product): array
    {
        $items = session()->getOldInput('kit_items');

        if (! session()->hasOldInput()) {
            $items = $product->exists ? $product->kitItems->map(fn (Product $component): array => [
                'product_id' => $component->id, 'quantity' => $component->pivot->quantity,
            ])->all() : [];
        }

        if (! is_array($items)) {
            return [];
        }

        $components = Product::query()->whereKey(collect($items)->pluck('product_id')->filter(fn (mixed $id): bool => is_scalar($id))->all())
            ->get(['id', 'name', 'sale_mode', 'track_inventory'])->keyBy('id');
        $rows = [];

        foreach ($items as $index => $item) {
            if (! is_array($item)) {
                continue;
            }

            $id = $item['product_id'] ?? '';
            $component = is_scalar($id) ? $components->get($id) : null;
            $rows[] = [
                'index' => $index,
                'product_id' => is_scalar($id) ? $id : '',
                'quantity' => is_scalar($item['quantity'] ?? null) ? $item['quantity'] : '',
                'name' => $component?->name ?? 'Producto no disponible',
                'sale_mode' => $component?->saleMode() ?? Product::MODE_UNIT,
                'track_inventory' => $component?->track_inventory ?? false,
            ];
        }

        return $rows;
    }

    /**
     * @return array<string, mixed>
     */
    private function productData(ProductRequest $request, ?Product $product = null): array
    {
        $data = $request->safe()->only([
            'name',
            'barcode',
            'barcode2',
            'brand',
            'description',
            'price',
            'cost',
            'wholesale_price',
            'stock',
            'warehouse_stock',
            'store_2_stock',
            'min_stock',
            'track_inventory',
            'featured',
            'is_active',
            'sale_mode',
            'kit_deduct_components',
        ]);

        if ($product === null) {
            $data['sku'] = 'AUTO-'.Str::uuid()->toString();
        }

        $data['brand'] = $request->validated('brand', $product?->brand ?? '') ?? '';
        $data['description'] = $request->validated('description', $product?->description ?? '') ?? '';
        $data['cost'] = $request->validated('cost', $product?->cost ?? 0) ?? 0;
        if ($request->has('margin')) {
            $data['margin_percentage'] = $request->validated('margin');
        }
        $data['min_stock'] = $request->validated('min_stock', $product?->min_stock ?? 0) ?? 0;
        if ($data['sale_mode'] === Product::MODE_KIT) {
            $data['track_inventory'] = false;
            $data['stock'] = 0;
            $data['min_stock'] = 0;
        } else {
            $data['kit_deduct_components'] = false;
        }
        $data['slug'] = $this->uniqueSlug($data['name'], $product);
        $data['tax_rate'] = round(((float) $request->validated('tax_rate')) / 100, 4);

        if ($request->has('category')) {
            $data['category_id'] = $this->resolveCategoryId((string) $request->validated('category', ''));
        }

        return $data;
    }

    /** @return list<string> */
    private function categoryNames(): array
    {
        return Category::query()->orderBy('name')->pluck('name')->all();
    }

    private function resolveCategoryId(string $name): ?int
    {
        $name = trim($name);

        if ($name === '') {
            return null;
        }

        $category = Category::query()->where('name', $name)->first();

        if ($category !== null) {
            return $category->id;
        }

        $base = Str::slug($name) ?: 'categoria';
        $slug = $base;
        $suffix = 2;

        while (Category::query()->where('slug', $slug)->exists()) {
            $slug = "{$base}-{$suffix}";
            $suffix++;
        }

        return Category::create(['name' => $name, 'slug' => $slug])->id;
    }

    private function uniqueSlug(string $name, ?Product $product = null): string
    {
        $base = Str::slug($name) ?: 'producto';
        $slug = $base;
        $suffix = 2;

        while (Product::query()
            ->where('slug', $slug)
            ->when($product, fn (Builder $query) => $query->whereKeyNot($product->getKey()))
            ->exists()
        ) {
            $slug = "{$base}-{$suffix}";
            $suffix++;
        }

        return $slug;
    }
}
