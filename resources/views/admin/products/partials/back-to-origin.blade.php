@php
    $originBack = match (request('from')) {
        'promociones' => ['label' => '← Volver a Promociones', 'url' => route('pos.promotions.index')],
        'inventario' => ['label' => '← Volver a Inventario', 'url' => route('pos.inventario.index')],
        'pos' => ['label' => '← Volver al punto de venta', 'url' => route('pos.index')],
        default => null,
    };
@endphp

@if ($originBack)
    <div class="mb-4">
        <a href="{{ $originBack['url'] }}" class="x-button x-button-secondary size-sm w-full justify-center sm:w-auto">
            {{ $originBack['label'] }}
        </a>
    </div>
@endif
