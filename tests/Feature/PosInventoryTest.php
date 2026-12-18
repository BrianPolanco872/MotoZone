<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Product;
use App\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PosInventoryTest extends TestCase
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

        if ($permissions !== []) {
            $user->givePermissionTo($permissions);
        }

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
            'stock' => 0,
            'min_stock' => 0,
            'track_inventory' => true,
            'sale_mode' => Product::MODE_UNIT,
            'is_active' => true,
        ], $overrides));
    }

    public function test_pos_user_without_admin_permissions_can_use_inventory_and_admin_product_forms(): void
    {
        $user = $this->employee(['pos.access']);
        $product = $this->product();

        $this->actingAs($user)->get(route('pos.index'))
            ->assertOk()
            ->assertSee(route('pos.inventario.index'), false)
            ->assertSee('Inventario')
            ->assertSee('bg-indigo-600', false)
            ->assertSee('bg-emerald-600', false)
            ->assertDontSee('Ver tienda');

        $this->actingAs($user)->get(route('pos.inventario.index'))
            ->assertOk()
            ->assertSee('Cantidad en existencia: '.number_format(Product::count()), false)
            ->assertSee('Agregar')
            ->assertSee('Productos bajos en Inventario')
            ->assertSee('Código del Producto')
            ->assertSee(route('pos.inventario.low'), false)
            ->assertSee('max-h-[calc(100dvh-260px)]', false)
            ->assertSee('inventory-low-query', false)
            ->assertSee('Buscar')
            ->assertSee('Limpiar');

        $this->actingAs($user)->getJson(route('pos.inventario.low'))
            ->assertOk()
            ->assertJsonPath('page', 1);

        $this->actingAs($user)->get(route('admin.products.create', ['barcode' => '7509999999999']))
            ->assertOk()
            ->assertSee('value="7509999999999"', false);

        $this->actingAs($user)->get(route('admin.products.edit', $product))
            ->assertOk();

        $this->actingAs($user)->post(route('admin.products.store'), [
            'name' => 'Producto desde POS',
            'barcode' => '7509999999999',
            'price' => '120',
            'tax_rate' => '16',
            'sale_mode' => Product::MODE_UNIT,
            'stock' => '3',
            'min_stock' => '2',
            'track_inventory' => '1',
            'is_active' => '1',
        ])->assertRedirect(route('admin.products.index'));

        $created = Product::query()->where('barcode', '7509999999999')->firstOrFail();

        $this->actingAs($user)->put(route('admin.products.update', $created), [
            'name' => 'Producto actualizado desde POS',
            'barcode' => '7509999999999',
            'price' => '125',
            'tax_rate' => '16',
            'sale_mode' => Product::MODE_UNIT,
            'stock' => '3',
            'original_stock' => '3',
            'min_stock' => '2',
            'track_inventory' => '1',
            'is_active' => '1',
        ])->assertRedirect(route('admin.products.index'));

        $this->assertSame('Producto actualizado desde POS', $created->fresh()->name);
    }

    public function test_user_without_pos_access_cannot_open_inventory(): void
    {
        $user = $this->employee();

        $this->actingAs($user)->get(route('pos.inventario.index'))->assertForbidden();
        $this->actingAs($user)->getJson(route('pos.inventario.low'))->assertForbidden();
        $this->actingAs($user)->post(route('pos.inventario.scan'), ['barcode' => '7501111111111'])->assertForbidden();
    }

    public function test_scan_redirects_to_edit_when_product_exists_and_to_create_with_barcode_when_not(): void
    {
        $user = $this->employee(['pos.access']);
        $byBarcode = $this->product();
        $bySecondBarcode = $this->product([
            'name' => 'Filtro',
            'sku' => 'FIL-1',
            'barcode' => '7502222222222',
            'barcode2' => '7503333333333',
        ]);
        $bySku = $this->product([
            'name' => 'Bujía',
            'sku' => 'BUJ-1',
            'barcode' => null,
            'barcode2' => null,
        ]);

        $this->actingAs($user)
            ->post(route('pos.inventario.scan'), ['barcode' => '  7501111111111  '])
            ->assertRedirect(route('admin.products.edit', ['product' => $byBarcode->id, 'from' => 'inventario']));

        $this->actingAs($user)
            ->post(route('pos.inventario.scan'), ['barcode' => '7503333333333'])
            ->assertRedirect(route('admin.products.edit', ['product' => $bySecondBarcode->id, 'from' => 'inventario']));

        $this->actingAs($user)
            ->post(route('pos.inventario.scan'), ['barcode' => 'BUJ-1'])
            ->assertRedirect(route('admin.products.edit', ['product' => $bySku->id, 'from' => 'inventario']));

        $this->actingAs($user)
            ->post(route('pos.inventario.scan'), ['barcode' => '  NUEVO-123  '])
            ->assertRedirect(route('admin.products.create', ['barcode' => 'NUEVO-123', 'from' => 'inventario']));

        $this->actingAs($user)
            ->from(route('pos.inventario.index'))
            ->post(route('pos.inventario.scan'), ['barcode' => '   '])
            ->assertSessionHasErrors('barcode')
            ->assertRedirect(route('pos.inventario.index'));
    }

    public function test_low_inventory_endpoint_filters_orders_and_maps_columns(): void
    {
        $user = $this->employee(['pos.access']);
        $category = Category::factory()->create(['name' => 'Lubricantes']);

        $withCategory = $this->product([
            'name' => 'Aceite con categoría',
            'sku' => 'ACE-CAT',
            'barcode' => null,
            'category_id' => $category->id,
            'stock' => 0,
            'min_stock' => 0,
        ]);
        $atMinimum = $this->product([
            'name' => 'Filtro bajo mínimo',
            'sku' => 'FIL-MIN',
            'barcode' => '7504444444444',
            'category_id' => null,
            'stock' => 2,
            'min_stock' => 3,
        ]);
        $withStock = $this->product([
            'name' => 'Con existencia',
            'sku' => 'CON-EXIST',
            'barcode' => '7509999999999',
            'category_id' => null,
            'stock' => 4,
            'min_stock' => 5,
        ]);
        $this->product(['name' => 'Sin mínimo existente', 'sku' => 'NORMAL-1', 'barcode' => '7505555555555', 'stock' => 6, 'min_stock' => 0]);
        $this->product(['name' => 'Sobre mínimo', 'sku' => 'NORMAL-2', 'barcode' => '7506666666666', 'stock' => 5, 'min_stock' => 4]);
        $this->product(['name' => 'Kit', 'sku' => 'KIT-1', 'barcode' => '7507777777777', 'stock' => 0, 'min_stock' => 0, 'sale_mode' => Product::MODE_KIT]);
        $this->product(['name' => 'Sin inventario', 'sku' => 'UNTRACKED-1', 'barcode' => '7508888888888', 'stock' => 0, 'min_stock' => 0, 'track_inventory' => false]);

        $response = $this->actingAs($user)->getJson(route('pos.inventario.low'))
            ->assertOk()
            ->assertJsonPath('page', 1)
            ->assertJsonPath('has_more', false)
            ->assertJsonCount(3, 'data');

        $first = $response->json('data.0');
        $second = $response->json('data.1');
        $third = $response->json('data.2');

        $this->assertSame($withStock->id, $first['id']);
        $this->assertEquals(4.0, $first['stock']);
        $this->assertEquals(5.0, $first['min_stock']);

        $this->assertSame($atMinimum->id, $second['id']);
        $this->assertSame('7504444444444', $second['code']);
        $this->assertSame('Sin Departamento', $second['category_name']);
        $this->assertEquals(2.0, $second['stock']);
        $this->assertEquals(3.0, $second['min_stock']);

        $this->assertSame($withCategory->id, $third['id']);
        $this->assertSame('ACE-CAT', $third['code']);
        $this->assertSame('Aceite con categoría', $third['name']);
        $this->assertEquals(100.0, $third['price']);
        $this->assertSame('Lubricantes', $third['category_name']);
        $this->assertEquals(0.0, $third['stock']);
        $this->assertEquals(5.0, $third['min_stock']);
        $this->assertSame(route('admin.products.edit', ['product' => $withCategory->id, 'from' => 'inventario']), $third['edit_url']);
    }

    public function test_low_inventory_search_filters_by_name_sku_barcode_and_barcode2(): void
    {
        $user = $this->employee(['pos.access']);

        $byName = $this->product([
            'name' => 'Filtro especial de búsqueda',
            'sku' => 'SKU-NAME',
            'barcode' => '7501000000001',
            'stock' => 0,
            'min_stock' => 0,
        ]);
        $bySku = $this->product([
            'name' => 'Bujía',
            'sku' => 'SKU-BUSCAR',
            'barcode' => '7501000000002',
            'stock' => 0,
            'min_stock' => 0,
        ]);
        $byBarcode = $this->product([
            'name' => 'Cadena',
            'sku' => 'SKU-CODE',
            'barcode' => 'CODIGO-BUSCAR',
            'stock' => 0,
            'min_stock' => 0,
        ]);
        $byBarcode2 = $this->product([
            'name' => 'Pastilla',
            'sku' => 'SKU-SECOND',
            'barcode' => '7501000000004',
            'barcode2' => 'SEGUNDO-CODIGO',
            'stock' => 0,
            'min_stock' => 0,
        ]);
        $this->product([
            'name' => 'Llanta',
            'sku' => 'SKU-OTHER',
            'barcode' => '7501000000005',
            'stock' => 0,
            'min_stock' => 0,
        ]);

        $assertSearch = function (string $term, int $expectedId) use ($user): void {
            $response = $this->actingAs($user)
                ->getJson(route('pos.inventario.low', ['q' => $term]))
                ->assertOk()
                ->assertJsonPath('page', 1)
                ->assertJsonCount(1, 'data');

            $this->assertSame($expectedId, $response->json('data.0.id'));
        };

        $assertSearch('búsqueda', $byName->id);
        $assertSearch('  SKU-BUSCAR  ', $bySku->id);
        $assertSearch('CODIGO-BUSCAR', $byBarcode->id);
        $assertSearch('SEGUNDO-CODIGO', $byBarcode2->id);

        $this->actingAs($user)
            ->getJson(route('pos.inventario.low', ['q' => 'no-coincide-con-nada']))
            ->assertOk()
            ->assertJsonPath('has_more', false)
            ->assertJsonCount(0, 'data');
    }

    public function test_origin_back_button_is_shown_on_admin_product_views(): void
    {
        $user = $this->employee(['pos.access']);
        $product = $this->product();

        $this->actingAs($user)->get(route('admin.products.create', ['from' => 'inventario']))
            ->assertOk()
            ->assertSee('Volver a Inventario')
            ->assertSee(route('pos.inventario.index'), false);

        $this->actingAs($user)->get(route('admin.products.edit', ['product' => $product, 'from' => 'inventario']))
            ->assertOk()
            ->assertSee('Volver a Inventario');

        $this->actingAs($user)->get(route('admin.products.index', ['search' => $product->barcode, 'from' => 'inventario']))
            ->assertOk()
            ->assertSee('Volver a Inventario');

        $this->actingAs($user)->get(route('admin.products.create', ['from' => 'promociones']))
            ->assertOk()
            ->assertSee('Volver a Promociones')
            ->assertSee(route('pos.promotions.index'), false);

        $this->actingAs($user)->get(route('admin.products.create', ['from' => 'pos']))
            ->assertOk()
            ->assertSee('Volver al punto de venta');

        $this->actingAs($user)->get(route('admin.products.create'))
            ->assertOk()
            ->assertDontSee('Volver a Inventario')
            ->assertDontSee('Volver a Promociones');

        $this->actingAs($user)
            ->from(route('admin.products.create', ['from' => 'inventario']))
            ->followingRedirects()
            ->post(route('admin.products.store'), [])
            ->assertOk()
            ->assertSee('Revisa los siguientes campos')
            ->assertSee('Volver a Inventario');
    }

    public function test_low_inventory_endpoint_paginates_sixty_rows_per_batch(): void
    {
        $user = $this->employee(['pos.access']);

        foreach (range(1, 61) as $i) {
            $this->product([
                'name' => sprintf('Producto bajo %03d', $i),
                'sku' => sprintf('LOW-%03d', $i),
                'barcode' => null,
                'stock' => 0,
                'min_stock' => 0,
            ]);
        }

        $firstPage = $this->actingAs($user)->getJson(route('pos.inventario.low', ['page' => 1]))
            ->assertOk()
            ->assertJsonPath('page', 1)
            ->assertJsonPath('has_more', true)
            ->assertJsonCount(60, 'data');

        $this->assertSame('Producto bajo 001', $firstPage->json('data.0.name'));

        $secondPage = $this->actingAs($user)->getJson(route('pos.inventario.low', ['page' => 2]))
            ->assertOk()
            ->assertJsonPath('page', 2)
            ->assertJsonPath('has_more', false)
            ->assertJsonCount(1, 'data');

        $this->assertSame('Producto bajo 061', $secondPage->json('data.0.name'));
    }
}
