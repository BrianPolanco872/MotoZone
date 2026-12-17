<?php

namespace Database\Seeders;

use App\Models\CustomerCredit;
use App\Models\User;
use Illuminate\Database\Seeder;

/**
 * Carga única de la cartera histórica de ABONOS 17DIC.xls (Folio 90 omitido, sin nombre y saldo 0).
 * No crea ventas, movimientos de caja ni pagos: solo cuentas en customer_credits.
 */
class AbonosInicialesSeeder extends Seeder
{
    public function run(): void
    {
        $adminId = User::query()
            ->whereHas('roles', fn ($query) => $query->where('name', 'admin'))
            ->orderBy('id')
            ->value('id');

        $rows = [
            [6, 'Pato Balam', null, 87101, 'Folio: 6 | Límite de crédito: $1,200.00 | Domicilio: tixkokob | Fecha último abono: 15 de Febrero 2023 7:41 pm'],
            [7, 'Victor Castillo', '9991727131', 100000, 'Folio: 7 | Límite de crédito: $1,203.00 | Domicilio: tixkokob | Fecha último abono: 11 de Febrero 2023 11:58 am'],
            [8, 'Calin TaXISTA', null, 25200, 'Folio: 8 | Límite de crédito: $300.00 | Domicilio: EKMUL | Fecha último abono: 01 de Abril 2023 1:00 pm'],
            [16, 'ATOCHA MEX', '9911057577', 48800, 'Folio: 16 | Fecha último abono: 01 de Junio 2023 1:18 pm'],
            [33, 'DON FREDY TIXKO', null, 26700, 'Folio: 33 | Fecha último abono: 20 de Junio 2025 12:38 pm'],
            [36, 'Oscar Eb', '9911165554', 27000, 'Folio: 36 | Límite de crédito: $500.00 | Domicilio: cacalchen | Fecha último abono: 01 de Diciembre 2023 5:00 pm'],
            [38, 'IVAN MEX', '9992342081', 12500, 'Folio: 38 | Límite de crédito: $250.00 | Domicilio: CALLE 33X26 Y 28 | Fecha último abono: 04 de Enero 2024 3:17 pm'],
            [39, 'YESICA DZUL', '9911077523', 49000, 'Folio: 39 | Límite de crédito: $1,300.00 | Domicilio: CALLE 16X 11 Y 13 | Fecha último abono: 08 de Febrero 2024 6:13 pm'],
            [42, 'Isai Couoh', '9994145984', 0, 'Folio: 42 | Límite de crédito: $1,000.00 | Domicilio: calle 11 x12 y13 | Fecha último abono: 15 de Febrero 2024 11:14 am'],
            [43, 'DAMIAN CANCHE', '9987085970', 0, 'Folio: 43 | Límite de crédito: $725.00 | Domicilio: SAN ANTONIO | Fecha último abono: 06 de Marzo 2024 7:36 pm'],
            [46, 'Keni Josue Perera Chi', '9992731243', 53000, 'Folio: 46 | Límite de crédito: $700.00 | Domicilio: calle 10 x7 y 5 | Fecha último abono: 23 de Febrero 2024 4:37 pm'],
            [47, 'ASARIEL', '9912045911', 0, 'Folio: 47 | Límite de crédito: $800.00 | Domicilio: TIXKO | Fecha último abono: 10 de Marzo 2024 10:01 am'],
            [48, 'Marcelo Caamal', '9911002039', 0, 'Folio: 48 | Límite de crédito: $1,300.00 | Domicilio: calle 26 x31 y 33 muxupip | Fecha último abono: -'],
            [49, 'GABINO CEN', '9994987656', 0, 'Folio: 49 | Límite de crédito: $1,225.00 | Domicilio: EKMUL | Fecha último abono: 04 de Marzo 2024 10:07 am'],
            [50, 'Juan Bautista', '9911045370', 74000, 'Folio: 50 | Límite de crédito: $1,000.00 | Domicilio: calle 22 numero112 entre 27y29 yaxkukul | Fecha último abono: 04 de Marzo 2024 5:54 pm'],
            [52, 'Doña Tere La Que Vende Jugos', null, 0, 'Folio: 52 | Límite de crédito: $610.00 | Saldo original en Excel: -$610.00 (a favor) | Fecha último abono: 28 de Marzo 2024 1:22 pm'],
            [54, 'Lulo Con Doña Polita', null, 52000, 'Folio: 54 | Límite de crédito: $1,020.00 | Fecha último abono: 05 de Abril 2024 5:10 pm'],
            [58, 'ANGEL COHUO REYES', '9911111215', 2500, 'Folio: 58 | Límite de crédito: $310.00 | Domicilio: TIXKOKOB | Fecha último abono: 25 de Septiembre 2024 6:02 pm'],
            [60, 'Valentin Canche', null, 0, 'Folio: 60 | Límite de crédito: $430.00 | Domicilio: tixkokb | Fecha último abono: 03 de Junio 2024 5:09 pm'],
            [61, 'Alex Gomez', '9911029137', 0, 'Folio: 61 | Límite de crédito: $800.00 | Domicilio: tixkokob | Fecha último abono: 19 de Junio 2024 9:24 am'],
            [62, 'ARMANDO CHIN PECH', '99658367', 0, 'Folio: 62 | Límite de crédito: $1,080.00 | Domicilio: TIXKOKOB | Fecha último abono: 01 de Julio 2024 5:54 pm'],
            [63, 'ALEJANDRO', null, 65400, 'Folio: 63 | Fecha último abono: 10 de Agosto 2025 11:50 am'],
            [65, 'Andres (ojo De Angel)', null, 0, 'Folio: 65 | Fecha último abono: 11 de Septiembre 2024 3:14 pm'],
            [67, 'RONALDO VICINAIZ', null, 0, 'Folio: 67 | Fecha último abono: 12 de Noviembre 2024 3:19 pm'],
            [68, 'HUEREJO', null, 30500, 'Folio: 68 | Límite de crédito: $400.00 | Domicilio: MOCHOACAN-TIXPEHUAL | Fecha último abono: -'],
            [69, 'LUIS SILVEIRA LLANTA 300-17', null, 0, 'Folio: 69 | Fecha último abono: 06 de Diciembre 2024 1:01 pm'],
            [70, 'ANGEL PAZ', null, 0, 'Folio: 70 | Fecha último abono: 07 de Diciembre 2024 2:58 pm'],
            [71, 'DANIEL CRUZ', null, 0, 'Folio: 71 | Fecha último abono: 07 de Enero 2025 3:32 pm'],
            [76, 'JAVIER ESTRELLA', null, 22500, 'Folio: 76 | Fecha último abono: 12 de Febrero 2025 1:40 pm'],
            [77, 'DON TIGRE', null, 62900, 'Folio: 77 | Límite de crédito: $2,000.00 | Fecha último abono: 06 de Marzo 2025 12:05 pm'],
            [78, 'HEYDI ESCOBEDO 2', null, 55600, 'Folio: 78 | Fecha último abono: -'],
            [79, 'JUAN PAZOS', null, 54500, 'Folio: 79 | Fecha último abono: 03 de Marzo 2025 3:08 pm'],
            [83, 'Amauri Toldo', null, 19000, 'Folio: 83 | Límite de crédito: $500.00 | Fecha último abono: 18 de Abril 2025 9:34 am'],
            [84, 'DAVID MEX', null, 55000, 'Folio: 84 | Límite de crédito: $1,000.00 | Fecha último abono: 02 de Junio 2025 8:43 pm'],
            [86, 'JESUS DZIB', null, 36500, 'Folio: 86 | Límite de crédito: $1,000.00 | Fecha último abono: 08 de Septiembre 2025 3:23 pm'],
            [87, 'Gordo Piton', '9911024528', 41500, 'Folio: 87 | Límite de crédito: $2,135.00 | Domicilio: panadero | Fecha último abono: 29 de Septiembre 2025 5:26 pm'],
            [89, 'Fabian Alberto Dzul Dorantes', null, 0, 'Folio: 89 | Límite de crédito: $380.00 | Fecha último abono: 02 de Noviembre 2025 11:19 am'],
            [93, 'MARIELA TUYUB', null, 23100, 'Folio: 93 | Fecha último abono: -'],
            [94, 'Juan Carlos Broca', null, 0, 'Folio: 94 | Fecha último abono: 06 de Diciembre 2025 3:15 pm'],
            [97, 'MIGUEL CONCHA', '9991200226', 10000, 'Folio: 97 | Fecha último abono: 20 de Enero 2026 3:01 pm'],
            [98, 'EL NEGRO ZUNIGA', '9994108045', 0, 'Folio: 98 | Límite de crédito: $770.00 | Domicilio: TALLERMECANICO | Fecha último abono: -'],
            [101, 'Oso Bondadoso', null, 0, 'Folio: 101 | Límite de crédito: $1,500.00 | Fecha último abono: -'],
            [102, 'FRANCO XOOL', '9912075705', 0, 'Folio: 102 | Domicilio: EKMUL EKMUL | Colonia: POR EL CAMPO | Municipio: TIXKOKOB | C.P.: 97470 | Fecha último abono: 21 de Julio 2026 4:28 pm | Notas: APARTO PILA DE LA 5L DIO 200 Y LE FALTA $218 AVISAR POR CUALQUIER PENDIENTE'],
            [103, 'JOSE GILBERTO TUN ESCOBEDO', null, 0, 'Folio: 103 | Límite de crédito: $100.00 | Domicilio: C 13X8Y 10 | Colonia: ITURRALDE 2 | Municipio: TIXKOKOB | C.P.: 97474 | Tel/Ref: DE LOS DULCES DE LAS FIESTAS | Fecha último abono: 27 de Noviembre 2026 4:48 pm | Notas: SABADO VIENE A PAGAR 22 DE AGOSTO 2026 SOLO ESTA VEZ'],
            [104, 'juan estrella', '9911056779', 0, 'Folio: 104 | Límite de crédito: $266.00 | Domicilio: calle 10x5y3 | Municipio: nolo | C.P.: 97474 | Fecha último abono: - | Notas: solo esta vez se le dio'],
            [105, 'FATIMA CONCHA', '9911004050', 0, 'Folio: 105 | Domicilio: TIXKOKOB | C.P.: 97474 | Fecha último abono: 25 de Septiembre 2026 8:26 pm | Notas: CASCO APARTADO'],
            [106, 'ROBERTO POLLO MECANICO', null, 110600, 'Folio: 106 | Domicilio: TIXKOKO | Municipio: TIXKOKOB | Fecha último abono: 08 de Diciembre 2026 7:18 pm | Notas: REFACCIONES Y ACCESORIOS'],
            [107, 'Julian Chan Ake', '9911155083', 0, 'Folio: 107 | Fecha último abono: 13 de Octubre 2026 9:44 am'],
            [108, 'SERGIO', '9911021597', 175200, 'Folio: 108 | Domicilio: TIXKOKOB | Fecha último abono: 13 de Diciembre 2026 11:28 am'],
            [109, 'wendy xool', '9911005898', 0, 'Folio: 109 | Domicilio: ekmul | Municipio: ekmuk tixkokob | C.P.: 97470 | Fecha último abono: 01 de Diciembre 2026 1:07 pm | Notas: soloesta vez'],
            [111, 'ANALY', null, 10500, 'Folio: 111 | Domicilio: CONOCIDO | Municipio: NOLO | Fecha último abono: 21 de Noviembre 2026 6:27 pm'],
            [112, 'BRAYAN DE JESUS RODRIGUEZ', '9981553912', 0, 'Folio: 112 | Municipio: TIXKOKOB | C.P.: 97474 | Fecha último abono: 30 de Noviembre 2026 7:40 pm | Notas: CASCO INFANTIL DE NIÑO BLANCO DE PANDA'],
        ];

        $created = 0;
        $skipped = 0;

        foreach ($rows as [$folio, $name, $phone, $saldoCents, $description]) {
            $credit = CustomerCredit::firstOrCreate(
                ['idempotency_key' => "abonos-import:folio:{$folio}"],
                [
                    'sale_id' => null,
                    'customer_name' => $name,
                    'customer_phone' => $phone,
                    'description' => $description,
                    'total_cents' => $saldoCents,
                    'balance_cents' => $saldoCents,
                    'status' => $saldoCents === 0 ? CustomerCredit::STATUS_SETTLED : CustomerCredit::STATUS_PENDING,
                    'created_by' => $adminId,
                ],
            );

            $credit->wasRecentlyCreated ? $created++ : $skipped++;
        }

        $this->command?->info("Abonos iniciales: {$created} creados, {$skipped} omitidos (ya existían).");
    }
}
