---
entity: fix-cobros-efectivo-default-01
type: fix
---

- Objetivo: Dejar Efectivo preseleccionado en ventas y abonos nuevos, sin cambiar permisos de empleados ni administradores.
- Archivos tocados: `resources/js/pos/pos.js`, `resources/views/pos/abonos/index.blade.php`, `tests/pos.test.js`.
- Estado: IMPLEMENTADO
- Verificación: Sintaxis JavaScript y Blade, Pint y `git diff --check`. Testing y build no ejecutados.
