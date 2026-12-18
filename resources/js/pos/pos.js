import numeral from 'numeral';
import { printTicketFrame } from '../ticket-print.js';

const configElement = document.getElementById('pos-config');

if (configElement) {
    const config = JSON.parse(configElement.textContent);
    const permissions = config.permissions;
    const csrf = config.csrf;

    const searchInput = document.getElementById('pos-search');
    const resultsBox = document.getElementById('pos-results');
    const cartBody = document.getElementById('pos-cart-body');
    const cartTable = document.getElementById('pos-cart-table');
    const emptyState = document.getElementById('pos-empty');
    const emptyCell = document.getElementById('pos-empty-cell');
    const cartStore2Heading = document.getElementById('pos-cart-store2-heading');
    const itemsCount = document.getElementById('pos-items-count');
    const totalEl = document.getElementById('pos-total');
    const imageDialog = document.getElementById('product-image-dialog');
    const imagePreview = document.getElementById('product-image-preview');
    const imageTitle = document.getElementById('product-image-title');
    const imageError = document.getElementById('product-image-error');
    let imageTrigger = null;
    const wholesaleToggle = document.getElementById('pos-wholesale');
    const discountSelect = document.getElementById('pos-discount-select');
    const discountCustom = document.getElementById('pos-discount-custom');
    const discountCustomValue = document.getElementById('pos-discount-custom-value');
    const discountCustomApply = document.getElementById('pos-discount-custom-apply');
    const discountCustomCancel = document.getElementById('pos-discount-custom-cancel');
    const discountNotice = document.getElementById('pos-discount-notice');
    const selectAllDiscount = document.getElementById('pos-select-all');
    const errorBox = document.getElementById('pos-error');
    const reopenDayBtn = document.getElementById('pos-reopen-day');
    const pendingBanner = document.getElementById('pending-banner');
    const paymentDialog = document.getElementById('payment-dialog');
    const paymentAmount = document.getElementById('payment-amount');
    const paymentTotal = document.getElementById('payment-total');
    const paymentChange = document.getElementById('payment-change');
    const paymentError = document.getElementById('payment-error');
    const paymentConfirm = document.getElementById('payment-confirm');
    const paymentMethod = document.getElementById('payment-method');
    const paymentMixed = document.getElementById('payment-mixed');
    const paymentRemaining = document.getElementById('payment-remaining');
    const mixedAmountInputs = Object.fromEntries(['cash', 'card', 'transfer', 'credit'].map((method) => [
        method, document.getElementById(`payment-mixed-${method}`),
    ]));
    const paymentCreditFields = document.getElementById('payment-credit-fields');
    const paymentCreditSearchPanel = document.getElementById('payment-credit-search-panel');
    const paymentCreditSearchForm = document.getElementById('payment-credit-search-form');
    const paymentCreditQuery = document.getElementById('payment-credit-query');
    const paymentCreditSearchStatus = document.getElementById('payment-credit-search-status');
    const paymentCreditMatches = document.getElementById('payment-credit-matches');
    const paymentCreditCustomer = document.getElementById('payment-credit-customer');
    const paymentCreditNew = document.getElementById('payment-credit-new');
    const paymentCreditNewFields = document.getElementById('payment-credit-new-fields');
    const paymentCreditName = document.getElementById('payment-credit-name');
    const paymentCreditPhone = document.getElementById('payment-credit-phone');
    const paymentSkipPrint = document.getElementById('payment-pay-skip');
    const paymentNotesToggle = document.getElementById('payment-notes-toggle');
    const paymentNotesGroup = document.getElementById('payment-notes-group');
    const paymentNotes = document.getElementById('payment-notes');
    const paymentItemsSummary = document.getElementById('payment-items-summary');
    const paymentArticlesCount = document.getElementById('payment-articles-count');
    const paymentMethodButtons = Array.from(document.querySelectorAll('[data-payment-method]'));
    let activePaymentMethod = 'cash';
    let creditSearchVersion = 0;
    const cashDialog = document.getElementById('cash-dialog');
    const cashType = document.getElementById('cash-type');
    const cashTitle = document.getElementById('cash-title');
    const cashError = document.getElementById('cash-error');
    const startDayDialog = document.getElementById('start-day-dialog');
    const startDayForm = document.getElementById('start-day-form');
    const startDayAmount = document.getElementById('start-day-amount');
    const startDayError = document.getElementById('start-day-error');

    const daySalesDialog = document.getElementById('day-sales-dialog');
    const daySalesSearch = document.getElementById('day-sales-search');
    const daySalesDate = document.getElementById('day-sales-date');
    const daySalesListRegion = document.getElementById('day-sales-list-region') ?? document.getElementById('day-sales-rows')?.closest('[role="region"]');
    const daySalesRows = document.getElementById('day-sales-rows');
    const daySalesEmpty = document.getElementById('day-sales-empty');
    const daySalesItems = document.getElementById('day-sales-items');
    const daySalesItemsEmpty = document.getElementById('day-sales-items-empty');
    const daySalesCancelled = document.getElementById('day-sales-cancelled');
    const daySalesReturn = document.getElementById('day-sales-return');
    const daySalesCancel = document.getElementById('day-sales-cancel');
    const daySalesPrint = document.getElementById('day-sales-print');
    const dayRefundDialog = document.getElementById('day-refund-dialog');
    const dayRefundForm = document.getElementById('day-refund-form');
    const dayRefundSummary = document.getElementById('day-refund-summary');
    const dayRefundError = document.getElementById('day-refund-error');
    const dayRefundConfirm = document.getElementById('day-refund-confirm');
    const dayRefundBack = document.getElementById('day-refund-back');
    const dayRefundResult = document.getElementById('day-sales-refund-result');
    const refundMethods = ['cash', 'card', 'transfer'];
    let daySales = [];
    let selectedDaySaleId = null;
    let selectedDayItemId = null;
    let daySalesTimer = null;
    let dayRefund = null;

    // Producto común (artículo libre)
    const customProductDialog = document.getElementById('custom-product-dialog');
    const customProductForm = document.getElementById('custom-product-form');
    const customProductName = document.getElementById('custom-product-name');
    const customProductPrice = document.getElementById('custom-product-price');
    const customProductQuantity = document.getElementById('custom-product-quantity');
    const customProductError = document.getElementById('custom-product-error');
    const bulkDialog = document.getElementById('bulk-dialog');
    const bulkForm = document.getElementById('bulk-form');
    const bulkCloseBtn = document.getElementById('bulk-close-btn');
    const bulkName = document.getElementById('bulk-name');
    const bulkPrice = document.getElementById('bulk-price');
    const bulkStockInfo = document.getElementById('bulk-stock-info');
    const bulkAvailableStock = document.getElementById('bulk-available-stock');
    const bulkQuantity = document.getElementById('bulk-quantity');
    const bulkAmount = document.getElementById('bulk-amount');
    const bulkTotal = document.getElementById('bulk-total');
    const bulkError = document.getElementById('bulk-error');
    const bulkCancel = document.getElementById('bulk-cancel');
    const bulkAccept = document.getElementById('bulk-accept');
    let bulkProduct = null;
    let isUpdatingBulk = false;

    // Estado para detectar escáner
    let isScanning = false;
    let scannerBuffer = '';

    const money = new Intl.NumberFormat('es-MX', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });

    const formatMoney = (value) => `$${money.format(Number(value) || 0)}`;
    const round = (value) => Math.round((Number(value) || 0) * 100) / 100;

    // Formatea el monto con separador de miles, sin forzar decimales (respeta "1,000")
    const formatCashAmount = (value) => {
        if (value === null || value === undefined || value === '') return value;
        const num = Number(String(value).replace(/,/g, ''));
        if (!Number.isFinite(num)) return value;
        const str = String(num);
        const [intPart, decPart] = str.split('.');
        const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return decPart !== undefined ? `${formattedInt}.${decPart}` : formattedInt;
    };

    // Devuelve el número plano a partir de un monto formateado (ej. "1,234.56" -> 1234.56)
    const parseCashAmount = (value) => {
        return numeral(value || '0').value();
    };

    const escapeHtml = (value) => String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');

    const uuid = () => {
        if (window.crypto?.randomUUID) {
            return window.crypto.randomUUID();
        }

        return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    };

    let items = [];
    let pendingSaleId = null;
    let selectedCartIndex = null;
    let idempotencyKey = uuid();
    let productCache = new Map();
    let searchTimer = null;
    let currentSearch = null;
    let selectedSearchIndex = -1;

    const getSearchResultRows = () => Array.from(resultsBox?.querySelectorAll('tbody tr[data-product-id]') ?? []);

    const setSearchResultSelection = (nextIndex, { scroll = false } = {}) => {
        const rows = getSearchResultRows();

        if (rows.length === 0) {
            selectedSearchIndex = -1;
            return;
        }

        const clamped = Math.max(0, Math.min(nextIndex, rows.length - 1));
        selectedSearchIndex = clamped;

        rows.forEach((row, index) => {
            const active = index === clamped;
            row.classList.toggle('bg-mz-accent-primary/15', active);
            row.classList.toggle('ring-1', active);
            row.classList.toggle('ring-inset', active);
            row.classList.toggle('ring-mz-accent-primary/50', active);
            row.setAttribute?.('aria-selected', active ? 'true' : 'false');
        });

        if (scroll) {
            rows[clamped]?.scrollIntoView?.({ block: 'nearest' });
        }
    };

    const closeSearch = () => {
        clearTimeout(searchTimer);
        searchTimer = null;
        currentSearch = null;
        selectedSearchIndex = -1;
        productCache.clear();
        resultsBox?.classList.add('hidden');
    };
    let submitting = false;
    let lastSale = config.lastSale ?? null;

    const showError = (message) => {
        if (!errorBox) {
            return;
        }

        errorBox.innerHTML = `
            <div class="flex items-start gap-3">
                <div class="size-6 shrink-0 rounded-full bg-mz-error/20 flex items-center justify-center text-mz-error">
                    <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"/></svg>
                </div>
                <div class="flex-1">
                    <p class="font-semibold text-mz-text-primary">No se pudo completar la operación</p>
                    <p class="mt-0.5 text-xs text-mz-text-secondary">${escapeHtml(message)}</p>
                </div>
                <button type="button" onclick="this.closest('#pos-error').classList.add('hidden')" class="text-mz-text-muted hover:text-mz-text-primary p-1 rounded-md transition" aria-label="Cerrar"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg></button>
            </div>
        `;
        errorBox.classList.remove('hidden');
        errorBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };

    const clearError = () => errorBox?.classList.add('hidden');

    const renderLastSale = () => {
        const indicator = document.getElementById('last-sale-indicator');
        const folio = document.getElementById('last-sale-folio');
        const printButton = document.getElementById('pos-print-ticket');
        const paid = document.getElementById('last-sale-paid');
        const change = document.getElementById('last-sale-change');

        indicator?.classList.toggle('hidden', ! lastSale);
        if (folio) {
            folio.textContent = lastSale?.folio ?? '';
        }
        if (printButton) {
            printButton.disabled = ! lastSale?.id || ! permissions.tickets_own || ! config.routes.ticket;
        }
        if (paid) {
            paid.textContent = lastSale?.amount_paid == null ? '—' : formatMoney(lastSale.amount_paid);
        }
        if (change) {
            change.textContent = lastSale?.change_amount == null ? '—' : formatMoney(lastSale.change_amount);
        }
    };

    const printTicketById = (saleId) => {
        if (! saleId || ! permissions.tickets_own || ! config.routes.ticket) {
            return;
        }

        printTicketFrame({
            url: config.routes.ticket.replace('__SALE__', saleId),
            onError: daySalesDialog?.open ? undefined : showError,
        });
    };

    const selectedDaySale = () => daySales.find((sale) => sale.id === selectedDaySaleId) ?? null;

    const loadDaySales = async ({ selectFirst = false } = {}) => {
        if (!config.routes.dayList) {
            return;
        }

        const params = new URLSearchParams();
        if (daySalesDate?.value) params.set('date', daySalesDate.value);
        if (daySalesSearch?.value.trim()) params.set('search', daySalesSearch.value.trim());

        const response = await fetch(`${config.routes.dayList}?${params.toString()}`, {
            headers: { Accept: 'application/json' },
        });

        if (!response.ok) {
            throw new Error('No se pudieron cargar las ventas del día.');
        }

        const data = await response.json();
        daySales = data.sales ?? [];

        if (selectFirst || !daySales.some((sale) => sale.id === selectedDaySaleId)) {
            selectedDaySaleId = daySales[0]?.id ?? null;
            selectedDayItemId = null;
        }

        renderDaySales();
        renderDaySaleDetail();

        if (selectFirst && daySalesListRegion) {
            daySalesListRegion.scrollTop = 0;
        }
    };

    const renderDaySales = () => {
        if (!daySalesRows) {
            return;
        }

        daySalesRows.innerHTML = daySales.map((sale) => `
            <tr data-day-sale="${sale.id}" class="cursor-pointer border-t border-mz-border-light/60 transition-colors ${sale.id === selectedDaySaleId ? 'bg-mz-accent-primary/20' : 'hover:bg-mz-bg-surface-2'}">
                <td class="px-3 py-2 font-mono font-bold text-mz-text-primary">${escapeHtml(sale.code)}${sale.cancelled ? ' <span class="text-[9px] font-bold text-mz-error">CANCELADO</span>' : ''}</td>
                <td class="px-2 py-2 tabular-nums text-mz-text-secondary">${sale.item_count}</td>
                <td class="px-2 py-2 font-mono text-mz-text-secondary">${escapeHtml(sale.time ?? '—')}</td>
                <td class="px-3 py-2 text-right font-mono font-bold text-mz-text-primary">${formatMoney(sale.total)}</td>
            </tr>
        `).join('');

        if (daySalesEmpty) {
            daySalesEmpty.hidden = daySales.length > 0;
        }
    };

    const renderDaySaleDetail = () => {
        const sale = selectedDaySale();
        const setText = (id, value) => {
            const element = document.getElementById(id);
            if (element) element.textContent = value;
        };

        setText('day-sales-detail-code', sale ? sale.code : '—');
        setText('day-sales-detail-cashier', sale ? (sale.cashier ?? '—') : '—');
        setText('day-sales-detail-client', sale ? (sale.client ?? '—') : '—');
        setText('day-sales-total', sale ? formatMoney(sale.total) : '$0.00');
        setText('day-sales-paid', sale ? formatMoney(sale.amount_paid) : '$0.00');

        if (daySalesCancelled) {
            daySalesCancelled.hidden = ! sale?.cancelled;
        }

        if (!daySalesItems) {
            return;
        }

        const items = sale?.items ?? [];
        daySalesItems.innerHTML = items.map((item) => {
            const available = Number(item.available_quantity) > 0;
            return `<tr data-day-item="${item.id}" class="cursor-pointer border-t border-mz-border-light/60 transition-colors ${item.id === selectedDayItemId ? 'bg-mz-warning/20' : 'hover:bg-mz-bg-surface-2'} ${available ? '' : 'opacity-50'}">
                <td class="px-3 py-2 tabular-nums text-mz-text-primary">${formatQuantity(item.quantity)}</td>
                <td class="px-2 py-2 text-mz-text-secondary">${escapeHtml(item.description ?? '')}${item.sku ? ` <span class="font-mono text-[10px] text-mz-text-muted">${escapeHtml(item.sku)}</span>` : ''}${Number(item.returned_quantity) > 0 ? ` <span class="text-[10px] font-bold text-mz-success">Devuelto: ${formatQuantity(item.returned_quantity)}</span>` : ''}</td>
                <td class="px-3 py-2 text-right font-mono text-mz-text-primary">${formatMoney(item.line_total)}</td>
            </tr>`;
        }).join('');

        if (daySalesItemsEmpty) {
            daySalesItemsEmpty.hidden = items.length > 0;
        }

        if (daySalesReturn) {
            daySalesReturn.disabled = ! sale || sale.cancelled
                || ! items.some((item) => item.id === selectedDayItemId && Number(item.available_quantity) > 0);
        }
        if (daySalesCancel) {
            daySalesCancel.disabled = ! sale || sale.cancelled;
        }
        if (daySalesPrint) {
            daySalesPrint.disabled = ! sale || ! permissions.tickets_own || ! config.routes.ticket;
        }
    };

    const selectDaySale = (saleId, { scroll = false } = {}) => {
        if (dayRefundResult) dayRefundResult.hidden = true;
        selectedDaySaleId = saleId;
        selectedDayItemId = null;
        renderDaySales();
        renderDaySaleDetail();

        if (scroll && saleId !== null) {
            const rowEl = daySalesRows?.querySelector(`[data-day-sale="${saleId}"]`);
            rowEl?.scrollIntoView?.({ block: 'nearest' });
        }
    };

    const sendDayRefund = async ({ sale, item, url }, refund) => {
        const body = refund ? { refund, ...(item ? { quantity: item.available_quantity } : {}) } : {};
        const response = await fetch(url, {
            method: item ? 'POST' : 'DELETE',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrf },
            body: item || refund ? JSON.stringify(body) : undefined,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            const error = new Error(data.message || 'No se pudo registrar la devolución.');
            error.status = response.status;
            throw error;
        }

        return item ? data.return?.refund_breakdown : data.refund_breakdown;
    };

    const finishDayRefund = async ({ sale, item }, breakdown) => {
        if (dayRefundResult && breakdown) {
            const parts = [
                ['Ajuste de adeudo', breakdown.credit],
                ['Efectivo de gaveta', breakdown.cash - breakdown.christmas_cash],
                ['Efectivo de Navidad', breakdown.christmas_cash],
                ['Tarjeta', breakdown.card],
                ['Transferencia', breakdown.transfer],
            ].filter(([, cents]) => cents > 0);
            dayRefundResult.textContent = parts.length
                ? parts.map(([label, cents]) => `${label}: ${formatMoney(cents / 100)}`).join(' · ')
                : 'Devolución registrada sin reintegro ni ajuste de adeudo.';
            dayRefundResult.hidden = false;
        }

        try {
            await loadDaySales();
            const updated = daySales.find((entry) => entry.id === sale.id);
            if (updated) {
                selectedDaySaleId = sale.id;
                selectedDayItemId = updated.items.some((entry) => entry.id === item?.id && Number(entry.available_quantity) > 0)
                    ? item.id : null;
                renderDaySales();
                renderDaySaleDetail();
            }
        } catch (error) {
            showError(`La devolución se registró. ${error.message}`);
        }
    };

    const renderDayRefund = (operation) => {
        const { sale, item } = operation;
        const available = sale.refund_availability;
        const total = item?.refundable_cents ?? sale.items.reduce((sum, line) => sum + line.refundable_cents, 0);
        const debt = Math.min(available.credit, total);
        dayRefund = { ...operation, due: total - debt };
        dayRefundSummary.textContent = `Ajuste de adeudo: ${formatMoney(debt / 100)} · Reintegro: ${formatMoney(dayRefund.due / 100)}`;
        document.getElementById('day-refund-title').textContent = `${item ? 'Devolver artículo' : 'Cancelar venta'} ${sale.code}`;
        refundMethods.forEach((method) => {
            const maximum = Math.min(available[method], dayRefund.due);
            dayRefundForm.elements.namedItem(`refund[${method}]`).max = (maximum / 100).toFixed(2);
            dayRefundForm.querySelector(`[data-refund-limit="${method}"]`).textContent = `Disponible: ${formatMoney(maximum / 100)}`;
        });
    };

    const startDayRefund = async (operation, confirmation) => {
        if (operation.sale.refund_availability) {
            dayRefundForm.reset();
            dayRefundError.hidden = true;
            renderDayRefund(operation);
            dayRefundConfirm.disabled = false;
            dayRefundDialog.showModal();
            return;
        }

        if (!window.confirm(confirmation)) return;
        try {
            await sendDayRefund(operation);
            await finishDayRefund(operation);
        } catch (error) {
            showError(error.message);
        }
    };

    const returnSelectedItem = () => {
        const sale = selectedDaySale();
        const item = sale?.items.find((line) => line.id === selectedDayItemId);
        if (!item || !config.routes.returnItem) return;

        const url = config.routes.returnItem.replace('__SALE__', sale.id).replace('__ITEM__', item.id);
        return startDayRefund({ sale, item, url }, '¿Devolver este artículo al inventario y descontarlo de la venta?');
    };

    const cancelSelectedSale = () => {
        const sale = selectedDaySale();
        if (!sale || !config.routes.cancel) return;

        const url = config.routes.cancel.replace('__SALE__', sale.id);
        return startDayRefund({ sale, url }, `¿Cancelar la venta ${sale.code}? Se devolverán todos sus artículos al inventario.`);
    };

    dayRefundDialog?.addEventListener('cancel', (event) => {
        if (dayRefundBack.disabled) event.preventDefault();
    });

    dayRefundForm?.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!dayRefund || dayRefundConfirm.disabled) return;

        const refund = Object.fromEntries(refundMethods.map((method) => [
            method, dayRefundForm.elements.namedItem(`refund[${method}]`).value || '0',
        ]));
        const refundCents = Object.values(refund).reduce((sum, amount) => sum + Math.round(Number(amount) * 100), 0);
        if (refundCents !== dayRefund.due) {
            dayRefundError.textContent = `El desglose debe sumar ${formatMoney(dayRefund.due / 100)}.`;
            dayRefundError.hidden = false;
            return;
        }

        dayRefundError.hidden = true;
        dayRefundConfirm.disabled = true;
        dayRefundBack.disabled = true;
        const operation = dayRefund;
        try {
            const breakdown = await sendDayRefund(operation, refund);
            dayRefundDialog.close();
            await finishDayRefund(operation, breakdown);
        } catch (error) {
            dayRefundError.textContent = error.message;
            dayRefundError.hidden = false;
            if (error.status === 422) {
                await loadDaySales().then(() => {
                    const sale = daySales.find((entry) => entry.id === operation.sale.id);
                    const item = sale?.items.find((line) => line.id === operation.item?.id);
                    if (sale?.refund_availability && (operation.item ? item?.available_quantity > 0 : sale.items.some((line) => line.available_quantity > 0))) {
                        renderDayRefund({ ...operation, sale, item });
                    } else {
                        dayRefund = null;
                    }
                }).catch(() => {});
            }
        } finally {
            dayRefundConfirm.disabled = dayRefund === null;
            dayRefundBack.disabled = false;
        }
    });

    const lineTotal = (item) => Math.round(Math.round(item.unit_price * 100) * Math.round(item.quantity * 1000) / 1000) / 100;
    const formatQuantity = (value) => String(Number(Number(value).toFixed(3)));
    const validQuantity = (value, mode = 'unit') => {
        return /^\d+(?:\.\d{1,3})?$/.test(String(value)) && Number(value) > 0 && Number(value) <= 9999
            && (mode === 'bulk' || Number.isInteger(Number(value)));
    };
    const stockFor = (product) => product.sale_mode === 'kit'
        ? (product.available_stock == null ? null : Number(product.available_stock))
        : (product.track_inventory ? Number(product.available_stock ?? product.stock) : null);

    const totals = () => {
        let subtotal = 0;
        let tax = 0;
        let total = 0;

        items.forEach((item) => {
            const line = lineTotal(item);
            const rate = Number(item.tax_rate) || 0;
            const lineSubtotal = round(line / (1 + Math.max(0, rate)));

            total += line;
            subtotal += lineSubtotal;
            tax += line - lineSubtotal;
        });

        return {
            subtotal: round(subtotal),
            tax: round(tax),
            total: round(total),
        };
    };

    const renderTotals = () => {
        const result = totals();
        totalEl.textContent = formatMoney(result.total);
        itemsCount.textContent = `${items.length} ${items.length === 1 ? 'renglón' : 'renglones'}`;
        emptyState.classList.toggle('hidden', items.length > 0);
    };

    const syncWholesaleToggle = () => {
        const item = items[selectedCartIndex];
        const eligible = Boolean(item) && item.wholesale_price != null && item.manual_price === null;

        wholesaleToggle.checked = Boolean(item?.wholesale);
        wholesaleToggle.disabled = !permissions.wholesale || pendingSaleId !== null || !eligible;
    };

    const formatPercent = (value) => String(Number(value));

    const hideDiscountNotice = () => {
        if (!discountNotice) {
            return;
        }
        discountNotice.textContent = '';
        discountNotice.hidden = true;
    };

    const showDiscountNotice = (message) => {
        if (!discountNotice) {
            showError(message);
            return;
        }
        discountNotice.textContent = message;
        discountNotice.hidden = false;
    };

    const toggleCustomDiscount = (visible) => {
        if (!discountCustom) {
            return;
        }
        discountCustom.classList.toggle('hidden', !visible);
        discountCustom.classList.toggle('flex', visible);
        if (visible) {
            discountCustomValue?.focus();
        }
    };

    const cancelCustomDiscount = () => {
        if (discountCustomValue) {
            discountCustomValue.value = '';
        }
        toggleCustomDiscount(false);
        if (discountSelect) {
            discountSelect.value = '';
        }
    };

    // Precio base sin el % ya aplicado, para que quitarlo o cambiarlo no acumule descuentos.
    // Precedencia: precio manual > promoción vigente por cantidad > mayoreo > catálogo.
    const promoMilli = (value) => Math.round((Number(value) || 0) * 1000);
    const promotionFor = (item) => {
        if (!item || item.is_custom || !Array.isArray(item.promotions)) {
            return null;
        }
        const quantity = promoMilli(item.quantity);
        return item.promotions.find((promotion) => (
            promoMilli(promotion.min_qty) <= quantity && quantity <= promoMilli(promotion.max_qty)
        )) ?? null;
    };
    const promotionPrice = (item) => {
        const promotion = promotionFor(item);
        return promotion ? round(promotion.unit_price) : null;
    };
    const undiscountedPrice = (item) => round(item.manual_price ?? promotionPrice(item) ?? (item.wholesale ? item.wholesale_price : null) ?? item.price ?? item.unit_price);
    const basePrice = (item) => item.discount_percent > 0 && item.discount_percent < 100
        ? round(item.unit_price / (1 - item.discount_percent / 100))
        : undiscountedPrice(item);
    const syncItemPrice = (item) => {
        if (!item || item.manual_price !== null) {
            return;
        }
        const base = round(promotionPrice(item) ?? (item.wholesale ? item.wholesale_price : null) ?? item.price ?? item.unit_price);
        item.unit_price = item.discount_percent ? round(base * (1 - item.discount_percent / 100)) : base;
    };

    const discountEligible = (item) => Boolean(item) && !item.is_custom && pendingSaleId === null;
    const canSelectDiscount = (item) => permissions.discount && discountEligible(item);

    const syncSelectAllDiscount = () => {
        if (!selectAllDiscount) {
            return;
        }
        const eligible = items.filter(discountEligible);
        const selected = eligible.filter((item) => item.discount_selected).length;
        selectAllDiscount.disabled = !permissions.discount || eligible.length === 0;
        selectAllDiscount.checked = eligible.length > 0 && selected === eligible.length;
        selectAllDiscount.indeterminate = selected > 0 && selected < eligible.length;
        if (selected > 0) {
            hideDiscountNotice();
        }
    };

    const applySelectiveDiscount = (rawPercent) => {
        const percent = Number(rawPercent);
        const selected = items.filter((item) => discountEligible(item) && item.discount_selected);

        if (selected.length === 0) {
            showDiscountNotice('Selecciona al menos un producto del ticket para aplicar el descuento');
            cancelCustomDiscount();
            return;
        }

        if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
            showError('El porcentaje debe ser entre 0 y 100.');
            return;
        }

        const discount = percent === 0 ? null : round(percent);
        selected.forEach((item) => {
            const base = basePrice(item);
            item.discount_percent = discount;
            item.unit_price = discount === null ? base : round(base * (1 - discount / 100));
            item.discount_selected = false;
        });
        cancelCustomDiscount();
        hideDiscountNotice();
        syncWholesaleToggle();
        renderCart();
    };

    const syncCartSelection = () => {
        items.forEach((item, index) => {
            const row = cartBody.children[index];
            const checked = Boolean(item.discount_selected);
            const active = index === selectedCartIndex;
            const highlighted = checked || (active && !canSelectDiscount(item));
            const outlined = active;
            row.querySelector('[data-action="discount-select"]').checked = checked;
            row.classList.toggle('bg-mz-accent-primary/5', highlighted || active);
            row.classList.toggle('hover:bg-mz-bg-surface-2/40', !(highlighted || active));
            row.classList.toggle('ring-1', outlined);
            row.classList.toggle('ring-inset', outlined);
            row.classList.toggle('ring-mz-accent-primary/40', outlined);
            row.dataset.selected = String(highlighted);
        });

        syncWholesaleToggle();
        syncSelectAllDiscount();
    };

    const selectCartItem = (index, checked = !items[index]?.discount_selected) => {
        const item = items[index];
        if (!item) {
            return;
        }

        selectedCartIndex = index;
        if (canSelectDiscount(item)) {
            item.discount_selected = checked;
        }
        syncCartSelection();
    };

    const removeCartItem = (index) => {
        if (pendingSaleId !== null || !items[index]) {
            return;
        }

        if (selectedCartIndex !== null && selectedCartIndex >= index) {
            selectedCartIndex = null;
        }

        items.splice(index, 1);
        renderCart();
    };

    const decrementCartItem = () => {
        const index = selectedCartIndex;
        const item = items[index];

        if (!item || pendingSaleId !== null) {
            return;
        }

        const quantity = Math.round(((Number(item.quantity) || 0) - 1) * 1000) / 1000;

        if (quantity <= 0) {
            removeCartItem(index);
            return;
        }

        item.quantity = quantity;
        syncItemPrice(item);
        renderCart();
    };

    const renderCart = () => {
        cartBody.innerHTML = '';
        cartTable.classList.toggle('h-full', items.length === 0);
        const showStore2 = items.some((item) => item.store_2_stock != null && item.store_2_stock !== '');
        cartStore2Heading.hidden = !showStore2;
        emptyCell.colSpan = showStore2 ? 12 : 11;

        items.forEach((item, index) => {
            const row = document.createElement('tr');
            row.className = 'group cursor-pointer transition-colors duration-150 border-b border-mz-border-light/50 last:border-b-0';
            row.dataset.cartRow = String(index);
            row.tabIndex = 0;
            const locked = pendingSaleId !== null;
            const originalPrice = basePrice(item);
            const activePromotion = item.manual_price === null ? promotionFor(item) : null;
            const promoBadge = activePromotion
                ? `<span class="mt-1 block text-[11px] font-bold text-mz-accent-primary" title="${escapeHtml(activePromotion.name)}">Promo</span>`
                : '';
            const discountBadge = item.discount_percent
                ? `<span class="mt-1 block text-[11px] font-bold text-mz-success">-${formatPercent(item.discount_percent)}% Mayoreo</span><span class="block text-[10px] text-mz-text-muted line-through">${formatMoney(originalPrice)}</span>`
                : '';
            const priceControl = permissions.price_edit && !locked
                ? `<input type="number" step="0.01" min="0" value="${item.unit_price.toFixed(2)}" data-action="price" data-index="${index}" class="h-9 w-24 rounded-lg border border-mz-border-light bg-mz-bg-surface-2 px-2.5 text-right text-sm font-semibold tabular-nums text-mz-text-primary focus:border-mz-accent-primary focus:bg-mz-bg-surface focus:outline-none focus:ring-2 focus:ring-mz-accent-primary/20 transition-all">`
                : `<span class="tabular-nums font-medium text-mz-text-secondary">${formatMoney(item.unit_price)}</span>`;

            const quantityControl = !locked
                ? `<input type="number" step="${item.sale_mode === 'bulk' ? '0.001' : '1'}" min="${item.sale_mode === 'bulk' ? '0.001' : '1'}" max="9999" value="${formatQuantity(item.quantity)}" aria-label="Cantidad de ${escapeHtml(item.name)}" data-action="quantity" data-index="${index}" class="h-9 w-24 rounded-lg border border-mz-border-light bg-mz-bg-surface-2 px-2 text-center text-sm font-bold tabular-nums text-mz-text-primary focus:border-mz-accent-primary focus:bg-mz-bg-surface focus:outline-none focus:ring-2 focus:ring-mz-accent-primary/20 transition-all">`
                : `<span class="tabular-nums font-bold text-mz-text-secondary">${formatQuantity(item.quantity)}</span>`;

            const stockLabel = item.track_inventory
                ? formatQuantity(item.stock ?? 0)
                : 'Sin control';

            row.innerHTML = `
                <td class="px-4 py-3 align-middle text-center">
                    <input type="checkbox" data-action="discount-select" data-index="${index}" aria-label="Seleccionar ${escapeHtml(item.name)} para descuento" class="size-4 accent-orange-700"${canSelectDiscount(item) ? '' : ' disabled'}>
                </td>
                <td class="w-32 px-4 py-3 align-middle">
                    ${item.image_url ? `<button type="button" data-view-image="${index}" class="flex size-24 shrink-0 items-center justify-center rounded-lg border border-mz-border-light bg-mz-bg-primary focus-visible:outline-2 focus-visible:outline-mz-accent-primary" aria-label="Ampliar foto de ${escapeHtml(item.name)}"><img data-product-thumbnail src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.name)}" class="size-24 rounded-lg object-contain"><span hidden class="text-xs text-mz-text-muted">Sin foto</span></button>` : '<span class="flex size-24 shrink-0 items-center justify-center rounded-lg border border-mz-border-light bg-mz-bg-primary text-xs text-mz-text-muted">Sin foto</span>'}
                </td>
                <td class="min-w-36 max-w-48 break-all px-4 py-3 align-middle font-mono text-xs text-mz-text-muted">${escapeHtml(item.barcode || item.barcode2 || item.sku || 'S/C')}</td>
                <td class="min-w-72 max-w-sm whitespace-normal break-words px-4 py-3 align-middle font-semibold leading-relaxed text-mz-text-primary">${escapeHtml(item.name)}</td>
                <td class="min-w-40 max-w-56 whitespace-normal break-words px-4 py-3 align-middle text-mz-text-secondary">${escapeHtml(item.category_name || '-')}</td>
                <td class="min-w-32 whitespace-nowrap px-4 py-3 align-middle text-right">${priceControl}${promoBadge}${discountBadge}${item.sale_mode === 'bulk' ? '<span class="block text-[11px] text-mz-text-muted">por unidad</span>' : ''}</td>
                <td class="whitespace-nowrap px-4 py-3 align-middle text-center">${quantityControl}</td>
                <td data-line-total class="min-w-32 whitespace-nowrap px-4 py-3 align-middle text-right font-bold tabular-nums text-mz-text-primary font-display text-base">${formatMoney(lineTotal(item))}</td>
                <td class="min-w-32 whitespace-nowrap px-4 py-3 align-middle text-right text-sm">
                    <span class="tabular-nums ${item.track_inventory && item.stock <= (item.min_stock ?? 0) ? 'text-mz-warning' : 'text-mz-text-secondary'}">${stockLabel}</span>
                </td>
                <td class="min-w-32 whitespace-nowrap px-4 py-3 align-middle text-right tabular-nums text-mz-text-secondary">${item.warehouse_stock == null || item.warehouse_stock === '' ? '-' : formatQuantity(item.warehouse_stock)}</td>
                ${showStore2 ? `<td class="min-w-32 whitespace-nowrap px-4 py-3 align-middle text-right tabular-nums text-mz-text-secondary">${item.store_2_stock == null || item.store_2_stock === '' ? '' : formatQuantity(item.store_2_stock)}</td>` : ''}
                <td class="px-4 py-3 align-middle text-right">
                    ${locked ? '' : `<button type="button" data-action="remove" data-index="${index}" class="inline-flex size-8 items-center justify-center rounded-lg border border-mz-border-light text-mz-text-muted transition-all duration-150 hover:border-mz-error/50 hover:bg-mz-error/15 hover:text-mz-error active:scale-95" title="Quitar artículo" aria-label="Quitar ${escapeHtml(item.name)}"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg></button>`}
                </td>
            `;

            cartBody.appendChild(row);
        });

        syncCartSelection();
        if (discountSelect) {
            discountSelect.disabled = pendingSaleId !== null || !items.some(discountEligible);
        }
        renderTotals();
    };

    const priceFor = (product) => round(product.price);

    const isBulkProduct = (product) => {
        if (!product) return false;
        const mode = String(product.sale_mode || '').trim().toLowerCase();
        return mode === 'bulk' || mode === 'granel';
    };

    const addProduct = (product, quantity = 1, confirmedBulk = false) => {
        clearError();

        const rejectAddition = (message) => {
            if (confirmedBulk && bulkError) {
                bulkError.textContent = message;
                bulkError.classList.remove('hidden');
            } else {
                showError(message);
            }
            return false;
        };

        if (pendingSaleId !== null) {
            return rejectAddition('Termina o cancela la venta pendiente antes de agregar otros productos.');
        }

        if (isBulkProduct(product) && !confirmedBulk) {
            return openBulkModal(product, quantity);
        }

        const stock = stockFor(product);

        const existing = items.find((item) => item.product_id === product.id);
        const nextQuantity = (Math.round((existing?.quantity ?? 0) * 1000) + Math.round(quantity * 1000)) / 1000;

        if (!validQuantity(quantity, product.sale_mode) || !validQuantity(nextQuantity, product.sale_mode)) {
            return rejectAddition(confirmedBulk
                ? 'La cantidad acumulada no puede superar 9999.'
                : 'La cantidad debe ser positiva, hasta 9999; solo granel permite hasta 3 decimales.');
        }

        if (existing) {
            existing.quantity = nextQuantity;
            existing.stock = stock;
            existing.track_inventory = stock !== null;
        } else {
            items.push({
                product_id: product.id,
                name: product.name,
                sku: product.sku,
                barcode: product.barcode,
                barcode2: product.barcode2,
                image_url: product.image_url ?? null,
                category_name: product.category_name ?? null,
                warehouse_stock: product.warehouse_stock ?? null,
                store_2_stock: product.store_2_stock ?? null,
                price: round(product.price),
                wholesale_price: product.wholesale_price === null ? null : round(product.wholesale_price),
                promotions: Array.isArray(product.promotions) ? product.promotions : [],
                unit_price: priceFor(product),
                manual_price: null,
                wholesale: false,
                discount_percent: null,
                discount_selected: false,
                sale_mode: product.sale_mode ?? 'unit',
                quantity,
                tax_rate: Number(product.tax_rate) || 0,
                stock,
                min_stock: Number(product.min_stock) || 0,
                track_inventory: stock !== null,
            });
        }

        syncItemPrice(existing ?? items[items.length - 1]);
        renderCart();
        searchInput.value = '';
        closeSearch();
        if (!confirmedBulk) searchInput.focus();
        return true;
    };

    const openBulkModal = (product, quantity = 1) => {
        if (!bulkDialog) {
            return false;
        }

        if (bulkDialog.open) {
            return false;
        }

        bulkProduct = product;
        if (bulkName) {
            bulkName.textContent = product.name;
        }

        const existingItem = items.find((item) => item.product_id === bulkProduct.id);
        const unitPrice = existingItem ? existingItem.unit_price : priceFor(bulkProduct);
        if (bulkPrice) {
            bulkPrice.textContent = formatMoney(unitPrice);
        }

        const stock = stockFor(bulkProduct);
        if (bulkAvailableStock) {
            bulkAvailableStock.textContent = stock !== null ? formatQuantity(stock) : 'Ilimitada';
        }
        if (bulkStockInfo) {
            bulkStockInfo.classList.remove('hidden');
        }

        if (bulkError) {
            bulkError.classList.add('hidden');
            bulkError.textContent = '';
        }

        isUpdatingBulk = true;
        if (bulkQuantity) {
            bulkQuantity.value = Number(quantity) === 1 ? '1.00' : String(quantity);
        }
        const initialAmount = lineTotal({ unit_price: unitPrice, quantity });
        if (bulkAmount) {
            bulkAmount.value = initialAmount.toFixed(2);
        }
        if (bulkTotal) {
            bulkTotal.textContent = formatMoney(initialAmount);
        }
        isUpdatingBulk = false;

        closeSearch();
        if (searchInput) {
            searchInput.value = '';
        }

        bulkDialog.showModal();
        bulkQuantity?.focus();
        bulkQuantity?.select();
        setTimeout(() => {
            bulkQuantity?.focus();
            bulkQuantity?.select();
        }, 50);

        return false;
    };

    const validateBulkStock = () => {
        bulkError?.classList.add('hidden');
        if (bulkError) {
            bulkError.textContent = '';
        }
        return true;
    };

    const closeBulkModal = () => {
        bulkProduct = null;
        if (bulkDialog?.open) {
            bulkDialog.close();
        }
        searchInput?.focus();
    };

    const confirmBulk = () => {
        if (!bulkProduct) {
            return;
        }

        const rawVal = bulkQuantity?.value.trim() ?? '';
        const qty = parseFloat(rawVal);

        if (isNaN(qty) || qty <= 0 || !validQuantity(rawVal, 'bulk')) {
            if (bulkError) {
                bulkError.textContent = 'Escribe una cantidad de 0.001 a 9999, con hasta 3 decimales.';
                bulkError.classList.remove('hidden');
            }
            bulkQuantity?.focus();
            return;
        }

        if (!validateBulkStock(qty)) {
            bulkQuantity?.focus();
            return;
        }

        if (addProduct(bulkProduct, qty, true)) {
            closeBulkModal();
        } else {
            bulkQuantity?.focus();
        }
    };

    bulkQuantity?.addEventListener('input', () => {
        if (isUpdatingBulk || !bulkProduct) {
            return;
        }

        isUpdatingBulk = true;
        const raw = bulkQuantity.value.trim();
        const qty = parseFloat(raw);
        const existingItem = items.find((item) => item.product_id === bulkProduct.id);
        const unitPrice = existingItem ? existingItem.unit_price : priceFor(bulkProduct);

        if (!isNaN(qty) && qty > 0 && unitPrice > 0) {
            const amount = Math.round(qty * unitPrice * 100) / 100;
            if (bulkAmount) {
                bulkAmount.value = amount.toFixed(2);
            }
            if (bulkTotal) {
                bulkTotal.textContent = formatMoney(amount);
            }
            validateBulkStock(qty);
        } else {
            if (bulkAmount) {
                bulkAmount.value = '';
            }
            if (bulkTotal) {
                bulkTotal.textContent = formatMoney(0);
            }
            if (raw !== '') {
                if (bulkError) {
                    bulkError.textContent = 'Escribe una cantidad válida mayor a 0.';
                    bulkError.classList.remove('hidden');
                }
            } else if (bulkError) {
                bulkError.classList.add('hidden');
            }
        }
        isUpdatingBulk = false;
    });

    bulkAmount?.addEventListener('input', () => {
        if (isUpdatingBulk || !bulkProduct) {
            return;
        }

        isUpdatingBulk = true;
        const raw = bulkAmount.value.trim();
        const amt = parseFloat(raw);
        const existingItem = items.find((item) => item.product_id === bulkProduct.id);
        const unitPrice = existingItem ? existingItem.unit_price : priceFor(bulkProduct);

        if (!isNaN(amt) && amt > 0 && unitPrice > 0) {
            const rawQty = amt / unitPrice;
            const qty = Math.round(rawQty * 1000) / 1000;
            const decimals = (qty * 100) % 1 === 0 ? 2 : 3;
            if (bulkQuantity) {
                bulkQuantity.value = qty.toFixed(decimals);
            }
            if (bulkTotal) {
                bulkTotal.textContent = formatMoney(amt);
            }
            validateBulkStock(qty);
        } else {
            if (bulkQuantity) {
                bulkQuantity.value = '';
            }
            if (bulkTotal) {
                bulkTotal.textContent = formatMoney(0);
            }
            if (raw !== '') {
                if (bulkError) {
                    bulkError.textContent = 'Escribe un importe válido mayor a 0.';
                    bulkError.classList.remove('hidden');
                }
            } else if (bulkError) {
                bulkError.classList.add('hidden');
            }
        }
        isUpdatingBulk = false;
    });

    const handleBulkKeydown = (event) => {
        if (event.key === 'Enter') {
            event.preventDefault?.();
            event.stopPropagation?.();
            confirmBulk();
        } else if (event.key === 'Escape') {
            event.preventDefault?.();
            event.stopPropagation?.();
            closeBulkModal();
        }
    };

    bulkQuantity?.addEventListener('keydown', handleBulkKeydown);
    bulkAmount?.addEventListener('keydown', handleBulkKeydown);
    bulkAccept?.addEventListener('click', confirmBulk);
    bulkCancel?.addEventListener('click', closeBulkModal);
    bulkCloseBtn?.addEventListener('click', closeBulkModal);
    bulkForm?.addEventListener('submit', (event) => {
        event.preventDefault();
        confirmBulk();
    });
    bulkDialog?.addEventListener('cancel', (event) => {
        event.preventDefault();
        closeBulkModal();
    });
    bulkDialog?.addEventListener('close', () => {
        bulkProduct = null;
        searchInput?.focus();
    });

    const showCustomProductError = (message) => {
        if (!customProductError) {
            return;
        }

        customProductError.textContent = message;
        customProductError.classList.remove('hidden');
    };

    const addCustomProduct = (name, price, quantity = 1) => {
        clearError();

        if (pendingSaleId !== null) {
            showError('Termina o cancela la venta pendiente antes de agregar otros productos.');
            return;
        }

        const existing = items.find((item) => item.is_custom && item.name === name && item.unit_price === round(price));

        if (!validQuantity(quantity) || !validQuantity((existing?.quantity ?? 0) + quantity)) {
            showCustomProductError('La cantidad debe ser un entero de 1 a 9999.');
            return;
        }

        if (existing) {
            existing.quantity = existing.quantity + quantity;
        } else {
            items.push({
                product_id: null,
                is_custom: true,
                custom_name: name,
                custom_price: round(price),
                name: name,
                sku: null,
                barcode: null,
                price: round(price),
                wholesale_price: null,
                unit_price: round(price),
                manual_price: round(price),
                discount_percent: null,
                discount_selected: false,
                sale_mode: 'unit',
                quantity,
                tax_rate: 0,
                stock: null,
                min_stock: 0,
                track_inventory: false,
            });
        }

        renderCart();
        customProductForm?.reset();
        customProductDialog?.close();
    };

    const setWholesale = (enabled) => {
        const item = items[selectedCartIndex];

        if (!item || item.manual_price !== null || item.wholesale_price == null) {
            syncWholesaleToggle();
            return;
        }

        item.wholesale = enabled;
        syncItemPrice(item);
        syncWholesaleToggle();
        renderCart();
    };

    const hasStockValue = (value) => value != null && value !== '';
    const store2Heading = '<th scope="col" class="hidden p-2 text-right sm:p-3 xl:table-cell">Existencia Tienda 2</th>';
    const store2Cell = (value) => `<td class="hidden min-w-24 whitespace-nowrap p-2 align-middle text-right text-mz-text-secondary sm:p-3 xl:table-cell">${hasStockValue(value) ? formatQuantity(value) : ''}</td>`;
    const pencilIconPath = 'M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10';
    const trashIconPath = 'M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.2v.917m7.5 0a48.667 48.667 0 00-7.5 0';

    const runProductAction = (action, productId) => {
        const product = productCache.get(productId);

        if (action === 'edit') {
            window.location.href = `${config.routes.productEdit.replace('__PRODUCT__', productId)}?from=pos`;
            return;
        }

        if (action === 'delete' && product) {
            const term = product.barcode || product.barcode2 || product.sku || product.name || '';
            window.location.href = `${config.routes.productIndex}?${new URLSearchParams({ search: term, from: 'pos' })}`;
        }
    };

    const searchResultRow = (product, showStore2) => {
        const id = Number(product.id);
        const price = priceFor(product);
        const stock = stockFor(product);

        return `<tr data-product-id="${id}" tabindex="0" aria-label="Agregar ${escapeHtml(product.name)} al ticket" class="cursor-pointer hover:bg-mz-accent-primary/5 focus-visible:outline-2 focus-visible:outline-mz-accent-primary">
            <td class="hidden w-28 p-2 align-middle sm:p-3 md:table-cell"><div class="flex size-20 shrink-0 items-center justify-center rounded-lg border border-mz-border-light bg-mz-bg-primary">${product.image_url ? `<img data-product-thumbnail src="${escapeHtml(product.image_url)}" alt="${escapeHtml(product.name)}" class="size-20 rounded-lg object-contain"><span hidden class="text-xs text-mz-text-muted">Sin foto</span>` : '<span class="text-xs text-mz-text-muted">Sin foto</span>'}</div></td>
            <td class="hidden min-w-32 max-w-48 break-all p-2 align-middle font-mono text-mz-accent-primary sm:p-3 md:table-cell">${escapeHtml(product.barcode || product.barcode2 || product.sku || 'S/C')}</td>
            <td class="min-w-24 max-w-sm whitespace-normal break-words p-2 align-middle font-semibold text-mz-text-primary sm:p-3 md:min-w-48">${escapeHtml(product.name)}</td>
            <td class="hidden min-w-32 max-w-56 whitespace-normal break-words p-2 align-middle text-mz-text-secondary sm:p-3 xl:table-cell">${escapeHtml(product.category_name)}</td>
            <td data-result-price="${id}" class="min-w-16 whitespace-nowrap p-2 align-middle text-right font-semibold sm:p-3 md:min-w-24">${formatMoney(price)}</td>
            <td class="min-w-16 whitespace-nowrap p-2 align-middle text-right sm:p-3 md:min-w-24 ${stock === null ? 'text-mz-text-muted' : stock > 0 ? 'text-mz-success' : 'text-mz-error'}">${stock === null ? 'Sin control' : formatQuantity(stock)}</td>
            <td class="hidden min-w-16 whitespace-nowrap p-2 align-middle text-right text-mz-text-secondary sm:p-3 md:table-cell md:min-w-24">${hasStockValue(product.warehouse_stock) ? formatQuantity(product.warehouse_stock) : '-'}</td>
            ${showStore2 ? store2Cell(product.store_2_stock) : ''}
            <td class="whitespace-nowrap p-2 align-middle text-right sm:p-3">
                <div class="inline-flex shrink-0 items-center gap-1.5">
                    <button type="button" data-row-action="edit" data-product="${id}" title="Modificar producto" aria-label="Modificar producto" class="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-blue-600 text-white transition-colors hover:bg-blue-700 sm:size-8">
                        <svg class="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${pencilIconPath}"/></svg>
                    </button>
                    <button type="button" data-row-action="delete" data-product="${id}" title="Eliminar producto" aria-label="Eliminar producto" class="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-red-600 text-white transition-colors hover:bg-red-700 sm:size-8">
                        <svg class="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${trashIconPath}"/></svg>
                    </button>
                </div>
            </td>
        </tr>`;
    };

    const renderResults = (products, search) => {
        selectedSearchIndex = -1;
        productCache = new Map(products.map((product) => [Number(product.id), product]));

        if (products.length === 0) {
            resultsBox.innerHTML = '<div class="px-4 py-8 text-center text-sm text-mz-text-muted"><svg class="size-8 mx-auto mb-2 text-mz-text-muted/50" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"/></svg>No se encontraron productos activos con ese término.</div>';
            resultsBox.classList.remove('hidden');
            return;
        }

        search.showStore2 = products.some((product) => hasStockValue(product.store_2_stock));
        resultsBox.innerHTML = `
            <p class="border-b border-mz-border px-4 py-3 text-xs font-bold uppercase text-mz-accent-primary">Resultados de búsqueda</p>
            <table class="w-full min-w-[21rem] text-left text-sm leading-relaxed md:min-w-[51rem] lg:min-w-[48rem] xl:min-w-[60rem]">
                <thead class="sticky top-0 bg-mz-bg-surface-2 text-[11px] uppercase text-mz-text-muted">
                    <tr><th scope="col" class="hidden p-2 sm:p-3 md:table-cell">Foto</th><th scope="col" class="hidden p-2 sm:p-3 md:table-cell">Código</th><th scope="col" class="p-2 sm:p-3">Producto</th><th scope="col" class="hidden p-2 sm:p-3 xl:table-cell">Categoría</th><th scope="col" class="p-2 text-right sm:p-3">Precio unitario</th><th scope="col" class="p-2 text-right sm:p-3">Existencia en tienda</th><th scope="col" class="hidden p-2 text-right sm:p-3 md:table-cell">Existencia en bodega</th>${search.showStore2 ? store2Heading : ''}<th scope="col" class="p-2 text-right sm:p-3">Acciones</th></tr>
                </thead>
                <tbody class="divide-y divide-mz-border-light/40">${products.map((product) => searchResultRow(product, search.showStore2)).join('')}</tbody>
            </table>
            ${search.nextPage ? `<div class="border-t border-mz-border px-4 py-3 text-xs text-mz-text-muted">
                <p data-search-status role="status"></p>
                <button type="button" data-search-more class="rounded-md border border-mz-border px-3 py-2 font-semibold text-mz-accent-primary hover:bg-mz-accent-primary/5">Cargar más</button>
            </div>` : ''}`;

        resultsBox.classList.remove('hidden');
        resultsBox.scrollTop = 0;
    };

    const fetchSearchPage = async (term, page) => {
        const params = new URLSearchParams({ q: term });
        if (page) params.set('page', page);
        const response = await fetch(`${config.routes.search}?${params}`, {
            headers: { Accept: 'application/json' },
        });

        if (!response.ok) throw new Error('No se pudo buscar.');

        return response.json();
    };

    const searchNow = async () => {
        const term = searchInput.value.trim();
        closeSearch();

        if (term === '') return [];

        const search = currentSearch = { term };
        try {
            const data = await fetchSearchPage(term);
            if (search !== currentSearch) return null;

            search.nextPage = data.next_page;
            const products = data.products ?? [];
            renderResults(products, search);
            return products;
        } catch {
            if (search === currentSearch) {
                showError('No se pudo buscar productos. Revisa tu conexión e inténtalo de nuevo.');
            }
            return null;
        }
    };

    const loadMoreSearchResults = async (retry = false) => {
        const search = currentSearch;
        if (!search?.nextPage || search.loading || (search.failed && !retry)) return;

        const status = resultsBox.querySelector('[data-search-status]');
        const button = resultsBox.querySelector('[data-search-more]');
        search.loading = true;
        status.textContent = 'Cargando más productos…';

        try {
            const data = await fetchSearchPage(search.term, search.nextPage);
            if (search !== currentSearch) return;

            const body = resultsBox.querySelector('tbody');
            const newProducts = [];
            for (const product of data.products ?? []) {
                const id = Number(product.id);
                if (!productCache.has(id)) {
                    productCache.set(id, product);
                    newProducts.push(product);
                }
            }

            if (!search.showStore2 && newProducts.some((product) => hasStockValue(product.store_2_stock))) {
                search.showStore2 = true;
                resultsBox.querySelector('thead tr').insertAdjacentHTML('beforeend', store2Heading);
                for (const row of body.rows) row.insertAdjacentHTML('beforeend', store2Cell(null));
            }

            body.insertAdjacentHTML('beforeend', newProducts.map((product) => searchResultRow(product, search.showStore2)).join(''));
            search.nextPage = data.next_page;
            search.failed = false;
            status.textContent = search.nextPage ? '' : 'No hay más resultados.';

            if (document.activeElement === button && (newProducts.length || !search.nextPage)) {
                const firstNewRow = newProducts.length && body.querySelector(`[data-product-id="${Number(newProducts[0].id)}"]`);
                (firstNewRow || body.lastElementChild)?.focus();
            }
            button.hidden = !search.nextPage;
        } catch {
            if (search === currentSearch) {
                search.failed = true;
                status.textContent = 'No se pudieron cargar más productos. Usa «Cargar más» para reintentar.';
            }
        } finally {
            search.loading = false;
        }
    };

    const clearCreditSearch = () => {
        creditSearchVersion += 1;
        paymentCreditSearchStatus.textContent = '';
        paymentCreditMatches.hidden = true;
        paymentCreditCustomer.replaceChildren();
        paymentCreditCustomer.value = '';
    };

    const updateCreditCustomerMode = () => {
        paymentCreditSearchPanel.hidden = paymentCreditNew.checked;
        paymentCreditNewFields.hidden = !paymentCreditNew.checked;
    };

    const resetCreditCustomer = () => {
        clearCreditSearch();
        paymentCreditQuery.value = '';
        paymentCreditNew.checked = false;
        paymentCreditName.value = '';
        paymentCreditPhone.value = '';
        updateCreditCustomerMode();
    };

    const resetMixedPayment = () => {
        for (const input of Object.values(mixedAmountInputs)) {
            input.value = '0.00';
        }
        paymentCreditFields.hidden = true;
        resetCreditCustomer();
    };

    const paymentMethodTotal = () => pendingSaleId !== null ? Number(paymentTotal.dataset.total || 0) : totals().total;

    const syncPaymentMethodButtons = () => {
        for (const button of paymentMethodButtons) {
            button.setAttribute('aria-pressed', String(button.dataset.paymentMethod === activePaymentMethod));
        }
    };

    const selectPaymentMethod = (key) => {
        if (!['cash', 'credit', 'card', 'mixed', 'transfer'].includes(key)) {
            return;
        }

        if (key === 'credit') {
            if (activePaymentMethod === 'credit' && paymentMethod.value === 'mixed') {
                return;
            }
            resetMixedPayment();
            mixedAmountInputs.credit.value = paymentMethodTotal().toFixed(2);
            paymentMethod.value = 'mixed';
            activePaymentMethod = 'credit';
        } else {
            if (key === 'mixed' && activePaymentMethod === 'credit') {
                resetMixedPayment();
            }
            paymentMethod.value = key;
            activePaymentMethod = key;
        }

        syncPaymentMethodButtons();
        updateChange();
    };

    const renderPaymentItems = () => {
        if (paymentArticlesCount) {
            paymentArticlesCount.textContent = formatQuantity(
                items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0),
            );
        }

        if (paymentItemsSummary) {
            paymentItemsSummary.innerHTML = items.map((item) => `
                <div class="flex items-center justify-between gap-3 border-b border-mz-border-light/60 py-1.5 last:border-0">
                    <span class="truncate text-xs font-medium text-mz-text-primary">${escapeHtml(item.name ?? item.custom_name ?? 'Producto')}</span>
                    <span class="shrink-0 text-xs font-bold tabular-nums text-mz-text-muted">× ${escapeHtml(formatQuantity(item.quantity))}</span>
                </div>
            `).join('');
        }
    };

    const openPaymentNotes = () => {
        if (paymentNotesGroup) {
            paymentNotesGroup.hidden = false;
        }
        paymentNotes?.focus();
    };

    const resetSale = () => {
        items = [];
        pendingSaleId = null;
        selectedCartIndex = null;
        idempotencyKey = uuid();
        if (paymentMethod) {
            paymentMethod.value = 'cash';
        }
        activePaymentMethod = 'cash';
        syncPaymentMethodButtons();
        if (paymentNotes) {
            paymentNotes.value = '';
        }
        if (paymentNotesGroup) {
            paymentNotesGroup.hidden = true;
        }
        resetMixedPayment();
        cancelCustomDiscount();
        hideDiscountNotice();
        pendingBanner.classList.add('hidden');
        searchInput.value = '';
        closeSearch();
        clearError();
        renderCart();
        searchInput.focus();
    };

    const currentNote = () => paymentNotes?.value.trim() || '';

    const buildPayload = (status, payment = { amount_paid: 0, payment_method: paymentMethod?.value || 'cash' }) => ({
        status,
        ...payment,
        ...(currentNote() && { notes: currentNote() }),
        idempotency_key: idempotencyKey,
        items: items.map((item) => ({
            product_id: item.product_id,
            is_custom: item.is_custom || false,
            custom_name: item.custom_name || null,
            custom_price: item.is_custom ? item.unit_price : null,
            quantity: item.quantity,
            unit_price: item.manual_price,
            wholesale: Boolean(item.wholesale),
            discount_percent: item.discount_percent ?? null,
        })),
    });

    const postJson = async (url, payload) => {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                'X-CSRF-TOKEN': csrf,
            },
            body: JSON.stringify(payload),
        });

        const data = await response.json().catch(() => ({}));

        // Detectar día cerrado para el usuario: mostrar botón de reabrir
        if (data.day_closed_for_user) {
            reopenDayBtn?.classList.remove('hidden');
        } else {
            reopenDayBtn?.classList.add('hidden');
        }

        if (response.status === 422) {
            const errors = data.errors ? Object.values(data.errors).flat().join(' ') : (data.message || 'Revisa los datos de la venta.');
            throw new Error(errors);
        }

        if (!response.ok) {
            throw new Error(data.message || 'No se pudo registrar la venta.');
        }

        return data;
    };

    const submitSale = async (payment, { print = false } = {}) => {
        if (submitting) {
            return;
        }

        if (items.length === 0 && pendingSaleId === null) {
            showError('Agrega al menos un producto a la venta.');
            return;
        }

        submitting = true;
        paymentConfirm.disabled = true;
        if (paymentSkipPrint) {
            paymentSkipPrint.disabled = true;
        }
        let failure;

        try {
            const note = currentNote();
            const data = pendingSaleId !== null
                ? await postJson(config.routes.charge.replace('__SALE__', pendingSaleId), note ? { ...payment, notes: note } : payment)
                : await postJson(config.routes.store, buildPayload('paid', payment));

            paymentDialog.close();

            if (data?.sale) {
                const saleId = data.sale.id;
                lastSale = data.sale;
                renderLastSale();

                if (permissions.tickets_own && config.routes.ticketData) {
                    try {
                        const ticketResponse = await fetch(config.routes.ticketData.replace('__SALE__', data.sale.id), {
                            headers: { Accept: 'application/json' },
                        });

                        if (ticketResponse.ok) {
                            const { sale } = await ticketResponse.json();
                            lastSale.amount_paid = sale.amount_paid;
                            lastSale.change_amount = sale.change_amount;
                            renderLastSale();
                        }
                    } catch (error) {
                        // No bloquea el flujo si no se pueden cargar los detalles del ticket
                    }
                }

                resetSale();

                if (print && saleId) {
                    try {
                        printTicketById(saleId);
                    } catch (error) {
                        // La venta ya quedó cobrada; un fallo de impresión no debe bloquear el POS.
                    }
                }
            } else if (data?.redirect) {
                window.location.href = data.redirect;
            }
        } catch (error) {
            failure = error.message;
            showError(error.message);
        } finally {
            submitting = false;
            if (paymentDialog.open) {
                updateChange();
            } else {
                paymentConfirm.disabled = false;
                if (paymentSkipPrint) {
                    paymentSkipPrint.disabled = false;
                }
            }
        }

        if (failure) {
            paymentError.textContent = failure;
            paymentError.classList.remove('hidden');
        }
    };

    const maxPaidCents = 999_999_999_999;
    const readMixedCents = (value) => {
        const amount = value.trim();
        if (!amount) return 0;
        if (!/^(?:\d+(?:[.,]\d{0,2})?|[.,]\d{1,2})$/.test(amount)) return null;

        const [whole, fraction = ''] = amount.split(/[.,]/);
        const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
        return cents <= maxPaidCents ? cents : null;
    };

    const readMixedPayment = (totalCents) => {
        const amounts = Object.fromEntries(Object.entries(mixedAmountInputs).map(([method, input]) => [
            method, readMixedCents(input.value),
        ]));
        const { cash, card, transfer, credit } = amounts;
        if (credit === 0) {
            resetCreditCustomer();
        }
        paymentCreditFields.hidden = !(credit > 0);

        const nonCash = card + transfer + credit;
        if (Object.values(amounts).includes(null)) {
            return { error: 'Ingresa importes válidos con hasta dos decimales.' };
        }
        if (nonCash > totalCents) {
            return { error: 'La tarjeta, la transferencia y el crédito no pueden superar el total.' };
        }
        if (cash + card + transfer > maxPaidCents) {
            return { error: 'El importe recibido supera el máximo permitido.' };
        }

        const balance = totalCents - nonCash - cash;
        if (balance > 0) {
            return { balance, error: `Faltan ${formatMoney(balance / 100)} para cubrir el total.` };
        }

        let customer = {};
        if (credit > 0) {
            const name = paymentCreditName.value.trim();
            const phone = paymentCreditPhone.value.trim();
            if (paymentCreditNew.checked && name) {
                customer = { customer_name: name, ...(phone && { customer_phone: phone }) };
            } else if (!paymentCreditNew.checked && paymentCreditCustomer.value) {
                customer = { customer_credit_id: paymentCreditCustomer.value };
            } else {
                return { balance, error: 'Selecciona una cuenta de Abonos o registra un cliente con su nombre.' };
            }
        }

        return {
            balance,
            payment: {
                payment_method: 'mixed',
                payment_breakdown: Object.fromEntries(Object.entries(amounts).map(([method, cents]) => [
                    method, `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`,
                ])),
                ...customer,
            },
        };
    };

    const updateChange = () => {
        const total = pendingSaleId !== null ? Number(paymentTotal.dataset.total || 0) : totals().total;
        const method = paymentMethod?.value || 'cash';
        const mixed = method === 'mixed';
        const amountGroup = document.getElementById('payment-amount-group');

        if (amountGroup) {
            amountGroup.style.display = method === 'cash' ? 'block' : 'none';
        }
        paymentMixed.hidden = !mixed;

        if (!mixed && method !== 'cash') {
            paymentAmount.value = total.toFixed(2);
        }

        let payment, error, change, missing;
        if (mixed) {
            const result = readMixedPayment(Math.round(total * 100));
            const balance = result.balance ?? 0;
            missing = balance > 0;
            change = Math.max(0, -balance) / 100;
            paymentRemaining.textContent = result.balance == null ? '—' : formatMoney(Math.max(0, balance) / 100);
            payment = result.payment;
            error = result.error;
        } else {
            const paid = Number(paymentAmount.value) || 0;
            const difference = round(paid - total);
            missing = difference < 0;
            change = Math.max(0, difference);
            payment = missing ? null : { amount_paid: round(paid), payment_method: method };
            error = missing ? `Faltan ${formatMoney(-difference)} para cubrir el total.` : '';
        }

        paymentChange.textContent = formatMoney(change);
        paymentChange.classList.toggle('text-mz-error', missing);
        paymentChange.classList.toggle('text-mz-text-primary', !missing);
        paymentError.classList.toggle('hidden', !error);
        paymentError.textContent = error || '';
        paymentConfirm.disabled = !payment || submitting;
        if (paymentSkipPrint) {
            paymentSkipPrint.disabled = !payment || submitting;
        }
        return payment;
    };

    const confirmPayment = async (print = false) => {
        if (submitting) {
            return;
        }

        const payment = updateChange();
        if (!payment || paymentConfirm.disabled) {
            return;
        }

        await submitSale(payment, { print });
    };

    const searchCreditCustomers = async (event) => {
        event.preventDefault();
        if (paymentMixed.hidden || paymentCreditFields.hidden || paymentCreditNew.checked) return;

        const query = paymentCreditQuery.value.trim();
        clearCreditSearch();
        updateChange();
        if (!query) {
            paymentCreditSearchStatus.textContent = 'Escribe un nombre o teléfono para buscar.';
            return;
        }

        const version = creditSearchVersion;
        paymentCreditSearchStatus.textContent = 'Buscando clientes…';
        try {
            const params = new URLSearchParams({ q: query });
            const response = await fetch(`${config.routes.creditCustomers}?${params}`, {
                headers: { Accept: 'application/json' },
            });
            if (!response.ok) throw new Error();
            const { customers } = await response.json();
            if (version !== creditSearchVersion) return;

            if (customers.length === 0) {
                paymentCreditSearchStatus.textContent = 'No se encontraron clientes.';
                return;
            }

            const placeholder = document.createElement('option');
            placeholder.value = '';
            placeholder.textContent = 'Selecciona una cuenta';
            paymentCreditCustomer.appendChild(placeholder);
            for (const customer of customers) {
                const option = document.createElement('option');
                option.value = String(customer.id);
                option.textContent = `${customer.name} · ${customer.phone || 'Sin teléfono'} · #${customer.id}`;
                paymentCreditCustomer.appendChild(option);
            }
            paymentCreditCustomer.value = '';
            paymentCreditSearchStatus.textContent = 'Selecciona una cuenta de los resultados.';
            paymentCreditMatches.hidden = false;
            if (paymentDialog.open && paymentCreditSearchForm.contains(document.activeElement)) {
                paymentCreditCustomer.focus();
            }
        } catch {
            if (version === creditSearchVersion) {
                paymentCreditSearchStatus.textContent = 'No se pudieron buscar clientes. Inténtalo de nuevo.';
            }
        }
    };

    const openPayment = () => {
        if (items.length === 0 && pendingSaleId === null) {
            showError('Agrega al menos un producto a la venta.');
            return;
        }

        const total = pendingSaleId !== null ? Number(paymentTotal.dataset.total || 0) : totals().total;
        paymentTotal.textContent = formatMoney(total);
        paymentTotal.dataset.total = String(total);
        paymentAmount.value = total.toFixed(2);
        paymentError.classList.add('hidden');
        if (paymentMethod?.value !== 'mixed' || activePaymentMethod !== 'credit') {
            activePaymentMethod = paymentMethod?.value || 'cash';
        }
        syncPaymentMethodButtons();
        renderPaymentItems();
        updateChange();

        paymentDialog.showModal();
        if (paymentMethod?.value === 'mixed') {
            if (activePaymentMethod === 'credit' && !paymentCreditFields.hidden) {
                paymentCreditQuery.focus();
            } else {
                mixedAmountInputs.cash.focus();
            }
        } else if (!paymentMethod || paymentMethod.value === 'cash') {
            paymentAmount.focus();
            paymentAmount.select();
        } else {
            const activeButton = paymentMethodButtons.find((button) => button.dataset.paymentMethod === activePaymentMethod);
            (activeButton ?? paymentMethod).focus();
        }
    };

    const fetchSaleForPanel = async (saleId) => {
        const response = await fetch(config.routes.show.replace('__SALE__', saleId), {
            headers: { Accept: 'application/json' },
        });

        if (!response.ok) {
            throw new Error('La venta pendiente ya no está disponible.');
        }

        return (await response.json()).sale;
    };

    const mapSaleItems = (saleItems) => saleItems.map((item) => ({
        product_id: item.product_id,
        is_custom: Boolean(item.is_custom),
        custom_name: item.custom_name ?? null,
        custom_price: item.is_custom ? Number(item.custom_price ?? item.unit_price) : null,
        name: item.is_custom ? (item.custom_name ?? item.name) : item.name,
        image_url: item.image_url ?? null,
        category_name: item.category_name ?? null,
        warehouse_stock: item.warehouse_stock ?? null,
        store_2_stock: item.store_2_stock ?? null,
        sku: item.sku,
        barcode: item.barcode,
        price: Number(item.unit_price),
        wholesale_price: null,
        promotions: [],
        unit_price: Number(item.unit_price),
        manual_price: null,
        discount_percent: item.discount_percent == null ? null : Number(item.discount_percent),
        discount_selected: false,
        sale_mode: item.sale_mode ?? 'unit',
        quantity: Number(item.quantity),
        tax_rate: Number(item.tax_rate) || 0,
        stock: null,
        min_stock: 0,
        track_inventory: false,
    }));

    const loadPendingSale = async (saleId) => {
        try {
            const sale = await fetchSaleForPanel(saleId);

            pendingSaleId = Number(sale.id);
            items = mapSaleItems(sale.items);
            selectedCartIndex = null;
            cancelCustomDiscount();
            hideDiscountNotice();
            paymentTotal.dataset.total = String(sale.total);
            resetMixedPayment();
            if (paymentMethod) {
                paymentMethod.value = sale.payment_method || 'cash';
            }
            activePaymentMethod = paymentMethod?.value || 'cash';
            syncPaymentMethodButtons();
            pendingBanner.classList.remove('hidden');
            renderCart();
            openPayment();
        } catch (error) {
            showError(error.message);
        }
    };

    const pendingSalesDialog = document.getElementById('pending-sales-dialog');
    let pendingSales = [];

    const renderPendingSales = () => {
        const count = document.getElementById('pos-pending-count');

        if (count) {
            count.textContent = String(pendingSales.length);
            count.classList.toggle('hidden', pendingSales.length === 0);
        }

        const list = document.getElementById('pending-sales-list');

        if (!list) {
            return;
        }

        const empty = document.getElementById('pending-sales-empty');
        list.replaceChildren();
        empty?.classList.toggle('hidden', pendingSales.length > 0);

        pendingSales.forEach((sale) => {
            const row = document.createElement('div');
            row.className = 'flex flex-wrap items-center justify-between gap-3 rounded-xl border border-mz-border-light bg-mz-bg-surface-2/50 px-3 py-2.5';

            const info = document.createElement('div');
            info.className = 'min-w-0';

            const folio = document.createElement('p');
            folio.className = 'font-mono text-xs font-bold text-mz-text-primary';
            folio.textContent = sale.folio;

            const detail = document.createElement('p');
            detail.className = 'text-xs text-mz-text-muted';
            detail.textContent = `${sale.created_at} · ${sale.item_count} producto${sale.item_count === 1 ? '' : 's'} · ${formatMoney(sale.total)}`;

            info.append(folio, detail);

            const bringButton = document.createElement('button');
            bringButton.type = 'button';
            bringButton.className = 'inline-flex items-center gap-1.5 rounded-lg bg-orange-700 px-3 py-1.5 text-xs font-bold text-white transition-all hover:bg-orange-800 active:scale-95';
            bringButton.textContent = 'Traer a mi panel';
            bringButton.addEventListener('click', () => bringPendingToPanel(sale.id));

            const actions = document.createElement('div');
            actions.className = 'flex items-center gap-2';
            actions.appendChild(bringButton);

            if (permissions.cancel_sale) {
                const deleteButton = document.createElement('button');
                deleteButton.type = 'button';
                deleteButton.className = 'inline-flex items-center rounded-lg border border-mz-border-light px-2.5 py-1.5 text-xs font-bold text-mz-text-muted transition-all hover:border-mz-error/40 hover:bg-mz-error/10 hover:text-mz-error';
                deleteButton.textContent = 'Eliminar';
                deleteButton.addEventListener('click', () => deletePendingSale(sale.id));
                actions.appendChild(deleteButton);
            }

            row.append(info, actions);
            list.appendChild(row);
        });
    };

    const refreshPendingSales = async () => {
        if (!config.routes.pendingList) {
            return;
        }

        const response = await fetch(config.routes.pendingList, {
            headers: { Accept: 'application/json' },
        });

        if (!response.ok) {
            throw new Error('No se pudieron cargar los tickets pendientes.');
        }

        pendingSales = (await response.json()).sales ?? [];
        renderPendingSales();
    };

    const bringPendingToPanel = async (saleId) => {
        try {
            const sale = await fetchSaleForPanel(saleId);
            resetSale();
            items = mapSaleItems(sale.items);
            renderCart();
            pendingSalesDialog?.close();
        } catch (error) {
            showError(error.message);
        }
    };

    const deletePendingSale = async (saleId) => {
        if (! window.confirm('¿Eliminar este ticket pendiente? No se podrá cobrar después.')) {
            return;
        }

        try {
            const response = await fetch(config.routes.cancel.replace('__SALE__', saleId), {
                method: 'DELETE',
                headers: { Accept: 'application/json', 'X-CSRF-TOKEN': csrf },
            });

            if (! response.ok) {
                const data = await response.json().catch(() => ({}));
                throw new Error(data.message || 'No se pudo eliminar el ticket pendiente.');
            }

            await refreshPendingSales();
        } catch (error) {
            showError(error.message);
        }
    };

    searchInput?.addEventListener('input', () => {
        closeSearch();
        if (searchInput.value.trim()) searchTimer = setTimeout(searchNow, 50);
    });

    searchInput?.addEventListener('keydown', async (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            if (!resultsBox || resultsBox.classList.contains('hidden')) {
                return;
            }

            const rows = getSearchResultRows();

            if (rows.length === 0) {
                return;
            }

            event.preventDefault();
            const nextIndex = event.key === 'ArrowDown'
                ? (selectedSearchIndex < 0 ? 0 : Math.min(selectedSearchIndex + 1, rows.length - 1))
                : (selectedSearchIndex <= 0 ? 0 : selectedSearchIndex - 1);
            setSearchResultSelection(nextIndex, { scroll: true });
            return;
        }

        if (event.key === 'Enter') {
            event.preventDefault();

            if (
                searchInput.value.trim() === ''
                && (!resultsBox || resultsBox.classList.contains('hidden'))
                && selectedCartIndex !== null
                && items[selectedCartIndex]
                && pendingSaleId === null
            ) {
                removeCartItem(selectedCartIndex);
                return;
            }

            if (resultsBox && !resultsBox.classList.contains('hidden') && selectedSearchIndex >= 0) {
                const rows = getSearchResultRows();
                const selectedRow = rows[selectedSearchIndex];

                if (selectedRow) {
                    const product = productCache.get(Number(selectedRow.dataset.productId));

                    if (product) {
                        addProduct(product);
                        return;
                    }
                }
            }

            // Forzar búsqueda inmediata al presionar Enter (escáner)
            const products = await searchNow();

            if (products?.length) {
                addProduct(products[0]);
            } else if (products) {
                showError('Producto no encontrado.');
            }
        }
    });

    resultsBox?.addEventListener('mouseover', (event) => {
        const row = event.target?.closest?.('[data-product-id]');

        if (!row) {
            return;
        }

        const rows = getSearchResultRows();
        const index = rows.indexOf(row);

        if (index !== -1 && index !== selectedSearchIndex) {
            setSearchResultSelection(index);
        }
    });

    resultsBox?.addEventListener('scroll', () => {
        if (resultsBox.scrollHeight - resultsBox.scrollTop - resultsBox.clientHeight <= 120) {
            return loadMoreSearchResults();
        }
    });

    resultsBox?.addEventListener('click', (event) => {
        const actionButton = event.target.closest?.('[data-row-action]');

        if (actionButton) {
            event.stopPropagation();
            runProductAction(actionButton.dataset.rowAction, Number(actionButton.dataset.product));
            return;
        }

        if (event.target.closest('[data-search-more]')) return loadMoreSearchResults(true);

        const row = event.target.closest('[data-product-id]');

        if (!row) {
            return;
        }

        const product = productCache.get(Number(row.dataset.productId));

        if (product) {
            addProduct(product);
        }
    });

    resultsBox?.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            const rows = getSearchResultRows();

            if (rows.length === 0) {
                return;
            }

            const currentRow = event.target?.closest?.('[data-product-id]');
            const currentIndex = currentRow ? rows.indexOf(currentRow) : selectedSearchIndex;
            const nextIndex = event.key === 'ArrowDown'
                ? (currentIndex < 0 ? 0 : Math.min(currentIndex + 1, rows.length - 1))
                : (currentIndex <= 0 ? 0 : currentIndex - 1);

            event.preventDefault();
            setSearchResultSelection(nextIndex, { scroll: true });
            rows[nextIndex]?.focus?.();
            return;
        }

        if (event.key !== 'Enter' && event.key !== ' ') return;
        if (event.target.closest?.('[data-row-action]')) return;
        const row = event.target.closest('[data-product-id]');
        if (!row) return;
        event.preventDefault();
        const product = productCache.get(Number(row.dataset.productId));
        if (product) addProduct(product);
    });

    cartBody?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-view-image]');
        if (!button || button.disabled) return;
        const item = items[Number(button.dataset.viewImage)];
        if (!item?.image_url || !imageDialog) return;
        imageTrigger = button;
        imageTitle.textContent = item.name;
        imagePreview.alt = item.name;
        imagePreview.hidden = false;
        imageError.hidden = true;
        imagePreview.src = item.image_url;
        imageDialog.showModal();
    });

    imagePreview?.addEventListener('error', () => {
        imagePreview.hidden = true;
        imageError.hidden = false;
    });
    imageDialog?.addEventListener('close', () => {
        imageTrigger?.focus();
        imageTrigger = null;
    });
    [cartBody, resultsBox].forEach((container) => container?.addEventListener('error', (event) => {
        const image = event.target;
        if (!image.matches('[data-product-thumbnail]')) return;
        image.hidden = true;
        image.nextElementSibling.hidden = false;
        const button = image.closest('[data-view-image]');
        if (button) {
            button.disabled = true;
            button.setAttribute('aria-label', 'Foto no disponible');
        }
    }, true));

    document.addEventListener('click', (event) => {
        if ((currentSearch || searchTimer !== null) && event.target !== searchInput && !resultsBox.contains(event.target)) {
            closeSearch();
        }
    });

    document.querySelectorAll('[data-add-product]').forEach((button) => {
        button.addEventListener('click', () => {
            try {
                addProduct(JSON.parse(button.dataset.addProduct));
            } catch (error) {
                showError('No se pudo agregar el producto.');
            }
        });
    });

    const editCart = (event) => {
        const input = event.target.closest('[data-action]');

        if (!input) {
            return;
        }

        const index = Number(input.dataset.index);
        const item = items[index];

        if (!item || pendingSaleId !== null) {
            return;
        }

        if (input.dataset.action === 'quantity') {
            if (event.type === 'input') {
                return;
            }

            if (!validQuantity(input.value, item.sale_mode)) {
                showError('La cantidad debe ser positiva, hasta 9999; solo granel permite hasta 3 decimales.');
                input.value = formatQuantity(item.quantity);
                return;
            }

            const quantity = Number(input.value);

            item.quantity = quantity;
            input.value = String(quantity);
            syncItemPrice(item);
            renderCart();
        }

        if (input.dataset.action === 'price') {
            item.manual_price = round(Math.max(0, Number(input.value) || 0));
            item.unit_price = item.discount_percent
                ? round(item.manual_price * (1 - item.discount_percent / 100))
                : item.manual_price;
            item.wholesale = false;
            syncWholesaleToggle();
            if (event.type === 'change') {
                renderCart();
                return;
            }
        }

        renderTotals();

        const row = input.closest('tr');

        if (row) {
            row.querySelector('[data-line-total]').textContent = formatMoney(lineTotal(item));
        }
    };
    cartBody?.addEventListener('input', editCart);
    cartBody?.addEventListener('change', editCart);
    cartBody?.addEventListener('change', (event) => {
        if (event.target.dataset?.action !== 'discount-select') {
            return;
        }
        const index = Number(event.target.dataset.index);
        if (canSelectDiscount(items[index])) {
            selectCartItem(index, event.target.checked);
        }
    });

    cartBody?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-action="remove"]');

        if (!button) {
            if (!event.target.closest('input, button, select, textarea')) {
                const row = event.target.closest('[data-cart-row]');

                if (row) {
                    selectCartItem(Number(row.dataset.cartRow));
                }
            }

            return;
        }

        removeCartItem(Number(button.dataset.index));
    });

    cartBody?.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') {
            return;
        }

        const row = event.target.closest('[data-cart-row]');

        if (row && !event.target.closest('input, button, select, textarea')) {
            event.preventDefault();
            const index = Number(row.dataset.cartRow);
            const searchEmpty = (searchInput?.value ?? '').trim() === '';
            const noSearchOpen = !resultsBox || resultsBox.classList.contains('hidden');

            if (event.key === 'Enter' && index === selectedCartIndex && noSearchOpen && searchEmpty && pendingSaleId === null) {
                removeCartItem(index);
                return;
            }

            selectCartItem(index);
        }
    });

    wholesaleToggle?.addEventListener('change', () => setWholesale(wholesaleToggle.checked));

    selectAllDiscount?.addEventListener('change', () => {
        const selected = Boolean(selectAllDiscount.checked);
        items.filter(canSelectDiscount).forEach((item) => { item.discount_selected = selected; });
        syncCartSelection();
    });

    discountSelect?.addEventListener('change', () => {
        hideDiscountNotice();
        if (discountSelect.value === 'custom') {
            toggleCustomDiscount(true);
            return;
        }
        toggleCustomDiscount(false);
        if (discountSelect.value) {
            applySelectiveDiscount(discountSelect.value);
        }
    });

    discountCustomApply?.addEventListener('click', () => applySelectiveDiscount(discountCustomValue?.value));
    discountCustomCancel?.addEventListener('click', cancelCustomDiscount);
    discountCustomValue?.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault?.();
            applySelectiveDiscount(discountCustomValue.value);
        }
        if (event.key === 'Escape') {
            event.preventDefault?.();
            cancelCustomDiscount();
            discountSelect?.focus?.();
        }
    });

    // Producto común: abrir modal y agregar artículo libre al carrito
    customProductForm?.addEventListener('submit', (event) => {
        event.preventDefault();

        const name = customProductName?.value.trim();
        const price = Number(customProductPrice?.value);
        const quantity = Number(customProductQuantity?.value);

        if (!name) {
            showCustomProductError('Escribe el nombre del producto.');
            customProductName?.focus();
            return;
        }

        if (!Number.isFinite(price) || price <= 0) {
            showCustomProductError('Escribe un precio válido mayor a cero.');
            customProductPrice?.focus();
            return;
        }

        if (!validQuantity(customProductQuantity?.value)) {
            showCustomProductError('La cantidad debe ser un entero de 1 a 9999.');
            customProductQuantity?.focus();
            return;
        }

        addCustomProduct(name, price, quantity);
    });

    document.querySelector('[data-amount-exact]')?.addEventListener('click', () => {
        paymentAmount.value = Number(paymentTotal.dataset.total || 0).toFixed(2);
        updateChange();
    });

    document.querySelectorAll('[data-amount]').forEach((button) => {
        button.addEventListener('click', () => {
            paymentAmount.value = Number(button.dataset.amount).toFixed(2);
            updateChange();
        });
    });

    paymentAmount?.addEventListener('input', updateChange);
    for (const input of Object.values(mixedAmountInputs)) {
        input.addEventListener('focus', () => input.select());
        input.addEventListener('input', updateChange);
    }
    paymentCreditSearchForm.addEventListener('submit', searchCreditCustomers);
    paymentCreditQuery.addEventListener('input', () => {
        clearCreditSearch();
        updateChange();
    });
    paymentCreditCustomer.addEventListener('change', updateChange);
    paymentCreditNew.addEventListener('change', () => {
        updateCreditCustomerMode();
        (paymentCreditNew.checked ? paymentCreditName : paymentCreditQuery).focus();
        updateChange();
    });
    paymentCreditName.addEventListener('input', updateChange);
    paymentCreditPhone.addEventListener('input', updateChange);

    const reopenMyDay = async () => {
        try {
            const response = await fetch(config.routes.reopen_my_day, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'X-CSRF-TOKEN': csrf,
                },
            });

            if (response.ok) {
                window.location.reload();
            } else {
                const data = await response.json().catch(() => ({}));
                showError(data.message || 'No se pudo reabrir el corte.');
            }
        } catch (error) {
            showError('No se pudo reabrir el corte. Revisa tu conexión.');
        }
    };

    document.getElementById('pos-reopen-day')?.addEventListener('click', reopenMyDay);

    document.getElementById('pos-charge')?.addEventListener('click', openPayment);

    document.getElementById('pos-pending')?.addEventListener('click', async () => {
        if (items.length === 0) {
            showError('Agrega al menos un producto a la venta.');
            return;
        }

        if (!window.confirm('¿Dejar esta venta pendiente? No se descontarán existencias ni se moverá caja hasta cobrarla.')) {
            return;
        }

        submitting = true;

        try {
            await postJson(config.routes.store, buildPayload('pending'));
            resetSale();
            // El ticket ya quedó guardado aunque falle la actualización del conteo.
            await refreshPendingSales().catch(() => {});
        } catch (error) {
            showError(error.message);
        } finally {
            submitting = false;
        }
    });

    document.getElementById('pos-pending-list')?.addEventListener('click', () => {
        pendingSalesDialog?.showModal();
        refreshPendingSales().catch((error) => showError(error.message));
    });

    const localToday = () => {
        const date = new Date();
        date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
        return date.toISOString().slice(0, 10);
    };

    document.getElementById('pos-day-sales')?.addEventListener('click', () => {
        if (daySalesDate && ! daySalesDate.value) {
            daySalesDate.value = localToday();
        }
        daySalesDialog?.showModal();
        daySalesSearch?.focus?.();
        loadDaySales({ selectFirst: true }).catch((error) => showError(error.message));
    });

    daySalesSearch?.addEventListener('input', () => {
        clearTimeout(daySalesTimer);
        daySalesTimer = setTimeout(() => {
            daySalesTimer = null;
            loadDaySales({ selectFirst: true }).catch((error) => showError(error.message));
        }, 250);
    });

    daySalesDate?.addEventListener('change', () => loadDaySales({ selectFirst: true }).catch((error) => showError(error.message)));

    document.getElementById('day-sales-today')?.addEventListener('click', () => {
        if (daySalesDate) {
            daySalesDate.value = localToday();
        }
        loadDaySales({ selectFirst: true }).catch((error) => showError(error.message));
    });

    const handleDaySalesKeydown = async (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            if (daySales.length === 0) {
                return;
            }

            event.preventDefault();
            const currentIndex = daySales.findIndex((sale) => sale.id === selectedDaySaleId);
            const nextIndex = event.key === 'ArrowDown'
                ? (currentIndex === -1 ? 0 : Math.min(currentIndex + 1, daySales.length - 1))
                : (currentIndex <= 0 ? 0 : currentIndex - 1);
            const nextSale = daySales[nextIndex];

            if (nextSale) {
                selectDaySale(nextSale.id, { scroll: true });
            }
            return;
        }

        if (event.key === 'Enter') {
            event.preventDefault();

            if (event.target === daySalesSearch && daySalesTimer !== null) {
                clearTimeout(daySalesTimer);
                daySalesTimer = null;
                await loadDaySales({ selectFirst: true }).catch((error) => showError(error.message));
                return;
            }

            if (daySales.length > 0) {
                selectDaySale(selectedDaySaleId ?? daySales[0].id, { scroll: true });
            }
        }
    };

    daySalesSearch?.addEventListener('keydown', handleDaySalesKeydown);
    daySalesListRegion?.addEventListener('keydown', handleDaySalesKeydown);

    daySalesRows?.addEventListener('click', (event) => {
        const row = event.target.closest('[data-day-sale]');
        if (row) {
            selectDaySale(Number(row.dataset.daySale));
        }
    });

    daySalesItems?.addEventListener('click', (event) => {
        const row = event.target.closest('[data-day-item]');
        if (! row) {
            return;
        }

        const id = Number(row.dataset.dayItem);
        const item = selectedDaySale()?.items.find((candidate) => candidate.id === id);
        if (! item || Number(item.available_quantity) <= 0) {
            return;
        }

        selectedDayItemId = id;
        renderDaySaleDetail();
    });

    daySalesReturn?.addEventListener('click', returnSelectedItem);
    daySalesCancel?.addEventListener('click', cancelSelectedSale);
    daySalesPrint?.addEventListener('click', () => {
        const sale = selectedDaySale();
        if (sale) {
            printTicketById(sale.id);
        }
    });

    document.getElementById('pos-new-sale')?.addEventListener('click', resetSale);
    document.getElementById('pos-clear')?.addEventListener('click', () => {
        if (items.length > 0 && !window.confirm('¿Eliminar la venta actual?')) {
            return;
        }

        resetSale();
    });

    document.getElementById('pos-print-ticket')?.addEventListener('click', () => printTicketById(lastSale?.id));

    paymentConfirm?.addEventListener('click', () => confirmPayment(true));
    paymentSkipPrint?.addEventListener('click', () => confirmPayment(false));
    paymentNotesToggle?.addEventListener('click', openPaymentNotes);

    for (const button of paymentMethodButtons) {
        button.addEventListener('click', () => selectPaymentMethod(button.dataset.paymentMethod));
    }

    paymentDialog?.addEventListener('keydown', async (event) => {
        if (event.defaultPrevented) {
            return;
        }

        if (event.key === 'F1') {
            event.preventDefault();
            await confirmPayment(true);
        } else if (event.key === 'F2') {
            event.preventDefault();
            await confirmPayment(false);
        } else if (event.key === 'F4') {
            event.preventDefault();
            openPaymentNotes();
        }
    });

    document.querySelectorAll('[data-close-dialog]').forEach((button) => {
        button.addEventListener('click', () => {
            document.getElementById(button.dataset.closeDialog)?.close();
        });
    });

    document.querySelectorAll('[data-cash-open]').forEach((button) => {
        button.addEventListener('click', () => {
            const type = button.dataset.cashOpen;
            cashType.value = type;
            cashTitle.textContent = type === 'in' ? 'Entrada de efectivo' : 'Salida de efectivo';

            const cashConcept = document.getElementById('cash-concept');
            if (cashConcept) {
                cashConcept.placeholder = type === 'in'
                    ? '¿De dónde entra el efectivo?'
                    : '¿Por qué sale el efectivo?';
            }

            cashError?.classList.add('hidden');

            cashDialog.showModal();
        });
    });

    // Formato de miles y centavos al salir del campo de monto
    const cashAmount = document.getElementById('cash-amount');
    cashAmount?.addEventListener('blur', () => {
        cashAmount.value = formatCashAmount(cashAmount.value);
    });

    // Envía el movimiento por AJAX para mostrar los errores de validación dentro del modal
    const cashForm = document.getElementById('cash-form');
    const cashSaveButton = cashForm?.querySelector('button[type="submit"]');
    let cashSubmitting = false;

    const setCashSubmitting = (value) => {
        cashSubmitting = value;

        if (value) {
            cashSaveButton?.setAttribute('disabled', 'disabled');
            cashSaveButton?.classList.add('opacity-75', 'cursor-not-allowed');
        } else {
            cashSaveButton?.removeAttribute('disabled');
            cashSaveButton?.classList.remove('opacity-75', 'cursor-not-allowed');
        }
    };

    const showCashError = (message) => {
        if (!cashError) {
            return;
        }

        cashError.textContent = message;
        cashError.classList.remove('hidden');
    };

    cashForm?.addEventListener('submit', async (event) => {
        event.preventDefault();

        if (cashSubmitting) {
            return; // Evita doble envío por clic rápido
        }

        cashError?.classList.add('hidden');

        const raw = Number(parseCashAmount(cashAmount?.value));

        if (!Number.isFinite(raw) || raw <= 0) {
            showCashError('Escribe un monto válido mayor a cero.');
            cashAmount?.focus();
            return;
        }

        cashAmount.value = String(raw);
        setCashSubmitting(true);

        try {
            const response = await fetch(cashForm.action, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'X-CSRF-TOKEN': csrf,
                },
                body: new FormData(cashForm),
                redirect: 'manual',
            });

            // Laravel responde con un redirect (302) cuando el movimiento se guarda
            if (response.type === 'opaqueredirect' || response.redirected || response.ok) {
                cashForm.reset();
                cashDialog?.close();
                window.location.href = config.routes.cash;
                return;
            }

            const data = await response.json().catch(() => ({}));
            const errors = data.errors
                ? Object.values(data.errors).flat().join(' ')
                : (data.message || 'No se pudo registrar el movimiento.');

            showCashError(errors);
        } catch (error) {
            showCashError(error.message || 'No se pudo registrar el movimiento. Revisa tu conexión.');
        } finally {
            setCashSubmitting(false);
        }
    });

    // Re-habilitar el botón si el diálogo se cierra sin enviar (evita quedar bloqueado)
    cashDialog?.addEventListener('close', () => {
        setCashSubmitting(false);
        cashForm?.reset();
        cashError?.classList.add('hidden');
    });

    // Iniciar día: registra únicamente el efectivo inicial del turno.
    const startDaySaveButton = startDayForm?.querySelector('button[type="submit"]');
    let startDaySubmitting = false;

    const setStartDaySubmitting = (value) => {
        startDaySubmitting = value;

        if (value) {
            startDaySaveButton?.setAttribute('disabled', 'disabled');
            startDaySaveButton?.classList.add('opacity-75', 'cursor-not-allowed');
        } else {
            startDaySaveButton?.removeAttribute('disabled');
            startDaySaveButton?.classList.remove('opacity-75', 'cursor-not-allowed');
        }
    };

    const showStartDayError = (message) => {
        if (!startDayError) {
            return;
        }

        startDayError.textContent = message;
        startDayError.classList.remove('hidden');
    };

    startDayAmount?.addEventListener('blur', () => {
        startDayAmount.value = formatCashAmount(startDayAmount.value);
    });

    startDayForm?.addEventListener('submit', async (event) => {
        event.preventDefault();

        if (startDaySubmitting) {
            return;
        }

        startDayError?.classList.add('hidden');

        const raw = Number(parseCashAmount(startDayAmount?.value));

        if (!Number.isFinite(raw) || raw <= 0) {
            showStartDayError('Escribe un monto válido mayor a cero.');
            startDayAmount?.focus();
            return;
        }

        startDayAmount.value = String(raw);
        setStartDaySubmitting(true);

        try {
            const response = await fetch(startDayForm.action, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'X-CSRF-TOKEN': csrf,
                },
                body: new FormData(startDayForm),
                redirect: 'manual',
            });

            if (response.type === 'opaqueredirect' || response.redirected || response.ok) {
                startDayForm.reset();
                startDayDialog?.close();
                window.location.reload();
                return;
            }

            const data = await response.json().catch(() => ({}));
            const errors = data.errors
                ? Object.values(data.errors).flat().join(' ')
                : (data.message || 'No se pudo registrar el efectivo inicial.');

            showStartDayError(errors);
        } catch (error) {
            showStartDayError(error.message || 'No se pudo registrar el efectivo inicial. Revisa tu conexión.');
        } finally {
            setStartDaySubmitting(false);
        }
    });

    startDayDialog?.addEventListener('close', () => {
        setStartDaySubmitting(false);
        startDayForm?.reset();
        startDayError?.classList.add('hidden');
    });

    document.addEventListener('keydown', (event) => {
        if (event.defaultPrevented || document.querySelector('dialog[open]')) {
            return;
        }

        const editing = event.target?.isContentEditable || event.target?.closest?.('input, textarea, select');
        const searchResultsVisible = resultsBox
            && !resultsBox.classList.contains('hidden')
            && resultsBox.querySelectorAll('tbody tr[data-product-id]').length > 0;
        const isCartArrow = (event.key === 'ArrowDown' || event.key === 'ArrowUp')
            && !searchResultsVisible
            && items.length > 0
            && (!editing || event.target === searchInput);
        // El buscador mantiene los atajos de función del flujo de escáner, nunca Delete/Escape.
        const scannerShortcut = event.target === searchInput && ['F12', 'F6', 'F7', 'F8', 'F11'].includes(event.key);
        const isMinus = event.key === 'Minus' || event.key === 'NumpadSubtract';
        const searchEmpty = (searchInput?.value ?? '').trim() === '';
        const noSearchOpen = !resultsBox || resultsBox.classList.contains('hidden');
        const hasCartSelection = selectedCartIndex !== null && Boolean(items[selectedCartIndex]) && pendingSaleId === null;
        const cartShortcut = hasCartSelection
            && noSearchOpen
            && (isMinus || event.key === 'Enter')
            && (!editing || (event.target === searchInput && searchEmpty))
            && !(event.key === 'Enter' && event.target?.closest?.('button, a'));

        if (editing && !scannerShortcut && !isCartArrow && !cartShortcut) {
            return;
        }

        if (cartShortcut) {
            event.preventDefault();

            if (isMinus) {
                decrementCartItem();
            } else {
                removeCartItem(selectedCartIndex);
            }

            return;
        }

        if (isCartArrow) {
            event.preventDefault();
            const nextIndex = event.key === 'ArrowDown'
                ? (selectedCartIndex === null ? 0 : Math.min(selectedCartIndex + 1, items.length - 1))
                : (selectedCartIndex === null || selectedCartIndex <= 0 ? 0 : selectedCartIndex - 1);
            selectedCartIndex = nextIndex;
            syncCartSelection();
            cartBody.children[nextIndex]?.scrollIntoView?.({ block: 'nearest' });
            return;
        }

        if (event.key === 'F12') {
            event.preventDefault();
            openPayment();
        }

        if (event.key === 'F6') {
            event.preventDefault();
            document.getElementById('pos-pending')?.click();
        }

        if (event.key === 'F7') {
            event.preventDefault();
            document.querySelector('[data-cash-open="in"]')?.click();
        }

        if (event.key === 'F8') {
            event.preventDefault();
            document.querySelector('[data-cash-open="out"]')?.click();
        }

        if (event.key === 'F11') {
            event.preventDefault();
            if (!wholesaleToggle.disabled) {
                wholesaleToggle.checked = !wholesaleToggle.checked;
                setWholesale(wholesaleToggle.checked);
            }
        }

        if (event.key === 'Delete') {
            event.preventDefault();
            if (items.length > 0 && !pendingSaleId) {
                if (window.confirm('¿Eliminar el último artículo de la venta?')) {
                    items.pop();
                    selectedCartIndex = null;
                    renderCart();
                }
            }
        }
    });

    paymentMethod?.addEventListener('change', () => {
        activePaymentMethod = paymentMethod.value;
        syncPaymentMethodButtons();
        updateChange();
    });

    syncPaymentMethodButtons();
    renderLastSale();
    renderCart();
    refreshPendingSales().catch(() => {});

    const pendingId = new URLSearchParams(window.location.search).get('pending');

    if (pendingId) {
        loadPendingSale(pendingId);
    }
}
