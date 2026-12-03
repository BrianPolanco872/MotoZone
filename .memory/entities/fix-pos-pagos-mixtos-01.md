---
entity: fix-pos-pagos-mixtos-01
type: fix
---

- Objetivo: Implementar cobros mixtos, adeudos por folio, devoluciones por método y conciliación de caja por corte sin reescribir ventas ni versiones históricas.
- Archivos tocados: Migración `2026_12_02_192201_add_mixed_payment_breakdowns.php`; modelos Sale, SaleReturn y CustomerCredit; Form Requests de ventas; servicios SaleService, CustomerCreditService, ReturnService y DailyCutService; controladores SaleController, SaleReturnController, CustomerCreditController y Admin/UserController; `routes/web.php`; vistas POS de cobro, devoluciones, Cartera, cortes y ticket; `resources/js/pos/pos.js` y `resources/js/ticket-text.js`; regresiones PHP/JS y assets regenerados de `public/build`.
- Estado: IMPLEMENTADO.
- Verificación: Migración aditiva aplicada en MySQL local, lote 8. `./build.sh` completado con manifest y assets verificados. Pint y `git diff --check` correctos. Pruebas PHP dirigidas: 173/173 (1,355 aserciones); después, la suite de cobro pasó 14/14 con dos regresiones adicionales (Navidad al 100% y bloqueo del Corte). Suite PHP general: 755/777, con 17 fallos y 5 errores en otras áreas. Suite JS: 92/94; los dos fallos de impresión automática se reprodujeron también sobre HEAD.
- Desviación necesaria comunicada: Se bloqueó en Admin la baja definitiva del propietario o cajero de un mixto guardado, para evitar pérdida de historial o errores de la nueva clave foránea. El POS expone la ruta del buscador en su configuración Blade compartida, sin cambiar `PosController`.
- Comparación con la base: Ejecutar los nueve archivos de pruebas PHP con fallos en una copia de HEAD con SQLite aislado reprodujo exactamente los mismos 17 fallos y 5 errores. No se atribuyen al pago mixto.
- Verificación en Chrome sin interfaz: Con assets compilados y SQLite temporal, el modal funcionó a 1440×900 y 390×520. Se verificaron alta rápida, selección de una cuenta existente, bloqueo sin cliente, cambio de $5.00, confirmación tras desplazar el modal en móvil y Corte con $80.00 de efectivo, $40.00 de tarjeta, $20.00 de transferencia y $60.00 de crédito en ambos tamaños. Sin errores de JavaScript. Esta comprobación no incluyó dispositivos físicos ni impresión.
