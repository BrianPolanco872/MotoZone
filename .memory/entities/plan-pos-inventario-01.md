---
entity: plan-pos-inventario-01
type: plan
---

- Objetivo: módulo Inventario en /pos/inventario con pestañas Agregar (escaneo) y Productos bajos en Inventario (scroll continuo), botón en header POS y acceso libre para usuarios con pos.access.
- Tipo: feature
- Estado: IMPLEMENTADO
- Cambios aplicados: InventoryController (index/scan/low), rutas pos.inventario.*, vista pos.inventario.index, JS pos/inventory.js, botón Inventario y tema en admin.blade.php, precarga de barcode en Admin\ProductController::create(Request), middleware de crear/editar productos con pos.access|admin.products.manage y ProductRequest::authorize con pos.access, pruebas PosInventoryTest.
- Verificación: PosInventoryTest 5/5 (61 aserciones), Node 73/73, Pint OK, npm run build OK, view:clear OK.
