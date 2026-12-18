const searchInput = document.getElementById('promo-product-search');

if (searchInput) {
    const results = document.getElementById('promo-product-results');
    const productId = document.getElementById('promo-product-id');
    const productError = document.getElementById('promo-product-error');
    const normalPrice = document.getElementById('promo-price-normal');
    const costPrice = document.getElementById('promo-price-cost');
    const form = document.getElementById('promotion-form');
    const money = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const escapeHtml = (value) => String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
    let matches = [];
    let timer = null;
    let version = 0;

    const closeResults = () => {
        results.innerHTML = '';
        matches = [];
        results.classList.add('hidden');
    };

    const clearProduct = () => {
        productId.value = '';
        normalPrice.textContent = '—';
        costPrice.textContent = '—';
    };

    const chooseProduct = (product) => {
        productId.value = String(product.id);
        searchInput.value = product.barcode ? `${product.name} · ${product.barcode}` : product.name;
        normalPrice.textContent = `$${money.format(Number(product.price) || 0)}`;
        costPrice.textContent = `$${money.format(Number(product.cost) || 0)}`;
        productError.classList.add('hidden');
        closeResults();
    };

    searchInput.addEventListener('input', () => {
        clearProduct();
        productError.classList.add('hidden');
        clearTimeout(timer);
        const term = searchInput.value.trim();
        if (term === '') {
            closeResults();
            return;
        }

        timer = setTimeout(async () => {
            const current = ++version;
            try {
                const response = await fetch(`${searchInput.dataset.searchUrl}?q=${encodeURIComponent(term)}`, {
                    headers: { Accept: 'application/json' },
                });
                if (!response.ok) {
                    closeResults();
                    return;
                }
                const { products = [] } = await response.json();
                if (current !== version) {
                    return;
                }
                matches = products;
                results.innerHTML = products.map((product, index) => `
                    <button type="button" data-promo-product="${index}" class="flex w-full flex-col gap-0.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-mz-bg-surface-2">
                        <span class="font-semibold text-mz-text-primary">${escapeHtml(product.name)}</span>
                        <span class="font-mono text-[11px] text-mz-text-muted">${escapeHtml(product.barcode || product.sku || 'S/C')}</span>
                        <span class="text-xs text-mz-text-secondary">Normal: $${money.format(Number(product.price) || 0)} · Costo: $${money.format(Number(product.cost) || 0)}</span>
                    </button>
                `).join('');
                results.classList.toggle('hidden', products.length === 0);
            } catch {
                closeResults();
            }
        }, 250);
    });

    results.addEventListener('click', (event) => {
        const button = event.target.closest('[data-promo-product]');
        if (!button) {
            return;
        }
        const product = matches[Number(button.dataset.promoProduct)];
        if (product) {
            chooseProduct(product);
        }
    });

    document.addEventListener('click', (event) => {
        if (event.target !== searchInput && !results.contains(event.target)) {
            closeResults();
        }
    });

    form?.addEventListener('submit', (event) => {
        if (!productId.value) {
            event.preventDefault();
            productError.classList.remove('hidden');
            searchInput.focus();
        }
    });
}

const productModal = document.getElementById('promo-product-modal');

if (productModal) {
    const title = document.getElementById('promo-modal-title');
    const hint = document.getElementById('promo-modal-hint');
    const closeButton = document.getElementById('promo-modal-close');
    const modalForm = document.getElementById('promo-modal-form');
    const modalSearch = document.getElementById('promo-modal-search');
    const modalResults = document.getElementById('promo-modal-results');
    const modalError = document.getElementById('promo-modal-error');
    const actionButtons = document.querySelectorAll('[data-product-action]');
    const { searchUrl, editUrl, indexUrl } = productModal.dataset;
    const escapeHtml = (value) => String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
    let matches = [];
    let timer = null;
    let version = 0;
    let mode = 'edit';

    const closeResults = () => {
        modalResults.innerHTML = '';
        matches = [];
        modalResults.classList.add('hidden');
    };

    const hideError = () => {
        modalError.textContent = '';
        modalError.classList.add('hidden');
    };

    const goEdit = (product) => {
        const params = new URLSearchParams({ from: 'promociones' });
        window.location.assign(`${editUrl}/${encodeURIComponent(product.id)}/editar?${params.toString()}`);
    };

    const goDelete = (term) => {
        const params = new URLSearchParams({ search: term, from: 'promociones' });
        window.location.assign(`${indexUrl}?${params.toString()}`);
    };

    const openModal = (nextMode) => {
        mode = nextMode;
        modalSearch.value = '';
        hideError();
        closeResults();
        title.textContent = mode === 'delete' ? 'Eliminar producto' : 'Modificar producto';
        hint.textContent = mode === 'delete'
            ? 'Busca o escanea el producto para abrir el listado filtrado y eliminarlo.'
            : 'Escanea un código o escribe el nombre y elige una sugerencia para abrir su edición.';
        productModal.classList.remove('hidden');
        modalSearch.focus();
    };

    const closeModal = () => {
        productModal.classList.add('hidden');
        clearTimeout(timer);
        closeResults();
        hideError();
    };

    const fetchMatches = async (term) => {
        const current = ++version;
        try {
            const response = await fetch(`${searchUrl}?q=${encodeURIComponent(term)}`, {
                headers: { Accept: 'application/json' },
            });
            if (!response.ok) {
                return null;
            }
            const { products = [] } = await response.json();
            return current === version ? products : null;
        } catch {
            return null;
        }
    };

    const renderResults = (products) => {
        matches = products;
        modalResults.innerHTML = products.map((product, index) => `
            <button type="button" data-promo-modal-product="${index}" class="flex w-full flex-col gap-0.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-mz-bg-surface-2">
                <span class="font-semibold text-mz-text-primary">${escapeHtml(product.name)}</span>
                <span class="font-mono text-[11px] text-mz-text-muted">${escapeHtml(product.barcode || product.sku || 'S/C')}</span>
            </button>
        `).join('');
        modalResults.classList.toggle('hidden', products.length === 0);
    };

    actionButtons.forEach((button) => {
        button.addEventListener('click', () => openModal(button.dataset.productAction));
    });

    closeButton?.addEventListener('click', closeModal);
    productModal.addEventListener('click', (event) => {
        if (event.target === productModal) {
            closeModal();
        }
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !productModal.classList.contains('hidden')) {
            closeModal();
        }
    });
    window.addEventListener('pageshow', closeModal);

    modalSearch.addEventListener('input', () => {
        hideError();
        clearTimeout(timer);
        const term = modalSearch.value.trim();
        if (term === '') {
            version += 1;
            closeResults();
            return;
        }

        timer = setTimeout(async () => {
            const products = await fetchMatches(term);
            if (products !== null) {
                renderResults(products);
            }
        }, 250);
    });

    modalResults.addEventListener('click', (event) => {
        const button = event.target.closest('[data-promo-modal-product]');
        if (!button) {
            return;
        }
        const product = matches[Number(button.dataset.promoModalProduct)];
        if (!product) {
            return;
        }
        if (mode === 'delete') {
            goDelete(product.barcode || product.sku || product.name);
            return;
        }
        goEdit(product);
    });

    modalForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const term = modalSearch.value.trim();
        if (term === '') {
            modalSearch.focus();
            return;
        }
        if (mode === 'delete') {
            goDelete(term);
            return;
        }

        clearTimeout(timer);
        const products = await fetchMatches(term);
        if (products === null) {
            hideError();
            modalError.textContent = 'No se pudo buscar el producto.';
            modalError.classList.remove('hidden');
            return;
        }
        renderResults(products);
        const lower = term.toLowerCase();
        const exact = products.find((product) => [product.barcode, product.barcode2, product.sku]
            .filter(Boolean)
            .some((code) => String(code).toLowerCase() === lower));
        const target = exact ?? (products.length === 1 ? products[0] : null);
        if (target) {
            goEdit(target);
            return;
        }
        hideError();
        modalError.textContent = 'Selecciona un producto de las sugerencias.';
        modalError.classList.remove('hidden');
    });
}
