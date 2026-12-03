<?php

namespace App\Services;

use App\Models\CashMovement;
use App\Models\CustomerCredit;
use App\Models\DailyCut;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\SaleReturn;
use App\Models\StockMovement;
use App\Models\User;
use App\Support\Quantity;
use Brick\Math\BigDecimal;
use Brick\Math\BigInteger;
use Brick\Math\RoundingMode;
use Closure;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class ReturnService
{
    public function __construct(private readonly DailyCutService $cuts) {}

    /**
     * @param  array{sale_id: int, reason: string, items: array<int, array{sale_item_id: int, quantity: int|float|string}>}  $data
     */
    public function request(User $user, array $data): SaleReturn
    {
        $date = today()->toDateString();

        return $this->cuts->withDayLock($date, function () use ($user, $data, $date): SaleReturn {
            if (DailyCut::isDayClosed($date)) {
                throw ValidationException::withMessages(['sale_return' => 'Este día ya está cerrado. No se pueden registrar devoluciones.']);
            }

            $sale = $this->lockSale($data['sale_id']);
            abort_unless($sale->user_id === $user->id || $user->can('pos.sales.day.any'), 403);

            return $this->createRequest($user, $sale, $data['items'] ?? [], $data['reason'])->load('items.saleItem');
        });
    }

    private function lockSale(int $id): Sale
    {
        $sale = Sale::query()->lockForUpdate()->findOrFail($id);
        if (! $sale->isPaid()) {
            throw ValidationException::withMessages(['sale_id' => 'Solo se pueden devolver ventas pagadas.']);
        }

        return $sale;
    }

    /**
     * @param  array<int, array{sale_item_id: int, quantity: int|float|string}>  $items
     */
    private function createRequest(User $user, Sale $sale, array $items, string $reason): SaleReturn
    {
        $items = $this->normalizeItems($items);

        if ($items === []) {
            throw ValidationException::withMessages(['items' => 'Selecciona al menos un producto a devolver.']);
        }

        $saleItems = $sale->items()->whereKey(array_column($items, 'sale_item_id'))->orderBy('id')
            ->lockForUpdate()->get()->keyBy('id');
        $total = 0;
        $prepared = [];

        foreach ($items as $item) {
            $saleItem = $saleItems->get($item['sale_item_id']);

            if (! $saleItem) {
                throw ValidationException::withMessages(['items' => 'Uno de los productos no pertenece a esta venta.']);
            }

            $this->validateReturnQuantity($saleItem, $item['quantity']);

            if ($item['quantity'] > $saleItem->availableReturnQuantity()) {
                throw ValidationException::withMessages([
                    'items' => "No puedes devolver más de {$saleItem->availableReturnQuantity()} de «{$saleItem->product_name}».",
                ]);
            }

            $lineTotal = $this->refundCents($saleItem, $item['quantity'], $sale->payment_breakdown !== null);
            $total += $lineTotal;

            $prepared[] = [
                'sale_item_id' => $saleItem->id,
                'quantity' => $item['quantity'],
                'unit_price' => $saleItem->unit_price,
                'line_total' => CustomerCreditService::decimal($lineTotal),
                'restock' => true,
            ];
        }

        $return = SaleReturn::create([
            'sale_id' => $sale->id,
            'requested_by' => $user->id,
            'status' => SaleReturn::STATUS_PENDING,
            'reason' => trim($reason),
            'total' => CustomerCreditService::decimal($total),
        ]);
        $return->items()->createMany($prepared);

        return $return;
    }

    public function approve(SaleReturn $return, User $user, mixed $refund = null): SaleReturn
    {
        return $this->withApprovalDay(function (Carbon $approvedAt) use ($return, $user, $refund): SaleReturn {
            $sale = $this->lockSale($return->sale_id);
            $return = SaleReturn::query()->lockForUpdate()->findOrFail($return->id);

            return $this->approveLocked($return, $sale, $user, $approvedAt, $refund);
        });
    }

    private function approveLocked(SaleReturn $return, Sale $sale, User $user, Carbon $approvedAt, mixed $refund): SaleReturn
    {
        if (! $return->isPending()) {
            throw ValidationException::withMessages(['return' => 'Esta devolución ya fue procesada.']);
        }

        $isMixed = $sale->payment_breakdown !== null;
        if ($isMixed && DailyCut::latestVersion($approvedAt->toDateString(), $user)?->isClosed()) {
            throw ValidationException::withMessages(['day' => 'Tu corte del día está cerrado. Reábrelo antes de registrar devoluciones.']);
        }
        $return->setRelation('sale', $sale);
        $returnItems = $return->items()->lockForUpdate()->get();
        $saleItems = $sale->items()->whereKey($returnItems->pluck('sale_item_id'))
            ->orderBy('id')->lockForUpdate()->get()->keyBy('id');
        $lineTotals = [];

        foreach ($returnItems as $returnItem) {
            $saleItem = $saleItems->get($returnItem->sale_item_id);

            if (! $saleItem) {
                throw ValidationException::withMessages(['items' => 'Uno de los renglones vendidos ya no existe.']);
            }

            $this->validateReturnQuantity($saleItem, $returnItem->quantity);

            if ($returnItem->quantity > $saleItem->availableReturnQuantity()) {
                throw ValidationException::withMessages([
                    'items' => "La devolución de «{$saleItem->product_name}» excede lo vendido.",
                ]);
            }

            $lineTotals[$returnItem->id] = $this->refundCents($saleItem, $returnItem->quantity, $isMixed);
        }

        $refundTotal = array_sum($lineTotals);
        $breakdown = $isMixed ? $this->applyMixedRefund($sale, $refundTotal, $refund) : null;
        $ordinaryCash = $breakdown === null ? $refundTotal : $breakdown['cash'] - $breakdown['christmas_cash'];

        $productIds = [];
        foreach ($saleItems as $saleItem) {
            if ($saleItem->inventory_snapshot === null) {
                $productIds[] = $saleItem->product_id;
            } else {
                foreach ($saleItem->inventory_snapshot['effects'] ?? [] as $effect) {
                    $productIds[] = $effect['product_id'];
                }
            }
        }
        $products = Product::query()->whereIn('id', array_filter($productIds))
            ->orderBy('id')->lockForUpdate()->get()->keyBy('id');

        foreach ($returnItems as $returnItem) {
            $saleItem = $saleItems->get($returnItem->sale_item_id);
            $returnItem->update(['line_total' => CustomerCreditService::decimal($lineTotals[$returnItem->id])]);
            $saleItem->update(['returned_quantity' => Quantity::number(
                Quantity::milli($saleItem->returned_quantity) + Quantity::milli($returnItem->quantity),
            )]);

            if ($returnItem->restock) {
                $this->restoreStock($saleItem, $returnItem->quantity, $products, $return, $user);
            }
        }

        if (! $isMixed || $ordinaryCash > 0) {
            CashMovement::create([
                'user_id' => $user->id,
                'sale_id' => $return->sale_id,
                'type' => CashMovement::TYPE_OUT,
                'category' => 'refund',
                'amount' => CustomerCreditService::decimal($ordinaryCash),
                'concept' => "Devolución venta {$return->sale->folio}",
                'happened_at' => $approvedAt,
            ]);
        }

        $return->update([
            'status' => SaleReturn::STATUS_APPROVED,
            'approved_by' => $user->id,
            'approved_at' => $approvedAt,
            'total' => CustomerCreditService::decimal($refundTotal),
            'refund_breakdown' => $breakdown,
        ]);

        return $return->fresh(['items.saleItem']);
    }

    private function withApprovalDay(Closure $callback): SaleReturn
    {
        $approvedAt = now();

        return $this->cuts->withDayLock($approvedAt->toDateString(), function () use ($approvedAt, $callback): SaleReturn {
            if (DailyCut::isDayClosed($approvedAt->toDateString())) {
                throw ValidationException::withMessages(['return' => 'Este día ya está cerrado. No se pueden aprobar devoluciones.']);
            }

            return $callback($approvedAt);
        });
    }

    public function reject(SaleReturn $return, User $user): SaleReturn
    {
        return DB::transaction(function () use ($return, $user): SaleReturn {
            $return = SaleReturn::query()->whereKey($return->getKey())->lockForUpdate()->firstOrFail();

            if (! $return->isPending()) {
                throw ValidationException::withMessages(['return' => 'Esta devolución ya fue procesada.']);
            }

            $return->update([
                'status' => SaleReturn::STATUS_REJECTED,
                'approved_by' => $user->id,
                'rejected_at' => now(),
            ]);

            return $return;
        });
    }

    public function returnSingleItemNow(User $user, Sale $sale, SaleItem $saleItem, int|float|string|null $quantity, mixed $refund = null): SaleReturn
    {
        return $this->withApprovalDay(function (Carbon $approvedAt) use ($user, $sale, $saleItem, $quantity, $refund): SaleReturn {
            $sale = $this->lockSale($sale->id);
            $saleItem = $sale->items()->lockForUpdate()->findOrFail($saleItem->id);
            $return = $this->createRequest($user, $sale, [
                ['sale_item_id' => $saleItem->id, 'quantity' => $quantity ?? $saleItem->availableReturnQuantity()],
            ], 'Devolución de artículo desde el POS');

            return $this->approveLocked($return, $sale, $user, $approvedAt, $refund);
        });
    }

    public function cancelPaidSaleNow(User $user, Sale $sale, mixed $refund = null): SaleReturn
    {
        return $this->withApprovalDay(function (Carbon $approvedAt) use ($user, $sale, $refund): SaleReturn {
            $sale = $this->lockSale($sale->id);
            $items = $sale->items()->orderBy('id')->lockForUpdate()->get()
                ->filter(fn (SaleItem $item): bool => $item->availableReturnQuantity() > 0)
                ->map(fn (SaleItem $item): array => [
                    'sale_item_id' => $item->id,
                    'quantity' => $item->availableReturnQuantity(),
                ])->all();

            if ($items === []) {
                throw ValidationException::withMessages(['sale' => 'Esta venta no tiene artículos por devolver.']);
            }

            $return = $this->createRequest($user, $sale, $items, 'Cancelación de venta desde el POS');
            $return = $this->approveLocked($return, $sale, $user, $approvedAt, $refund);

            $sale->update([
                'status' => Sale::STATUS_CANCELLED,
                'notes' => trim(($sale->notes ? $sale->notes.' | ' : '')."Cancelada por {$user->name}"),
            ]);

            return $return;
        });
    }

    /**
     * @return array{cash: int, card: int, transfer: int, credit: int, christmas_cash: int}|null
     */
    public function refundAvailability(Sale $sale): ?array
    {
        if ($sale->payment_breakdown === null || ! $sale->isPaid()) {
            return null;
        }

        $available = [
            'cash' => $sale->payment_breakdown['cash'],
            'card' => $sale->payment_breakdown['card'],
            'transfer' => $sale->payment_breakdown['transfer'],
            'credit' => $sale->customerCredit?->balance_cents ?? 0,
            'christmas_cash' => $sale->payment_breakdown['christmas_cash'],
        ];

        foreach ($sale->customerCredit?->payments ?? [] as $payment) {
            if (in_array($payment->method, CustomerCredit::METHODS, true)) {
                $available[$payment->method] += (int) str_replace('.', '', $payment->amount);
            }
        }

        foreach ($sale->returns->where('status', SaleReturn::STATUS_APPROVED) as $previous) {
            foreach (['cash', 'card', 'transfer', 'christmas_cash'] as $method) {
                $available[$method] -= $previous->refund_breakdown[$method] ?? 0;
            }
        }

        return $available;
    }

    /**
     * @return array{cash: int, card: int, transfer: int, credit: int, christmas_cash: int}
     */
    private function applyMixedRefund(Sale $sale, int $total, mixed $refund): array
    {
        $validated = Validator::make(['refund' => $refund], [
            'refund' => ['nullable', 'array:cash,card,transfer'],
            'refund.*' => ['nullable', 'regex:/\A[0-9]{1,10}(?:\.[0-9]{1,2})?\z/'],
        ], [
            'refund.array' => 'Indica solo efectivo, tarjeta y transferencia para el reintegro.',
            'refund.*.regex' => 'Los importes deben tener hasta dos decimales y no pueden ser negativos.',
        ])->validate()['refund'] ?? [];

        $credit = $sale->customerCredit()->lockForUpdate()->first();
        $credit?->load(['payments' => fn ($payments) => $payments->lockForUpdate()]);
        $sale->setRelation('customerCredit', $credit);
        $sale->load(['returns' => fn ($returns) => $returns->where('status', SaleReturn::STATUS_APPROVED)->lockForUpdate()]);

        if ($sale->payment_breakdown['credit'] > 0 && $credit === null) {
            throw ValidationException::withMessages(['refund' => 'No se encontró la cuenta de crédito de esta venta.']);
        }

        $available = $this->refundAvailability($sale);
        $breakdown = array_fill_keys(CustomerCredit::METHODS, 0);
        foreach (CustomerCredit::METHODS as $method) {
            $cents = BigDecimal::of((string) ($validated[$method] ?? 0))->withPointMovedRight(2)->toInt();
            if ($cents > $available[$method]) {
                throw ValidationException::withMessages(["refund.{$method}" => 'El importe supera lo que se recibió por ese medio y aún queda disponible.']);
            }
            $breakdown[$method] = $cents;
        }

        $breakdown['credit'] = min($available['credit'], $total);
        $remaining = $total - $breakdown['credit'];
        if (array_sum($breakdown) !== $total) {
            throw ValidationException::withMessages([
                'refund' => 'Después de ajustar el adeudo, indica un reintegro exacto de $'.CustomerCreditService::decimal($remaining).'.',
            ]);
        }

        $breakdown['christmas_cash'] = $available['cash'] > 0
            ? $this->prorateCents($available['christmas_cash'], $breakdown['cash'], $available['cash'])
            : 0;

        if ($breakdown['credit'] > 0) {
            $balance = $credit->balance_cents - $breakdown['credit'];
            $credit->update([
                'balance_cents' => $balance,
                'status' => $balance === 0 ? CustomerCredit::STATUS_SETTLED : CustomerCredit::STATUS_PENDING,
            ]);
        }

        return $breakdown;
    }

    /**
     * @param  array<int, array{sale_item_id: int, quantity: int|float|string}>  $items
     * @return array<int, array{sale_item_id: int, quantity: int|float}>
     */
    private function normalizeItems(array $items): array
    {
        $normalized = [];
        $seen = [];

        foreach ($items as $item) {
            $saleItemId = (int) ($item['sale_item_id'] ?? 0);
            if (! Quantity::valid($item['quantity'] ?? null) || Quantity::milli($item['quantity']) > 9999000) {
                throw ValidationException::withMessages(['items' => 'La cantidad a devolver no es válida o supera tres decimales.']);
            }
            $quantity = Quantity::number(Quantity::milli($item['quantity']));

            if ($saleItemId <= 0 || $quantity <= 0) {
                continue;
            }

            if (isset($seen[$saleItemId])) {
                throw ValidationException::withMessages(['items' => 'Selecciona cada renglón una sola vez.']);
            }
            $seen[$saleItemId] = true;

            $normalized[] = [
                'sale_item_id' => $saleItemId,
                'quantity' => $quantity,
            ];
        }

        return $normalized;
    }

    private function validateReturnQuantity(SaleItem $saleItem, int|float $quantity): void
    {
        if (! Quantity::valid($quantity, $saleItem->saleMode() === Product::MODE_BULK) || $quantity <= 0) {
            throw ValidationException::withMessages(['items' => 'Solo los productos a granel permiten devoluciones fraccionarias.']);
        }
    }

    public function refundCents(SaleItem $saleItem, int|float $quantity, bool $isMixed): int
    {
        $lineCents = (int) str_replace('.', '', $saleItem->line_total);
        $previousMilli = Quantity::milli($saleItem->returned_quantity);
        $milli = Quantity::milli($quantity);
        $returnedMilli = $previousMilli + $milli;
        $soldMilli = Quantity::milli($saleItem->quantity);

        if ($soldMilli === 0 || $milli === 0) {
            return 0;
        }

        if (! $isMixed && $saleItem->inventory_snapshot === null) {
            $unitCents = (int) str_replace('.', '', $saleItem->unit_price);
            $refunded = min($lineCents, $this->prorateCents($unitCents, $previousMilli, 1000));

            return min(max(0, $lineCents - $refunded), $this->prorateCents($unitCents, $milli, 1000));
        }

        $refunded = $this->prorateCents($lineCents, $previousMilli, $soldMilli);
        $cumulativeCents = $returnedMilli === $soldMilli
            ? $lineCents
            : $this->prorateCents($lineCents, $returnedMilli, $soldMilli);

        return max(0, min($lineCents - $refunded, $cumulativeCents - $refunded));
    }

    private function prorateCents(int $cents, int $part, int $whole): int
    {
        return BigInteger::of($cents)->multipliedBy($part)->dividedBy($whole, RoundingMode::HalfUp)->toInt();
    }

    /**
     * @param  Collection<int, Product>  $products
     */
    private function restoreStock(SaleItem $saleItem, int|float $quantity, Collection $products, SaleReturn $return, User $user): void
    {
        $snapshot = $saleItem->inventory_snapshot;
        $effects = $snapshot['effects'] ?? [];
        if ($snapshot === null && ! $saleItem->is_custom) {
            $product = $products->get($saleItem->product_id);
            if ($product && $product->track_inventory && ! $product->isKit()) {
                $effects = [['product_id' => $product->id, 'quantity' => $saleItem->quantity]];
            }
        }

        foreach ($effects as $effect) {
            $product = $products->get($effect['product_id']);
            if (! $product) {
                continue;
            }

            $restoreMilli = $saleItem->saleMode() === Product::MODE_KIT
                ? intdiv(Quantity::milli($effect['quantity']), intdiv(Quantity::milli($saleItem->quantity), 1000)) * intdiv(Quantity::milli($quantity), 1000)
                : Quantity::milli($quantity);
            $stockBefore = $product->stock;
            $stockAfterMilli = Quantity::milli($stockBefore) + $restoreMilli;
            if ($stockAfterMilli > Quantity::milli(Quantity::MAX)) {
                throw ValidationException::withMessages(['items' => "La devolución supera el límite de existencias de «{$product->name}»."]);
            }
            $stockAfter = Quantity::number($stockAfterMilli);
            $product->update(['stock' => $stockAfter]);

            StockMovement::create([
                'product_id' => $product->id,
                'user_id' => $user->id,
                'sale_id' => $return->sale_id,
                'type' => StockMovement::TYPE_RETURN,
                'quantity' => Quantity::number($restoreMilli),
                'stock_before' => $stockBefore,
                'stock_after' => $stockAfter,
                'note' => "Devolución venta {$return->sale->folio}",
            ]);
        }
    }
}
