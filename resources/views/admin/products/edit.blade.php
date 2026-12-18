@extends('layouts.admin')

@section('title', 'Editar producto')
@section('subtitle', 'Actualiza la información de la pieza')

@section('content')
    @include('admin.products.partials.back-to-origin')

    <div class="max-w-5xl">
        @include('admin.products.partials.form', [
            'product' => $product,
            'action' => route('admin.products.update', ['product' => $product, ...array_filter(['from' => request('from')])]),
            'method' => 'PUT',
            'submitLabel' => 'Guardar cambios',
        ])
    </div>
@endsection
