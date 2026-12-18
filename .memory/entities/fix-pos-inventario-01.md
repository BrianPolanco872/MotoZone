---
entity: fix-pos-inventario-01
type: fix
---

- Objetivo: implementación del módulo Inventario en /pos/inventario.
- Archivos tocados: app/Http/Controllers/Pos/InventoryController.php, app/Http/Controllers/Admin/ProductController.php, app/Http/Requests/Admin/ProductRequest.php, routes/web.php, resources/views/layouts/admin.blade.php, resources/views/pos/inventario/index.blade.php, resources/js/pos/inventory.js, resources/js/app.js, tests/Feature/PosInventoryTest.php
- Estado: IMPLEMENTADO
- Sin migraciones ni cambios a registros existentes de products.
- Ajuste posterior: contador «Cantidad en existencia» desde Product::count(), tabla responsive table-fixed con columnas ocultas en móvil, barra de búsqueda ?q= (name/barcode/barcode2/sku) con reinicio de página en JS, orden con existencia primero (stock > 0, stock DESC, name ASC), pruebas 6/6.
- Navegacion: enlaces de escaneo/edicion agregan ?from=inventario; vistas admin de productos muestran boton Volver a Inventario/Promociones segun request('from') via partial back-to-origin; header POS sin Ver tienda y con botones Productos (indigo) e Inventario (emerald).
