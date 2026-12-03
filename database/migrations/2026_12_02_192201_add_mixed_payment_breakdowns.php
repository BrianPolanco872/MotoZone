<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('sales', function (Blueprint $table): void {
            $table->json('payment_breakdown')->nullable();
            $table->foreignId('charged_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->index(['charged_by', 'paid_at']);
        });

        Schema::table('customer_credits', function (Blueprint $table): void {
            $table->foreignId('sale_id')->nullable()->unique()->constrained()->restrictOnDelete();
        });

        Schema::table('sale_returns', function (Blueprint $table): void {
            $table->json('refund_breakdown')->nullable();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (DB::table('sales')->whereNotNull('payment_breakdown')->exists()
            || DB::table('customer_credits')->whereNotNull('sale_id')->exists()
            || DB::table('sale_returns')->whereNotNull('refund_breakdown')->exists()) {
            throw new RuntimeException('No se pueden revertir las columnas: existen cobros mixtos, adeudos o devoluciones registrados.');
        }

        Schema::table('sale_returns', function (Blueprint $table): void {
            $table->dropColumn('refund_breakdown');
        });

        Schema::table('customer_credits', function (Blueprint $table): void {
            $table->dropForeign(['sale_id']);
            $table->dropUnique(['sale_id']);
            $table->dropColumn('sale_id');
        });

        Schema::table('sales', function (Blueprint $table): void {
            $table->dropForeign(['charged_by']);
            $table->dropIndex(['charged_by', 'paid_at']);
            $table->dropColumn(['charged_by', 'payment_breakdown']);
        });
    }
};
