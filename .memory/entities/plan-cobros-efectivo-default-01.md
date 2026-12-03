---
entity: plan-cobros-efectivo-default-01
type: plan
---

- Tipo: feature
- Aprobación: El usuario confirmó el plan en el chat y aclaró que debía aplicar a empleados y administradores. Se verificó que ambos roles usan las mismas vistas según los permisos existentes.
- Paso 1 — Caja (`resources/js/pos/pos.js`): restablecer el selector a `cash` en `resetSale()`, que limpia el carrito tras completar o iniciar otra venta. Mantener Efectivo como primera opción en la vista. Conservar la elección al reabrir el modal del mismo carrito y conservar el método guardado al cargar una venta pendiente, como ahora.
- Paso 2 — Cartera (`resources/views/pos/abonos/index.blade.php`): restablecer el selector del modal a `cash` en `openPayment(button)` al iniciar un abono. Conservar la elección al reabrir automáticamente el modal por error de validación. Para el abono inicial, mantener Efectivo por defecto y recuperar `old('method')` solo si viene del formulario de nueva cuenta, no del modal de otro abono.
- Paso 3 — Cobertura (`tests/pos.test.js`): añadir una regresión de dos ventas seguidas sin recargar la página: cobrar la primera con otro método y comprobar que la siguiente arranca con Efectivo, muestra el importe recibido y envía `cash` al confirmar sin cambiar la selección. Mantener la cobertura existente de métodos alternativos y de ventas pendientes. En Testing, si se solicita explícitamente, verificar también los abonos nuevos y la reapertura por validación en navegador.
- Fuera de alcance: cambiar métodos disponibles, validaciones de pago, cálculo del cambio, backend, base de datos, historial, tickets o cortes. No hay build en la fase de Complementación.
- Plan de rollback: retirar solo las ediciones de este plan en los tres archivos; no reescribir cobros, abonos ni movimientos ya registrados.
- Estado: IMPLEMENTADO
- Cambios aplicados: Se restablece Efectivo al limpiar el carrito y al abrir un abono nuevo. El abono inicial solo restaura el método del formulario que le corresponde. Se añadió cobertura de dos cobros seguidos con distinto método.
- Desviaciones del plan original: Ninguna.
