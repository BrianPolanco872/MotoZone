<?php

namespace App\Http\Controllers\Pos;

use App\Http\Controllers\Controller;
use App\Http\Requests\Pos\StoreSaleReturnRequest;
use App\Models\AuditLog;
use App\Models\Sale;
use App\Models\SaleReturn;
use App\Services\AuditLogService;
use App\Services\ReturnService;
use Illuminate\Contracts\View\View;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class SaleReturnController extends Controller
{
    public function __construct(
        private readonly AuditLogService $audit,
    ) {}

    public function index(Request $request, ReturnService $service): View
    {
        $user = $request->user();
        $canSeeAny = $user->can('pos.sales.day.any');
        $canApprove = $user->can('pos.returns.approve');
        $status = (string) $request->query('status', '');
        $search = trim((string) $request->query('search', ''));

        $returns = SaleReturn::query()
            ->when(! $canSeeAny, fn ($query) => $query->where('requested_by', $user->id))
            ->when(in_array($status, [SaleReturn::STATUS_PENDING, SaleReturn::STATUS_APPROVED, SaleReturn::STATUS_REJECTED], true), fn ($query) => $query->where('status', $status))
            ->when($search !== '', fn ($query) => $query->whereHas('sale', fn ($saleQuery) => $saleQuery->where('folio', 'like', "%{$search}%")))
            ->with('sale', 'requester', 'approver', 'items.saleItem')
            ->orderByDesc('created_at')
            ->paginate(15)
            ->withQueryString();

        $refundQuotes = [];
        if ($canApprove) {
            $pendingMixed = $returns->getCollection()->filter(
                fn (SaleReturn $return): bool => $return->isPending() && $return->sale->payment_breakdown !== null,
            );
            $pendingMixed->load([
                'sale.customerCredit.payments',
                'sale.returns' => fn ($returns) => $returns->where('status', SaleReturn::STATUS_APPROVED),
            ]);

            foreach ($pendingMixed as $return) {
                $available = $service->refundAvailability($return->sale);
                if ($available === null || $return->items->contains(
                    fn ($item): bool => $item->saleItem === null || $item->quantity > $item->saleItem->availableReturnQuantity(),
                )) {
                    continue;
                }

                $total = $return->items->sum(fn ($item): int => $service->refundCents($item->saleItem, $item->quantity, true));
                $debt = min($available['credit'], $total);
                $refundQuotes[$return->id] = ['available' => $available, 'debt' => $debt, 'money' => $total - $debt];
            }
        }

        return view('pos.returns.index', [
            'returns' => $returns,
            'status' => $status,
            'search' => $search,
            'canSeeAny' => $canSeeAny,
            'canApprove' => $canApprove,
            'refundQuotes' => $refundQuotes,
        ]);
    }

    public function create(Request $request, Sale $sale): View
    {
        $user = $request->user();
        abort_unless($sale->user_id === $user->id || $user->can('pos.sales.day.any'), 403);
        abort_unless($sale->isPaid(), 404);

        $sale->load('items');

        return view('pos.returns.create', [
            'sale' => $sale,
        ]);
    }

    public function store(StoreSaleReturnRequest $request, ReturnService $service): RedirectResponse
    {
        $return = $service->request($request->user(), $request->validated());

        $this->audit->log([
            'action' => AuditLog::ACTION_RETURN_SALE,
            'entity_type' => 'sale_return',
            'entity_id' => $return->id,
            'before' => null,
            'after' => [
                'sale_id' => $return->sale_id,
                'status' => $return->status,
                'total' => (float) $return->total,
            ],
        ]);

        return redirect()
            ->route('pos.returns.index')
            ->with('status', "Solicitud de devolución de la venta {$return->sale->folio} registrada. Queda pendiente de autorización.");
    }

    public function approve(Request $request, SaleReturn $saleReturn, ReturnService $service): RedirectResponse
    {
        abort_unless($request->user()->can('pos.returns.approve'), 403);

        $service->approve($saleReturn, $request->user(), $request->input('refund'));

        return redirect()
            ->route('pos.returns.index')
            ->with('status', 'Devolución autorizada. Las existencias y el reintegro quedaron registrados.');
    }

    public function reject(Request $request, SaleReturn $saleReturn, ReturnService $service): RedirectResponse
    {
        abort_unless($request->user()->can('pos.returns.approve'), 403);

        $service->reject($saleReturn, $request->user());

        return redirect()
            ->route('pos.returns.index')
            ->with('status', 'Solicitud de devolución rechazada.');
    }
}
