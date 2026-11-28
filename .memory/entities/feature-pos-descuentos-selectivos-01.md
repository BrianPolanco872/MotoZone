---
entity: feature-pos-descuentos-selectivos-01
type: feature
---

- Objetivo: Aplicar descuentos de mayoreo selectivos (10%, 7%, 5% o porcentaje personalizado) solo a los renglones marcados del carrito del POS, registrando el porcentaje por línea y reflejándolo en el ticket térmico de 58 mm.
- Alcance: control «Mayoreo / Descuento» en el encabezado de Detalle de la venta; checkbox maestro y por fila antes de FOTO; badge por renglón con descuento; recálculo de precio unitario, importe y total; envío de `discount_percent` en el payload; validación y recálculo en backend; columna nueva en `sale_items`; reflejo en ticket HTML y texto; pruebas JS/PHP y regeneración del bundle.
- Fuera de alcance (confirmado por el usuario): mayoreo actual, inventario, cortes, devoluciones y catálogo quedan intactos. No se retira el checkbox de Mayoreo existente. Sin cambios a IVA ni a reglas generales de venta.
- Criterios de aceptación: el control aparece a la izquierda de Entrada/Salida/renglones y solo funciona con `pos.discount`; sin renglones marcados muestra «Selecciona al menos un producto del ticket para aplicar el descuento» y el desplegable vuelve a «Seleccionar opción...»; solo los renglones marcados cambian de precio e importe; el total se recalcula; cada línea con descuento muestra `-X% Mayoreo`; el porcentaje se persiste y aparece en el ticket de 58 mm; Mayoreo, precio manual y descuento son acumulables y el % se calcula sobre el precio activo del renglón; opción 0 quita el descuento y Cancelar/Esc descarta el porcentaje personalizado; ventas pendientes conservan el porcentaje al cobrar.
- Solicitada por: usuario.
- Decisiones confirmadas: acumulables (enmienda 2026-11-28; base = manual → mayoreo → catálogo, sin desactivar Mayoreo ni borrar manual_price); permiso `pos.discount`; persistencia en columna `discount_percent` con redondeo por renglón a 2 decimales.
- Estado: IMPLEMENTADO
- Implementada en: fix-pos-descuentos-selectivos-01
- Enmienda UX implementada: el renglón elegible alterna su casilla de descuento al activarse; el resaltado refleja las casillas marcadas.
