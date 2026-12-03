<?php

namespace App\Http\Requests\Pos;

use Illuminate\Foundation\Http\FormRequest;

abstract class MixedPaymentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('pos.sell') ?? false;
    }

    /**
     * @return array<string, list<string>>
     */
    protected function mixedPaymentRules(bool $charging): array
    {
        if (! $charging || $this->input('payment_method') !== 'mixed') {
            return [];
        }

        $amount = ['sometimes', 'regex:/\A\d{1,10}(?:\.\d{1,2})?\z/'];

        return [
            'payment_breakdown' => ['required', 'array:cash,card,transfer,credit'],
            'payment_breakdown.cash' => $amount,
            'payment_breakdown.card' => $amount,
            'payment_breakdown.transfer' => $amount,
            'payment_breakdown.credit' => $amount,
            'customer_credit_id' => ['nullable', 'integer', 'min:1', 'exists:customer_credits,id', 'prohibits:customer_name,customer_phone'],
            'customer_name' => ['nullable', 'string', 'max:150'],
            'customer_phone' => ['nullable', 'string', 'max:30'],
        ];
    }
}
