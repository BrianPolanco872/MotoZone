<?php

namespace App\Services;

use App\Models\CashMovement;
use App\Models\CustomerPayment;
use App\Models\DailyCut;
use App\Models\Sale;
use App\Models\SaleReturn;
use App\Models\SupplierPayment;
use App\Models\User;
use App\Support\Quantity;
use Carbon\CarbonInterface;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class DailyCutService
{
    private const SALE_CUT_EMPLOYEE = 'coalesce(case when payment_breakdown is not null then charged_by end, user_id)';

    /**
     * Hold the database lock row until the business transaction commits, even if its lease expires.
     */
    public function withDayLock(string $date, Closure $callback): mixed
    {
        $store = Cache::store('database')->getStore();

        return $store->getLockConnection()->transaction(function () use ($store, $date, $callback): mixed {
            $lock = $store->lock('pos-day:'.Carbon::parse($date)->toDateString(), 120);

            if (! $lock->get()) {
                throw ValidationException::withMessages(['day' => 'Este día se está procesando. Inténtalo de nuevo.']);
            }

            try {
                return DB::transaction($callback);
            } finally {
                $lock->release();
            }
        });
    }

    /**
     * Build the daily cut totals for the whole business or one employee.
     *
     * Calculates two independent panels:
     *  - Panel 1 "Dinero registrado en computadora": from sales (cash only) + manual cash movements.
     *  - Panel 2 "Caja": from cash_movements table (all in/out movements).
     *
     * @return array<string, mixed>
     */
    public function build(CarbonInterface|string $date, ?User $employee = null): array
    {
        $start = Carbon::parse($date)->startOfDay();
        $end = $start->copy()->endOfDay();

        // ---------- Ventas cobradas (solo efectivo cuenta para dinero en caja) ----------
        $sales = $this->reportedSales($start, $end)
            ->when($employee, fn (Builder $query) => $query->whereRaw(self::SALE_CUT_EMPLOYEE.' = ?', [$employee->id]))
            ->with('items')
            ->get();

        $legacySales = $sales->whereNull('payment_breakdown');
        $cashSales = $legacySales->where('payment_method', 'cash');
        $legacyMixedSales = $legacySales->where('payment_method', 'mixed');
        $allocatedSales = $sales->whereNotNull('payment_breakdown');
        $allocatedCashCents = $allocatedSales->sum('payment_breakdown.cash');
        $allocatedChristmasCashCents = $allocatedSales->sum('payment_breakdown.christmas_cash');

        $legacyCashTotal = round((float) $cashSales->sum('total'), 2);
        $salesTotalCash = round($legacyCashTotal + $allocatedCashCents / 100, 2);
        $salesTotalCard = round($legacySales->where('payment_method', 'card')->sum('total') + $allocatedSales->sum('payment_breakdown.card') / 100, 2);
        $salesTotalTransfer = round($legacySales->where('payment_method', 'transfer')->sum('total') + $allocatedSales->sum('payment_breakdown.transfer') / 100, 2);
        $salesTotalCredit = $allocatedSales->sum('payment_breakdown.credit') / 100.0;
        $salesTotalNonCash = round($salesTotalCard + $salesTotalTransfer, 2);
        $salesTotalMixed = round((float) $legacyMixedSales->sum('total'), 2);
        $salesTotalAll = round((float) $sales->whereIn('payment_method', ['cash', 'card', 'transfer', 'mixed'])->sum('total'), 2);

        $salesSubtotal = round((float) $sales->sum(fn (Sale $sale): float => (float) $sale->subtotal), 2);
        $salesTax = round((float) $sales->sum(fn (Sale $sale): float => (float) $sale->tax_total), 2);

        // ---------- Movimientos de caja ----------
        $cash = CashMovement::query()
            ->whereBetween('happened_at', [$start, $end])
            ->when($employee, fn ($query) => $query->where('user_id', $employee->id))
            ->with('sale')
            ->get();

        $initial = $this->sumMovement($cash, 'in', 'initial');
        $change = $this->sumMovement($cash, 'in', 'change');
        $otherIn = $this->sumMovement($cash, 'in', 'other');
        $supplierPaymentsLegacy = $this->sumMovement($cash, 'out', 'supplier_payment');
        $expenses = $this->sumMovement($cash, 'out', 'expense');
        $withdrawals = $this->sumMovement($cash, 'out', 'withdrawal');
        $otherOut = $this->sumMovement($cash, 'out', 'other');

        // ---------- Abonos de clientes y pagos a proveedores (tablas dedicadas) ----------
        $customerPaymentsAll = CustomerPayment::query()
            ->whereBetween('happened_at', [$start, $end])
            ->when($employee, fn ($query) => $query->where('user_id', $employee->id))
            ->get();

        $supplierPaymentsAll = SupplierPayment::query()
            ->whereBetween('happened_at', [$start, $end])
            ->when($employee, fn ($query) => $query->where('user_id', $employee->id))
            ->get();

        // Solo los abonos en EFECTIVO suman al dinero esperado en caja.
        $customerPaymentsCash = round((float) $customerPaymentsAll->where('method', 'cash')->sum('amount'), 2);
        $customerPaymentsCard = round((float) $customerPaymentsAll->where('method', 'card')->sum('amount'), 2);
        $customerPaymentsTransfer = round((float) $customerPaymentsAll->where('method', 'transfer')->sum('amount'), 2);
        $customerPaymentsNonCash = round((float) $customerPaymentsAll->where('method', '!=', 'cash')->sum('amount'), 2);
        $customerPaymentsTotal = round($customerPaymentsCash + $customerPaymentsNonCash, 2);

        $supplierPaymentsTotal = round((float) $supplierPaymentsAll->sum('amount'), 2);

        // Mantener la variable legacy para no romper código existente que la use.
        $customerPayments = $customerPaymentsCash;
        $supplierPayments = round((float) $supplierPaymentsAll->where('method', 'cash')->sum('amount'), 2);

        // ---------- Devoluciones aprobadas ----------
        $approvedReturns = $this->approvedReturns($start, $end);
        $returns = (clone $approvedReturns)
            ->when($employee, fn (Builder $query) => $query->whereHas('sale', fn (Builder $saleQuery) => $saleQuery
                ->whereRaw(self::SALE_CUT_EMPLOYEE.' = ?', [$employee->id])))
            ->with('items.saleItem')
            ->get();

        $refunds = round((float) $returns->sum(fn (SaleReturn $return): float => (float) $return->total), 2);

        // ---------- Panel 1: Dinero registrado en computadora ----------
        // Ingresos: dinero inicial + cambio + otros ingresos + pagos de clientes
        $computerCashIn = round($initial + $change + $otherIn, 2);
        // Ventas en efectivo cobradas
        $navidadCashFromSales = round((float) $cashSales->sum(fn (Sale $sale): float => $this->navidadAmount($sale)), 2);
        $computerCashSales = $employee
            ? round((float) Sale::query()->paid()->where('payment_method', 'cash')
                ->whereNull('payment_breakdown')
                ->whereBetween('paid_at', [$start, $end])
                ->whereHas('cashMovements', fn ($query) => $query
                    ->where('type', 'in')->where('category', 'sale')->where('user_id', $employee->id)
                    ->whereBetween('happened_at', [$start, $end]))
                ->sum('total'), 2)
            : $legacyCashTotal;
        // Navidad se reporta en su propio panel, nunca dentro del dinero de caja.
        $navidadCashForComputer = $navidadCashFromSales;
        if ($employee) {
            $employeeSaleIds = $cash->where('user_id', $employee->id)->where('type', 'in')->where('category', 'sale')
                ->pluck('sale_id')->filter()->all();
            $navidadCashForComputer = round((float) $cashSales->whereIn('id', $employeeSaleIds)
                ->sum(fn (Sale $sale): float => $this->navidadAmount($sale)), 2);
        }
        $computerCashSales = round($computerCashSales - $navidadCashForComputer + ($allocatedCashCents - $allocatedChristmasCashCents) / 100, 2);
        // Pagos de clientes en efectivo (manual category customer_payment)
        $computerCustomerPayments = $customerPayments;
        // Egresos: devoluciones + salidas (proveedores, gastos, retiros, otros)
        $cashRefunds = $employee
            ? $approvedReturns->where('approved_by', $employee->id)->get(['total', 'refund_breakdown'])
            : $returns;
        $computerRefunds = round((float) $cashRefunds->sum(function (SaleReturn $return): float {
            $breakdown = $return->refund_breakdown;

            return $breakdown === null
                ? (float) $return->total
                : ($breakdown['cash'] - $breakdown['christmas_cash']) / 100;
        }), 2);
        $computerCashOut = round($supplierPayments + $expenses + $withdrawals + $otherOut, 2);

        $computerSubtotal = round(
            $computerCashIn + $computerCashSales + $computerCustomerPayments - $computerRefunds - $computerCashOut,
            2
        );

        // ---------- Panel 2: Caja (desde tabla de movimientos de caja) ----------
        // Incluye la categoría automática 'sale' (ventas en efectivo) y 'refund' (devoluciones)
        $cashBoxIn = round($initial + $change + $otherIn, 2);
        // Ventas en efectivo registradas como movimiento de caja (categoría 'sale')
        $saleMovements = $cash->where('type', 'in')->where('category', 'sale');
        $legacyCashMovements = $saleMovements->whereNull('sale.payment_breakdown')
            ->filter(fn (CashMovement $movement): bool => $movement->sale?->isPaid() && $movement->sale->payment_method === 'cash')
            ->loadMissing('sale.items');
        $allocatedCashMovements = $saleMovements->whereNotNull('sale.payment_breakdown')
            ->whereIn('sale.status', [Sale::STATUS_PAID, Sale::STATUS_CANCELLED]);
        $boxSalesMovements = round(
            $legacyCashMovements->sum('amount') - $this->navidadFromCashMovements($legacyCashMovements)
                + $allocatedCashMovements->sum('amount'),
            2
        );
        // Pagos de clientes
        $boxCustomerPayments = $customerPayments;
        // Egresos: devoluciones (categoría 'refund') + salidas manuales
        $boxRefundsMovements = $this->sumMovement($cash, 'out', 'refund');
        $boxCashOut = round($supplierPayments + $expenses + $withdrawals + $otherOut, 2);

        $cashBoxSubtotal = round(
            $cashBoxIn + $boxSalesMovements + $boxCustomerPayments - $boxRefundsMovements - $boxCashOut,
            2
        );

        // ---------- Ganancia y departamentos ----------
        $profit = 0.0;
        $departments = [];
        $navidadProducts = [];

        foreach ($sales as $sale) {
            foreach ($sale->items as $item) {
                $profit += $item->profit();

                $key = $item->category_name ?: 'Sin departamento';
                $departments[$key] ??= ['name' => $key, 'quantity' => 0, 'total' => 0.0, 'ticket_ids' => []];
                $departments[$key]['quantity'] += Quantity::milli($item->quantity);
                $departments[$key]['total'] += (float) $item->line_total;
                $departments[$key]['ticket_ids'][$sale->id] = true;

                if ($this->isNavidadCategory($item->category_name)) {
                    $productName = $item->product_name ?: ($item->custom_name ?: 'Producto sin nombre');
                    $navidadProducts[$productName] ??= ['name' => $productName, 'quantity' => 0, 'total' => 0.0];
                    $navidadProducts[$productName]['quantity'] += Quantity::milli($item->quantity);
                    $navidadProducts[$productName]['total'] += (float) $item->line_total;
                }
            }
        }

        $profit = round($profit, 2);

        $returnedProfit = 0.0;
        foreach ($returns as $return) {
            foreach ($return->items as $returnItem) {
                $saleItem = $returnItem->saleItem;

                if (! $saleItem || $saleItem->quantity <= 0) {
                    continue;
                }

                $returnedProfit += ($saleItem->profit() / $saleItem->quantity) * $returnItem->quantity;
            }
        }

        $returnedProfit = round($returnedProfit, 2);

        $netSales = round($salesTotalAll - $refunds, 2);
        $netProfit = round($profit - $returnedProfit, 2);

        $departmentRows = array_values(array_map(function (array $department): array {
            return [
                'name' => $department['name'],
                'quantity' => Quantity::number($department['quantity']),
                'total' => round($department['total'], 2),
                'tickets' => count($department['ticket_ids']),
            ];
        }, $departments));

        usort($departmentRows, fn (array $a, array $b): int => $b['total'] <=> $a['total']);

        $navidadRows = array_map(static fn (array $product): array => [
            'name' => $product['name'],
            'quantity' => Quantity::number($product['quantity']),
            'total' => round($product['total'], 2),
        ], $navidadProducts);
        $navidadRows = array_values($navidadRows);
        usort($navidadRows, fn (array $a, array $b): int => $b['total'] <=> $a['total']);
        $navidadTotal = round(array_sum(array_column($navidadRows, 'total')), 2);

        // ---------- Conciliación ----------
        $difference = round($cashBoxSubtotal - $computerSubtotal, 2);
        $hasUnallocatedMixed = $legacyMixedSales->isNotEmpty() || $saleMovements
            ->whereNull('sale.payment_breakdown')->contains('sale.payment_method', 'mixed');
        $warning = $hasUnallocatedMixed
            ? 'Hay pagos mixtos sin desglose de efectivo. El efectivo de esos pagos no está determinado.'
            : null;
        $isReconciled = abs($difference) < 0.005 && ! $hasUnallocatedMixed;

        return [
            'date' => $start->toDateString(),
            'generated_at' => now()->toIso8601String(),
            'employee' => $employee ? ['id' => $employee->id, 'name' => $employee->name] : null,
            'sales' => [
                'count' => $sales->count(),
                'subtotal' => $salesSubtotal,
                'tax' => $salesTax,
                'total_cash' => $salesTotalCash,
                'total_card' => $salesTotalCard,
                'total_transfer' => $salesTotalTransfer,
                'total_credit' => $salesTotalCredit,
                'total_non_cash' => $salesTotalNonCash,
                'total_mixed' => $salesTotalMixed,
                'total' => $salesTotalAll,
            ],
            'computer_panel' => [
                'initial' => $initial,
                'change' => $change,
                'other_in' => $otherIn,
                'cash_in_total' => $computerCashIn,
                'cash_sales' => $computerCashSales,
                'customer_payments' => $computerCustomerPayments,
                'refunds' => $computerRefunds,
                'cash_out' => $computerCashOut,
                'subtotal' => $computerSubtotal,
            ],
            'cash_box_panel' => [
                'initial' => $initial,
                'change' => $change,
                'other_in' => $otherIn,
                'cash_in_total' => $cashBoxIn,
                'sales_movements' => $boxSalesMovements,
                'customer_payments' => $boxCustomerPayments,
                'refunds' => $boxRefundsMovements,
                'cash_out' => $boxCashOut,
                'subtotal' => $cashBoxSubtotal,
            ],
            'customer_payments' => $customerPaymentsTotal,
            'customer_payments_cash' => $customerPaymentsCash,
            'customer_payments_card' => $customerPaymentsCard,
            'customer_payments_transfer' => $customerPaymentsTransfer,
            'customer_payments_non_cash' => $customerPaymentsNonCash,
            'supplier_payments' => $supplierPaymentsTotal,
            'reconciliation' => [
                'computer_subtotal' => $computerSubtotal,
                'cash_box_subtotal' => $cashBoxSubtotal,
                'difference' => $difference,
                'is_reconciled' => $isReconciled,
                'has_unallocated_mixed' => $hasUnallocatedMixed,
                'warning' => $warning,
            ],
            'cash_out' => [
                'suppliers' => $supplierPayments,
                'expenses' => $expenses,
                'withdrawals' => $withdrawals,
                'other' => $otherOut,
                'total' => $boxCashOut,
            ],
            'totals' => [
                'sales' => $salesTotalAll,
                'refunds' => $refunds,
                'net_sales' => $netSales,
                'profit' => $netProfit,
                'tickets' => $sales->count(),
            ],
            'departments' => $departmentRows,
            'navidad_products' => $navidadRows,
            'navidad_total' => $navidadTotal,
            'returns' => [
                'count' => $returns->count(),
                'total' => $refunds,
            ],
        ];
    }

    /**
     * Record the physical cash count for a cut and compute the over/short.
     */
    public function recordCashCounted(DailyCut $cut, float $amount, string $reason = ''): DailyCut
    {
        // El conteo físico se compara contra el total mostrado en "Dinero en caja"
        // (movimientos de caja), que es el mismo "TOTAL (debe haber)" del corte.
        $totals = $cut->totals ?? [];
        $expected = (float) ($totals['cash_box_panel']['subtotal'] ?? $totals['computer_panel']['subtotal'] ?? 0);
        $difference = round($amount - $expected, 2);

        $cut->update([
            'cash_counted' => $amount,
            'cash_counted_at' => now(),
            'difference' => $difference,
            'is_reconciled' => abs($difference) < 0.005 && empty($totals['reconciliation']['has_unallocated_mixed']),
            'reason' => trim($reason) ?: $cut->reason,
        ]);

        return $cut->fresh();
    }

    /**
     * Generate and persist cuts.
     *
     * When $onlyEmployee is given, only that employee's cut is generated
     * (corte propio). No global cut, no other employees, no day closure.
     *
     * @return Collection<int, DailyCut>
     */
    public function generate(CarbonInterface|string $date, User $generatedBy, ?User $onlyEmployee = null): Collection
    {
        $start = Carbon::parse($date)->startOfDay();
        $end = $start->copy()->endOfDay();
        $cutDate = $start->toDateString();

        // Corte propio de un empleado: aislado, nunca global ni de otros.
        if ($onlyEmployee) {
            $cut = $this->storeVersion(
                $cutDate,
                DailyCut::SCOPE_EMPLOYEE,
                $onlyEmployee->id,
                $this->build($start, $onlyEmployee),
                $generatedBy,
                notes: "Corte de {$onlyEmployee->name} generado el {$start->format('d/m/Y')}"
            );

            return collect([$cut]);
        }

        $globalTotals = $this->build($start);
        $breakdown = $this->employeeBreakdown($cutDate);
        $globalTotals['employee_breakdown'] = [
            'employees' => $breakdown['employees']->map(function (array $row): array {
                unset($row['latest_cut']);
                $row['closed_at'] = $row['closed_at']?->toIso8601String();

                return $row;
            })->values()->all(),
            'total' => $breakdown['total'],
        ];

        // Global cut (new version)
        $this->storeVersion(
            $cutDate,
            DailyCut::SCOPE_GLOBAL,
            null,
            $globalTotals,
            $generatedBy,
            notes: 'Corte global generado el '.$start->format('d/m/Y')
        );

        // Employee cuts
        $employees = User::withTrashed()
            ->whereKey($this->activeEmployeeIds($start, $end)->filter()->unique()->values())
            ->get();

        foreach ($employees as $employee) {
            $this->storeVersion(
                $cutDate,
                DailyCut::SCOPE_EMPLOYEE,
                $employee->id,
                $this->build($start, $employee),
                $generatedBy,
                notes: "Corte de {$employee->name} generado el {$start->format('d/m/Y')}"
            );
        }

        return DailyCut::query()
            ->whereDate('cut_date', $cutDate)
            ->orderBy('scope')
            ->orderBy('user_id')
            ->orderByDesc('version')
            ->get();
    }

    /**
     * Store a new version of a daily cut (never overwrites).
     */
    public function storeVersion(
        string $cutDate,
        string $scope,
        ?int $userId,
        array $totals,
        User $generatedBy,
        string $notes = ''
    ): DailyCut {
        $attempts = 0;
        $maxAttempts = 3;

        while (true) {
            $attempts++;

            $cutKey = DailyCut::keyFor($cutDate, $scope, $userId);
            $version = DailyCut::nextVersionFor($cutDate, $scope, $userId);

            // Find previous latest version to link
            $previous = DailyCut::query()
                ->where('cut_key', $cutKey)
                ->orderByDesc('version')
                ->first();

            try {
                return DailyCut::create([
                    'cut_key' => $cutKey,
                    'cut_date' => $cutDate,
                    'scope' => $scope,
                    'user_id' => $userId,
                    'version' => $version,
                    'totals' => $totals,
                    'generated_by' => $generatedBy->id,
                    'generated_at' => now(),
                    'reason' => '',
                    'cash_counted' => null,
                    'cash_counted_at' => null,
                    'difference' => null,
                    'is_reconciled' => false,
                    'previous_cut_id' => $previous?->id,
                    'notes' => $notes,
                ]);
            } catch (QueryException $e) {
                if ($attempts >= $maxAttempts || ! $this->isUniqueVersionConflict($e)) {
                    throw $e;
                }

                // Colisión de versión por corte concurrente: recalcular y reintentar.
                continue;
            }
        }
    }

    private function isUniqueVersionConflict(QueryException $e): bool
    {
        $message = $e->getMessage();

        return str_contains($message, 'unique')
            && (str_contains($message, 'cut_key') || str_contains($message, 'Duplicate entry'));
    }

    /**
     * Find the latest version of a cut for a given date and employee.
     */
    public function findLatestCut(string $date, ?User $employee = null): ?DailyCut
    {
        return DailyCut::latestVersion($date, $employee);
    }

    /**
     * Find all versions of a cut for a given date and employee.
     */
    public function findAllVersions(string $date, ?User $employee = null): Collection
    {
        $cutDate = Carbon::parse($date)->toDateString();
        $scope = $employee ? DailyCut::SCOPE_EMPLOYEE : DailyCut::SCOPE_GLOBAL;
        $cutKey = DailyCut::keyFor($cutDate, $scope, $employee?->id);

        return DailyCut::query()
            ->where('cut_key', $cutKey)
            ->orderByDesc('version')
            ->with('generatedBy')
            ->get();
    }

    private function reportedSales(Carbon $start, Carbon $end): Builder
    {
        return Sale::query()
            ->whereBetween('paid_at', [$start, $end])
            ->where(function (Builder $query): void {
                // La cancelación mixta conserva el cobro original; la devolución lo revierte en su propia fecha.
                $query->where('status', Sale::STATUS_PAID)
                    ->orWhere(fn (Builder $query) => $query->where('status', Sale::STATUS_CANCELLED)
                        ->whereNotNull('payment_breakdown'));
            });
    }

    private function approvedReturns(Carbon $start, Carbon $end): Builder
    {
        return SaleReturn::query()
            ->where('status', SaleReturn::STATUS_APPROVED)
            ->whereBetween('approved_at', [$start, $end]);
    }

    /**
     * @return Collection<int, int|null>
     */
    private function activeEmployeeIds(Carbon $start, Carbon $end): Collection
    {
        $approvedReturns = $this->approvedReturns($start, $end)
            ->with(['sale' => fn ($query) => $query->select('id')->selectRaw(self::SALE_CUT_EMPLOYEE.' as cut_employee_id')])
            ->get(['sale_id', 'approved_by']);

        return $this->reportedSales($start, $end)
            ->selectRaw(self::SALE_CUT_EMPLOYEE.' as cut_employee_id')
            ->distinct()
            ->pluck('cut_employee_id')
            ->merge($approvedReturns->pluck('sale.cut_employee_id'))
            ->merge($approvedReturns->pluck('approved_by'))
            ->merge(CashMovement::query()->whereBetween('happened_at', [$start, $end])->distinct()->pluck('user_id'))
            ->merge(CustomerPayment::query()->whereBetween('happened_at', [$start, $end])->pluck('user_id'))
            ->merge(SupplierPayment::query()->whereBetween('happened_at', [$start, $end])->pluck('user_id'));
    }

    private function sumMovement(Collection $movements, string $type, string $category): float
    {
        return round((float) $movements
            ->where('type', $type)
            ->where('category', $category)
            ->sum(fn (CashMovement $movement): float => (float) $movement->amount), 2);
    }

    private function isNavidadCategory(?string $categoryName): bool
    {
        return mb_strtolower(trim((string) $categoryName)) === 'navidad';
    }

    private function navidadAmount(Sale $sale): float
    {
        return round((float) $sale->items->sum(function ($item): float {
            return $this->isNavidadCategory($item->category_name) ? (float) $item->line_total : 0.0;
        }), 2);
    }

    /**
     * @param  Collection<int, CashMovement>  $movements
     */
    private function navidadFromCashMovements(Collection $movements): float
    {
        return round((float) $movements->sum(function (CashMovement $movement): float {
            // Solo se descuenta lo que aún quede dentro del movimiento legado.
            $nonNavidad = round((float) $movement->sale->total - $this->navidadAmount($movement->sale), 2);

            return max(0.0, round((float) $movement->amount - $nonNavidad, 2));
        }), 2);
    }

    /**
     * Devuelve los abonos de clientes de un día/empleado, con el empleado que los registró.
     * Usado por el modal de detalle de "Pagos de Clientes".
     *
     * @return Collection<int, CustomerPayment>
     */
    public function customerPaymentsForCut(string $date, ?User $employee = null): Collection
    {
        $start = Carbon::parse($date)->startOfDay();
        $end = $start->copy()->endOfDay();

        return CustomerPayment::query()
            ->with(['user', 'credit'])
            ->whereBetween('happened_at', [$start, $end])
            ->when($employee, fn ($query) => $query->where('user_id', $employee->id))
            ->orderByDesc('happened_at')
            ->get();
    }

    /**
     * Devuelve las salidas de efectivo del día/empleado (pagos a proveedores,
     * gastos, retiros y otros), combinando la tabla de pagos a proveedores con
     * los movimientos de caja de tipo salida. Usado por el modal de detalle de
     * "Pagos a Proveedores / Salidas".
     *
     * @return Collection<int, array{happened_at: ?Carbon, description: string, category: string, amount: float, method: ?string, employee: string}>
     */
    public function cashOutsForCut(string $date, ?User $employee = null): Collection
    {
        $start = Carbon::parse($date)->startOfDay();
        $end = $start->copy()->endOfDay();

        $supplierPayments = SupplierPayment::query()
            ->with('user')
            ->whereBetween('happened_at', [$start, $end])
            ->when($employee, fn ($query) => $query->where('user_id', $employee->id))
            ->get()
            ->map(fn (SupplierPayment $payment): array => [
                'happened_at' => $payment->happened_at,
                'description' => $payment->supplier_name ?: ($payment->reason ?: 'Pago a proveedor'),
                'category' => 'Pago a proveedor',
                'amount' => (float) $payment->amount,
                'method' => $payment->method,
                'employee' => $payment->user?->name ?? '—',
            ]);

        $cashMovementOuts = CashMovement::query()
            ->with('user')
            ->where('type', CashMovement::TYPE_OUT)
            ->whereIn('category', ['expense', 'withdrawal', 'other'])
            ->whereBetween('happened_at', [$start, $end])
            ->when($employee, fn ($query) => $query->where('user_id', $employee->id))
            ->get()
            ->map(fn (CashMovement $movement): array => [
                'happened_at' => $movement->happened_at,
                'description' => $movement->concept ?: $movement->categoryLabel(),
                'category' => $movement->categoryLabel(),
                'amount' => (float) $movement->amount,
                'method' => null,
                'employee' => $movement->user?->name ?? '—',
            ]);

        return $supplierPayments
            ->concat($cashMovementOuts)
            ->sortByDesc(fn (array $item) => $item['happened_at']?->getTimestamp() ?? 0)
            ->values();
    }

    /**
     * Desglose del corte por empleado para el día indicado.
     *
     * Solo incluye empleados que tuvieron actividad ese día (ventas, movimientos
     * de caja, devoluciones o un corte generado). Cada fila trae su estado de
     * corte (done/pending) y el total global viene aparte para la sumatoria.
     *
     * @return array{employees: Collection<int, array>, total: array<string, mixed>}
     */
    public function employeeBreakdown(string $date): array
    {
        $start = Carbon::parse($date)->startOfDay();
        $end = $start->copy()->endOfDay();
        $cutDate = $start->toDateString();

        // Para reportes históricos, incluimos TODOS los empleados (activos, inactivos y soft-deleteados)
        // para que las ventas de empleados eliminados sigan apareciendo en el desglose.
        $allRoles = User::query()
            ->whereHas('roles', fn ($q) => $q->whereIn('name', ['empleado', 'admin']))
            ->pluck('id');

        $employeeIds = $this->activeEmployeeIds($start, $end)
            ->merge(
                DailyCut::query()
                    ->whereDate('cut_date', $cutDate)
                    ->whereNotNull('user_id')
                    ->distinct()
                    ->pluck('user_id')
            )
            ->merge($allRoles)
            ->filter()
            ->unique()
            ->values();

        // Usamos withTrashed() para incluir empleados soft-deleteados,
        // y no filtramos por is_active para incluir inactivos también.
        $employees = User::withTrashed()
            ->whereKey($employeeIds)
            ->orderBy('name')
            ->get();

        $rows = $employees->map(function (User $employee) use ($start, $cutDate): array {
            $totals = $this->build($start, $employee);
            $latest = $this->findLatestCut($cutDate, $employee);
            $isClosed = $latest ? $latest->isClosed() : false;

            $totalSales = (float) ($totals['sales']['total'] ?? 0);
            $cashSales = (float) ($totals['cash_box_panel']['sales_movements'] ?? 0);
            $otherPayments = (float) ($totals['sales']['total_non_cash'] ?? 0);

            return [
                'id' => $employee->id,
                'name' => $employee->name,
                'email' => $employee->email,
                'status' => $isClosed ? 'closed' : ($latest ? 'done' : 'pending'),
                'is_day_closed' => $isClosed,
                'closed_at' => $latest?->closed_at,
                'latest_cut' => $latest,
                'tickets' => (int) ($totals['sales']['count'] ?? 0),
                'sales' => $totalSales,
                'cash' => $cashSales,
                'sales_cash' => $totals['sales']['total_cash'],
                'sales_card' => $totals['sales']['total_card'],
                'sales_transfer' => $totals['sales']['total_transfer'],
                'credit_granted' => $totals['sales']['total_credit'],
                'other_payments' => $otherPayments,
                'refunds' => (float) ($totals['cash_box_panel']['refunds'] ?? 0),
                'cash_in' => (float) ($totals['computer_panel']['cash_in_total'] ?? 0),
                'cash_out' => (float) ($totals['cash_out']['total'] ?? 0),
                'customer_payments' => (float) ($totals['cash_box_panel']['customer_payments'] ?? 0),
                'should_have' => (float) ($totals['cash_box_panel']['subtotal'] ?? 0),
                'difference' => (float) ($totals['reconciliation']['difference'] ?? 0),
                'is_reconciled' => (bool) ($totals['reconciliation']['is_reconciled'] ?? false),
                'has_unallocated_mixed' => (bool) ($totals['reconciliation']['has_unallocated_mixed'] ?? false),
                'warning' => $totals['reconciliation']['warning'] ?? null,
            ];
        });

        $global = $this->build($start);
        $globalTotals = $global['totals'] ?? [];
        $globalSales = $global['sales'] ?? [];
        $globalComputer = $global['computer_panel'] ?? [];

        $globalSalesTotal = (float) ($globalSales['total'] ?? ($globalTotals['sales'] ?? 0));
        $globalCashSales = (float) ($global['cash_box_panel']['sales_movements'] ?? 0);
        $globalOtherPayments = (float) ($globalSales['total_non_cash'] ?? 0);

        return [
            'employees' => $rows,
            'total' => [
                'tickets' => (int) ($globalSales['count'] ?? ($globalTotals['tickets'] ?? 0)),
                'sales' => $globalSalesTotal,
                'cash' => $globalCashSales,
                'sales_cash' => $globalSales['total_cash'],
                'sales_card' => $globalSales['total_card'],
                'sales_transfer' => $globalSales['total_transfer'],
                'credit_granted' => $globalSales['total_credit'],
                'other_payments' => $globalOtherPayments,
                'refunds' => (float) ($global['cash_box_panel']['refunds'] ?? 0),
                'net_sales' => (float) ($globalTotals['net_sales'] ?? 0),
                'profit' => (float) ($globalTotals['profit'] ?? 0),
                'cash_in' => (float) ($globalComputer['cash_in_total'] ?? 0),
                'cash_out' => (float) ($globalComputer['cash_out'] ?? 0),
                'customer_payments' => (float) ($global['cash_box_panel']['customer_payments'] ?? 0),
                'should_have' => (float) ($global['cash_box_panel']['subtotal'] ?? 0),
                'difference' => (float) ($global['reconciliation']['difference'] ?? 0),
                'is_reconciled' => (bool) ($global['reconciliation']['is_reconciled'] ?? false),
                'has_unallocated_mixed' => (bool) ($global['reconciliation']['has_unallocated_mixed'] ?? false),
                'warning' => $global['reconciliation']['warning'] ?? null,
            ],
        ];
    }
}
