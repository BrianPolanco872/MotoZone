---
entity: fix-abonos-iniciales-seeder-01
type: fix
---

- Objetivo: cargar 52 cuentas históricas de cartera (ABONOS 17DIC.xls) sin importador CSV ni tocar vistas/rutas/controladores.
- Cambio: database/seeders/AbonosInicialesSeeder.php usa CustomerCredit::firstOrCreate con idempotency_key `abonos-import:folio:{folio}`; sale_id null; created_by primer admin; total_cents = balance_cents = saldo; status settled si saldo 0; Folio 90 omitido; Folio 52 en 0 settled con nota del saldo negativo original.
- Sin CustomerPayment, sin sales ni cash_movements; no afecta corte.
- Ejecutado en local: 52 creados, reejecución 0 creados / 52 omitidos; verificado 0 pagos, 0 ventas, created_by=1.
- Hostinger: php artisan db:seed --class=AbonosInicialesSeeder --force
- Fecha: 2026-12-17.
