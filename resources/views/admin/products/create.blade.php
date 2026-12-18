@extends('layouts.admin')

@section('title', 'Nuevo producto')
@section('subtitle', 'Agrega una pieza al inventario')

@section('content')
    @include('admin.products.partials.back-to-origin')

    <div class="max-w-5xl">
        @include('admin.products.partials.form', [
            'product' => $product,
            'action' => route('admin.products.store', array_filter(['from' => request('from')])),
            'method' => 'POST',
            'submitLabel' => 'Crear producto',
        ])
    </div>
@endsection
