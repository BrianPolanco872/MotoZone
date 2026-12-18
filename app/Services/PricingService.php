<?php

namespace App\Services;

use App\Models\Product;
use App\Models\User;

class PricingService
{
    /**
     * Resolve the unit price the server will charge for a product.
     *
     * @return array{unit_price: float, overridden: bool, wholesale: bool}
     */
    public function resolveUnitPrice(Product $product, User $user, bool $wholesale = false, ?float $requestedPrice = null, int|float|string|null $quantity = null): array
    {
        $catalogPrice = (float) $product->price;
        $wholesalePrice = $product->wholesalePrice();
        $promotionPrice = $product->promotionPriceFor($quantity);

        $useWholesale = $wholesale && $wholesalePrice !== null && $user->can('pos.wholesale');
        // Precedencia: precio manual autorizado > promoción vigente > mayoreo > catálogo.
        $defaultPrice = $promotionPrice ?? ($useWholesale ? $wholesalePrice : $catalogPrice);

        if ($requestedPrice !== null && $user->can('pos.price.edit')) {
            $requestedPrice = round($requestedPrice, 2);

            if ($requestedPrice >= 0 && abs($requestedPrice - $defaultPrice) > 0.0001) {
                return [
                    'unit_price' => $requestedPrice,
                    'overridden' => true,
                    'wholesale' => $useWholesale,
                ];
            }
        }

        return [
            'unit_price' => round($defaultPrice, 2),
            'overridden' => false,
            'wholesale' => $useWholesale,
        ];
    }

    /**
     * Apply a selective discount to the active unit price (manual, wholesale or catalog).
     */
    public function applyDiscount(float $unitPrice, float $percent): float
    {
        return round($unitPrice * (1 - max(0, min(100, $percent)) / 100), 2);
    }

    /**
     * Split a tax-inclusive line total into subtotal and tax.
     *
     * @return array{line_total: float, line_subtotal: float, tax_amount: float}
     */
    public function lineAmounts(float $unitPrice, int|float $quantity, float $taxRate): array
    {
        $lineTotal = round($unitPrice * $quantity, 2);
        $divisor = 1 + max(0, $taxRate);
        $lineSubtotal = round($lineTotal / $divisor, 2);

        return [
            'line_total' => $lineTotal,
            'line_subtotal' => $lineSubtotal,
            'tax_amount' => round($lineTotal - $lineSubtotal, 2),
        ];
    }
}
