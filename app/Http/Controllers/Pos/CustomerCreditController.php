<?php

namespace App\Http\Controllers\Pos;

use App\Http\Controllers\Controller;
use App\Http\Requests\Pos\StoreCreditPaymentRequest;
use App\Http\Requests\Pos\StoreCustomerCreditRequest;
use App\Models\CustomerCredit;
use App\Models\Product;
use App\Services\AuditLogService;
use App\Services\CustomerCreditService;
use Illuminate\Contracts\View\View;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class CustomerCreditController extends Controller
{
    public function index(Request $request): View
    {
        $filters = $request->validate([
            'q' => ['nullable', 'string', 'max:150'],
            'settled' => ['nullable', 'boolean'],
        ]);

        $q = trim($filters['q'] ?? '');
        $showSettled = (bool) ($filters['settled'] ?? false);

        $credits = CustomerCredit::query()
            ->with(['creator', 'payments.user'])
            ->when($q !== '', fn ($query) => $query->where('customer_name', 'like', "%{$q}%"))
            ->when(! $showSettled, fn ($query) => $query->pending())
            ->orderByRaw("CASE WHEN status = 'pending' THEN 0 ELSE 1 END")
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->paginate(20)
            ->withQueryString();

        return view('pos.abonos.index', [
            'credits' => $credits,
            'filters' => ['q' => $q, 'settled' => $showSettled],
            'oldCredit' => old('credit_id') ? CustomerCredit::query()->find(old('credit_id')) : null,
        ]);
    }

    public function products(Request $request): JsonResponse
    {
        $term = trim((string) $request->query('q', ''));

        if ($term === '') {
            return response()->json(['products' => []]);
        }

        $products = Product::query()
            ->active()
            ->search($term)
            ->orderBy('name')
            ->limit(12)
            ->get(['id', 'name', 'price'])
            ->map(fn (Product $product): array => [
                'id' => $product->id,
                'name' => $product->name,
                'price' => (string) $product->price,
            ]);

        return response()->json(['products' => $products]);
    }

    public function lookup(Request $request): JsonResponse
    {
        $data = $request->validate(['q' => ['nullable', 'string', 'max:150']]);
        $term = trim(str_replace(['%', '_', '\\'], '', $data['q'] ?? ''));

        if (mb_strlen($term) < 2) {
            return response()->json(['customers' => []]);
        }

        $customers = CustomerCredit::query()
            ->where(fn ($query) => $query->whereLike('customer_name', "%{$term}%")
                ->orWhereLike('customer_phone', "%{$term}%"))
            ->orderBy('customer_name')
            ->orderByDesc('id')
            ->limit(12)
            ->get(['id', 'customer_name', 'customer_phone'])
            ->map(fn (CustomerCredit $credit): array => [
                'id' => $credit->id,
                'name' => $credit->customer_name,
                'phone' => $credit->customer_phone,
            ]);

        return response()->json(['customers' => $customers]);
    }

    public function store(StoreCustomerCreditRequest $request, CustomerCreditService $service): RedirectResponse
    {
        $credit = $service->create($request->user(), $request->validated(), $request->validated('idempotency_key'));

        return redirect()
            ->route('pos.abonos.index')
            ->with('status', "Cuenta de {$credit->customer_name} registrada correctamente.");
    }

    public function storePayment(StoreCreditPaymentRequest $request, CustomerCredit $customerCredit, CustomerCreditService $service): RedirectResponse
    {
        $service->pay(
            $customerCredit,
            $request->user(),
            $request->validated('amount'),
            $request->validated('method'),
            $request->validated('idempotency_key'),
        );

        return redirect()
            ->route('pos.abonos.index')
            ->with('status', "Abono registrado para {$customerCredit->customer_name}.");
    }

    public function destroySelected(Request $request, AuditLogService $audit): RedirectResponse
    {
        $ids = collect($request->input('credit_ids', []))
            ->filter(fn ($id): bool => is_numeric($id))
            ->map(fn ($id): int => (int) $id)
            ->unique();

        if ($ids->isEmpty()) {
            return redirect()->route('pos.abonos.index')->with('status', 'Selecciona al menos una cuenta para eliminar.');
        }

        $deleted = 0;
        $skipped = 0;

        DB::transaction(function () use ($ids, $audit, &$deleted, &$skipped): void {
            foreach ($ids as $id) {
                $credit = CustomerCredit::query()->lockForUpdate()->find($id);

                if (! $credit) {
                    continue;
                }

                // Solo se borran cuentas sin historial monetario ni venta asociada.
                if ($credit->sale_id !== null || $credit->payments()->exists()) {
                    $skipped++;

                    continue;
                }

                $audit->log([
                    'action' => 'eliminar_credito',
                    'entity_type' => 'customer_credit',
                    'entity_id' => $credit->id,
                    'before' => $credit->only(['customer_name', 'customer_phone', 'description', 'total_cents', 'balance_cents', 'status', 'idempotency_key']),
                    'after' => null,
                ]);

                $credit->delete();
                $deleted++;
            }
        });

        $message = "Cuentas eliminadas: {$deleted}.";

        if ($skipped > 0) {
            $message .= " Omitidas: {$skipped} (tienen abonos registrados o una venta asociada).";
        }

        return redirect()->route('pos.abonos.index')->with('status', $message);
    }
}
