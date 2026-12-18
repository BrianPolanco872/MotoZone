<?php

namespace App\Http\Controllers\Pos;

use App\Http\Controllers\Controller;
use App\Models\Product;
use Illuminate\Contracts\View\View;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class InventoryController extends Controller
{
    private const LOW_STOCK_BATCH = 60;

    private const LOW_STOCK_FALLBACK_THRESHOLD = 5;

    public function index(): View
    {
        return view('pos.inventario.index', [
            'totalProducts' => Product::query()->count(),
        ]);
    }

    public function scan(Request $request): RedirectResponse
    {
        $request->merge(['barcode' => trim((string) $request->input('barcode', ''))]);

        $data = $request->validate([
            'barcode' => ['required', 'string', 'max:255'],
        ], [
            'barcode.required' => 'Escanea o captura el código del producto.',
        ]);

        $code = (string) $data['barcode'];

        $product = Product::query()
            ->where('barcode', $code)
            ->orWhere('barcode2', $code)
            ->orWhere('sku', $code)
            ->first();

        if ($product === null) {
            return redirect()->route('admin.products.create', ['barcode' => $code, 'from' => 'inventario']);
        }

        return redirect()->route('admin.products.edit', ['product' => $product->id, 'from' => 'inventario']);
    }

    public function low(Request $request): JsonResponse
    {
        $page = max(1, (int) $request->query('page', 1));
        $offset = ($page - 1) * self::LOW_STOCK_BATCH;
        $term = trim((string) $request->query('q', ''));

        $products = Product::query()
            ->with('category:id,name')
            ->select(['id', 'category_id', 'name', 'sku', 'barcode', 'price', 'stock', 'min_stock'])
            ->where('sale_mode', '!=', Product::MODE_KIT)
            ->where('track_inventory', true)
            ->whereRaw('stock <= CASE WHEN min_stock > 0 THEN min_stock ELSE ? END', [self::LOW_STOCK_FALLBACK_THRESHOLD])
            ->when($term !== '', fn ($query) => $query->where(function ($query) use ($term): void {
                $query->where('name', 'like', "%{$term}%")
                    ->orWhere('barcode', 'like', "%{$term}%")
                    ->orWhere('barcode2', 'like', "%{$term}%")
                    ->orWhere('sku', 'like', "%{$term}%");
            }))
            ->orderByRaw('CASE WHEN stock > 0 THEN 0 ELSE 1 END ASC')
            ->orderByDesc('stock')
            ->orderBy('name')
            ->orderBy('id')
            ->skip($offset)
            ->take(self::LOW_STOCK_BATCH + 1)
            ->get();

        $hasMore = $products->count() > self::LOW_STOCK_BATCH;

        return response()->json([
            'data' => $products->take(self::LOW_STOCK_BATCH)->map(fn (Product $product): array => [
                'id' => $product->id,
                'code' => $product->barcode ?: $product->sku,
                'name' => $product->name,
                'price' => (float) $product->price,
                'category_name' => $product->category?->name ?? 'Sin Departamento',
                'stock' => (float) $product->stock,
                'min_stock' => (float) ($product->min_stock > 0 ? $product->min_stock : self::LOW_STOCK_FALLBACK_THRESHOLD),
                'edit_url' => route('admin.products.edit', ['product' => $product->id, 'from' => 'inventario']),
            ])->values(),
            'page' => $page,
            'has_more' => $hasMore,
        ]);
    }
}
