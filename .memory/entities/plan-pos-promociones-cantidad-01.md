---
entity: plan-pos-promociones-cantidad-01
type: plan
---

- Objetivo: promociones de producto por rango de cantidad, ruta /pos/promociones, botón «Productos» en encabezado POS, precio automático en carrito y validación en servidor.
- Tipo: feature
- Precedencia de precio: precio manual autorizado > promoción vigente por cantidad > mayoreo > catálogo; % selectivo se aplica sobre la base activa.
- Rango: sin promociones activas traslapadas por producto; se valida al crear y al reactivar.
- Permisos: cualquier usuario autenticado con pos.access.
- Ventas pendientes conservan precios guardados.
- Estado: IMPLEMENTADO
- Cambios aplicados: migración product_promotions, modelo ProductPromotion, Product::promotions(), PricingService y SaleService con cantidad, PromotionController (index/products/store/toggle/destroy), rutas pos.promotions.*, vista pos.promotions.index, JS promotions.js, payload POS con promociones, pos.js con precio por cantidad y badge Promo, botón Productos y tema POS en admin.blade.php.
- Desviaciones del plan original: carga de promociones en SaleService con loadMissing por producto (la colección de productos es Collection base, no Eloquent Collection).
