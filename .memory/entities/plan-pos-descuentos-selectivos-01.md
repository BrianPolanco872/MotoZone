---
entity: plan-pos-descuentos-selectivos-01
type: plan
---

- Tipo: feature.
- Objetivo: Aplicar descuentos de mayoreo selectivos (10%, 7%, 5% o porcentaje personalizado) solo a los renglones marcados del carrito del POS, registrando el porcentaje por línea y reflejándolo en el ticket térmico de 58 mm.
- Objetivo (entrada del usuario, textual): implementar la funcionalidad de Descuentos de Mayoreo Selectivos en la vista del Punto de Venta (POS) dentro del panel DETALLE DE LA VENTA.
- Alcance: encabezado con etiqueta «Mayoreo / Descuento» y desplegable; checkbox maestro y por fila antes de FOTO; badge `-X% Mayoreo`; aplicar solo a renglones marcados; recálculo de unitario/importe/total; `discount_percent` en payload y BD; ticket HTML y texto de 58 mm; pruebas y bundle.
- Fuera de alcance: mayoreo actual, inventario, cortes, devoluciones, catálogo, IVA y reglas generales de venta. No se retira el checkbox de Mayoreo existente.
- Criterios de aceptación:
  1. Control visible a la izquierda de Entrada/Salida y del badge de renglones; opciones `Mecánico 10%` (10), `Cliente frecuente 7%` (7), `Cliente 5%` (5), `Escribir porcentaje personalizado...` con input numérico, sufijo `%`, botones `Aplicar` y `Cancelar`/`✕` (Esc cancela sin tocar el carrito) y `Sin descuento / Quitar %` (0) para revertir. Sin `pos.discount` queda oculto, y en pending/blocked queda deshabilitado.
  2. Checkbox maestro en `<th>` y uno por fila antes de FOTO; marcar/desmarcar todos funciona sobre el carrito; no interfiere con editar cantidad, precio, foto ni con la selección de renglón de F11. `colSpan` del estado vacío pasa de 10/11 a 11/12.
  3. Sin renglones marcados: aviso discreto con el texto exacto «Selecciona al menos un producto del ticket para aplicar el descuento» y el desplegable vuelve a «Seleccionar opción...»; el carrito no cambia.
  4. Con renglones marcados: solo esos cambian; base = precio activo del renglón (manual si existe, si no mayoreo si está activo, si no catálogo); `unit_price = round(base * (1 - pct/100), 2)`; con pct 0 se restaura la base. `importe = unit_price * cantidad` usando `lineTotal` existente; TOTAL A COBRAR se actualiza; los renglones no marcados conservan precio e importe.
  5. Acumulables (enmienda aprobada 2026-11-28): Mayoreo, precio manual y descuento % son independientes; aplicar/quitar `%` no desactiva Mayoreo ni borra `manual_price`; activar Mayoreo o editar precio manual conserva `discount_percent` y recalcula sobre la nueva base. Artículos libres (`is_custom`) y pendientes bloqueadas no aceptan `%`; la casilla se deshabilita ahí.
  6. Badge por renglón (`-X% Mayoreo`) y precio original visible como referencia en la tabla, respetando `pos-night:`/modo día-noche existente.
  7. `buildPayload` envía `discount_percent` por ítem; `StoreSaleRequest` normaliza 0 a null y valida (0 < pct <= 100); backend exige `pos.discount` y recalcula desde la base activa autorizada (precio manual con `pos.price.edit`, si no mayoreo de catálogo con `pos.wholesale`, si no catálogo), no desde un `unit_price` final manipulado; `SaleService`/`PricingService` guardan el porcentaje en `sale_items.discount_percent`.
  8. Ventas mixtas (con y sin descuento) y pendientes: `PosController::show` y `mapSaleItems` conservan `discount_percent` al reabrir y cobrar; descuento/inventario/cortes no se alteran.
  9. Ticket de 58 mm: `-X% Mayoreo` en `receipt.blade.php` (HTML) y en el payload de `SaleController::ticket` consumido por `ticket-text.js`; precio unitario mostrado es el descontado.
  10. Sin regresiones de búsqueda, granel, kits, devoluciones, cortes ni atajo F11; cobertura nueva en `tests/pos.test.js` y `tests/Feature/PosSalesTest.php`; bundle regenerado con `./build.sh`.
- Pasos de implementación:
  1. Blade: insertar el control en el `flex` del encabezado de Detalle de la venta y la columna de checkbox en `<thead>`/filas; ajustar `emptyCell.colSpan`; usar `mz-select` y clases `pos-night:` ya presentes.
  2. JS: añadir `discount_percent` al estado de cada ítem; funciones mínimas `applySelectiveDiscount(pct)`, `clearRowDiscount(index)` y `syncDiscountControl()`; badge y precio original en `renderCart`; recálculo vía `renderTotals()`; limpieza al quitar renglón, nueva venta y carga de pendiente.
  3. JS: eventos de `change` del desplegable, `keydown` Enter/botón del input personalizado, checkbox por fila y maestro; validación de selección vacía con el mensaje exacto y `select.value = ''`.
  4. JS/backend de datos: `buildPayload`, `mapSaleItems` y `PosController::show` para transportar el porcentaje; `StoreSaleRequest`, `SaleService` y `PricingService` para validarlo, recalcularlo y persistirlo.
  5. Migración nueva con `discount_percent` nullable en `sale_items` + `SaleItem` fillable/cast; sin backfill (filas antiguas quedan en NULL).
  6. Ticket: `receipt.blade.php`, `SaleController::ticket`/`ticketData` y `ticket-text.js`.
  7. Pruebas JS y PHP (flujo con selección, sin selección, mixto, pendiente, permiso y ticket); ejecutar las suites angostas, Pint y `./build.sh`.
- Archivos a tocar (con razón):
  - `resources/views/pos/index.blade.php`: control Nuevo en el encabezado, `<th>` maestro y `colSpan`.
  - `resources/js/pos/pos.js`: estado, render, eventos, validación, payload y rehidratación.
  - `app/Http/Requests/Pos/StoreSaleRequest.php`: normalizar/validar `discount_percent` y permiso.
  - `app/Services/PricingService.php` y `app/Services/SaleService.php`: descuento sobre catálogo, excluyencia con mayoreo/manual y persistencia.
  - `database/migrations/*_add_discount_percent_to_sale_items.php`: columna nueva.
  - `app/Models/SaleItem.php`: fillable y cast decimal.
  - `app/Http/Controllers/PosController.php`: exponer `discount_percent` en pendientes.
  - `app/Http/Controllers/Pos/SaleController.php`: exporar porcentaje en payload del ticket HTML/texto y `ticketData`.
  - `resources/views/pos/tickets/receipt.blade.php` y `resources/js/ticket-text.js`: badge en ticket 58 mm.
  - `tests/pos.test.js` y `tests/Feature/PosSalesTest.php`: cobertura nueva.
  - `public/build/*` (vía `./build.sh`): bundle del JS.
- Plan de rollback: revertir las fuentes listadas y sus pruebas, ejecutar `migrate:rollback` solo para la migración nueva y regenerar/ restaurar el bundle anterior. Sin datos históricos alterados (las filas antiguas quedan NULL).
- Riesgos y dependencias externas: la base activa debe resolverse server-side con permisos para no aceptar un `unit_price` final manipulado por el cliente; redondeo por renglón puede diferir de un redondeo global en centavos; `public/build` está ignorado por git en este repo, así que el bundle nuevo debe agregarse con `-f` o subirse al servidor; `pos.discount` existe en el catálogo pero puede no estar asignado a todos los empleados; ventas pendientes creadas antes del cambio no tendrán porcentaje.
- Alternativas consideradas: guardar solo `unit_price` ya descontado (más simple, pero no permite consultar `%` ni imprimirlo); descuento global de ticket (contradice la selección por renglón); reutilizar el flag `wholesale` con tarifa fija (no cubre 7%, 5% ni personalizado). Todas descartadas.
- Se apoya en: `plan-pos-mayoreo-por-renglon-01` (selección de renglón y `wholesale` por ítem ya implementados).
- Estado: IMPLEMENTADO.
- Cambios aplicados: control «Mayoreo / Descuento» (10/7/5/personalizado) con `pos.discount`, checkbox maestro y por renglón, badge con precio original, recálculo de importe/total, excluyencia con Mayoreo y precio manual, `discount_percent` en payload y validación/recálculo server-side desde catálogo, columna nueva en `sale_items`, conservación en pendientes y visualización en ticket HTML/texto de 58 mm; fixtures y pruebas actualizadas; migración ejecutada; Pint aplicado; bundle regenerado con `./build.sh`.
- Desviaciones del plan original: ninguna en alcance; se actualizaron además dos pruebas existentes (`PosAccessTest`, `TicketSettingsTest`) por el nuevo `<th>` y el campo extra del payload del ticket. La suite PHP completa muestra fallos preexistentes ajenos al cambio (HomeTest, PosBitacoraTest, AdminProductTest, PosProductCostTest).
- Enmienda aprobada por el usuario (2026-11-28): reemplaza la regla excluyente por acumulable. El % se aplica sobre el precio activo del renglón (manual → mayoreo → catálogo) sin desactivar `wholesale` ni limpiar `manual_price`; se agrega botón `Cancelar`/`✕` (también Esc) para el porcentaje personalizado y la opción `Sin descuento / Quitar %` (valor 0) que restaura la base. `StoreSaleRequest` normaliza 0 a null; `PricingService`/`SaleService` resuelven la base autorizada antes de aplicar el descuento. Mismo plan de rollback.
- Enmienda aplicada y verificada: `basePrice` deriva el precio sin descuento desde `unit_price` (incluye pendientes) o usa manual/mayoreo/catálogo; Mayoreo y edición de precio manual recalculan conservando el `%`; el badge muestra la base correcta. `SaleService` resuelve precio con permisos y aplica el `%` encima. JS 88/88, PHP enfocado 104/104 (PosSales, PosAccess, TicketSettings), Pint limpio, `./build.sh` `BUILD_EXIT=0` con versión `1.0.1` y tag `v1.0.1`. Sin commit/push/tag.
- Enmienda UX aprobada y aplicada: clic o teclado en un renglón elegible alterna su selección de descuento; casillas y resaltado se sincronizan, incluido el selector maestro. Se preservan los controles internos y el renglón objetivo de F11. Sin cambios de backend ni desviaciones. Cobertura ajustada en `tests/pos.test.js`; sintaxis y `./build.sh` verificados con `v1.0.1` en HEAD. Rollback de esta enmienda: revertir el ajuste JS y su prueba y regenerar los assets.
