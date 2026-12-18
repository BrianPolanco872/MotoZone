<?php

namespace App\Models;

use App\Support\Quantity;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductPromotion extends Model
{
    protected $attributes = [
        'is_active' => true,
    ];

    protected $fillable = [
        'product_id',
        'name',
        'min_qty',
        'max_qty',
        'promo_unit_price_cents',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'min_qty' => 'decimal:3',
            'max_qty' => 'decimal:3',
            'promo_unit_price_cents' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function scopeActive(Builder $query): void
    {
        $query->where('is_active', true);
    }

    public function unitPrice(): float
    {
        return round($this->promo_unit_price_cents / 100, 2);
    }

    public function coversQuantityMilli(int $quantityMilli): bool
    {
        return Quantity::milli($this->min_qty) <= $quantityMilli
            && $quantityMilli <= Quantity::milli($this->max_qty);
    }
}
