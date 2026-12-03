---
entity: feature-pos-pagos-mixtos-01
type: feature
---

- Objetivo: Cobrar ventas mixtas en efectivo, crédito, tarjeta y transferencia, registrar el adeudo y conciliar la caja sin cambiar el diseño actual ni reinterpretar ventas anteriores.
- Alcance: POS de ventas nuevas y pendientes; alta rápida o selección de cliente de Abonos; devoluciones/cancelaciones de nuevos mixtos desglosados; Corte del día global y por empleado; migraciones aditivas, pruebas y compilación solicitadas.
- Fuera de alcance: Rediseñar el modal, Corte, tickets o permisos; cobrar tarjetas o transferencias mediante pasarelas nuevas; crear un padrón general de clientes; rellenar desgloses históricos o recalcular versiones cerradas.
- Criterios de aceptación: Cuatro campos opcionales que empiezan en $0.00; confirmar cuando el total aplicado cuadre y el cliente sea válido si hay crédito; cambio solo en efectivo. Una venta genera como máximo un adeudo vinculado al folio, sin abono inicial. El Corte separa efectivo neto, tarjeta, transferencia y crédito. Solo el efectivo físico ordinario entra a gaveta; la parte de Navidad queda segregada. Una devolución reduce primero el saldo de crédito pendiente; la única salida de caja por devolución es el efectivo realmente entregado desde esa gaveta. Los registros anteriores conservan su comportamiento histórico y no se inventan importes.
- Solicitada y aprobada por: usuario. Aprobó también la alta rápida, la regla de devolución, el prorrateo de Navidad y pidió implementación, compilación y pruebas.
- Estado: IMPLEMENTADO.
- Implementada en: fix-pos-pagos-mixtos-01.
