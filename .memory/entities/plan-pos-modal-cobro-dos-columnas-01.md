---
entity: plan-pos-modal-cobro-dos-columnas-01
type: plan
---

- Objetivo: rediseñar #payment-dialog manteniendo IDs, data-*, pagos mixtos, búsqueda/alta de cliente en crédito y Corte del día.
- Tipo: feature
- Aprobado por: usuario (instrucciones explícitas en conversación)
- Estado: IMPLEMENTADO
- Cambios aplicados: vista de dos columnas con 5 botones data-payment-method y select oculto; Crédito mapeado a mixed con credit=total y campos de cliente; F1 cobrar e imprimir (#payment-confirm), F2 cobrar sin imprimir (#payment-pay-skip), ESC cancelar, F4 notas (#payment-notes, máx 500); listener keydown en #payment-dialog con preventDefault; resumen de productos y contador Total de Artículos; notas enviadas en buildPayload y chargePending; backend valida y guarda notes en ChargePendingSaleRequest y SaleService::chargePending.
- Desviaciones del plan original: #payment-confirm conserva el contrato existente de imprimir (F1) para no romper pruebas previas; F2 usa el nuevo id #payment-pay-skip.
