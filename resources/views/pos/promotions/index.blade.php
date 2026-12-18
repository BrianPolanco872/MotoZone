@extends('layouts.admin')

@section('title', 'Promociones')
@section('subtitle', 'Promociones por rango de cantidad')

@section('content')
    <div class="mb-6 flex flex-col gap-3 border-b border-mz-border-light pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
            <h2 class="font-display text-2xl font-bold uppercase tracking-tight text-mz-text-primary">Promociones</h2>
            <p class="mt-1 text-sm text-mz-text-muted">Aplica un precio unitario especial según la cantidad vendida de un producto.</p>
        </div>
        <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <a href="{{ route('pos.index') }}" class="x-button x-button-secondary size-sm justify-center">Volver al punto de venta</a>
            <div class="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
                <a href="{{ route('admin.products.create', ['from' => 'promociones']) }}" class="x-button x-button-primary size-sm inline-flex items-center justify-center gap-2 whitespace-nowrap">
                    <x-icon name="plus" class="size-4" />
                    Nuevo producto
                </a>
                <button type="button" class="x-button size-sm inline-flex items-center justify-center gap-2 whitespace-nowrap bg-blue-600 text-white hover:bg-blue-700 focus:ring-blue-600" data-product-action="edit">
                    <x-icon name="pencil" class="size-4" />
                    Editar producto
                </button>
                <button type="button" class="x-button size-sm inline-flex items-center justify-center gap-2 whitespace-nowrap bg-red-600 text-white hover:bg-red-700 focus:ring-red-600" data-product-action="delete">
                    <x-icon name="trash" class="size-4" />
                    Eliminar producto
                </button>
            </div>
        </div>
    </div>

    @if ($errors->any())
        <div class="mz-alert mz-alert-error mb-4">
            <p class="font-semibold">No se guardó el cambio:</p>
            <ul class="mt-1 list-inside list-disc">
                @foreach ($errors->all() as $error)
                    <li>{{ $error }}</li>
                @endforeach
            </ul>
        </div>
    @endif

    <div class="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section class="mz-card mz-card-padded lg:col-span-1">
            <h3 class="text-lg font-semibold text-mz-text-primary">Nueva promoción</h3>
            <p class="mt-1 text-xs text-mz-text-muted">Solo puede haber una promoción activa por rango de cantidad de cada producto.</p>

            <form id="promotion-form" method="POST" action="{{ route('pos.promotions.store') }}" class="mt-4 flex flex-col gap-4">
                @csrf

                <div>
                    <label for="name" class="mb-1 block text-xs font-semibold uppercase tracking-[0.12em] text-mz-text-muted">Nombre de la Promoción</label>
                    <input id="name" name="name" type="text" maxlength="150" required value="{{ old('name') }}" class="mz-input" placeholder="Ej. Precio mayoreo aceite">
                </div>

                <div class="relative">
                    <label for="promo-product-search" class="mb-1 block text-xs font-semibold uppercase tracking-[0.12em] text-mz-text-muted">Código de Barras / Buscador de producto</label>
                    <input id="promo-product-search" type="search" autocomplete="off" class="mz-input"
                           placeholder="Nombre, SKU o código de barras"
                           data-search-url="{{ route('pos.promotions.products') }}">
                    <input id="promo-product-id" name="product_id" type="hidden" value="{{ old('product_id') }}">
                    <div id="promo-product-results" class="mz-card absolute inset-x-0 z-20 mt-1 hidden max-h-64 overflow-y-auto p-1" role="listbox"></div>
                    <p id="promo-product-error" class="mt-1 hidden text-xs font-semibold text-mz-error">Selecciona un producto de las sugerencias.</p>
                </div>

                <div class="grid grid-cols-1 gap-1 rounded-lg border border-mz-border-light bg-mz-bg-surface-2 p-3 text-sm">
                    <p class="text-mz-text-secondary">Precio Normal: <span id="promo-price-normal" class="font-semibold text-mz-text-primary">—</span></p>
                    <p class="text-mz-text-secondary">Precio Costo: <span id="promo-price-cost" class="font-semibold text-mz-text-primary">—</span></p>
                </div>

                <div class="grid grid-cols-2 gap-3">
                    <div>
                        <label for="min_qty" class="mb-1 block text-xs font-semibold uppercase tracking-[0.12em] text-mz-text-muted">Cuando la cantidad vaya desde</label>
                        <input id="min_qty" name="min_qty" type="number" step="0.001" min="0.001" required value="{{ old('min_qty') }}" class="mz-input" placeholder="0.000">
                    </div>
                    <div>
                        <label for="max_qty" class="mb-1 block text-xs font-semibold uppercase tracking-[0.12em] text-mz-text-muted">hasta</label>
                        <input id="max_qty" name="max_qty" type="number" step="0.001" min="0.001" required value="{{ old('max_qty') }}" class="mz-input" placeholder="0.000">
                    </div>
                </div>

                <div>
                    <label for="promo_unit_price" class="mb-1 block text-xs font-semibold uppercase tracking-[0.12em] text-mz-text-muted">Usar precio unitario</label>
                    <input id="promo_unit_price" name="promo_unit_price" type="number" step="0.01" min="0" required value="{{ old('promo_unit_price', '0.00') }}" class="mz-input" placeholder="0.00">
                </div>

                <button type="submit" class="x-button x-button-primary size-md">Guardar Nueva Promoción</button>
            </form>
        </section>

        <section class="min-w-0 lg:col-span-2">
            <div class="mz-card mz-card-padded">
                <h3 class="text-lg font-semibold text-mz-text-primary">Promociones vigentes</h3>
                <p class="mt-1 text-xs text-mz-text-muted">El precio se aplica automáticamente en el POS cuando la cantidad del producto está dentro del rango.</p>

                <div class="mt-4 overflow-x-auto">
                    <table class="w-full text-sm">
                        <thead>
                            <tr class="border-b border-mz-border-light text-xs uppercase text-mz-text-muted">
                                <th class="py-2 pr-3 text-left">Nombre de la Promoción</th>
                                <th class="py-2 pr-3 text-left">Código Producto</th>
                                <th class="py-2 pr-3 text-right">Desde</th>
                                <th class="py-2 pr-3 text-right">Hasta</th>
                                <th class="py-2 pr-3 text-right">Precio Promoción</th>
                                <th class="py-2 text-right">Acciones</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-mz-border-light">
                            @forelse ($promotions as $promotion)
                                <tr class="{{ $promotion->is_active ? '' : 'opacity-60' }}">
                                    <td class="py-3 pr-3 align-top">
                                        <p class="font-semibold text-mz-text-primary">{{ $promotion->name }}</p>
                                        <p class="text-xs text-mz-text-muted">{{ $promotion->product?->name ?? 'Producto eliminado' }}</p>
                                        @unless ($promotion->is_active)
                                            <span class="mt-1 inline-block rounded bg-mz-bg-surface-2 px-1.5 py-0.5 text-[10px] font-bold uppercase text-mz-text-muted">Inactiva</span>
                                        @endunless
                                    </td>
                                    <td class="py-3 pr-3 align-top font-mono text-xs text-mz-text-secondary">
                                        {{ $promotion->product?->barcode ?: ($promotion->product?->sku ?: '—') }}
                                    </td>
                                    <td class="py-3 pr-3 text-right align-top tabular-nums text-mz-text-secondary">{{ \App\Support\Quantity::format((float) $promotion->min_qty) }}</td>
                                    <td class="py-3 pr-3 text-right align-top tabular-nums text-mz-text-secondary">{{ \App\Support\Quantity::format((float) $promotion->max_qty) }}</td>
                                    <td class="py-3 pr-3 text-right align-top font-semibold tabular-nums text-mz-accent-primary">${{ number_format($promotion->promo_unit_price_cents / 100, 2) }}</td>
                                    <td class="py-3 align-top">
                                        <div class="flex flex-wrap justify-end gap-1.5">
                                            <form method="POST" action="{{ route('pos.promotions.toggle', $promotion) }}">
                                                @csrf
                                                <button type="submit" class="x-button x-button-secondary size-xs">
                                                    {{ $promotion->is_active ? 'Desactivar' : 'Activar' }}
                                                </button>
                                            </form>
                                            <form method="POST" action="{{ route('pos.promotions.destroy', $promotion) }}" onsubmit="return confirm('¿Eliminar la promoción «{{ $promotion->name }}»?');">
                                                @csrf
                                                @method('DELETE')
                                                <button type="submit" class="x-button x-button-danger size-xs">Eliminar</button>
                                            </form>
                                        </div>
                                    </td>
                                </tr>
                            @empty
                                <tr>
                                    <td colspan="6" class="py-6 text-center text-sm text-mz-text-muted">Todavía no hay promociones registradas.</td>
                                </tr>
                            @endforelse
                        </tbody>
                    </table>
                </div>
            </div>
        </section>
    </div>

    <div id="promo-product-modal" class="mz-modal-overlay hidden"
         data-search-url="{{ route('pos.promotions.products') }}"
         data-edit-url="{{ url('/admin/productos') }}"
         data-index-url="{{ route('admin.products.index') }}">
        <div class="mz-modal w-[calc(100%-2rem)] max-w-md" role="dialog" aria-modal="true" aria-labelledby="promo-modal-title">
            <div class="flex items-start justify-between gap-3">
                <div>
                    <h3 id="promo-modal-title" class="text-base font-semibold text-mz-text-primary"></h3>
                    <p id="promo-modal-hint" class="mt-0.5 text-xs text-mz-text-muted"></p>
                </div>
                <button type="button" id="promo-modal-close" class="x-button x-button-secondary size-xs justify-center" aria-label="Cerrar">Cerrar</button>
            </div>

            <form id="promo-modal-form" class="relative mt-3" role="search">
                <input id="promo-modal-search" type="search" autocomplete="off" autofocus class="mz-input"
                       placeholder="Nombre, SKU o código de barras" aria-label="Buscar producto">
                <div id="promo-modal-results" class="mz-card absolute inset-x-0 z-20 mt-1 hidden max-h-64 overflow-y-auto p-1" role="listbox"></div>
                <p id="promo-modal-error" class="mt-1 hidden text-xs font-semibold text-mz-error"></p>
            </form>
        </div>
    </div>
@endsection
