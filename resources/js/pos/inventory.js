const inventoryRoot = document.getElementById('inventory-app');

if (inventoryRoot) {
    const tabs = Array.from(inventoryRoot.querySelectorAll('[data-inventory-tab]'));
    const panels = Array.from(inventoryRoot.querySelectorAll('[data-inventory-panel]'));
    const barcodeInput = document.getElementById('inventory-barcode');
    const scanForm = document.getElementById('inventory-scan-form');
    const scanSubmit = document.getElementById('inventory-scan-submit');
    const scrollBox = document.getElementById('inventory-low-scroll');
    const lowBody = document.getElementById('inventory-low-body');
    const empty = document.getElementById('inventory-low-empty');
    const error = document.getElementById('inventory-low-error');
    const retry = document.getElementById('inventory-low-retry');
    const loading = document.getElementById('inventory-low-loading');
    const sentinel = document.getElementById('inventory-low-sentinel');
    const lowFilter = document.getElementById('inventory-low-filter');
    const lowQuery = document.getElementById('inventory-low-query');
    const lowClear = document.getElementById('inventory-low-clear');
    const lowUrl = inventoryRoot.dataset.lowUrl;
    const money = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const quantity = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 });
    const escapeHtml = (value) => String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');

    let page = 0;
    let hasMore = true;
    let loadingPage = false;
    let started = false;
    let loaded = false;
    let submitLocked = false;
    let query = '';
    let requestToken = 0;

    const rowHtml = (product) => {
        const stock = Number(product.stock) || 0;
        const stockClass = stock <= 0
            ? 'font-bold text-mz-error'
            : 'font-semibold text-mz-warning';

        return `
            <tr>
                <td class="break-all px-2 py-2 align-middle font-mono text-[11px] text-mz-text-secondary sm:px-3 sm:text-xs">${escapeHtml(product.code)}</td>
                <td class="px-2 py-2 align-middle text-xs text-mz-text-primary sm:px-3 sm:text-sm">
                    <span class="line-clamp-2 break-words">${escapeHtml(product.name)}</span>
                </td>
                <td class="whitespace-nowrap px-2 py-2 text-right align-middle tabular-nums text-xs text-mz-text-primary sm:px-3 sm:text-sm">$${money.format(Number(product.price) || 0)}</td>
                <td class="hidden px-2 py-2 align-middle text-xs text-mz-text-secondary sm:px-3 md:table-cell">
                    <span class="line-clamp-2 break-words">${escapeHtml(product.category_name)}</span>
                </td>
                <td class="whitespace-nowrap px-2 py-2 text-right align-middle tabular-nums text-xs sm:px-3 sm:text-sm ${stockClass}">${quantity.format(stock)}</td>
                <td class="hidden whitespace-nowrap px-2 py-2 text-right align-middle tabular-nums text-xs text-mz-text-secondary sm:px-3 sm:text-sm md:table-cell">${quantity.format(Number(product.min_stock) || 0)}</td>
                <td class="whitespace-nowrap px-2 py-2 text-right align-middle sm:px-3">
                    <a href="${escapeHtml(product.edit_url)}" class="text-xs font-semibold text-mz-accent-primary hover:underline">Editar</a>
                </td>
            </tr>
        `;
    };

    const lowFetchUrl = (nextPage) => {
        const params = new URLSearchParams({ page: String(nextPage) });

        if (query !== '') {
            params.set('q', query);
        }

        return `${lowUrl}?${params.toString()}`;
    };

    const loadNext = async () => {
        if (loadingPage || !hasMore || !lowUrl) {
            return;
        }

        const token = requestToken;
        loadingPage = true;
        error?.classList.add('hidden');
        loading?.classList.remove('hidden');

        try {
            const response = await fetch(lowFetchUrl(page + 1), {
                headers: { Accept: 'application/json' },
            });

            if (!response.ok) {
                throw new Error('No se pudieron cargar los productos.');
            }

            const payload = await response.json();

            if (token !== requestToken) {
                return;
            }

            page = Number(payload.page) || page + 1;
            const products = Array.isArray(payload.data) ? payload.data : [];

            if (products.length > 0) {
                lowBody?.insertAdjacentHTML('beforeend', products.map(rowHtml).join(''));
                loaded = true;
            }

            hasMore = products.length > 0 && Boolean(payload.has_more);
            empty?.classList.toggle('hidden', loaded || hasMore);
        } catch {
            if (token === requestToken) {
                error?.classList.remove('hidden');
            }
        } finally {
            if (token === requestToken) {
                loadingPage = false;
                loading?.classList.add('hidden');
            }
        }

        if (token !== requestToken || (error && !error.classList.contains('hidden'))) {
            return;
        }

        if (hasMore && scrollBox && sentinel) {
            const boxRect = scrollBox.getBoundingClientRect();
            const sentinelRect = sentinel.getBoundingClientRect();

            if (sentinelRect.top <= boxRect.bottom + 200) {
                queueMicrotask(loadNext);
            }
        }
    };

    const resetAndLoad = () => {
        requestToken += 1;
        page = 0;
        hasMore = true;
        loadingPage = false;
        started = true;
        loaded = false;

        if (lowBody) {
            lowBody.innerHTML = '';
        }

        empty?.classList.add('hidden');
        error?.classList.add('hidden');
        loading?.classList.add('hidden');

        if (scrollBox) {
            scrollBox.scrollTop = 0;
        }

        loadNext();
    };

    const showTab = (name) => {
        tabs.forEach((button) => {
            const active = button.dataset.inventoryTab === name;
            button.classList.toggle('x-button-primary', active);
            button.classList.toggle('x-button-secondary', !active);
            button.setAttribute('aria-selected', active ? 'true' : 'false');
        });

        panels.forEach((panel) => {
            panel.classList.toggle('hidden', panel.dataset.inventoryPanel !== name);
        });

        if (name === 'add') {
            barcodeInput?.focus();
            return;
        }

        if (name === 'low' && !started) {
            started = true;
            loadNext();
        }
    };

    tabs.forEach((button) => {
        button.addEventListener('click', () => showTab(button.dataset.inventoryTab));
    });

    lowFilter?.addEventListener('submit', (event) => {
        event.preventDefault();
        query = lowQuery?.value.trim() ?? '';
        if (empty) {
            empty.textContent = query !== ''
                ? 'No hay productos bajos que coincidan con la búsqueda.'
                : 'No hay productos bajos en inventario.';
        }
        resetAndLoad();
    });

    lowClear?.addEventListener('click', () => {
        if (lowQuery) {
            lowQuery.value = '';
            lowQuery.focus();
        }
        query = '';
        if (empty) {
            empty.textContent = 'No hay productos bajos en inventario.';
        }
        resetAndLoad();
    });

    scanForm?.addEventListener('submit', (event) => {
        if (submitLocked) {
            event.preventDefault();
            return;
        }

        submitLocked = true;
        if (scanSubmit) {
            scanSubmit.disabled = true;
        }
    });

    window.addEventListener('pageshow', () => {
        submitLocked = false;
        if (scanSubmit) {
            scanSubmit.disabled = false;
        }
    });

    retry?.addEventListener('click', loadNext);

    if (scrollBox && sentinel && 'IntersectionObserver' in window) {
        new IntersectionObserver((entries) => {
            if (started && entries.some((entry) => entry.isIntersecting)) {
                loadNext();
            }
        }, { root: scrollBox, rootMargin: '150px 0px' }).observe(sentinel);
    }

    showTab('add');
}
