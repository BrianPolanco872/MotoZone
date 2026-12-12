export function initAdminProductsIndex(doc = document, navigate = (url) => window.location.assign(url)) {
    const tbody = doc.getElementById('admin-products-tbody');
    if (!tbody) {
        return null;
    }

    const searchInput = doc.getElementById('admin-search');
    let selectedProductIndex = -1;

    const getRows = () => Array.from(tbody.querySelectorAll('tr[data-product-row]'));

    const syncSelection = (scroll = false) => {
        const rows = getRows();
        if (rows.length === 0) {
            selectedProductIndex = -1;
            return;
        }

        if (selectedProductIndex >= rows.length) {
            selectedProductIndex = rows.length - 1;
        }

        rows.forEach((row, index) => {
            const active = index === selectedProductIndex;
            row.classList.toggle('bg-mz-accent-primary/10', active);
            row.classList.toggle('ring-1', active);
            row.classList.toggle('ring-inset', active);
            row.classList.toggle('ring-mz-accent-primary/40', active);
            row.classList.toggle('hover:bg-mz-bg-surface-2', !active);
            row.setAttribute?.('aria-selected', active ? 'true' : 'false');
        });

        if (scroll && selectedProductIndex >= 0) {
            rows[selectedProductIndex]?.scrollIntoView?.({ block: 'nearest' });
        }
    };

    const resetSelection = () => {
        if (selectedProductIndex !== -1) {
            selectedProductIndex = -1;
            syncSelection(false);
        }
    };

    searchInput?.addEventListener('input', resetSelection);
    searchInput?.addEventListener('change', resetSelection);

    tbody.addEventListener('mouseover', (event) => {
        const row = event.target?.closest?.('tr[data-product-row]');
        if (!row) {
            return;
        }

        const index = getRows().indexOf(row);
        if (index !== -1 && index !== selectedProductIndex) {
            selectedProductIndex = index;
            syncSelection(false);
        }
    });

    doc.addEventListener('keydown', (event) => {
        if (event.defaultPrevented) {
            return;
        }

        if (doc.querySelector?.('dialog[open]') || doc.querySelector?.('details[data-dismissable][open]')) {
            return;
        }

        const target = event.target;
        if (target?.closest?.('details[open]')) {
            return;
        }

        const tag = target?.tagName;
        if (
            target?.isContentEditable
            || tag === 'SELECT'
            || tag === 'TEXTAREA'
            || (tag === 'INPUT' && target !== searchInput)
        ) {
            return;
        }

        const rows = getRows();
        if (rows.length === 0) {
            return;
        }

        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            selectedProductIndex = event.key === 'ArrowDown'
                ? (selectedProductIndex < 0 ? 0 : Math.min(selectedProductIndex + 1, rows.length - 1))
                : (selectedProductIndex <= 0 ? 0 : selectedProductIndex - 1);
            syncSelection(true);
            return;
        }

        if (event.key === 'Enter' && selectedProductIndex >= 0) {
            if (target !== searchInput && (tag === 'A' || tag === 'BUTTON' || tag === 'SUMMARY')) {
                return;
            }

            const activeRow = rows[selectedProductIndex];
            const editUrl = activeRow?.dataset?.editUrl;
            if (editUrl) {
                event.preventDefault();
                navigate(editUrl);
            }
        }
    });

    return {
        getSelectedIndex: () => selectedProductIndex,
    };
}

if (typeof document !== 'undefined') {
    initAdminProductsIndex(document);
}
