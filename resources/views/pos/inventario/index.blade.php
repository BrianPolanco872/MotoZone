@extends('layouts.admin')

@section('title', 'Inventario')
@section('subtitle', 'Escaneo y productos bajos en inventario')

@section('content')
    <div class="mb-6 flex flex-col gap-3 border-b border-mz-border-light pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
            <h2 class="font-display text-2xl font-bold uppercase tracking-tight text-mz-text-primary">Inventario</h2>
            <p class="mt-1 text-sm text-mz-text-muted">Escanea un producto o revisa las existencias bajas.</p>
            <p class="mt-2 inline-flex items-center rounded-full bg-mz-bg-surface-2 px-3 py-1 text-xs font-semibold text-mz-text-secondary">
                <span class="tabular-nums">Cantidad en existencia: {{ number_format($totalProducts) }}</span>
            </p>
        </div>
        <a href="{{ route('pos.index') }}" class="x-button x-button-secondary size-sm w-full justify-center sm:w-auto">Volver al punto de venta</a>
    </div>

    @if ($errors->any())
        <div class="mz-alert mz-alert-error mb-4">
            <ul class="list-inside list-disc">
                @foreach ($errors->all() as $error)
                    <li>{{ $error }}</li>
                @endforeach
            </ul>
        </div>
    @endif

    <div id="inventory-app" data-low-url="{{ route('pos.inventario.low') }}">
        <div class="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap" role="tablist" aria-label="Secciones de inventario">
            <button type="button" id="inventory-tab-add" role="tab" aria-controls="inventory-panel-add" aria-selected="true" data-inventory-tab="add" class="x-button x-button-primary size-sm w-full justify-center sm:w-auto">Agregar</button>
            <button type="button" id="inventory-tab-low" role="tab" aria-controls="inventory-panel-low" aria-selected="false" data-inventory-tab="low" class="x-button x-button-secondary size-sm w-full justify-center sm:w-auto">Productos bajos en Inventario</button>
        </div>

        <section id="inventory-panel-add" role="tabpanel" aria-labelledby="inventory-tab-add" data-inventory-panel="add" class="mz-card mz-card-padded">
            <h3 class="text-lg font-semibold text-mz-text-primary">Agregar producto por código</h3>
            <p class="mt-1 text-xs text-mz-text-muted">Escanea el código de barras: si el producto existe se abre su edición; si no existe, se abre el alta con el código precargado.</p>

            <form id="inventory-scan-form" method="POST" action="{{ route('pos.inventario.scan') }}" class="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                @csrf
                <div class="min-w-0 flex-1">
                    <label for="inventory-barcode" class="mb-1 block text-xs font-semibold uppercase tracking-[0.12em] text-mz-text-muted">Código del Producto</label>
                    <input id="inventory-barcode" name="barcode" type="text" autofocus autocomplete="off" required value="{{ old('barcode') }}" class="mz-input font-mono" placeholder="Escanea o escribe el código">
                </div>
                <button id="inventory-scan-submit" type="submit" class="x-button x-button-primary size-md w-full justify-center sm:w-auto">Buscar / Agregar</button>
            </form>
        </section>

        <section id="inventory-panel-low" role="tabpanel" aria-labelledby="inventory-tab-low" data-inventory-panel="low" class="hidden">
            <div class="mz-card overflow-hidden">
                <div class="border-b border-mz-border-light p-4">
                    <h3 class="text-lg font-semibold text-mz-text-primary">Productos bajos en Inventario</h3>
                    <p class="mt-1 text-xs text-mz-text-muted">Productos con existencia en o por debajo de su mínimo (o de 5 cuando no tienen mínimo configurado).</p>

                    <form id="inventory-low-filter" method="GET" action="{{ route('pos.inventario.low') }}" class="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center" role="search">
                        <div class="relative min-w-0 flex-1">
                            <x-icon name="search" class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-mz-text-muted" />
                            <input id="inventory-low-query" name="q" type="search" autocomplete="off" class="mz-input h-10 w-full pl-9" placeholder="Nombre, SKU o código de barras" aria-label="Buscar productos bajos en inventario">
                        </div>
                        <div class="grid grid-cols-2 gap-2 sm:flex">
                            <button type="submit" class="x-button x-button-primary size-sm justify-center">Buscar</button>
                            <button type="button" id="inventory-low-clear" class="x-button x-button-secondary size-sm justify-center">Limpiar</button>
                        </div>
                    </form>
                </div>

                <div id="inventory-low-scroll" class="max-h-[calc(100dvh-260px)] overflow-y-auto">
                    <table class="w-full table-fixed text-sm">
                        <thead class="sticky top-0 z-10 bg-mz-bg-surface">
                            <tr class="border-b border-mz-border-light text-xs uppercase text-mz-text-muted">
                                <th class="w-[22%] px-2 py-2 text-left sm:w-[18%] sm:px-3 md:w-[14%]">Código</th>
                                <th class="px-2 py-2 text-left sm:px-3">Descripción del Producto</th>
                                <th class="w-[18%] px-2 py-2 text-right sm:w-[15%] sm:px-3 md:w-[12%] lg:w-[11%]">Precio Venta</th>
                                <th class="hidden w-[16%] px-2 py-2 text-left sm:px-3 md:table-cell lg:w-[17%]">Departamento</th>
                                <th class="w-[14%] px-2 py-2 text-right sm:w-[12%] sm:px-3 md:w-[9%]">Existencia</th>
                                <th class="hidden w-[10%] px-2 py-2 text-right sm:px-3 md:table-cell lg:w-[9%]">Inv. Mínimo</th>
                                <th class="w-[14%] px-2 py-2 text-right sm:w-[12%] sm:px-3 md:w-[9%] lg:w-[8%]">Editar</th>
                            </tr>
                        </thead>
                        <tbody id="inventory-low-body" class="divide-y divide-mz-border-light"></tbody>
                    </table>

                    <p id="inventory-low-empty" class="hidden px-4 py-8 text-center text-sm text-mz-text-muted">No hay productos bajos en inventario.</p>
                    <div id="inventory-low-error" class="hidden px-4 py-6 text-center text-sm text-mz-error">
                        No se pudieron cargar los productos.
                        <button type="button" id="inventory-low-retry" class="font-semibold underline">Reintentar</button>
                    </div>
                    <div id="inventory-low-loading" class="hidden px-4 py-4 text-center text-xs text-mz-text-muted">Cargando más productos…</div>
                    <div id="inventory-low-sentinel" class="h-1" aria-hidden="true"></div>
                </div>
            </div>
        </section>
    </div>
@endsection
