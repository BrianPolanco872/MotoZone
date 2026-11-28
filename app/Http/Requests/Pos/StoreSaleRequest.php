<?php

namespace App\Http\Requests\Pos;

use App\Support\Quantity;
use Closure;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreSaleRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('pos.sell') ?? false;
    }

    protected function prepareForValidation(): void
    {
        if (! is_array($this->input('items', []))) {
            return;
        }

        $items = collect($this->input('items', []))
            ->map(fn (mixed $item): mixed => ! is_array($item) ? $item : [
                'product_id' => $item['product_id'] ?? null,
                'quantity' => $item['quantity'] ?? null,
                'unit_price' => isset($item['unit_price']) && is_numeric($item['unit_price']) ? (float) $item['unit_price'] : null,
                'wholesale' => filter_var($item['wholesale'] ?? false, FILTER_VALIDATE_BOOLEAN),
                'discount_percent' => isset($item['discount_percent']) && is_numeric($item['discount_percent']) && (float) $item['discount_percent'] > 0 ? (float) $item['discount_percent'] : null,
                'is_custom' => filter_var($item['is_custom'] ?? false, FILTER_VALIDATE_BOOLEAN),
                'custom_name' => $item['custom_name'] ?? null,
                'custom_price' => isset($item['custom_price']) && is_numeric($item['custom_price']) ? (float) $item['custom_price'] : null,
            ])
            ->all();

        $this->merge([
            'items' => $items,
            'status' => $this->input('status', 'paid'),
            'amount_paid' => $this->filled('amount_paid') ? (float) $this->input('amount_paid') : null,
        ]);
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            'items' => ['required', 'array', 'min:1'],
            'items.*' => ['required', 'array'],
            'items.*.product_id' => ['nullable', 'required_unless:items.*.is_custom,true', 'integer', 'min:1'],
            'items.*.is_custom' => ['boolean'],
            'items.*.custom_name' => ['nullable', 'required_if:items.*.is_custom,true', 'string', 'max:255'],
            'items.*.custom_price' => ['nullable', 'required_if:items.*.is_custom,true', 'numeric', 'min:0.01'],
            'items.*.quantity' => ['required', 'numeric', 'min:0.001', 'max:9999', function (string $attribute, mixed $value, Closure $fail): void {
                if (! Quantity::valid($value)) {
                    $fail('La cantidad debe tener como máximo tres decimales.');
                }
            }],
            'items.*.unit_price' => ['nullable', 'numeric', 'min:0'],
            'items.*.wholesale' => ['boolean'],
            'items.*.discount_percent' => ['nullable', 'numeric', 'min:0.01', 'max:100'],
            'status' => ['required', Rule::in(['paid', 'pending'])],
            'amount_paid' => ['nullable', 'numeric', 'min:0'],
            'payment_method' => ['nullable', 'string', 'in:cash,card,transfer,mixed'],
            'idempotency_key' => ['required', 'string', 'max:80'],
            'notes' => ['nullable', 'string', 'max:500'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'items.required' => 'Agrega al menos un producto a la venta.',
            'items.min' => 'Agrega al menos un producto a la venta.',
            'items.*.quantity.min' => 'La cantidad debe ser mayor a cero.',
            'items.*.custom_name.max' => 'El nombre no puede exceder los 255 caracteres.',
            'items.*.custom_price.min' => 'El precio debe ser mayor a cero.',
            'items.*.discount_percent.max' => 'El descuento no puede superar el 100%.',
            'amount_paid.min' => 'El pago no puede ser negativo.',
            'idempotency_key.required' => 'No se pudo identificar la venta. Recarga la página e inténtalo de nuevo.',
        ];
    }
}
