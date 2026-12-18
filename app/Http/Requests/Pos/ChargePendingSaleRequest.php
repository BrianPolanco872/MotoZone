<?php

namespace App\Http\Requests\Pos;

class ChargePendingSaleRequest extends MixedPaymentRequest
{
    protected function prepareForValidation(): void
    {
        $this->merge([
            'amount_paid' => $this->filled('amount_paid') ? (float) $this->input('amount_paid') : null,
            'payment_method' => $this->input('payment_method', 'cash'),
        ]);
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            'amount_paid' => ['nullable', 'numeric', 'min:0'],
            'payment_method' => ['nullable', 'string', 'in:cash,card,transfer,mixed'],
            'notes' => ['nullable', 'string', 'max:500'],
            ...$this->mixedPaymentRules(true),
        ];
    }
}
