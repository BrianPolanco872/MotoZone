---
entity: fix-pos-promociones-cantidad-01
type: fix
---

- Objetivo: implementaciÃ³n de promociones por rango de cantidad en el POS.
- Archivos tocados: database/migrations/2026_12_17_000000_create_product_promotions_table.php, app/Models/ProductPromotion.php, app/Models/Product.php, app/Services/PricingService.php, app/Services/SaleService.php, app/Http/Controllers/Pos/PromotionController.php, app/Http/Controllers/PosController.php, routes/web.php, resources/views/layouts/admin.blade.php, resources/views/pos/promotions/index.blade.php, resources/js/pos/promotions.js, resources/js/pos/pos.js, resources/js/app.js, tests/Feature/PosPromotionTest.php, tests/pos.test.js
- Estado: IMPLEMENTADO
- VerificaciÃ³n: PosPromotionTest 7/7, PosSalesTest 56/56 junto con promociones, resto de pruebas POS 60/60, Node 73/73, Pint OK, npm run build OK, migraciÃ³n local aplicada.
- Ajuste posterior: barra de acciones rápidas Nuevo/Modificar/Eliminar en /pos/promociones con modal de búsqueda (autofocus, Enter y sugerencias; código exacto por barcode/barcode2/sku redirige a edición, Eliminar redirige a admin.products.index con ?search=). admin.products.index abierto a pos.access|admin.products.manage; destroy sigue en admin.products.manage. PosPromotionTest 8/8.
- Navegacion/estilo: Nuevo/Modificar/Eliminar agregan ?from=promociones; botones Modificar (azul) y Eliminar (rojo); header POS sin Ver tienda.
