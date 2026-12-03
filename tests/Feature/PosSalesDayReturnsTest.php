<?php

namespace Tests\Feature;

use App\Models\CustomerCredit;
use App\Models\Product;
use App\Models\Sale;
use App\Models\User;
use App\Services\CustomerCreditService;
use App\Support\Quantity;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PosSalesDayReturnsTest extends TestCase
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
        $user->givePermissionTo(array_merge(['pos.access', 'pos.sell'], $permissions));

        return $user;
    }

    private function paidSale(User $cashier, string $sku): Sale
    {
        $product = Product::factory()->create([
            'sku' => $sku,
            'name' => 'Producto '.$sku,
            'price' => 100.00,
            'stock' => 10,
            'track_inventory' => true,
        ]);

        $response = $this->actingAs($cashier)->postJson(route('pos.sales.store'), [
            'idempotency_key' => 'day-returns-'.$sku,
            'status' => 'paid',
            'amount_paid' => 1000.00,
            'items' => [['product_id' => $product->id, 'quantity' => 2]],
        ])->assertOk();

        return Sale::query()->findOrFail($response->json('sale.id'));
    }

    public function test_day_list_only_returns_the_current_users_sales_and_supports_search(): void
    {
        $cashier = $this->employee();
        $admin = User::factory()->create()->assignRole('admin');
        $sale = $this->paidSale($cashier, 'DAY-ABC');
        $this->paidSale($this->employee(), 'DAY-XYZ');

        $this->actingAs($cashier)->getJson(route('pos.sales.dayList'))
            ->assertOk()
            ->assertJsonCount(1, 'sales')
            ->assertJsonPath('sales.0.id', $sale->id)
            ->assertJsonPath('sales.0.code', $sale->folio)
            ->assertJsonPath('sales.0.client', $cashier->name)
            ->assertJsonPath('sales.0.cashier', $cashier->name)
            ->assertJsonPath('sales.0.item_count', 1)
            ->assertJsonPath('sales.0.items.0.sku', 'DAY-ABC');

        $this->actingAs($cashier)->getJson(route('pos.sales.dayList', ['search' => 'DAY-XYZ']))
            ->assertOk()
            ->assertJsonCount(0, 'sales');

        $ownAdminSale = $this->paidSale($admin, 'DAY-ADM');

        $this->actingAs($admin)->getJson(route('pos.sales.dayList'))
            ->assertOk()
            ->assertJsonCount(1, 'sales')
            ->assertJsonPath('sales.0.id', $ownAdminSale->id);
    }

    public function test_returning_one_item_restores_stock_and_recalculates_total(): void
    {
        $cashier = $this->employee(['pos.returns.request', 'pos.return.do']);
        $sale = $this->paidSale($cashier, 'RET-001');
        $item = $sale->items()->sole();
        $product = Product::query()->findOrFail($item->product_id);
        $stockBefore = (float) $product->stock;
        $totalBefore = (float) $sale->total;

        $this->actingAs($cashier)->postJson(route('pos.sales.returnItem', ['sale' => $sale, 'saleItem' => $item]))
            ->assertOk()
            ->assertJsonPath('ok', true);

        $this->assertSame($stockBefore + (float) $item->quantity, (float) $product->fresh()->stock);
        $this->assertSame((float) $item->quantity, (float) $item->fresh()->returned_quantity);
        $this->assertDatabaseHas('sale_returns', ['sale_id' => $sale->id, 'status' => 'approved']);
        $this->assertDatabaseHas('cash_movements', ['sale_id' => $sale->id, 'type' => 'out', 'category' => 'refund']);

        $response = $this->actingAs($cashier)->getJson(route('pos.sales.dayList'))
            ->assertOk();

        $this->assertEquals(round($totalBefore - (float) $item->line_total, 2), $response->json('sales.0.total'));
    }

    public function test_returning_item_requires_return_permissions(): void
    {
        $cashier = $this->employee();
        $sale = $this->paidSale($cashier, 'RET-NO');
        $item = $sale->items()->sole();

        $this->actingAs($cashier)->postJson(route('pos.sales.returnItem', ['sale' => $sale, 'saleItem' => $item]))
            ->assertForbidden();
    }

    public function test_cancelling_a_paid_sale_returns_every_item_and_marks_it_cancelled(): void
    {
        $cashier = $this->employee(['pos.cancel.sale']);
        $sale = $this->paidSale($cashier, 'CAN-001');
        $item = $sale->items()->sole();
        $product = Product::query()->findOrFail($item->product_id);
        $stockBefore = (float) $product->stock;

        $this->actingAs($cashier)->deleteJson(route('pos.sales.cancel', $sale))
            ->assertOk()
            ->assertJsonPath('ok', true);

        $this->assertSame(Sale::STATUS_CANCELLED, $sale->fresh()->status);
        $this->assertSame($stockBefore + (float) $item->quantity, (float) $product->fresh()->stock);
        $this->assertDatabaseHas('cash_movements', ['sale_id' => $sale->id, 'type' => 'out']);

        $this->actingAs($cashier)->getJson(route('pos.sales.dayList'))
            ->assertOk()
            ->assertJsonPath('sales.0.cancelled', true)
            ->assertJsonPath('sales.0.total', 0);

        $this->actingAs($cashier)->deleteJson(route('pos.sales.cancel', $sale))
            ->assertUnprocessable();
    }

    public function test_mixed_quick_return_and_cancellation_share_cumulative_method_and_christmas_limits(): void
    {
        $this->freezeTime();
        $cashier = $this->employee(['pos.returns.request', 'pos.return.do', 'pos.cancel.sale']);
        $sale = $this->paidSale($cashier, 'MIX-RETURN-CAPS');
        $sale->update([
            'payment_method' => 'mixed',
            'payment_breakdown' => ['cash' => 8000, 'card' => 2000, 'transfer' => 0, 'credit' => 10000, 'christmas_cash' => 2000],
        ]);
        $credit = CustomerCredit::factory()->create(['sale_id' => $sale->id, 'total_cents' => 10000, 'balance_cents' => 10000]);
        app(CustomerCreditService::class)->pay($credit, $cashier, '85.00', 'transfer', 'mixed-transfer-payment');
        $item = $sale->items()->sole();
        $product = Product::query()->findOrFail($item->product_id);
        $returnItem = route('pos.sales.returnItem', [$sale, $item]);
        $cancel = route('pos.sales.cancel', $sale);

        $this->actingAs($cashier)->getJson(route('pos.sales.dayList'))->assertOk()
            ->assertJsonPath('sales.0.refund_availability.credit', 1500)
            ->assertJsonPath('sales.0.refund_availability.transfer', 8500)
            ->assertJsonPath('sales.0.items.0.refundable_cents', 20000);
        $this->postJson($returnItem, ['quantity' => 1, 'refund' => ['cash' => '65.001', 'card' => '20.00']])
            ->assertUnprocessable()->assertJsonValidationErrors('refund.cash');
        $this->assertDatabaseCount('sale_returns', 0);

        $this->postJson($returnItem, ['quantity' => 1, 'refund' => ['cash' => '65.00', 'card' => '20.00']])
            ->assertOk()
            ->assertJsonPath('return.refund_breakdown', ['cash' => 6500, 'card' => 2000, 'transfer' => 0, 'credit' => 1500, 'christmas_cash' => 1625]);
        $this->assertDatabaseHas('cash_movements', ['sale_id' => $sale->id, 'category' => 'refund', 'amount' => '48.75']);

        $this->deleteJson($cancel, ['refund' => ['cash' => '15.00', 'card' => '0.01', 'transfer' => '84.99']])
            ->assertUnprocessable()->assertJsonValidationErrors('refund.card');
        $this->deleteJson($cancel, ['refund' => ['cash' => '15.01', 'transfer' => '84.99']])
            ->assertUnprocessable()->assertJsonValidationErrors('refund.cash');
        $this->assertSame(Sale::STATUS_PAID, $sale->fresh()->status);
        $this->assertSame(9, $product->fresh()->stock);
        $this->assertDatabaseCount('sale_returns', 1);

        $this->deleteJson($cancel, ['refund' => ['cash' => '15.00', 'transfer' => '85.00']])
            ->assertOk()
            ->assertJsonPath('refund_breakdown', ['cash' => 1500, 'card' => 0, 'transfer' => 8500, 'credit' => 0, 'christmas_cash' => 375]);
        $this->assertDatabaseHas('cash_movements', ['sale_id' => $sale->id, 'category' => 'refund', 'amount' => '11.25']);
        $this->assertSame(Sale::STATUS_CANCELLED, $sale->fresh()->status);
        $this->assertSame(10, $product->fresh()->stock);
        $this->assertSame(8500, $credit->fresh()->paidCents());
        $this->assertTrue($credit->fresh()->isSettled());
        $this->assertDatabaseCount('customer_payments', 1);
    }

    public function test_mixed_cancellation_leaves_debt_and_sale_intact_if_restocking_fails(): void
    {
        $cashier = $this->employee(['pos.cancel.sale']);
        $sale = $this->paidSale($cashier, 'MIX-RETURN-ROLLBACK');
        $sale->update([
            'payment_method' => 'mixed',
            'payment_breakdown' => ['cash' => 10000, 'card' => 0, 'transfer' => 0, 'credit' => 10000, 'christmas_cash' => 10000],
        ]);
        $credit = CustomerCredit::factory()->create(['sale_id' => $sale->id, 'total_cents' => 10000, 'balance_cents' => 10000]);
        $item = $sale->items()->sole();
        $product = Product::query()->findOrFail($item->product_id);
        $product->update(['stock' => Quantity::MAX]);
        $cancel = route('pos.sales.cancel', $sale);

        $this->actingAs($cashier)->deleteJson($cancel, ['refund' => ['cash' => '100.00']])
            ->assertUnprocessable()->assertJsonValidationErrors('items');

        $this->assertSame(10000, $credit->fresh()->balance_cents);
        $this->assertSame(Sale::STATUS_PAID, $sale->fresh()->status);
        $this->assertSame(0, $item->fresh()->returned_quantity);
        $this->assertDatabaseCount('sale_returns', 0);
        $this->assertDatabaseMissing('cash_movements', ['sale_id' => $sale->id, 'category' => 'refund']);

        $product->update(['stock' => 8]);
        $this->deleteJson($cancel, ['refund' => ['cash' => '100.00']])
            ->assertOk()->assertJsonPath('refund_breakdown.christmas_cash', 10000)->assertJsonPath('refund_breakdown.credit', 10000);
        $this->assertSame(0, $credit->fresh()->paidCents());
        $this->assertDatabaseMissing('cash_movements', ['sale_id' => $sale->id, 'category' => 'refund']);
    }

    public function test_mixed_cancellation_can_return_cash_received_as_full_payment_of_the_linked_credit(): void
    {
        $cashier = $this->employee(['pos.cancel.sale']);
        $sale = $this->paidSale($cashier, 'MIX-RETURN-PAID');
        $sale->update([
            'payment_method' => 'mixed',
            'payment_breakdown' => ['cash' => 0, 'card' => 10000, 'transfer' => 0, 'credit' => 10000, 'christmas_cash' => 0],
        ]);
        $credit = CustomerCredit::factory()->create(['sale_id' => $sale->id, 'total_cents' => 10000, 'balance_cents' => 10000]);
        app(CustomerCreditService::class)->pay($credit, $cashier, '100.00', 'cash', 'mixed-cash-payment');

        $this->actingAs($cashier)->deleteJson(route('pos.sales.cancel', $sale), ['refund' => ['cash' => '100.00', 'card' => '100.00']])
            ->assertOk()
            ->assertJsonPath('refund_breakdown', ['cash' => 10000, 'card' => 10000, 'transfer' => 0, 'credit' => 0, 'christmas_cash' => 0]);

        $this->assertSame(Sale::STATUS_CANCELLED, $sale->fresh()->status);
        $this->assertSame(10000, $credit->fresh()->paidCents());
        $this->assertDatabaseCount('customer_payments', 1);
        $this->assertDatabaseHas('cash_movements', ['sale_id' => $sale->id, 'category' => 'refund', 'amount' => '100.00']);
    }

    public function test_pos_screen_exposes_day_sales_button_and_modal(): void
    {
        $this->actingAs($this->employee())->get(route('pos.index'))
            ->assertOk()
            ->assertSee('Ventas del día y devoluciones')
            ->assertSee('Devolver Artículo seleccionado')
            ->assertSee('Cancelar Venta')
            ->assertSee('Imprimir copia')
            ->assertSee('dayList', false)
            ->assertDontSee('Cajero:');
    }
}
