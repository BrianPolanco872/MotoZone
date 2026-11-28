---
entity: fix-pos-descuentos-selectivos-01
type: fix
---

- Objetivo: Descuentos de mayoreo selectivos aplicados en el POS por renglón, persistidos y reflejados en el ticket térmico de 58 mm.
- Archivos tocados: resources/views/pos/index.blade.php, resources/js/pos/pos.js, app/Http/Requests/Pos/StoreSaleRequest.php, app/Services/PricingService.php, app/Services/SaleService.php, database/migrations/2026_11_28_120000_add_discount_percent_to_sale_items.php, app/Models/SaleItem.php, app/Http/Controllers/PosController.php, app/Http/Controllers/Pos/SaleController.php, resources/views/pos/tickets/receipt.blade.php, resources/js/ticket-text.js, tests/pos.test.js, tests/ticket-text.test.js, tests/Feature/PosSalesTest.php, tests/Feature/PosAccessTest.php, tests/Feature/TicketSettingsTest.php, public/build/*.
- Enmienda 2026-11-28: descuento acumulable con Mayoreo y precio manual sobre la base activa autorizada; botón Cancelar/✕ y Esc para el porcentaje personalizado; opción `Sin descuento / Quitar %` (0 normalizado a null en backend).
- Estado: IMPLEMENTADO
- Enmienda UX: sincronización de selección de fila, casillas y resaltado en `resources/js/pos/pos.js`; cobertura en `tests/pos.test.js` y assets regenerados en `public/build/`.
