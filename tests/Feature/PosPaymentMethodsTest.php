<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\CustomerCredit;
use App\Models\Product;
use App\Models\Sale;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

class PosPaymentMethodsTest extends TestCase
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

    private function product(array $overrides = []): Product
    {
        static $counter = 0;
        $counter++;

        return Product::factory()->create(array_merge([
            'name' => 'Producto pago '.$counter,
            'sku' => 'PAG-'.$counter,
            'barcode' => '750'.str_pad((string) $counter, 10, '0', STR_PAD_LEFT),
            'price' => 100.00,
            'cost' => 60.00,
            'stock' => 100,
            'min_stock' => 2,
            'track_inventory' => true,
            'tax_rate' => 0.16,
        ], $overrides));
    }

    private function paidSale(User $user, float $total, string $key, string $method = 'cash'): Sale
    {
        $product = $this->product(['stock' => 100]);

        return Sale::create([
            'user_id' => $user->id,
            'folio' => 'V-'.str_pad((string) random_int(100000, 999999), 6, '0', STR_PAD_LEFT),
            'status' => 'paid',
            'payment_method' => $method,
            'subtotal' => round($total / 1.16, 2),
            'tax_total' => round($total - $total / 1.16, 2),
            'total' => $total,
            'amount_paid' => $total,
            'change_amount' => 0.00,
            'idempotency_key' => $key,
            'paid_at' => now(),
        ]);
    }

    public function test_venta_con_tarjeta_no_suma_a_efectivo_pero_si_a_ventas_totales(): void
    {
        $employee = $this->employee(['pos.sell']);
        $product = $this->product(['stock' => 10]);

        $response = $this->actingAs($employee)->postJson(route('pos.sales.store'), [
            'idempotency_key' => 'card-sale-001',
            'status' => 'paid',
            'amount_paid' => 100.00,
            'payment_method' => 'card',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 1],
            ],
        ]);

        $response->assertSuccessful();

        $sale = Sale::where('idempotency_key', 'card-sale-001')->first();
        $this->assertNotNull($sale);
        $this->assertEquals('card', $sale->payment_method);
        $this->assertEquals(100.00, (float) $sale->total);
    }

    public function test_venta_con_transferencia_no_suma_a_efectivo(): void
    {
        $employee = $this->employee(['pos.sell']);
        $product = $this->product(['stock' => 10]);

        $response = $this->actingAs($employee)->postJson(route('pos.sales.store'), [
            'idempotency_key' => 'transfer-sale-001',
            'status' => 'paid',
            'amount_paid' => 116.00,
            'payment_method' => 'transfer',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 1],
            ],
        ]);

        $response->assertSuccessful();

        $sale = Sale::where('idempotency_key', 'transfer-sale-001')->first();
        $this->assertNotNull($sale);
        $this->assertEquals('transfer', $sale->payment_method);
    }

    public function test_venta_efectivo_suma_a_efectivo(): void
    {
        $employee = $this->employee(['pos.sell']);
        $product = $this->product(['stock' => 10]);

        $response = $this->actingAs($employee)->postJson(route('pos.sales.store'), [
            'idempotency_key' => 'cash-sale-001',
            'status' => 'paid',
            'amount_paid' => 116.00,
            'payment_method' => 'cash',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 1],
            ],
        ]);

        $response->assertSuccessful();

        $sale = Sale::where('idempotency_key', 'cash-sale-001')->first();
        $this->assertNotNull($sale);
        $this->assertEquals('cash', $sale->payment_method);
    }

    public function test_no_se_puede_cobrar_con_monto_insuficiente(): void
    {
        $employee = $this->employee(['pos.sell']);
        $product = $this->product(['stock' => 10]);

        $response = $this->actingAs($employee)->postJson(route('pos.sales.store'), [
            'idempotency_key' => 'insuficiente-001',
            'status' => 'paid',
            'amount_paid' => 50.00,
            'payment_method' => 'cash',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 1],
            ],
        ]);

        $response->assertUnprocessable();
    }

    public function test_venta_con_cambio_positivo(): void
    {
        $employee = $this->employee(['pos.sell']);
        $product = $this->product(['stock' => 10]);

        $response = $this->actingAs($employee)->postJson(route('pos.sales.store'), [
            'idempotency_key' => 'cambio-001',
            'status' => 'paid',
            'amount_paid' => 200.00,
            'payment_method' => 'cash',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 1],
            ],
        ]);

        $response->assertSuccessful();

        $sale = Sale::where('idempotency_key', 'cambio-001')->first();
        $this->assertNotNull($sale);
        $this->assertEquals(200.00, (float) $sale->amount_paid);
        $this->assertEquals(100.00, (float) $sale->change_amount); // 200 - 100
    }

    public function test_ticket_muestra_metodo_de_pago(): void
    {
        $employee = $this->employee(['pos.sell', 'pos.tickets.print.own']);
        $product = $this->product(['stock' => 10]);

        $response = $this->actingAs($employee)->postJson(route('pos.sales.store'), [
            'idempotency_key' => 'ticket-metodo-001',
            'status' => 'paid',
            'amount_paid' => 116.00,
            'payment_method' => 'card',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 1],
            ],
        ]);

        $response->assertSuccessful();

        $sale = Sale::where('idempotency_key', 'ticket-metodo-001')->first();

        $ticketResponse = $this->actingAs($employee)->get(route('pos.sales.ticket', $sale));
        $ticketResponse->assertOk();
        $ticketResponse->assertSee('Tarjeta');
    }

    public function test_empleado_sin_permiso_no_puede_cobrar(): void
    {
        $employee = User::factory()->create()->assignRole('empleado');
        $employee->givePermissionTo(['pos.access']); // sin pos.sell
        $product = $this->product(['stock' => 10]);

        $response = $this->actingAs($employee)->postJson(route('pos.sales.store'), [
            'idempotency_key' => 'sin-permiso-001',
            'status' => 'paid',
            'amount_paid' => 116.00,
            'payment_method' => 'cash',
            'items' => [
                ['product_id' => $product->id, 'quantity' => 1],
            ],
        ]);

        $response->assertForbidden();
    }

    public function test_mixed_charge_records_only_cash_net_of_change_and_creates_one_credit_on_retry(): void
    {
        $cashier = $this->employee();
        $product = $this->product(['price' => 1000]);
        $payload = [
            'idempotency_key' => 'mixed-charge',
            'payment_method' => 'mixed',
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
            'payment_breakdown' => ['cash' => '400.00', 'card' => '300.00', 'transfer' => '200.00', 'credit' => '150.00'],
            'customer_name' => 'Cliente nuevo',
            'customer_phone' => '5551234567',
        ];

        $first = $this->actingAs($cashier)->postJson(route('pos.sales.store'), $payload)->assertOk();
        $this->postJson(route('pos.sales.store'), $payload)->assertOk()->assertJsonPath('sale.id', $first->json('sale.id'));

        $sale = Sale::findOrFail($first->json('sale.id'));
        $this->assertSame('900.00', $sale->amount_paid);
        $this->assertSame('50.00', $sale->change_amount);
        $this->assertEquals(['cash' => 35000, 'card' => 30000, 'transfer' => 20000, 'credit' => 15000, 'christmas_cash' => 0], $sale->payment_breakdown);
        $this->assertDatabaseHas('cash_movements', ['sale_id' => $sale->id, 'category' => 'sale', 'amount' => 350]);
        $this->assertDatabaseCount('cash_movements', 1);
        $this->assertDatabaseHas('customer_credits', [
            'sale_id' => $sale->id, 'customer_name' => 'Cliente nuevo', 'customer_phone' => '5551234567', 'balance_cents' => 15000,
        ]);
        $this->assertDatabaseCount('customer_credits', 1);
        $this->assertDatabaseCount('customer_payments', 0);
    }

    public function test_invalid_mixed_payment_or_missing_customer_does_not_leave_sales_or_inventory_effects(): void
    {
        $product = $this->product(['stock' => 10]);
        $payload = [
            'idempotency_key' => 'mixed-invalid',
            'payment_method' => 'mixed',
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
        ];
        $this->actingAs($this->employee());

        foreach ([
            [['cash' => '30'], 'payment_breakdown'],
            [['card' => '101', 'cash' => '30'], 'payment_breakdown'],
            [['cash' => '100.001'], 'payment_breakdown.cash'],
            [['card' => '60', 'credit' => '40'], 'customer_credit_id'],
        ] as [$breakdown, $error]) {
            $this->postJson(route('pos.sales.store'), [...$payload, 'payment_breakdown' => $breakdown])
                ->assertUnprocessable()->assertJsonValidationErrors($error);
        }

        $this->assertDatabaseCount('sales', 0);
        $this->assertDatabaseCount('cash_movements', 0);
        $this->assertDatabaseCount('stock_movements', 0);
        $this->assertDatabaseCount('customer_credits', 0);
    }

    public function test_a_different_cashier_can_charge_a_pending_sale_and_prorates_christmas_cash(): void
    {
        $owner = $this->employee();
        $cashier = $this->employee(['pos.sales.day.any']);
        $christmas = Category::factory()->create(['name' => 'Navidad']);
        $products = [
            $this->product(['price' => 10, 'category_id' => $christmas->id]),
            $this->product(['price' => 20]),
        ];
        $id = $this->actingAs($owner)->postJson(route('pos.sales.store'), [
            'idempotency_key' => 'mixed-pending',
            'status' => 'pending',
            'items' => array_map(fn (Product $product): array => ['product_id' => $product->id, 'quantity' => 1], $products),
        ])->assertOk()->json('sale.id');

        $this->actingAs($cashier)->postJson(route('pos.sales.charge', $id), [
            'payment_method' => 'mixed',
            'payment_breakdown' => ['cash' => '10.00', 'transfer' => '20.00'],
        ])->assertOk();
        $this->postJson(route('pos.sales.charge', $id), [
            'payment_method' => 'mixed',
            'payment_breakdown' => ['cash' => '10.00', 'transfer' => '20.00'],
        ])->assertUnprocessable();

        $sale = Sale::findOrFail($id);
        $this->assertEquals($owner->id, $sale->user_id);
        $this->assertEquals($cashier->id, $sale->charged_by);
        $this->assertSame(333, $sale->payment_breakdown['christmas_cash']);
        $this->assertDatabaseHas('cash_movements', ['sale_id' => $id, 'user_id' => $cashier->id, 'amount' => 6.67]);
        $this->assertDatabaseCount('cash_movements', 1);
    }

    public function test_an_employee_linked_to_a_mixed_charge_cannot_be_permanently_deleted(): void
    {
        $owner = $this->employee();
        $cashier = $this->employee();
        $sale = $this->paidSale($owner, 100, 'mixed-keep-history', 'mixed');
        $sale->update([
            'charged_by' => $cashier->id,
            'payment_breakdown' => ['cash' => 4000, 'card' => 6000, 'transfer' => 0, 'credit' => 0, 'christmas_cash' => 0],
        ]);

        $this->actingAs(User::factory()->create()->assignRole('admin'));
        foreach ([$owner, $cashier] as $employee) {
            $this->delete(route('admin.users.destroy', $employee))->assertSessionHasErrors('user');
            $this->assertDatabaseHas('users', ['id' => $employee->id]);
        }
        $this->assertDatabaseHas('sales', ['id' => $sale->id]);
    }

    public function test_a_fully_christmas_mixed_sale_never_adds_its_cash_to_the_drawer(): void
    {
        $christmas = Category::factory()->create(['name' => 'Navidad']);
        $product = $this->product(['category_id' => $christmas->id]);

        $id = $this->actingAs($this->employee())->postJson(route('pos.sales.store'), [
            'idempotency_key' => 'mixed-christmas',
            'payment_method' => 'mixed',
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
            'payment_breakdown' => ['cash' => '50.01', 'card' => '50.00'],
        ])->assertOk()->json('sale.id');

        $sale = Sale::findOrFail($id);
        $this->assertSame('0.01', $sale->change_amount);
        $this->assertSame(5000, $sale->payment_breakdown['christmas_cash']);
        $this->assertDatabaseCount('cash_movements', 0);
    }

    public function test_a_mixed_charge_respects_the_cut_day_lock(): void
    {
        $this->freezeTime();
        $product = $this->product();
        $lock = Cache::store('database')->lock('pos-day:'.today()->toDateString(), 120);
        $this->assertTrue($lock->get());

        try {
            $this->actingAs($this->employee())->postJson(route('pos.sales.store'), [
                'idempotency_key' => 'mixed-during-cut',
                'payment_method' => 'mixed',
                'items' => [['product_id' => $product->id, 'quantity' => 1]],
                'payment_breakdown' => ['cash' => '60.00', 'card' => '40.00'],
            ])->assertUnprocessable()->assertJsonValidationErrors('day');
        } finally {
            $lock->release();
        }

        $this->assertDatabaseCount('sales', 0);
        $this->assertDatabaseCount('stock_movements', 0);
    }

    public function test_admin_can_find_a_settled_account_by_phone_and_use_it_without_modifying_the_old_debt(): void
    {
        $admin = User::factory()->create()->assignRole('admin');
        $old = CustomerCredit::factory()->create([
            'customer_name' => 'Cliente existente', 'customer_phone' => '5551234567', 'status' => CustomerCredit::STATUS_SETTLED, 'balance_cents' => 0,
        ]);
        $product = $this->product();

        $this->actingAs($admin)->getJson(route('pos.sales.credit-customers', ['q' => '4567']))
            ->assertOk()
            ->assertExactJson(['customers' => [['id' => $old->id, 'name' => 'Cliente existente', 'phone' => '5551234567']]]);

        $id = $this->postJson(route('pos.sales.store'), [
            'idempotency_key' => 'mixed-existing-customer',
            'payment_method' => 'mixed',
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
            'payment_breakdown' => ['card' => '60.00', 'credit' => '40.00'],
            'customer_credit_id' => $old->id,
        ])->assertOk()->json('sale.id');

        $this->assertDatabaseHas('customer_credits', ['sale_id' => $id, 'customer_name' => $old->customer_name, 'balance_cents' => 4000]);
        $this->assertDatabaseHas('customer_credits', ['id' => $old->id, 'status' => CustomerCredit::STATUS_SETTLED, 'balance_cents' => 0]);
        $this->assertDatabaseCount('cash_movements', 0);
        $this->assertDatabaseCount('customer_payments', 0);

        $this->actingAs(User::factory()->create()->assignRole('empleado')->givePermissionTo('pos.access'))
            ->getJson(route('pos.sales.credit-customers', ['q' => '4567']))->assertForbidden();
    }
}
