<?php

namespace Tests\Feature;

use App\Models\Product;
use App\Models\ProductPromotion;
use App\Models\Sale;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PosPromotionTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RolePermissionSeeder::class);
    }

    private function employee(array $permissions = []): User
    {
        $user = User::factory()->create()->assignRole('empleado');
        $user->givePermissionTo(array_merge(['pos.access'], $permissions));

        return $user;
    }

    private function product(array $overrides = []): Product
    {
        return Product::factory()->create(array_merge([
            'name' => 'Aceite 20W50',
            'sku' => 'ACE-20W50',
            'barcode' => '7501111111111',
            'price' => 100.00,
            'cost' => 60.00,
            'wholesale_price' => 80.00,
            'stock' => 20,
            'track_inventory' => true,
            'tax_rate' => 0,
        ], $overrides));
    }

    private function promotion(Product $product, array $overrides = []): ProductPromotion
    {
        return ProductPromotion::create(array_merge([
            'product_id' => $product->id,
            'name' => 'Mayoreo 3 a 5',
            'min_qty' => '3.000',
            'max_qty' => '5.000',
            'promo_unit_price_cents' => 7000,
            'is_active' => true,
        ], $overrides));
    }

    public function test_any_pos_user_can_open_promotions_from_the_pos_header(): void
    {
        $user = $this->employee();
        $this->promotion($this->product());

        $this->actingAs($user)->get(route('pos.index'))
            ->assertOk()
            ->assertSee(route('pos.promotions.index'), false)
            ->assertDontSee('Ver tienda');

        $this->actingAs($user)->get(route('pos.promotions.index'))
            ->assertOk()
            ->assertSee('Nueva promoción')
            ->assertSee('Promociones vigentes')
            ->assertSee('Guardar Nueva Promoción')
            ->assertSee('Mayoreo 3 a 5');
    }

    public function test_pos_user_can_search_products_with_normal_and_cost_prices(): void
    {
        $product = $this->product(['barcode2' => 'SEC-123']);
        $user = $this->employee();

        $byBarcode = $this->actingAs($user)
            ->getJson(route('pos.promotions.products', ['q' => $product->barcode]))
            ->assertOk();
        $this->assertSame($product->id, $byBarcode->json('products.0.id'));
        $this->assertEquals(100.0, $byBarcode->json('products.0.price'));
        $this->assertEquals(60.0, $byBarcode->json('products.0.cost'));

        $bySecondaryBarcode = $this->actingAs($user)
            ->getJson(route('pos.promotions.products', ['q' => 'SEC-123']))
            ->assertOk();
        $this->assertSame($product->id, $bySecondaryBarcode->json('products.0.id'));
        $this->assertSame('SEC-123', $bySecondaryBarcode->json('products.0.barcode2'));

        $bySku = $this->actingAs($user)
            ->getJson(route('pos.promotions.products', ['q' => 'ACE-20W50']))
            ->assertOk()
            ->assertJsonCount(1, 'products');

        $this->assertSame($product->name, $bySku->json('products.0.name'));

        $this->actingAs($user)
            ->getJson(route('pos.promotions.products', ['q' => '   ']))
            ->assertOk()
            ->assertJsonCount(0, 'products');
    }

    public function test_promotions_view_exposes_quick_actions_and_pos_can_open_filtered_admin_index(): void
    {
        $user = $this->employee();
        $product = $this->product();

        $this->actingAs($user)->get(route('pos.promotions.index'))
            ->assertOk()
            ->assertSee(route('admin.products.create', ['from' => 'promociones']), false)
            ->assertSee('Nuevo producto')
            ->assertSee('Editar producto')
            ->assertSee('Eliminar producto')
            ->assertSee('whitespace-nowrap', false)
            ->assertSee('bg-blue-600', false)
            ->assertSee('bg-red-600', false)
            ->assertSee('data-product-action="edit"', false)
            ->assertSee('data-product-action="delete"', false)
            ->assertSee('promo-product-modal', false)
            ->assertSee('promo-modal-search', false)
            ->assertSee('autofocus', false)
            ->assertSee(route('pos.promotions.products'), false)
            ->assertSee(route('admin.products.index'), false);

        $this->actingAs($user)
            ->get(route('admin.products.index', ['search' => $product->barcode]))
            ->assertOk()
            ->assertSee($product->name)
            ->assertDontSee('Volver a Promociones');

        $this->actingAs($user)
            ->get(route('admin.products.index', ['search' => $product->barcode, 'from' => 'promociones']))
            ->assertOk()
            ->assertSee('Volver a Promociones')
            ->assertSee(route('pos.promotions.index'), false);

        $this->actingAs($user)
            ->get(route('admin.products.edit', ['product' => $product, 'from' => 'promociones']))
            ->assertOk()
            ->assertSee('Volver a Promociones');

        $this->actingAs($user)
            ->delete(route('admin.products.destroy', $product))
            ->assertForbidden();
    }

    public function test_promotion_validation_and_overlapping_ranges_are_rejected(): void
    {
        $user = $this->employee();
        $product = $this->product();

        $base = [
            'product_id' => $product->id,
            'name' => '  Precio especial  ',
            'min_qty' => '3',
            'max_qty' => '5',
            'promo_unit_price' => '70.00',
        ];

        $this->actingAs($user)->postJson(route('pos.promotions.store'), [...$base, 'product_id' => 999999])
            ->assertUnprocessable()->assertJsonValidationErrors('product_id');

        $this->actingAs($user)->postJson(route('pos.promotions.store'), [...$base, 'max_qty' => '2'])
            ->assertUnprocessable()->assertJsonValidationErrors('max_qty');

        $this->actingAs($user)->postJson(route('pos.promotions.store'), [...$base, 'min_qty' => '1.2345'])
            ->assertUnprocessable()->assertJsonValidationErrors('min_qty');

        $this->actingAs($user)->postJson(route('pos.promotions.store'), [...$base, 'promo_unit_price' => '10.999'])
            ->assertUnprocessable()->assertJsonValidationErrors('promo_unit_price');

        $this->actingAs($user)->postJson(route('pos.promotions.store'), $base)
            ->assertRedirect(route('pos.promotions.index'));

        $this->assertDatabaseHas('product_promotions', [
            'product_id' => $product->id,
            'name' => 'Precio especial',
            'min_qty' => '3.000',
            'max_qty' => '5.000',
            'promo_unit_price_cents' => 7000,
            'is_active' => 1,
        ]);

        $this->actingAs($user)->postJson(route('pos.promotions.store'), [
            ...$base,
            'name' => 'Traslapada',
            'min_qty' => '5',
            'max_qty' => '6',
        ])->assertUnprocessable()->assertJsonValidationErrors('min_qty');

        $this->assertDatabaseCount('product_promotions', 1);

        $this->actingAs($user)->postJson(route('pos.promotions.store'), [
            ...$base,
            'name' => 'Siguiente rango',
            'min_qty' => '5.001',
            'max_qty' => '8',
        ])->assertRedirect(route('pos.promotions.index'));

        $this->assertDatabaseCount('product_promotions', 2);
    }

    public function test_toggle_rejects_overlaps_when_activating_and_delete_removes_promotion(): void
    {
        $user = $this->employee();
        $product = $this->product();
        $active = $this->promotion($product);
        $inactive = $this->promotion($product, [
            'name' => 'Rango traslapado',
            'min_qty' => '4.000',
            'max_qty' => '8.000',
            'is_active' => false,
        ]);

        $this->actingAs($user)->postJson(route('pos.promotions.toggle', $inactive))
            ->assertUnprocessable()->assertJsonValidationErrors('min_qty');
        $this->assertFalse($inactive->fresh()->is_active);

        $this->actingAs($user)->postJson(route('pos.promotions.toggle', $active))
            ->assertRedirect();
        $this->assertFalse($active->fresh()->is_active);

        $this->actingAs($user)->postJson(route('pos.promotions.toggle', $inactive))
            ->assertRedirect();
        $this->assertTrue($inactive->fresh()->is_active);

        $this->actingAs($user)->delete(route('pos.promotions.destroy', $inactive))
            ->assertRedirect(route('pos.promotions.index'));
        $this->assertDatabaseMissing('product_promotions', ['id' => $inactive->id]);
    }

    public function test_promotion_price_follows_quantity_and_pricing_precedence(): void
    {
        $user = $this->employee(['pos.sell', 'pos.wholesale', 'pos.discount', 'pos.price.edit']);
        $product = $this->product();
        $this->promotion($product);

        $inactiveProduct = $this->product(['name' => 'Filtro', 'sku' => 'FIL-1', 'barcode' => '7502222222222']);
        $this->promotion($inactiveProduct, ['name' => 'Inactiva', 'promo_unit_price_cents' => 5000, 'is_active' => false]);

        $sell = function (array $item, int|float $quantity, string $key) use ($user, $product): array {
            $response = $this->actingAs($user)->postJson(route('pos.sales.store'), [
                'idempotency_key' => $key,
                'items' => [['product_id' => $product->id, 'quantity' => $quantity, ...$item]],
            ])->assertOk();

            return [Sale::query()->with('items')->findOrFail($response->json('sale.id')), (float) $response->json('sale.total')];
        };

        [$promoSale, $promoTotal] = $sell([], 3, 'promo-qty-3');
        $this->assertSame(210.0, $promoTotal);
        $promoItem = $promoSale->items()->sole();
        $this->assertSame('70.00', $promoItem->unit_price);
        $this->assertSame('210.00', $promoItem->line_total);
        $this->assertFalse($promoItem->price_overridden);

        [, $promoWholesaleTotal] = $sell(['wholesale' => true], 3, 'promo-beats-wholesale');
        $this->assertSame(210.0, $promoWholesaleTotal);

        [$wholesaleSale, $wholesaleTotal] = $sell(['wholesale' => true], 2, 'wholesale-outside-range');
        $this->assertSame(160.0, $wholesaleTotal);
        $this->assertSame('80.00', $wholesaleSale->items()->sole()->unit_price);

        [$discountSale, $discountTotal] = $sell(['discount_percent' => 10], 3, 'discount-stacks-on-promo');
        $this->assertSame(189.0, $discountTotal);
        $this->assertSame('63.00', $discountSale->items()->sole()->unit_price);

        [$manualSale, $manualTotal] = $sell(['unit_price' => 90], 3, 'manual-beats-promo');
        $this->assertSame(270.0, $manualTotal);
        $this->assertSame('90.00', $manualSale->items()->sole()->unit_price);
        $this->assertTrue($manualSale->items()->sole()->price_overridden);

        [, $manualOutsideTotal] = $sell(['unit_price' => 80], 6, 'manual-outside-range');
        $this->assertSame(480.0, $manualOutsideTotal);

        $inactiveResponse = $this->actingAs($user)->postJson(route('pos.sales.store'), [
            'idempotency_key' => 'inactive-promo',
            'items' => [['product_id' => $inactiveProduct->id, 'quantity' => 3]],
        ])->assertOk();
        $inactiveSale = Sale::query()->with('items')->findOrFail($inactiveResponse->json('sale.id'));
        $this->assertSame(300.0, (float) $inactiveResponse->json('sale.total'));
        $this->assertSame('100.00', $inactiveSale->items()->sole()->unit_price);
    }

    public function test_pending_sale_keeps_saved_promotion_price_even_if_promotion_changes(): void
    {
        $user = $this->employee(['pos.sell']);
        $product = $this->product();
        $promotion = $this->promotion($product);

        $created = $this->actingAs($user)->postJson(route('pos.sales.store'), [
            'idempotency_key' => 'pending-promo',
            'status' => 'pending',
            'items' => [['product_id' => $product->id, 'quantity' => 3]],
        ])->assertOk()
            ->assertJsonPath('sale.total', 210);

        $sale = Sale::query()->findOrFail($created->json('sale.id'));
        $this->assertSame('70.00', $sale->items()->sole()->unit_price);

        $promotion->update(['is_active' => false, 'promo_unit_price_cents' => 9999]);

        $this->actingAs($user)->postJson(route('pos.sales.charge', $sale), [
            'payment_method' => 'cash',
            'amount_paid' => 210,
        ])->assertOk()
            ->assertJsonPath('sale.total', 210);

        $sale->refresh();
        $this->assertSame(Sale::STATUS_PAID, $sale->status);
        $this->assertSame('210.00', $sale->total);
        $this->assertSame('70.00', $sale->items()->sole()->unit_price);
    }

    public function test_pos_product_search_exposes_active_promotions_for_the_cart(): void
    {
        $user = $this->employee();
        $product = $this->product();
        $this->promotion($product);
        $this->promotion($product, [
            'name' => 'Inactiva',
            'min_qty' => '10.000',
            'max_qty' => '20.000',
            'promo_unit_price_cents' => 5000,
            'is_active' => false,
        ]);

        $response = $this->actingAs($user)
            ->getJson(route('pos.products.search', ['q' => $product->barcode]))
            ->assertOk()
            ->assertJsonCount(1, 'products.0.promotions');

        $this->assertSame('Mayoreo 3 a 5', $response->json('products.0.promotions.0.name'));
        $this->assertEquals(3.0, $response->json('products.0.promotions.0.min_qty'));
        $this->assertEquals(5.0, $response->json('products.0.promotions.0.max_qty'));
        $this->assertEquals(70.0, $response->json('products.0.promotions.0.unit_price'));
    }
}
