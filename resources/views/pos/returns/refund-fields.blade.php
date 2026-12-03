<fieldset class="grid grid-cols-1 gap-2 text-left sm:grid-cols-3">
    <legend class="sr-only">Medios del reintegro</legend>
    @foreach (['cash' => 'Efectivo', 'card' => 'Tarjeta', 'transfer' => 'Transferencia'] as $method => $label)
        @php($maximum = isset($available) ? \App\Services\CustomerCreditService::decimal($available[$method]) : null)
        <label class="block text-xs font-semibold text-mz-text-secondary">
            {{ $label }}
            <input type="number" name="refund[{{ $method }}]" min="0" step="0.01" inputmode="decimal"
                   @if ($maximum !== null) max="{{ $maximum }}" @endif
                   value="{{ is_scalar($refundInput[$method] ?? null) ? $refundInput[$method] : '' }}" placeholder="0.00"
                   class="mz-input mt-1 h-10 w-full rounded-xl text-sm">
            <span data-refund-limit="{{ $method }}" class="mt-1 block text-[11px] text-mz-text-muted">
                @if ($maximum !== null) Disponible: ${{ $maximum }} @endif
            </span>
        </label>
    @endforeach
</fieldset>
