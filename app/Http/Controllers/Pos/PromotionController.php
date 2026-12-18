<?php

namespace App\Http\Controllers\Pos;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\ProductPromotion;
use App\Support\Quantity;
use Closure;
use Illuminate\Contracts\View\View;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class PromotionController extends Controller
{
    public function index(): View
    {
        return view('pos.promotions.index', [
            'promotions' => ProductPromotion::query()
                ->with('product')
                ->orderByDesc('is_active')
                ->orderByDesc('id')
                ->get(),
        ]);
    }

    public function products(Request $request): JsonResponse
    {
        $search = $request->query('q');
        $term = is_string($search) ? trim($search) : '';

        if ($term === '') {
            return response()->json(['products' => []]);
        }

        $products = Product::query()
            ->search($term)
            ->orderBy('name')
            ->orderBy('id')
            ->limit(10)
            ->get();

        return response()->json([
            'products' => $products->map(fn (Product $product): array => [
                'id' => $product->id,
                'name' => $product->name,
                'sku' => $product->sku,
                'barcode' => $product->barcode,
                'barcode2' => $product->barcode2,
                'price' => (float) $product->price,
                'cost' => (float) $product->cost,
            ])->all(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'product_id' => ['required', 'integer', 'exists:products,id'],
            'name' => ['required', 'string', 'max:150'],
            'min_qty' => ['required', 'numeric', 'gt:0', $this->quantityRule()],
            'max_qty' => ['required', 'numeric', 'gte:min_qty', $this->quantityRule()],
            'promo_unit_price' => ['required', $this->moneyRule()],
        ], [
            'product_id.required' => 'Selecciona un producto de las sugerencias.',
            'max_qty.gte' => 'La cantidad máxima debe ser mayor o igual que la cantidad mínima.',
            'promo_unit_price.required' => 'Indica el precio unitario de la promoción.',
        ]);

        $this->assertNoOverlap((int) $data['product_id'], $data['min_qty'], $data['max_qty']);

        ProductPromotion::create([
            'product_id' => $data['product_id'],
            'name' => trim((string) $data['name']),
            'min_qty' => Quantity::format((float) $data['min_qty']),
            'max_qty' => Quantity::format((float) $data['max_qty']),
            'promo_unit_price_cents' => $this->priceCents($data['promo_unit_price']),
            'is_active' => true,
        ]);

        return redirect()->route('pos.promotions.index')->with('status', 'Promoción guardada.');
    }

    public function toggle(ProductPromotion $promotion): RedirectResponse
    {
        if (! $promotion->is_active) {
            $this->assertNoOverlap(
                (int) $promotion->product_id,
                (string) $promotion->min_qty,
                (string) $promotion->max_qty,
                (int) $promotion->id,
            );
        }

        $promotion->update(['is_active' => ! $promotion->is_active]);

        return back()->with('status', $promotion->is_active ? 'Promoción activada.' : 'Promoción desactivada.');
    }

    public function destroy(ProductPromotion $promotion): RedirectResponse
    {
        $promotion->delete();

        return redirect()->route('pos.promotions.index')->with('status', 'Promoción eliminada.');
    }

    private function quantityRule(): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail): void {
            if (! is_numeric($value) || ! Quantity::valid($value) || (float) $value <= 0) {
                $fail('Usa una cantidad mayor a cero con hasta tres decimales.');
            }
        };
    }

    private function moneyRule(): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail): void {
            if (! is_string($value) && ! is_numeric($value)) {
                $fail('Indica un precio válido con hasta dos decimales.');

                return;
            }

            if (! preg_match('/\A\d{1,9}(?:\.\d{1,2})?\z/', (string) $value)) {
                $fail('Indica un precio válido con hasta dos decimales.');
            }
        };
    }

    private function priceCents(mixed $value): int
    {
        [$whole, $fraction] = array_pad(explode('.', (string) $value), 2, '');

        return (int) $whole * 100 + (int) str_pad($fraction, 2, '0');
    }

    private function assertNoOverlap(int $productId, mixed $minQty, mixed $maxQty, ?int $ignoreId = null): void
    {
        $overlaps = ProductPromotion::query()
            ->where('product_id', $productId)
            ->where('is_active', true)
            ->when($ignoreId !== null, fn ($query) => $query->whereKeyNot($ignoreId))
            ->where('min_qty', '<=', $maxQty)
            ->where('max_qty', '>=', $minQty)
            ->exists();

        if ($overlaps) {
            throw ValidationException::withMessages([
                'min_qty' => 'Ya existe una promoción activa que se traslapa con ese rango para este producto.',
            ]);
        }
    }
}
