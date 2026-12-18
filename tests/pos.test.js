import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import vm from 'node:vm';
import numeral from 'numeral';

const source = readFileSync(new URL('../resources/js/pos/pos.js', import.meta.url), 'utf8')
    .replace("import numeral from 'numeral';", '')
    .replace("import { printTicketFrame } from '../ticket-print.js';", '');

test('the POS starts each login in day mode and remembers manual changes during the session', () => {
    const layout = readFileSync(new URL('../resources/views/layouts/admin.blade.php', import.meta.url), 'utf8');
    const script = layout.match(/<script id="pos-theme-script">([\s\S]*?)<\/script>/)[1];
    const login = readFileSync(new URL('../resources/views/auth/login.blade.php', import.meta.url), 'utf8');
    const resetScript = login.match(/<script id="pos-theme-reset">([\s\S]*?)<\/script>/)[1];
    const saved = new Map();
    const loadTheme = (sessionStorage) => {
        const toggle = Object.assign(new EventTarget(), {
            setAttribute(name, value) { this[name] = value; },
        });
        const root = { dataset: { posTheme: 'light' } };
        const document = Object.assign(new EventTarget(), {
            documentElement: root,
            getElementById: () => toggle,
        });
        vm.runInNewContext(script, { document, sessionStorage, localStorage: { getItem: () => 'dark' } });
        document.dispatchEvent(new Event('DOMContentLoaded'));
        return { root, toggle };
    };
    const storage = {
        getItem: (key) => saved.get(key),
        setItem: (key, value) => saved.set(key, value),
        removeItem: (key) => saved.delete(key),
    };

    const day = loadTheme(storage);
    assert.equal(day.root.dataset.posTheme, 'light');
    assert.equal(day.toggle['aria-pressed'], 'false');
    day.toggle.dispatchEvent(new Event('click'));
    assert.equal(day.root.dataset.posTheme, 'dark');
    assert.equal(day.toggle['aria-pressed'], 'true');

    const night = loadTheme(storage);
    assert.equal(night.root.dataset.posTheme, 'dark');
    assert.equal(night.toggle['aria-pressed'], 'true');
    night.toggle.dispatchEvent(new Event('click'));
    assert.equal(loadTheme(storage).root.dataset.posTheme, 'light');

    night.toggle.dispatchEvent(new Event('click'));
    vm.runInNewContext(resetScript, { sessionStorage: storage });
    assert.equal(loadTheme(storage).root.dataset.posTheme, 'light');

    const blocked = loadTheme(undefined);
    blocked.toggle.dispatchEvent(new Event('click'));
    assert.equal(blocked.root.dataset.posTheme, 'dark');
});

async function pos({ pending = null, ticket = null, lastSale = null, daySales = [], canPrint = true, rejectPayment = false, confirm = true,
    products = [{ id: 7, name: 'Aceite', price: 100, wholesale_price: 80, tax_rate: 0, track_inventory: false, sale_mode: 'unit' }],
    searchPage, creditSearch = () => [] } = {}) {
    const elements = new Map();
    const requests = [];
    const creditQueries = [];
    const confirmations = [];
    const printRequests = [];
    const navigations = [];
    const timers = new Set();
    const element = (tagName = 'DIV') => {
        const listeners = new Map();
        const classes = new Set();
        return {
            tagName, value: '', textContent: '', dataset: {}, style: {}, children: [], open: false,
            disabled: false, isContentEditable: false,
            classList: {
                add: (...names) => names.forEach((name) => classes.add(name)),
                remove: (...names) => names.forEach((name) => classes.delete(name)),
                contains: (name) => classes.has(name),
                toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name),
            },
            set innerHTML(value) { this.html = value; this.children = []; },
            get innerHTML() { return this.html || ''; },
            addEventListener(type, callback) {
                listeners.set(type, [...(listeners.get(type) || []), callback]);
            },
            async emit(type, event = {}) {
                event.type ??= type;
                event.target ??= this;
                event.preventDefault ??= () => { event.defaultPrevented = true; };
                event.stopPropagation ??= () => { event.propagationStopped = true; };
                for (const callback of listeners.get(type) || []) {
                    await callback(event);
                }
                await setImmediate();
                return event;
            },
            click() { return this.disabled ? Promise.resolve() : this.emit('click'); },
            appendChild(child) { this.children.push(child); child.parent = this; },
            append(...children) { this.children.push(...children); },
            replaceChildren(...children) { this.children = children; },
            remove() { this.parent.children = this.parent.children.filter((child) => child !== this); },
            closest(selector) {
                if (selector === '[data-action]' && this.dataset.action) return this;
                if (selector === '[data-action="remove"]' && this.dataset.action === 'remove') return this;
                if (selector === '[data-row-action]' && this.dataset.rowAction) return this;
                if (selector === '[data-product-id]' && this.dataset.productId) return this;
                if (selector === '[data-cart-row]' && this.dataset.cartRow !== undefined) return this;
                if (selector === 'button, a' && ['BUTTON', 'A'].includes(this.tagName)) return this;
                if (selector === 'input, button, select, textarea' && ['INPUT', 'BUTTON', 'SELECT', 'TEXTAREA'].includes(this.tagName)) return this;
                if (selector === '[data-search-more]' && 'searchMore' in this.dataset) return this;
                if (selector === '[data-day-sale]' && this.dataset.daySale) return this;
                if (selector === '[data-view-image]' && this.dataset.viewImage !== undefined) return this;
                if (selector === 'input, textarea, select' && ['INPUT', 'TEXTAREA', 'SELECT'].includes(this.tagName)) return this;
                return null;
            },
            querySelector(selector) {
                if (selector === '[data-action="discount-select"]' && this.innerHTML.includes('data-action="discount-select"')) {
                    return this.discountCheckbox ??= Object.assign(element('INPUT'), {
                        dataset: { action: 'discount-select', index: this.dataset.cartRow },
                    });
                }
                return null;
            },
            querySelectorAll() { return []; },
            matches(selector) { return selector === '[data-product-thumbnail]' && this.dataset.productThumbnail !== undefined; },
            setAttribute(name, value) { this[name] = value; },
            getAttribute(name) { return this[name] ?? null; },
            focus() { document.activeElement = this; },
            select() {}, reset() {},
            setAttribute(name, value) { this[name] = value; },
            scrolledWith: null,
            scrollIntoView(opts) { this.scrolledWith = opts ?? true; },
            showModal() { this.open = true; },
            close() { this.open = false; void this.emit('close'); },
            async cancel() {
                const event = await this.emit('cancel');
                if (!event.defaultPrevented) this.close();
            },
        };
    };
    for (const id of ('pos-config pos-search pos-results pos-cart-table pos-cart-body pos-empty pos-empty-cell pos-cart-store2-heading pos-items-count pos-total '
        + 'product-image-dialog product-image-preview product-image-title product-image-error product-image-close '
        + 'pos-wholesale pos-discount-select pos-discount-custom pos-discount-custom-value pos-discount-custom-apply pos-discount-custom-cancel pos-discount-notice pos-select-all '
         + 'pos-error pending-banner payment-dialog payment-amount payment-total payment-change payment-error '
         + 'payment-confirm payment-method payment-amount-group cash-dialog cash-type cash-title cash-error start-day-dialog '
         + 'payment-mixed payment-remaining payment-credit-fields payment-credit-search-panel payment-credit-search-form '
         + 'payment-credit-query payment-credit-search-status payment-credit-matches payment-credit-customer payment-credit-new '
         + 'payment-credit-new-fields payment-credit-name payment-credit-phone '
         + 'payment-pay-skip payment-notes-toggle payment-notes-group payment-notes payment-items-summary payment-articles-count '
        + 'custom-product-dialog custom-product-form custom-product-name custom-product-price custom-product-quantity '
        + 'custom-product-error pos-charge pos-pending pos-new-sale pos-clear '
        + 'bulk-dialog bulk-form bulk-close-btn bulk-name bulk-price bulk-stock-info bulk-available-stock bulk-quantity bulk-amount bulk-total bulk-error bulk-cancel bulk-accept '
        + 'last-sale-indicator last-sale-folio last-sale-paid last-sale-change pos-print-ticket '
        + 'pos-day-sales day-sales-dialog day-sales-search day-sales-date day-sales-today day-sales-list-region day-sales-rows day-sales-items day-sales-detail-code day-sales-print').split(' ')) {
        elements.set(id, element(id.endsWith('-dialog') ? 'DIALOG' : 'DIV'));
    }
    const get = (id) => elements.get(id);
    get('day-sales-search').tagName = 'INPUT';
    get('day-sales-date').tagName = 'INPUT';
    const daySalesRowMap = new Map();
    const daySalesRowsEl = get('day-sales-rows');
    Object.defineProperty(daySalesRowsEl, 'innerHTML', {
        get() { return this.html || ''; },
        set(value) {
            this.html = value;
            this.children = [];
            daySalesRowMap.clear();
            for (const match of String(value).matchAll(/data-day-sale="(\d+)"/g)) {
                const row = element('TR');
                row.dataset.daySale = match[1];
                daySalesRowMap.set(match[1], row);
            }
        },
    });
    daySalesRowsEl.querySelector = (selector) => {
        const match = selector.match(/^\[data-day-sale="(\d+)"\]$/);
        return match ? (daySalesRowMap.get(match[1]) ?? null) : null;
    };
    const resultsBox = get('pos-results');
    let searchResultRowsCache = [];
    const syncSearchResultRows = () => {
        const ids = [...String(resultsBox.html || '').matchAll(/data-product-id="(\d+)"/g)].map((m) => m[1]);
        const byId = new Map(searchResultRowsCache.map((r) => [r.dataset.productId, r]));
        searchResultRowsCache = ids.map((id) => {
            if (byId.has(id)) return byId.get(id);
            const row = element('TR');
            row.dataset.productId = id;
            return row;
        });
    };
    Object.defineProperty(resultsBox, 'innerHTML', {
        get() { return this.html || ''; },
        set(value) {
            this.html = value;
            this.children = [];
            searchResultRowsCache = [];
            syncSearchResultRows();
        },
    });
    resultsBox.querySelectorAll = (selector) => {
        if (selector === 'tbody tr[data-product-id]') {
            syncSearchResultRows();
            return searchResultRowsCache;
        }
        return [];
    };
    resultsBox.classList.add('hidden');
    const moreButton = element('BUTTON');
    moreButton.dataset.searchMore = '';
    const resultStatus = element('P');
    const resultBody = Object.assign(element('TBODY'), {
        rows: [],
        insertAdjacentHTML: (_, markup) => {
            resultsBox.html = resultsBox.innerHTML.replace('</tbody>', () => `${markup}</tbody>`);
        },
    });
    const resultHeading = {
        insertAdjacentHTML: (_, markup) => {
            resultsBox.html = resultsBox.innerHTML.replace('</tr>', () => `${markup}</tr>`);
        },
    };
    resultsBox.querySelector = (selector) => ({
        '[data-search-more]': moreButton,
        '[data-search-status]': resultStatus,
        'tbody': resultBody,
        'thead tr': resultHeading,
    })[selector] ?? null;
    resultsBox.contains = (target) => [resultsBox, moreButton].includes(target);
    get('day-sales-print').disabled = true;
    get('pos-search').tagName = 'INPUT';
    get('bulk-quantity').tagName = 'INPUT';
    get('bulk-amount').tagName = 'INPUT';
    get('bulk-accept').tagName = 'BUTTON';
    get('bulk-cancel').tagName = 'BUTTON';
    get('bulk-close-btn').tagName = 'BUTTON';
    get('bulk-cancel').dataset.closeDialog = 'bulk-dialog';
    get('product-image-close').dataset.closeDialog = 'product-image-dialog';
    get('product-image-error').hidden = true;
    get('payment-method').tagName = 'SELECT';
    get('payment-method').value = 'cash';
    get('payment-notes').tagName = 'TEXTAREA';
    get('payment-notes-group').hidden = true;
    const paymentMethodButtons = ['cash', 'credit', 'card', 'mixed', 'transfer'].map((method) => {
        const button = Object.assign(element('BUTTON'), { dataset: { paymentMethod: method } });
        button.setAttribute('aria-pressed', method === 'cash' ? 'true' : 'false');
        return button;
    });
    for (const method of ['cash', 'card', 'transfer', 'credit']) {
        elements.set(`payment-mixed-${method}`, Object.assign(element('INPUT'), { value: '0.00' }));
    }
    get('payment-credit-new').checked = false;
    get('payment-credit-search-form').contains = (target) => target === get('payment-credit-query');
    const cashIn = element('BUTTON');
    cashIn.dataset.cashOpen = 'in';
    const cashOut = element('BUTTON');
    cashOut.dataset.cashOpen = 'out';
    const exact = element('BUTTON');
    const frequentButtons = products.map((product) => Object.assign(element('BUTTON'), { dataset: { addProduct: JSON.stringify(product) } }));
    const document = Object.assign(element(), {
        body: element('BODY'),
        getElementById: (id) => get(id) || null,
        createElement: element,
        querySelector(selector) {
            if (selector === 'dialog[open]') return [...elements.values()].find((entry) => entry.tagName === 'DIALOG' && entry.open) || null;
            if (selector === '[data-cash-open="in"]') return cashIn;
            if (selector === '[data-cash-open="out"]') return cashOut;
            if (selector === '[data-amount-exact]') return exact;
            return null;
        },
        querySelectorAll(selector) {
            if (selector === '[data-cash-open]') return [cashIn, cashOut];
            if (selector === '[data-add-product]') return frequentButtons;
            if (selector === '[data-close-dialog]') return [get('bulk-cancel'), get('product-image-close')];
            if (selector === '[data-payment-method]') return paymentMethodButtons;
            return [];
        },
    });
    get('pos-config').textContent = JSON.stringify({
        permissions: { wholesale: true, discount: true, price_edit: true, tickets_own: canPrint }, csrf: 'test', lastSale,
         routes: { search: '/search', store: '/store', show: '/sale/__SALE__', charge: '/sale/__SALE__/charge', pending: '/pending',
            creditCustomers: '/credit-customers', dayList: '/day-sales', ticket: '/ticket/__SALE__', ticketData: ticket ? '/ticket-data/__SALE__' : undefined,
            productEdit: '/admin/productos/__PRODUCT__/editar', productIndex: '/admin/productos' },
    });
    const window = {
        location: {
            search: pending ? '?pending=41' : '',
            get href() { return navigations[navigations.length - 1] ?? ''; },
            set href(url) { navigations.push(url); },
            assign() { assert.fail('Printing must not navigate the POS'); },
        },
        confirm: (message) => { confirmations.push(message); return confirm; },
        open() { assert.fail('Printing must not open another window'); },
    };
    vm.runInNewContext(source, {
        document, numeral, URLSearchParams, printTicketFrame: (request) => printRequests.push(request),
        setTimeout: (callback) => { timers.add(callback); return callback; },
        clearTimeout: (callback) => timers.delete(callback),
        window,
        fetch: async (url, options) => {
            if (options?.method === 'POST') {
                requests.push({ url, payload: JSON.parse(options.body) });
                if (rejectPayment) return { ok: false, status: 422, json: async () => ({ message: 'Cobro rechazado.' }) };
                return { ok: true, json: async () => ({ sale: { id: url.endsWith('/charge') ? 41 : 42, folio: 'TEST' } }) };
            }
            if (url === '/ticket-data/42') {
                return { ok: true, json: async () => ticket };
            }
            if (url.startsWith('/day-sales?')) {
                return { ok: true, json: async () => ({ sales: daySales }) };
            }
            if (url.startsWith('/search?')) {
                return {
                    ok: true,
                    json: async () => searchPage ? searchPage(new URLSearchParams(url.split('?')[1])) : { products },
                };
            }
            if (url.startsWith('/credit-customers?')) {
                const query = new URLSearchParams(url.split('?')[1]).get('q');
                creditQueries.push(query);
                return { ok: true, json: async () => ({ customers: await creditSearch(query) }) };
            }
            return { ok: true, json: async () => ({ sale: pending }) };
        },
    }, { filename: 'resources/js/pos/pos.js' });
    await setImmediate();
    return {
        get, requests, creditQueries, confirmations, printRequests, navigations, window, document, element, exact, frequentButtons, moreButton, resultStatus,
        paymentMethodButtons,
        paymentMethodButton(method) {
            return paymentMethodButtons.find((button) => button.dataset.paymentMethod === method);
        },
        async paymentMethod(method) {
            get('payment-method').value = method;
            await get('payment-method').emit('change');
        },
        async mixedAmounts(amounts) {
            for (const [method, value] of Object.entries(amounts)) {
                const input = get(`payment-mixed-${method}`);
                input.value = value;
                await input.emit('input');
            }
        },
        async selectDaySale(id) {
            const row = element('TR');
            row.dataset.daySale = String(id);
            await get('day-sales-rows').emit('click', { target: row });
        },
        async scan() {
            get('pos-search').value = '750123';
            await get('pos-search').emit('keydown', { key: 'Enter' });
        },
        async results(term = 'aceite') {
            get('pos-search').value = term;
            await get('pos-search').emit('input');
            for (const callback of timers) {
                timers.delete(callback);
                await callback();
            }
        },
        async search(index = 0) {
            await this.results();
            const button = element('BUTTON');
            button.dataset.productId = String(products[index].id);
            await get('pos-results').emit('click', { target: button });
        },
        async bulk(quantity) {
            get('bulk-quantity').value = String(quantity);
            await get('bulk-quantity').emit('input');
            await get('bulk-form').emit('submit');
        },
        async editQuantity(quantity, index = 0) {
            const input = element('INPUT');
            input.dataset = { action: 'quantity', index: String(index) };
            input.value = String(quantity);
            await get('pos-cart-body').emit('change', { target: input });
            return input;
        },
        async selectCartRow(index) {
            const cart = get('pos-cart-body');
            await cart.emit('click', { target: cart.children[index] });
        },
        async selectDiscount(index, checked = true) {
            const cart = get('pos-cart-body');
            const checkbox = cart.children[index].querySelector('[data-action="discount-select"]');
            checkbox.checked = checked;
            await cart.emit('change', { target: checkbox });
        },
        async chooseDiscount(value) {
            get('pos-discount-select').value = value;
            await get('pos-discount-select').emit('change');
        },
        async customDiscount(value) {
            get('pos-discount-custom-value').value = value;
            await get('pos-discount-custom-value').emit('keydown', { key: 'Enter' });
        },
        async custom(name, price) {
            get('custom-product-name').value = name;
            get('custom-product-price').value = String(price);
            get('custom-product-quantity').value = '1';
            await get('custom-product-form').emit('submit');
        },
        async key(key, target = document) { return document.emit('keydown', { key, target }); },
    };
}

test('the restored last paid ticket survives a new cart and updates after another charge', async () => {
    const ui = await pos({
        lastSale: { id: 16, folio: 'V-000016', amount_paid: 70, change_amount: 0 },
        ticket: { sale: { amount_paid: 100, change_amount: 0 } },
    });
    assert.equal(ui.get('last-sale-folio').textContent, 'V-000016');
    assert.equal(ui.get('last-sale-paid').textContent, '$70.00');
    await ui.get('pos-new-sale').click();
    await ui.get('pos-clear').click();
    await ui.get('pos-print-ticket').click();

    await ui.scan();
    await ui.get('pos-charge').click();
    await ui.get('payment-confirm').click();
    await ui.get('pos-print-ticket').click();
    await ui.get('pos-print-ticket').click();

    assert.equal(ui.get('last-sale-folio').textContent, 'TEST');
    assert.equal(ui.get('last-sale-paid').textContent, '$100.00');
    assert.deepEqual(ui.printRequests.map(({ url }) => url), ['/ticket/16', '/ticket/42', '/ticket/42', '/ticket/42']);
    assert.equal(ui.requests.length, 1);
});

test('the day sales modal auto-selects the first sale and prints the selected ticket, not the last sale', async () => {
    const ui = await pos({ lastSale: { id: 16 }, daySales: [{ id: 15, code: 'V-000015' }, { id: 17, code: 'V-000017' }] });
    await ui.get('pos-day-sales').click();
    assert.equal(ui.get('day-sales-print').disabled, false);
    assert.equal(ui.get('day-sales-detail-code').textContent, 'V-000015');
    await ui.selectDaySale(17);
    await ui.get('day-sales-print').click();

    assert.deepEqual(ui.printRequests.map(({ url }) => url), ['/ticket/17']);
    assert.deepEqual(ui.requests, []);
});

test('both buttons refuse to print without permission', async () => {
    const ui = await pos({ lastSale: { id: 16 }, canPrint: false, daySales: [{ id: 15, code: 'V-000015' }] });
    await ui.get('pos-day-sales').click();
    await ui.selectDaySale(15);
    for (const id of ['pos-print-ticket', 'day-sales-print']) {
        assert.equal(ui.get(id).disabled, true);
        await ui.get(id).emit('click');
    }
    await ui.scan();
    await ui.get('pos-charge').click();
    await ui.get('payment-confirm').click();
    assert.deepEqual(ui.printRequests, []);
});

test('a failed print reports the error without discarding the cart or recording another sale', async () => {
    const ui = await pos({ lastSale: { id: 16 } });
    await ui.scan();
    await ui.get('pos-print-ticket').click();
    ui.printRequests[0].onError('No se pudo imprimir el ticket.');

    assert.match(ui.get('pos-error').innerHTML, /No se pudo imprimir el ticket/);
    assert.equal(ui.get('pos-cart-body').children.length, 1);
    assert.deepEqual(ui.requests, []);
});

test('saving a pending sale or failing to charge never requests printing', async () => {
    const pending = await pos({ lastSale: { id: 16 } });
    await pending.scan();
    await pending.get('pos-pending').click();
    assert.equal(pending.requests[0].payload.status, 'pending');
    assert.deepEqual(pending.printRequests, []);
    await pending.get('pos-print-ticket').click();
    assert.deepEqual(pending.printRequests.map(({ url }) => url), ['/ticket/16']);

    const rejected = await pos({ rejectPayment: true });
    await rejected.scan();
    await rejected.get('pos-charge').click();
    await rejected.get('payment-confirm').click();
    assert.match(rejected.get('pos-error').innerHTML, /Cobro rechazado/);
    assert.deepEqual(rejected.printRequests, []);
});

test('a new sale defaults to cash after charging the previous sale by card', async () => {
    const ui = await pos();
    await ui.scan();
    await ui.get('pos-charge').click();
    ui.get('payment-method').value = 'card';
    await ui.get('payment-method').emit('change');
    await ui.get('payment-confirm').click();

    await ui.scan();
    await ui.get('pos-charge').click();

    assert.equal(ui.get('payment-method').value, 'cash');
    assert.equal(ui.get('payment-amount-group').style.display, 'block');
    await ui.get('payment-confirm').click();
    assert.deepEqual(ui.requests.map(({ payload }) => payload.payment_method), ['card', 'cash']);
});

for (const method of ['card', 'transfer']) {
    test(`${method}: changing from insufficient cash enables confirmation and submits the total`, async () => {
        const ui = await pos();
        await ui.scan();
        await ui.get('pos-charge').click();
        ui.get('payment-amount').value = '10';
        await ui.get('payment-amount').emit('input');
        assert.equal(ui.get('payment-confirm').disabled, true);
        ui.get('payment-method').value = method;
        await ui.get('payment-method').emit('change');
        assert.equal(ui.get('payment-amount').value, '100.00');
        assert.equal(ui.get('payment-confirm').disabled, false);
        assert.equal(ui.get('payment-change').textContent, '$0.00');
        assert.equal(ui.get('payment-amount-group').style.display, 'none');
        ui.get('payment-dialog').close();
        await ui.get('pos-charge').click();
        ui.get('payment-amount').value = '0';
        await ui.get('payment-confirm').click();
        assert.equal(ui.requests.length, 1);
        assert.equal(ui.requests[0].payload.amount_paid, 100);
        assert.equal(ui.requests[0].payload.payment_method, method);
    });
}

test('cash retains insufficient-payment checks, change and exact amount', async () => {
    const ui = await pos();
    await ui.scan();
    await ui.get('pos-charge').click();
    await ui.paymentMethod('card');
    await ui.paymentMethod('cash');
    assert.equal(ui.get('payment-amount-group').style.display, 'block');
    ui.get('payment-amount').value = '99';
    await ui.get('payment-amount').emit('input');
    await ui.get('payment-confirm').click();
    assert.equal(ui.requests.length, 0);
    assert.equal(ui.get('payment-confirm').disabled, true);
    assert.match(ui.get('payment-error').textContent, /Faltan \$1\.00/);
    ui.get('payment-amount').value = '150';
    await ui.get('payment-amount').emit('input');
    assert.equal(ui.get('payment-change').textContent, '$50.00');
    assert.equal(ui.get('payment-confirm').disabled, false);
    await ui.exact.click();
    assert.equal(ui.get('payment-amount').value, '100.00');
    await ui.get('payment-confirm').click();
    assert.equal(ui.requests[0].payload.amount_paid, 100);
});

test('mixed payments send four decimal amounts and a selected account, then reset the next sale', async () => {
    const ui = await pos({ creditSearch: () => [{ id: 12, name: 'Ana <Ríos>', phone: '555 1200' }] });
    await ui.custom('Servicio', 1000);
    await ui.get('pos-charge').click();
    await ui.paymentMethod('mixed');
    assert.equal(ui.get('payment-amount-group').style.display, 'none');
    assert.equal(ui.get('payment-mixed').hidden, false);
    assert.equal(ui.get('payment-credit-fields').hidden, true);
    for (const method of ['cash', 'card', 'transfer', 'credit']) {
        assert.equal(ui.get(`payment-mixed-${method}`).value, '0.00');
    }
    await ui.mixedAmounts({ cash: '400', card: '300', transfer: '200', credit: '150' });
    assert.equal(ui.get('payment-change').textContent, '$50.00');
    assert.equal(ui.get('payment-remaining').textContent, '$0.00');
    assert.equal(ui.get('payment-confirm').disabled, true);

    ui.get('payment-credit-query').focus();
    ui.get('payment-credit-query').value = ' Ana <Ríos> ';
    await ui.get('payment-credit-search-form').emit('submit');
    assert.deepEqual(ui.creditQueries, ['Ana <Ríos>']);
    assert.equal(ui.get('payment-credit-matches').hidden, false);
    assert.equal(ui.document.activeElement, ui.get('payment-credit-customer'));
    assert.equal(ui.get('payment-credit-customer').children[1].textContent, 'Ana <Ríos> · 555 1200 · #12');
    assert.equal(ui.get('payment-confirm').disabled, true);
    ui.get('payment-credit-customer').value = '12';
    await ui.get('payment-credit-customer').emit('change');
    await ui.get('payment-confirm').click();

    const [{ url, payload }] = ui.requests;
    assert.equal(url, '/store');
    assert.equal(payload.status, 'paid');
    assert.equal(payload.payment_method, 'mixed');
    assert.deepEqual(payload.payment_breakdown, { cash: '400.00', card: '300.00', transfer: '200.00', credit: '150.00' });
    assert.equal(payload.customer_credit_id, '12');
    assert.equal('customer_name' in payload, false);
    assert.equal('amount_paid' in payload, false);

    await ui.scan();
    await ui.get('pos-charge').click();
    assert.equal(ui.get('payment-method').value, 'cash');
    await ui.paymentMethod('mixed');
    for (const method of ['cash', 'card', 'transfer', 'credit']) {
        assert.equal(ui.get(`payment-mixed-${method}`).value, '0.00');
    }
    assert.equal(ui.get('payment-credit-customer').value, '');
    assert.equal(ui.get('payment-credit-query').value, '');
});

test('a pending mixed charge balances cents against the saved total and sends a new customer', async () => {
    const ui = await pos({ pending: {
        id: 41, total: '0.30', payment_method: 'mixed',
        items: [{ product_id: 7, name: 'Aceite', unit_price: 100, quantity: 1, tax_rate: 0 }],
    } });
    assert.equal(ui.document.activeElement, ui.get('payment-mixed-cash'));
    await ui.mixedAmounts({ cash: '', transfer: ',10', credit: '.20' });
    assert.equal(ui.get('payment-change').textContent, '$0.00');
    assert.equal(ui.get('payment-remaining').textContent, '$0.00');
    assert.equal(ui.get('payment-confirm').disabled, true);

    ui.get('payment-credit-new').checked = true;
    await ui.get('payment-credit-new').emit('change');
    assert.equal(ui.document.activeElement, ui.get('payment-credit-name'));
    assert.equal(ui.get('payment-credit-search-panel').hidden, true);
    ui.get('payment-credit-name').value = '  Cliente nuevo  ';
    await ui.get('payment-credit-name').emit('input');
    ui.get('payment-credit-phone').value = ' 555 1234 ';
    await ui.get('payment-credit-phone').emit('input');
    await ui.get('payment-confirm').click();

    assert.deepEqual(ui.requests, [{ url: '/sale/41/charge', payload: {
        payment_method: 'mixed',
        payment_breakdown: { cash: '0.00', card: '0.00', transfer: '0.10', credit: '0.20' },
        customer_name: 'Cliente nuevo',
        customer_phone: '555 1234',
    } }]);
    assert.deepEqual(ui.creditQueries, []);
});

test('mixed payments report missing cents and block invalid amounts or electronic overpayment', async () => {
    const ui = await pos();
    await ui.scan();
    await ui.get('pos-charge').click();
    await ui.paymentMethod('mixed');

    await ui.mixedAmounts({ cash: '70.00', card: '29.99' });
    assert.equal(ui.get('payment-remaining').textContent, '$0.01');
    assert.equal(ui.get('payment-confirm').disabled, true);
    await ui.mixedAmounts({ card: '100.01' });
    assert.match(ui.get('payment-error').textContent, /no pueden superar el total/);
    assert.equal(ui.get('payment-change').textContent, '$0.00');
    assert.equal(ui.get('payment-confirm').disabled, true);
    for (const invalid of ['-1', '1.001', '1e2']) {
        await ui.mixedAmounts({ card: invalid });
        assert.match(ui.get('payment-error').textContent, /hasta dos decimales/);
        assert.equal(ui.get('payment-confirm').disabled, true);
    }
    await ui.mixedAmounts({ cash: '9999999999.99', card: '1.00' });
    assert.match(ui.get('payment-error').textContent, /supera el máximo permitido/);
    assert.equal(ui.get('payment-confirm').disabled, true);
    await ui.get('payment-confirm').emit('click');
    assert.deepEqual(ui.requests, []);
});

test('clearing mixed credit erases customer details and ignores late search results', async () => {
    let respond;
    const ui = await pos({ creditSearch: () => new Promise((resolve) => { respond = resolve; }) });
    await ui.scan();
    await ui.get('pos-charge').click();
    await ui.paymentMethod('mixed');
    await ui.get('payment-credit-search-form').emit('submit');
    assert.deepEqual(ui.creditQueries, []);
    await ui.mixedAmounts({ cash: '70', card: '30', credit: '1' });

    ui.get('payment-credit-query').value = 'Ana';
    const search = ui.get('payment-credit-search-form').emit('submit');
    ui.get('payment-credit-new').checked = true;
    await ui.get('payment-credit-new').emit('change');
    ui.get('payment-credit-name').value = 'Otro cliente';
    ui.get('payment-credit-phone').value = '123';
    await ui.mixedAmounts({ credit: '0' });
    respond([{ id: 12, name: 'Ana', phone: null }]);
    await search;

    assert.equal(ui.get('payment-credit-fields').hidden, true);
    assert.equal(ui.get('payment-credit-matches').hidden, true);
    assert.equal(ui.get('payment-credit-customer').children.length, 0);
    assert.equal(ui.get('payment-credit-query').value, '');
    assert.equal(ui.get('payment-credit-new').checked, false);
    assert.equal(ui.get('payment-credit-name').value, '');
    assert.equal(ui.get('payment-credit-phone').value, '');
    await ui.get('payment-confirm').click();
    assert.deepEqual(ui.requests[0].payload.payment_breakdown, { cash: '70.00', card: '30.00', transfer: '0.00', credit: '0.00' });
    assert.equal(Object.keys(ui.requests[0].payload).some((key) => key.startsWith('customer_')), false);
});

test('a rejected mixed charge keeps the amounts, quick customer and idempotency key for retry', async () => {
    const ui = await pos({ rejectPayment: true });
    await ui.scan();
    await ui.get('pos-charge').click();
    await ui.paymentMethod('mixed');
    await ui.mixedAmounts({ cash: '40', card: '30', credit: '30' });
    ui.get('payment-credit-new').checked = true;
    await ui.get('payment-credit-new').emit('change');
    ui.get('payment-credit-name').value = 'Cliente nuevo';
    await ui.get('payment-credit-name').emit('input');

    await ui.get('payment-confirm').click();
    assert.equal(ui.get('payment-dialog').open, true);
    assert.match(ui.get('payment-error').textContent, /Cobro rechazado/);
    await ui.get('payment-dialog').cancel();
    await ui.get('pos-charge').click();
    assert.equal(ui.get('payment-method').value, 'mixed');
    await ui.get('payment-confirm').click();

    assert.equal(ui.requests.length, 2);
    assert.deepEqual(ui.requests[1], ui.requests[0]);
    assert.equal(ui.requests[1].payload.customer_name, 'Cliente nuevo');
    assert.equal('customer_phone' in ui.requests[1].payload, false);
});

test('custom lines keep separate prices and submit the edited custom price', async () => {
    const ui = await pos();
    await ui.custom('Mano de obra', 20);
    await ui.custom('Mano de obra', 30);
    await ui.custom('Mano de obra', 30);
    await ui.custom('Otro trabajo', 20);
    assert.equal(ui.get('pos-cart-body').children.length, 3);
    const input = ui.element('INPUT');
    input.dataset = { action: 'price', index: '0' };
    input.value = '25';
    await ui.get('pos-cart-body').emit('input', { target: input });
    await ui.scan();
    await ui.get('pos-pending').click();
    assert.deepEqual(ui.requests[0].payload.items.map((item) => [item.product_id, item.is_custom, item.custom_name, item.custom_price, item.quantity]), [
        [null, true, 'Mano de obra', 25, 1],
        [null, true, 'Mano de obra', 30, 2],
        [null, true, 'Otro trabajo', 20, 1],
        [7, false, null, null, 1],
    ]);
});

test('pending custom lines preserve identity and charge the saved total, including reopening', async () => {
    const ui = await pos({ pending: {
        id: 41, total: 75, payment_method: 'transfer',
        items: [20, 30].map((price) => ({ product_id: null, is_custom: true, name: `Trabajo ${price}`, custom_name: `Trabajo ${price}`, custom_price: price, unit_price: price, quantity: 1, tax_rate: 0 })),
    } });
    assert.equal(ui.get('pos-cart-body').children.length, 2);
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /Trabajo 20/);
    assert.match(ui.get('pos-cart-body').children[1].innerHTML, /Trabajo 30/);
    assert.equal(ui.get('payment-method').value, 'transfer');
    assert.equal(ui.get('payment-change').textContent, '$0.00');
    ui.get('payment-dialog').close();
    await ui.get('pos-charge').click();
    await ui.get('payment-confirm').click();
    assert.deepEqual(ui.requests, [{ url: '/sale/41/charge', payload: { amount_paid: 75, payment_method: 'transfer' } }]);
});

test('any open dialog blocks all global shortcuts without preventing native Escape cancellation', async () => {
    const ui = await pos();
    await ui.scan();
    for (const id of ['payment-dialog', 'cash-dialog', 'custom-product-dialog', 'start-day-dialog', 'bulk-dialog']) {
        const dialog = ui.get(id);
        dialog.showModal();
        for (const key of ['Escape', 'Delete', 'F12', 'F6', 'F7', 'F8', 'F11']) {
            const event = await ui.key(key);
            assert.equal(event.defaultPrevented, undefined);
            assert.equal(ui.get('pos-cart-body').children.length, 1);
            assert.equal(ui.get('pos-wholesale').checked, false);
        }
        dialog.close(); // Native cancellation itself requires a browser, not this DOM stub.
    }
    await ui.key('Escape');
    assert.equal(ui.get('pos-cart-body').children.length, 1);
    assert.equal(ui.confirmations.length, 0);
    assert.equal(ui.requests.length, 0);
});

test('editing blocks shortcuts; focused scanner search still supports function keys and Enter', async () => {
    const ui = await pos();
    await ui.scan();
    for (const tag of ['INPUT', 'TEXTAREA', 'SELECT', 'SPAN']) {
        const target = ui.element(tag);
        target.isContentEditable = tag === 'SPAN';
        for (const key of ['Delete', 'Escape', 'F12', 'F6', 'F7', 'F8', 'F11']) {
            await ui.key(key, target);
            assert.equal(ui.get('pos-cart-body').children.length, 1);
            assert.equal(ui.get('payment-dialog').open, false);
            assert.equal(ui.get('cash-dialog').open, false);
        }
    }
    await ui.key('Delete', ui.get('pos-search'));
    await ui.key('Escape', ui.get('pos-search'));
    assert.equal(ui.get('pos-cart-body').children.length, 1);
    assert.equal(ui.confirmations.length, 0);
    await ui.key('F12', ui.get('pos-search'));
    assert.equal(ui.get('payment-dialog').open, true);
    ui.get('payment-dialog').close();
    await ui.key('F7', ui.get('pos-search'));
    assert.equal(ui.get('cash-dialog').open, true);
    assert.equal(ui.get('cash-type').value, 'in');
    ui.get('cash-dialog').close();
    await ui.key('F8', ui.get('pos-search'));
    assert.equal(ui.get('cash-type').value, 'out');
    ui.get('cash-dialog').close();
    await ui.key('F11', ui.get('pos-search'));
    assert.equal(ui.get('pos-total').textContent, '$100.00');
    await ui.key('F6', ui.get('pos-search'));
    assert.equal(ui.requests[0].payload.status, 'pending');
    assert.equal(ui.confirmations.length, 1);
});

test('Delete outside editing still confirms removal and explicit clear still confirms', async () => {
    const ui = await pos();
    await ui.scan();
    await ui.key('Delete');
    assert.equal(ui.get('pos-cart-body').children.length, 0);
    assert.equal(ui.confirmations.length, 1);
    await ui.scan();
    await ui.get('pos-clear').click();
    assert.equal(ui.get('pos-cart-body').children.length, 0);
    assert.equal(ui.confirmations.length, 2);
});

const bulkProduct = { id: 8, name: 'Aceite a granel', sale_mode: 'bulk', price: 14.10, wholesale_price: 12, tax_rate: 0.16, track_inventory: true, stock: 2.75, available_stock: 2.75 };

for (const entry of ['scan', 'search', 'frequent']) {
    test(`${entry}: bulk asks for quantity before mutating the cart and submits exact quantity and money`, async () => {
        const ui = await pos({ products: [bulkProduct] });

        if (entry === 'frequent') {
            await ui.frequentButtons[0].click();
        } else {
            await ui[entry]();
        }

        assert.equal(ui.get('bulk-dialog').open, true);
        assert.equal(ui.document.activeElement, ui.get('bulk-quantity'));
        assert.equal(ui.get('bulk-name').textContent, 'Aceite a granel');
        assert.equal(ui.get('bulk-price').textContent, '$14.10');
        assert.equal(ui.get('pos-cart-body').children.length, 0);
        ui.get('bulk-quantity').value = '0.500';
        await ui.get('bulk-quantity').emit('input');
        assert.equal(ui.get('bulk-total').textContent, '$7.05');

        await ui.get('bulk-form').emit('submit');
        await ui.get('bulk-form').emit('submit');
        assert.equal(ui.get('bulk-dialog').open, false);
        assert.equal(ui.document.activeElement, ui.get('pos-search'));
        assert.equal(ui.get('pos-total').textContent, '$7.05');
        assert.equal(ui.get('pos-items-count').textContent, '1 renglón');
        assert.match(ui.get('pos-cart-body').children[0].innerHTML, /step="0\.001" min="0\.001" max="9999" value="0\.5"/);
        await ui.get('pos-charge').click();
        await ui.get('payment-confirm').click();
        assert.equal(ui.requests[0].payload.amount_paid, 7.05);
        assert.equal(ui.requests[0].payload.items[0].quantity, 0.5);
        assert.equal('sale_mode' in ui.requests[0].payload.items[0], false);
        assert.equal('inventory_snapshot' in ui.requests[0].payload.items[0], false);
    });
}

for (const cancellation of ['button', 'Escape']) {
    test(`bulk ${cancellation} discards the addition and preserves existing quantity, price and shortcuts`, async () => {
        const ui = await pos({ products: [bulkProduct] });
        await ui.scan();
        await ui.bulk(0.5);
        const before = ui.get('pos-cart-body').children[0].innerHTML;
        await ui.scan();
        ui.get('bulk-quantity').value = '0.125';
        for (const key of ['Delete', 'F12', 'F6', 'F7', 'F8', 'F11', 'Escape']) {
            const event = await ui.key(key, ui.get('bulk-quantity'));
            assert.equal(event.defaultPrevented, undefined);
        }

        if (cancellation === 'button') {
            await ui.get('bulk-cancel').click();
        } else {
            await ui.get('bulk-dialog').cancel();
        }

        assert.equal(ui.get('bulk-dialog').open, false);
        assert.equal(ui.document.activeElement, ui.get('pos-search'));
        assert.equal(ui.get('pos-cart-body').children[0].innerHTML, before);
        assert.equal(ui.get('pos-total').textContent, '$7.05');
        assert.equal(ui.requests.length, 0);
        assert.equal(ui.confirmations.length, 0);
    });
}

test('bulk readding uses the selected line wholesale or overridden price and sums thousandths only on confirmation', async () => {
    const ui = await pos({ products: [bulkProduct] });
    await ui.scan();
    assert.equal(ui.get('bulk-price').textContent, '$14.10');
    await ui.bulk(0.1);
    await ui.selectCartRow(0);
    ui.get('pos-wholesale').checked = true;
    await ui.get('pos-wholesale').emit('change');
    assert.equal(ui.get('pos-total').textContent, '$1.20');
    const price = ui.element('INPUT');
    price.dataset = { action: 'price', index: '0' };
    price.value = '15.25';
    await ui.get('pos-cart-body').emit('input', { target: price });
    await ui.scan();
    assert.equal(ui.get('bulk-price').textContent, '$15.25');
    assert.equal(ui.get('pos-total').textContent, '$1.53');
    await ui.bulk(0.2);
    assert.equal(ui.get('pos-total').textContent, '$4.58');
    assert.equal(ui.get('pos-cart-body').children.length, 1);
    await ui.get('pos-pending').click();
    assert.equal(ui.requests[0].payload.items[0].quantity, 0.3);
    assert.equal(ui.requests[0].payload.items[0].unit_price, 15.25);
    assert.equal(ui.requests[0].payload.items[0].wholesale, false);
});

test('bulk edits retain fractions and invalid quantities never truncate or clamp', async () => {
    const ui = await pos({ products: [bulkProduct] });
    await ui.scan();
    for (const invalid of ['0', '-1', '0.0001', '1.2345', '10000', '1e-3', '']) {
        await ui.bulk(invalid);
        assert.equal(ui.get('bulk-dialog').open, true);
        assert.equal(ui.get('pos-cart-body').children.length, 0);
        assert.equal(ui.get('bulk-error').classList.contains('hidden'), false);
    }
    await ui.bulk(0.001);
    await ui.editQuantity('0.125');
    assert.equal(ui.get('pos-total').textContent, '$1.76');
    for (const invalid of ['0.0001', '0', '10000']) {
        const input = await ui.editQuantity(invalid);
        assert.equal(input.value, '0.125');
        assert.equal(ui.get('pos-total').textContent, '$1.76');
    }
    const aboveStock = await ui.editQuantity('2.751');
    assert.equal(aboveStock.value, '2.751');
    assert.equal(ui.get('pos-total').textContent, '$38.79');
    await ui.editQuantity('0.125');

    await ui.scan();
    await ui.bulk(2.75);
    assert.equal(ui.get('bulk-dialog').open, false);
    assert.equal(ui.get('pos-total').textContent, '$40.54');
    await ui.get('pos-pending').click();
    assert.equal(ui.requests[0].payload.items[0].quantity, 2.875);
});

test('bulk readding checks the accumulated 9999 limit', async () => {
    const product = { ...bulkProduct, available_stock: 10000, stock: 10000 };
    const ui = await pos({ products: [product] });
    await ui.scan();
    await ui.bulk(9998.999);
    const rowBeforeRejection = ui.get('pos-cart-body').children[0].innerHTML;
    await ui.scan();
    await ui.bulk(0.002);
    assert.equal(ui.get('bulk-dialog').open, true);
    assert.equal(ui.get('bulk-quantity').value, '0.002');
    assert.equal(ui.get('bulk-error').classList.contains('hidden'), false);
    assert.match(ui.get('bulk-error').textContent, /cantidad acumulada.*9999/);
    assert.equal(ui.get('pos-error').classList.contains('hidden'), true);
    assert.equal(ui.get('pos-cart-body').children[0].innerHTML, rowBeforeRejection);
    await ui.bulk(0.001);
    assert.equal(ui.get('bulk-dialog').open, false);
    await ui.get('pos-pending').click();
    assert.equal(ui.requests[0].payload.items[0].quantity, 9999);
});

test('bulk readding accumulates quantities even when displayed availability drops', async () => {
    const product = { ...bulkProduct };
    const ui = await pos({ products: [product] });
    await ui.scan();
    await ui.bulk(0.5);
    product.available_stock = 0.625;
    await ui.scan();
    await ui.bulk(0.25);
    assert.equal(ui.get('bulk-dialog').open, false);
    assert.equal(ui.get('pos-total').textContent, '$10.58');
    await ui.get('pos-pending').click();
    assert.equal(ui.requests[0].payload.items[0].quantity, 0.75);
});

for (const available of [3, null]) {
    test(`kit availability ${available} ignores zero parent stock and keeps quantities integral`, async () => {
        const ui = await pos({ products: [{ id: 9, name: 'Paquete', sale_mode: 'kit', price: 30, wholesale_price: null, stock: 0, available_stock: available, track_inventory: available !== null, kit_deduct_components: available !== null }] });
        await ui.scan();
        assert.equal(ui.get('bulk-dialog').open, false);
        assert.equal(ui.get('pos-cart-body').children.length, 1);
        const input = await ui.editQuantity(0.5);
        assert.equal(input.value, '1');
        assert.equal(ui.get('pos-total').textContent, '$30.00');
        await ui.editQuantity(3);
        await ui.scan();
        assert.equal(ui.get('pos-total').textContent, '$120.00');
        await ui.get('pos-pending').click();
        assert.equal(ui.requests[0].payload.items[0].quantity, 4);
    });
}

test('kit with zero derived availability can be added; stock is checked when charging', async () => {
    const ui = await pos({ products: [{ id: 9, name: 'Paquete agotado', sale_mode: 'kit', price: 30, stock: 100, available_stock: 0, track_inventory: true }] });
    await ui.scan();
    assert.equal(ui.get('pos-cart-body').children.length, 1);
    assert.equal(ui.get('pos-total').textContent, '$30.00');
    assert.equal(ui.get('pos-error').classList.contains('hidden'), true);
});

test('bulk without inventory accepts fractions despite zero parent stock and cancellation leaves an empty cart', async () => {
    const ui = await pos({ products: [{ ...bulkProduct, track_inventory: false, stock: 0, available_stock: null }] });
    await ui.scan();
    await ui.get('bulk-cancel').click();
    assert.equal(ui.get('pos-cart-body').children.length, 0);
    assert.equal(ui.document.activeElement, ui.get('pos-search'));
    await ui.scan();
    await ui.bulk(0.5);
    assert.equal(ui.get('pos-total').textContent, '$7.05');
});

test('unit and custom quantities reject fractions instead of silently flooring', async () => {
    const ui = await pos();
    await ui.scan();
    assert.equal((await ui.editQuantity(1.5)).value, '1');
    await ui.custom('Servicio', 20);
    assert.equal((await ui.editQuantity(0.5, 1)).value, '1');
    ui.get('custom-product-name').value = 'Otro';
    ui.get('custom-product-price').value = '10';
    ui.get('custom-product-quantity').value = '1.5';
    await ui.get('custom-product-form').emit('submit');
    assert.equal(ui.get('pos-cart-body').children.length, 2);
    await ui.get('pos-pending').click();
    assert.deepEqual(ui.requests[0].payload.items.map((item) => item.quantity), [1, 1]);
});

test('mixed quantities keep the total and row count without subtotal or tax cards', async () => {
    const ui = await pos({ products: [bulkProduct, { ...bulkProduct, id: 10, name: 'Otro aceite' }] });
    await ui.frequentButtons[0].click();
    await ui.bulk(0.001);
    await ui.frequentButtons[1].click();
    await ui.bulk(0.001);
    assert.equal(ui.get('pos-subtotal'), undefined);
    assert.equal(ui.get('pos-tax'), undefined);
    assert.equal(ui.get('pos-total').textContent, '$0.02');
    assert.equal(ui.get('pos-items-count').textContent, '2 renglones');
});

test('pending bulk stays fractional and locked while charge sends only payment information', async () => {
    const ui = await pos({ pending: { id: 41, total: 1.76, payment_method: 'cash', items: [{ product_id: 8, sale_mode: 'bulk', name: 'Aceite guardado', unit_price: 14.10, quantity: 0.125, tax_rate: 0.16 }] } });
    const row = ui.get('pos-cart-body').children[0].innerHTML;
    assert.match(row, />0\.125<\/span>/);
    assert.doesNotMatch(row, /data-action="quantity"/);
    ui.get('payment-dialog').close();
    await ui.scan();
    assert.equal(ui.get('bulk-dialog').open, false);
    assert.equal(ui.get('pos-cart-body').children[0].innerHTML, row);
    await ui.get('pos-charge').click();
    await ui.get('payment-confirm').click();
    assert.deepEqual(ui.requests, [{ url: '/sale/41/charge', payload: { amount_paid: 1.76, payment_method: 'cash' } }]);
    assert.deepEqual(ui.printRequests.map(({ url }) => url), ['/ticket/41']);
});

test('bulk modal bidirectional calculation updates amount from quantity and quantity from amount', async () => {
    const ui = await pos({ products: [bulkProduct] });
    await ui.scan();

    assert.equal(ui.get('bulk-dialog').open, true);
    assert.equal(ui.get('bulk-quantity').value, '1.00');
    assert.equal(ui.get('bulk-amount').value, '14.10');
    assert.equal(ui.get('bulk-price').textContent, '$14.10');
    assert.equal(ui.get('bulk-available-stock').textContent, '2.75');

    // Modifying quantity updates amount
    ui.get('bulk-quantity').value = '2.00';
    await ui.get('bulk-quantity').emit('input');
    assert.equal(ui.get('bulk-amount').value, '28.20');

    // Modifying amount updates quantity
    ui.get('bulk-amount').value = '14.10';
    await ui.get('bulk-amount').emit('input');
    assert.equal(ui.get('bulk-quantity').value, '1.00');

    // Enter key on amount confirms and adds to cart
    await ui.get('bulk-amount').emit('keydown', { key: 'Enter' });
    assert.equal(ui.get('bulk-dialog').open, false);
    assert.equal(ui.document.activeElement, ui.get('pos-search'));
    assert.equal(ui.get('pos-cart-body').children.length, 1);
    assert.equal(ui.get('pos-total').textContent, '$14.10');
});

test('bulk modal allows exceeding displayed availability; stock is checked when charging', async () => {
    const ui = await pos({ products: [bulkProduct] }); // available_stock: 2.75
    await ui.scan();

    ui.get('bulk-quantity').value = '5.00';
    await ui.get('bulk-quantity').emit('input');

    assert.equal(ui.get('bulk-error').classList.contains('hidden'), true);

    await ui.get('bulk-accept').click();
    assert.equal(ui.get('bulk-dialog').open, false);
    assert.equal(ui.get('pos-cart-body').children.length, 1);
    assert.equal(ui.get('pos-total').textContent, '$70.50');
});

test('search renders product metadata with an actions column and hides empty store 2', async () => {
    const product = { id: 12, name: 'Aceite <4T>', barcode: 'MOT-001', price: 380, wholesale_price: 350, sale_mode: 'unit', category_name: 'Motor & fluidos', image_url: '/storage/motul.jpg', stock: 14, track_inventory: true, warehouse_stock: '0.000', store_2_stock: null };
    const ui = await pos({ products: [product] });
    await ui.results();
    const html = ui.get('pos-results').innerHTML;
    const headings = (markup) => [...markup.matchAll(/<th\b[^>]*>([^<]*)<\/th>/g)].map((match) => match[1]);
    const columns = ['Foto', 'Código', 'Producto', 'Categoría', 'Precio unitario', 'Existencia en tienda', 'Existencia en bodega', 'Acciones'];
    assert.deepEqual(headings(html), columns);
    assert.match(html, /Aceite &lt;4T&gt;/);
    assert.match(html, /Motor &amp; fluidos/);
    assert.match(html, /src="\/storage\/motul\.jpg"/);
    assert.match(html, />14<\/td>/);
    assert.match(html, />0<\/td>/);
    assert.doesNotMatch(html, /Cantidad|Importe|Tienda 2|<input/);
    assert.equal(ui.get('pos-cart-body').children.length, 0);
    product.store_2_stock = '0.000';
    await ui.results();
    assert.deepEqual(headings(ui.get('pos-results').innerHTML), [...columns.slice(0, -1), 'Existencia Tienda 2', 'Acciones']);
    product.store_2_stock = null;
    product.warehouse_stock = null;
    await ui.results();
    assert.doesNotMatch(ui.get('pos-results').innerHTML, /Existencia Tienda 2|>0<\/td>/);
    assert.match(ui.get('pos-results').innerHTML, />-<\/td>/);
    product.store_2_stock = '';
    product.warehouse_stock = '';
    await ui.results();
    assert.deepEqual(headings(ui.get('pos-results').innerHTML), columns);
    assert.match(ui.get('pos-results').innerHTML, />-<\/td>/);
});

test('clicking any result cell adds one product at catalog price; wholesale applies only after selecting its line', async () => {
    const ui = await pos();
    await ui.results();
    const row = ui.element('TR');
    row.dataset.productId = '7';
    const cell = ui.element('TD');
    cell.closest = (selector) => selector === '[data-product-id]' ? row : null;
    await ui.get('pos-results').emit('click', { target: cell });
    assert.equal(ui.get('pos-cart-body').children.length, 1);
    assert.equal(ui.get('pos-total').textContent, '$100.00');
    assert.equal(ui.get('pos-wholesale').disabled, true);
    await ui.selectCartRow(0);
    assert.equal(ui.get('pos-wholesale').disabled, false);
    ui.get('pos-wholesale').checked = true;
    await ui.get('pos-wholesale').emit('change');
    assert.equal(ui.get('pos-total').textContent, '$80.00');
    await ui.get('pos-pending').click();
    assert.equal(ui.requests[0].payload.items[0].quantity, 1);
    assert.equal(ui.requests[0].payload.items[0].wholesale, true);
});

test('wholesale applies only to the selected cart line and never carries to new lines', async () => {
    const products = [
        { id: 7, name: 'Aceite', price: 100, wholesale_price: 80, tax_rate: 0, track_inventory: false, sale_mode: 'unit' },
        { id: 9, name: 'Casco', price: 50, wholesale_price: 40, tax_rate: 0, track_inventory: false, sale_mode: 'unit' },
        { id: 11, name: 'Guantes', price: 30, wholesale_price: 20, tax_rate: 0, track_inventory: false, sale_mode: 'unit' },
    ];
    const ui = await pos({ products });
    await ui.scan();
    await ui.search(1);
    assert.equal(ui.get('pos-total').textContent, '$150.00');
    await ui.selectCartRow(0);
    ui.get('pos-wholesale').checked = true;
    await ui.get('pos-wholesale').emit('change');
    assert.equal(ui.get('pos-total').textContent, '$130.00');
    await ui.selectCartRow(1);
    assert.equal(ui.get('pos-wholesale').checked, false);
    ui.get('pos-wholesale').checked = true;
    await ui.get('pos-wholesale').emit('change');
    assert.equal(ui.get('pos-total').textContent, '$120.00');
    await ui.search(2);
    assert.equal(ui.get('pos-total').textContent, '$150.00');
    await ui.get('pos-charge').click();
    await ui.get('payment-confirm').click();
    assert.deepEqual(ui.requests[0].payload.items.map(({ product_id, wholesale }) => [product_id, wholesale]), [
        [7, true], [9, true], [11, false],
    ]);
});

test('manual price and removing a line clear the selected wholesale line', async () => {
    const ui = await pos();
    await ui.scan();
    await ui.selectCartRow(0);
    ui.get('pos-wholesale').checked = true;
    await ui.get('pos-wholesale').emit('change');
    assert.equal(ui.get('pos-total').textContent, '$80.00');
    const price = ui.element('INPUT');
    price.dataset = { action: 'price', index: '0' };
    price.value = '90';
    await ui.get('pos-cart-body').emit('change', { target: price });
    assert.equal(ui.get('pos-total').textContent, '$90.00');
    assert.equal(ui.get('pos-wholesale').checked, false);
    assert.equal(ui.get('pos-wholesale').disabled, true);
    const remove = ui.element('BUTTON');
    remove.dataset = { action: 'remove', index: '0' };
    await ui.get('pos-cart-body').emit('click', { target: remove });
    assert.equal(ui.get('pos-cart-body').children.length, 0);
    assert.equal(ui.get('pos-wholesale').disabled, true);
});

test('row clicks and checkboxes stay in sync and only selected lines receive a discount', async () => {
    const products = [
        { id: 7, name: 'Aceite', price: 100, wholesale_price: 80, tax_rate: 0, track_inventory: false, sale_mode: 'unit' },
        { id: 9, name: 'Casco', price: 50, wholesale_price: 40, tax_rate: 0, track_inventory: false, sale_mode: 'unit' },
    ];
    const ui = await pos({ products });
    await ui.scan();
    await ui.search(1);
    assert.equal(ui.get('pos-total').textContent, '$150.00');

    const [first, second] = ui.get('pos-cart-body').children;
    const checkbox = first.querySelector('[data-action="discount-select"]');
    await ui.selectCartRow(0);
    assert.equal(checkbox.checked, true);
    assert.equal(first.dataset.selected, 'true');
    assert.equal(ui.get('pos-select-all').indeterminate, true);

    await ui.selectCartRow(0);
    assert.equal(checkbox.checked, false);
    assert.equal(first.dataset.selected, 'false');
    await ui.selectCartRow(0);
    await ui.selectDiscount(1);
    assert.equal(second.dataset.selected, 'true');
    assert.equal(ui.get('pos-select-all').checked, true);
    await ui.selectDiscount(1, false);
    assert.equal(second.dataset.selected, 'false');

    await ui.chooseDiscount('10');
    assert.equal(ui.get('pos-total').textContent, '$140.00');
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /-10% Mayoreo/);
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /\$100\.00/);
    assert.doesNotMatch(ui.get('pos-cart-body').children[1].innerHTML, /Mayoreo/);
    assert.equal(ui.get('pos-discount-select').value, '');

    await ui.get('pos-pending').click();
    assert.deepEqual(ui.requests[0].payload.items.map(({ discount_percent }) => discount_percent), [10, null]);
});

test('applying a discount without selected lines shows the exact notice and resets the dropdown', async () => {
    const ui = await pos();
    await ui.scan();
    await ui.chooseDiscount('7');
    assert.equal(ui.get('pos-discount-notice').textContent, 'Selecciona al menos un producto del ticket para aplicar el descuento');
    assert.equal(ui.get('pos-discount-notice').hidden, false);
    assert.equal(ui.get('pos-discount-select').value, '');
    assert.equal(ui.get('pos-total').textContent, '$100.00');
});

test('a custom percent stacks on wholesale and the select-all checkbox covers every eligible line', async () => {
    const products = [
        { id: 7, name: 'Aceite', price: 100, wholesale_price: 80, tax_rate: 0, track_inventory: false, sale_mode: 'unit' },
        { id: 9, name: 'Casco', price: 50, wholesale_price: 40, tax_rate: 0, track_inventory: false, sale_mode: 'unit' },
    ];
    const ui = await pos({ products });
    await ui.scan();
    await ui.selectCartRow(0);
    ui.get('pos-wholesale').checked = true;
    await ui.get('pos-wholesale').emit('change');
    assert.equal(ui.get('pos-total').textContent, '$80.00');

    await ui.selectDiscount(0);
    await ui.chooseDiscount('custom');
    assert.equal(ui.get('pos-discount-custom').classList.contains('hidden'), false);
    await ui.customDiscount('7.5');
    assert.equal(ui.get('pos-total').textContent, '$74.00');
    assert.equal(ui.get('pos-wholesale').checked, true);
    assert.equal(ui.get('pos-wholesale').disabled, false);
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /-7\.5% Mayoreo/);
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /\$80\.00/);

    await ui.search(1);
    ui.get('pos-select-all').checked = true;
    await ui.get('pos-select-all').emit('change');
    await ui.chooseDiscount('5');
    assert.equal(ui.get('pos-total').textContent, '$123.50');
    await ui.get('pos-pending').click();
    assert.deepEqual(ui.requests[0].payload.items.map(({ discount_percent, wholesale }) => [discount_percent, wholesale]), [
        [5, true], [5, false],
    ]);
});

test('canceling a custom percent leaves the line untouched and Esc resets the dropdown', async () => {
    const ui = await pos();
    await ui.scan();
    await ui.selectDiscount(0);

    await ui.chooseDiscount('custom');
    ui.get('pos-discount-custom-value').value = '35';
    await ui.get('pos-discount-custom-cancel').click();
    assert.equal(ui.get('pos-discount-custom').classList.contains('hidden'), true);
    assert.equal(ui.get('pos-discount-custom-value').value, '');
    assert.equal(ui.get('pos-discount-select').value, '');
    assert.equal(ui.get('pos-total').textContent, '$100.00');

    await ui.chooseDiscount('custom');
    ui.get('pos-discount-custom-value').value = '40';
    await ui.get('pos-discount-custom-value').emit('keydown', { key: 'Escape' });
    assert.equal(ui.get('pos-discount-custom').classList.contains('hidden'), true);
    assert.equal(ui.get('pos-discount-custom-value').value, '');
    assert.equal(ui.get('pos-discount-select').value, '');
    assert.equal(ui.get('pos-total').textContent, '$100.00');
});

test('quitting a discount restores the active base without disabling wholesale', async () => {
    const ui = await pos();
    await ui.scan();
    await ui.selectCartRow(0);
    ui.get('pos-wholesale').checked = true;
    await ui.get('pos-wholesale').emit('change');

    await ui.selectDiscount(0);
    await ui.chooseDiscount('10');
    assert.equal(ui.get('pos-total').textContent, '$72.00');

    await ui.selectDiscount(0);
    await ui.chooseDiscount('0');
    assert.equal(ui.get('pos-total').textContent, '$80.00');
    assert.equal(ui.get('pos-wholesale').checked, true);
    assert.doesNotMatch(ui.get('pos-cart-body').children[0].innerHTML, /Mayoreo/);
    await ui.get('pos-pending').click();
    assert.deepEqual(ui.requests[0].payload.items.map(({ discount_percent, wholesale }) => [discount_percent, wholesale]), [
        [null, true],
    ]);
});

test('a pending sale reopens with its discount badge and the discount control locked', async () => {
    const ui = await pos({ pending: {
        id: 41, total: 93, payment_method: 'cash',
        items: [{ product_id: 7, name: 'Aceite', unit_price: 93, discount_percent: 7, quantity: 1, tax_rate: 0 }],
    } });
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /-7% Mayoreo/);
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /\$100\.00/);
    assert.equal(ui.get('pos-discount-select').disabled, true);
});

test('scrolling appends the next page once and keeps later rows selectable at catalog price', async () => {
    const first = { id: 7, name: 'Casco abierto', price: 100, wholesale_price: 80 };
    const later = { ...first, id: 8, name: 'Casco integral', store_2_stock: '3.000' };
    const following = Promise.withResolvers();
    const pages = [];
    const ui = await pos({
        searchPage: (params) => {
            const page = params.get('page');
            pages.push([params.get('q'), page]);
            return page ? following.promise : { products: [first], next_page: 2 };
        },
    });
    await ui.results('cas');
    const box = ui.get('pos-results');
    Object.assign(box, { clientHeight: 300, scrollHeight: 700, scrollTop: 200 });
    await box.emit('scroll');
    assert.deepEqual(pages, [['cas', null]]);
    box.scrollTop = 360;
    const focusedRow = ui.element('TR');
    focusedRow.focus();
    const loading = box.emit('scroll');
    await box.emit('scroll');
    following.resolve({ products: [first, later], next_page: null });
    await loading;

    assert.deepEqual(pages, [['cas', null], ['cas', '2']]);
    assert.deepEqual([...box.innerHTML.matchAll(/data-product-id="(\d+)"/g)].map((row) => row[1]), ['7', '8']);
    assert.match(box.innerHTML, /Existencia Tienda 2/);
    assert.match(box.innerHTML, />3<\/td>/);
    assert.equal(box.scrollTop, 360);
    assert.equal(ui.document.activeElement, focusedRow);
    assert.equal(ui.get('pos-cart-body').children.length, 0);
    const laterRow = ui.element('TR');
    laterRow.dataset.productId = '8';
    await box.emit('keydown', { key: 'Enter', target: laterRow });
    assert.equal(ui.get('pos-total').textContent, '$100.00');
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /Casco integral/);
});

test('changing the search resets scroll and ignores a pending page from the previous term', async () => {
    const following = Promise.withResolvers();
    const ui = await pos({
        searchPage: (params) => {
            if (params.has('page')) return following.promise;
            return params.get('q') === 'cas'
                ? { products: [{ id: 7, name: 'Casco abierto', price: 100 }], next_page: 2 }
                : { products: [{ id: 9, name: 'Foco LED', price: 50 }], next_page: null };
        },
    });
    await ui.results('cas');
    const box = ui.get('pos-results');
    Object.assign(box, { clientHeight: 300, scrollHeight: 700, scrollTop: 360 });
    const loading = box.emit('scroll');
    await ui.results('foco');
    following.resolve({ products: [{ id: 8, name: 'Casco integral', price: 100 }], next_page: null });
    await loading;

    assert.match(box.innerHTML, /Foco LED/);
    assert.doesNotMatch(box.innerHTML, /Casco/);
    assert.equal(box.scrollTop, 0);
});

test('a failed page retains loaded products and can be retried with Cargar más', async () => {
    let nextPageCalls = 0;
    const ui = await pos({
        searchPage: (params) => {
            if (!params.has('page')) return { products: [{ id: 7, name: 'Casco abierto', price: 100 }], next_page: 2 };
            if (++nextPageCalls === 1) throw new Error('offline');
            return { products: [{ id: 8, name: 'Casco integral', price: 100 }], next_page: null };
        },
    });
    await ui.results('cas');
    const box = ui.get('pos-results');
    Object.assign(box, { clientHeight: 300, scrollHeight: 700, scrollTop: 360 });
    await box.emit('scroll');
    await box.emit('scroll');

    assert.equal(nextPageCalls, 1);
    assert.match(box.innerHTML, /Casco abierto/);
    assert.match(ui.resultStatus.textContent, /reintentar/);
    await box.emit('click', { target: ui.moreButton });
    assert.match(box.innerHTML, /Casco integral/);
    assert.equal(ui.moreButton.hidden, true);
});

test('closing the search ignores an outstanding Enter result instead of adding the product', async () => {
    const response = Promise.withResolvers();
    const ui = await pos({ searchPage: () => response.promise });
    const scan = ui.scan();
    await ui.document.emit('click', { target: ui.element() });
    response.resolve({ products: [{ id: 7, name: 'Casco abierto', price: 100 }], next_page: null });
    await scan;

    assert.equal(ui.get('pos-cart-body').children.length, 0);
    assert.equal(ui.get('pos-results').classList.contains('hidden'), true);
});

for (const key of ['Enter', ' ']) {
    test(`result rows can be selected with ${JSON.stringify(key)} without affecting global shortcuts`, async () => {
        const ui = await pos();
        await ui.results();
        const row = ui.element('TR');
        row.dataset.productId = '7';
        const event = await ui.get('pos-results').emit('keydown', { key, target: row });
        await ui.document.emit('keydown', event);
        assert.equal(event.defaultPrevented, true);
        assert.equal(ui.get('pos-cart-body').children.length, 1);
        assert.equal(ui.get('pos-total').textContent, '$100.00');
        assert.equal(ui.get('payment-dialog').open, false);
        assert.equal(ui.requests.length, 0);
    });
}

test('selecting a bulk result keeps quantity capture in the existing modal', async () => {
    const ui = await pos({ products: [bulkProduct] });
    await ui.results();
    const row = ui.element('TR');
    row.dataset.productId = String(bulkProduct.id);
    await ui.get('pos-results').emit('click', { target: row });
    assert.equal(ui.get('bulk-dialog').open, true);
    assert.equal(ui.get('bulk-quantity').value, '1.00');
    assert.equal(ui.get('bulk-amount').value, '14.10');
    assert.equal(ui.get('pos-cart-body').children.length, 0);
    await ui.bulk(0.125);
    assert.equal(ui.get('pos-total').textContent, '$1.76');
});

for (const close of ['button', 'Escape']) {
    test(`product photo opens and closes by ${close} without changing the sale`, async () => {
        const ui = await pos({ products: [{ id: 7, name: 'Foto <aceite>', price: 100, wholesale_price: null, image_url: '/storage/aceite.jpg', track_inventory: false }] });
        await ui.scan();
        const before = ui.get('pos-cart-body').children[0].innerHTML;
        assert.match(before, /data-view-image="0"/);
        const trigger = ui.element('BUTTON');
        trigger.dataset.viewImage = '0';
        await ui.get('pos-cart-body').emit('click', { target: trigger });
        assert.equal(ui.get('product-image-dialog').open, true);
        assert.equal(ui.get('product-image-preview').src, '/storage/aceite.jpg');
        assert.equal(ui.get('product-image-title').textContent, 'Foto <aceite>');
        await ui.key('F12');
        await ui.key('Delete');
        assert.equal(ui.get('payment-dialog').open, false);
        if (close === 'button') {
            await ui.get('product-image-close').click();
        } else {
            await ui.get('product-image-dialog').cancel();
        }
        assert.equal(ui.get('product-image-dialog').open, false);
        assert.equal(ui.document.activeElement, trigger);
        assert.equal(ui.get('pos-cart-body').children[0].innerHTML, before);
        assert.equal(ui.get('pos-total').textContent, '$100.00');
        assert.equal(ui.requests.length, 0);
    });
}

test('missing or broken photos show a fallback and cannot trigger an empty image dialog', async () => {
    const ui = await pos();
    await ui.scan();
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /Sin foto/);
    assert.doesNotMatch(ui.get('pos-cart-body').children[0].innerHTML, /data-view-image/);
    const trigger = ui.element('BUTTON');
    trigger.dataset.viewImage = '0';
    const image = ui.element('IMG');
    image.dataset.productThumbnail = '';
    image.nextElementSibling = { hidden: true };
    image.closest = () => trigger;
    await ui.get('pos-cart-body').emit('error', { target: image });
    assert.equal(image.hidden, true);
    assert.equal(image.nextElementSibling.hidden, false);
    assert.equal(trigger.disabled, true);
    await ui.get('pos-cart-body').emit('click', { target: trigger });
    assert.equal(ui.get('product-image-dialog').open, false);
    await ui.get('product-image-preview').emit('error');
    assert.equal(ui.get('product-image-error').hidden, false);
    assert.equal(ui.get('product-image-preview').hidden, true);
});

for (const store2 of [null, '', '0.000', '12.000']) {
    test(`sale detail displays product fields and large photo with store 2 ${JSON.stringify(store2)}`, async () => {
        const ui = await pos({ products: [{
            id: 7, name: 'Foco LED completo', barcode: 'FOCO-01', category_name: 'Motor & luces',
            price: 325, wholesale_price: null, stock: 3, track_inventory: true,
            warehouse_stock: '8.000', store_2_stock: store2, image_url: '/storage/foco.jpg',
        }] });
        assert.equal(ui.get('pos-cart-table').classList.contains('h-full'), true);
        await ui.scan();
        assert.equal(ui.get('pos-cart-table').classList.contains('h-full'), false);
        const row = ui.get('pos-cart-body').children[0].innerHTML;
        const showStore2 = store2 !== null && store2 !== '';
        assert.match(row, /src="\/storage\/foco\.jpg"/);
        assert.match(row, /class="size-24 rounded-lg object-contain"/);
        assert.match(row, />FOCO-01<\/td>/);
        assert.match(row, />Foco LED completo<\/td>/);
        assert.match(row, />Motor &amp; luces<\/td>/);
        assert.match(row, />8<\/td>/);
        assert.equal([...row.matchAll(/<td\b/g)].length, showStore2 ? 12 : 11);
        assert.equal(ui.get('pos-cart-store2-heading').hidden, !showStore2);
        assert.equal(ui.get('pos-empty-cell').colSpan, showStore2 ? 12 : 11);
        assert.equal(ui.get('pos-total').textContent, '$325.00');
        const remove = ui.element('BUTTON');
        remove.dataset = { action: 'remove', index: '0' };
        await ui.get('pos-cart-body').emit('click', { target: remove });
        assert.equal(ui.get('pos-cart-body').children.length, 0);
        assert.equal(ui.get('pos-cart-store2-heading').hidden, true);
        assert.equal(ui.get('pos-empty-cell').colSpan, 11);
        assert.equal(ui.get('pos-cart-table').classList.contains('h-full'), true);
    });
}

test('editing quantity updates the amount field instead of overwriting the new category column', async () => {
    const ui = await pos();
    await ui.scan();
    const amount = { textContent: '$100.00' };
    const category = { textContent: 'Motor' };
    const row = ui.element('TR');
    row.querySelector = (selector) => selector === '[data-line-total]' ? amount : category;
    const input = ui.element('INPUT');
    input.dataset = { action: 'quantity', index: '0' };
    input.value = '2';
    input.closest = (selector) => selector === 'tr' ? row : selector === '[data-action]' ? input : null;
    await ui.get('pos-cart-body').emit('change', { target: input });
    assert.equal(amount.textContent, '$200.00');
    assert.equal(category.textContent, 'Motor');
    assert.equal(ui.get('pos-total').textContent, '$200.00');
});

test('main search supports ArrowDown, ArrowUp, Enter, mouseover sync, and resets on input', async () => {
    const catalog = [
        { id: 11, name: 'Bujia NGK', price: 50, wholesale_price: 40, tax_rate: 0, track_inventory: false, sale_mode: 'unit' },
        { id: 12, name: 'Bujia Bosch', price: 75, wholesale_price: 60, tax_rate: 0, track_inventory: false, sale_mode: 'unit' },
        { id: 13, name: 'Bujia Denso', price: 90, wholesale_price: 80, tax_rate: 0, track_inventory: false, sale_mode: 'unit' },
    ];
    const ui = await pos({ products: catalog });

    // ArrowDown/ArrowUp when results are closed should not preventDefault
    const closedDown = await ui.get('pos-search').emit('keydown', { key: 'ArrowDown' });
    assert.equal(closedDown.defaultPrevented, undefined);

    await ui.results('bujia');
    const rows = ui.get('pos-results').querySelectorAll('tbody tr[data-product-id]');
    assert.equal(rows.length, 3);

    // ArrowDown highlights first row and scrolls into view
    const down1 = await ui.get('pos-search').emit('keydown', { key: 'ArrowDown' });
    assert.equal(down1.defaultPrevented, true);
    assert.equal(rows[0].classList.contains('bg-mz-accent-primary/15'), true);
    assert.equal(rows[0].scrolledWith?.block, 'nearest');

    // ArrowDown moves to second row
    await ui.get('pos-search').emit('keydown', { key: 'ArrowDown' });
    assert.equal(rows[0].classList.contains('bg-mz-accent-primary/15'), false);
    assert.equal(rows[1].classList.contains('bg-mz-accent-primary/15'), true);
    assert.equal(rows[1].scrolledWith?.block, 'nearest');

    // ArrowUp moves back to first row and clamps at 0
    await ui.get('pos-search').emit('keydown', { key: 'ArrowUp' });
    assert.equal(rows[0].classList.contains('bg-mz-accent-primary/15'), true);
    await ui.get('pos-search').emit('keydown', { key: 'ArrowUp' });
    assert.equal(rows[0].classList.contains('bg-mz-accent-primary/15'), true);

    // Mouseover syncs active row
    await ui.get('pos-results').emit('mouseover', { target: rows[2] });
    assert.equal(rows[2].classList.contains('bg-mz-accent-primary/15'), true);
    assert.equal(rows[0].classList.contains('bg-mz-accent-primary/15'), false);

    // Enter adds highlighted row (id 13, $90.00)
    const enterEvent = await ui.get('pos-search').emit('keydown', { key: 'Enter' });
    assert.equal(enterEvent.defaultPrevented, true);
    assert.equal(ui.get('pos-total').textContent, '$90.00');
    assert.equal(ui.get('pos-results').classList.contains('hidden'), true);

    // Typing resets selection and scanner Enter adds products[0]
    await ui.results('bujia');
    await ui.get('pos-search').emit('keydown', { key: 'ArrowDown' });
    await ui.get('pos-search').emit('input');
    assert.equal(ui.get('pos-results').classList.contains('hidden'), true);
    ui.get('pos-search').value = '750123';
    await ui.get('pos-search').emit('keydown', { key: 'Enter' });
    assert.equal(ui.get('pos-total').textContent, '$140.00');
});

test('day sales modal auto-selects first sale and navigates with ArrowDown, ArrowUp, and Enter', async () => {
    const sales = [
        { id: 101, code: 'V-000101', item_count: 1, time: '10:00', total: 100, amount_paid: 100, items: [] },
        { id: 102, code: 'V-000102', item_count: 2, time: '10:15', total: 250, amount_paid: 250, items: [] },
        { id: 103, code: 'V-000103', item_count: 1, time: '10:30', total: 350, amount_paid: 350, items: [] },
    ];
    const ui = await pos({ daySales: sales });

    await ui.get('pos-day-sales').click();
    assert.equal(ui.get('day-sales-dialog').open, true);
    assert.equal(ui.get('day-sales-detail-code').textContent, 'V-000101');

    // ArrowDown from search input selects second sale and scrolls
    const ev1 = await ui.get('day-sales-search').emit('keydown', { key: 'ArrowDown' });
    assert.equal(ev1.defaultPrevented, true);
    assert.equal(ui.get('day-sales-detail-code').textContent, 'V-000102');
    const row102 = ui.get('day-sales-rows').querySelector('[data-day-sale="102"]');
    assert.equal(row102.scrolledWith?.block, 'nearest');

    // ArrowDown from list region selects third sale
    const ev2 = await ui.get('day-sales-list-region').emit('keydown', { key: 'ArrowDown' });
    assert.equal(ev2.defaultPrevented, true);
    assert.equal(ui.get('day-sales-detail-code').textContent, 'V-000103');

    // ArrowUp moves back to second sale
    await ui.get('day-sales-list-region').emit('keydown', { key: 'ArrowUp' });
    assert.equal(ui.get('day-sales-detail-code').textContent, 'V-000102');

    // Enter confirms without error
    const evEnter = await ui.get('day-sales-search').emit('keydown', { key: 'Enter' });
    assert.equal(evEnter.defaultPrevented, true);
    assert.equal(ui.get('day-sales-detail-code').textContent, 'V-000102');

    // Date change re-selects first visible sale
    await ui.get('day-sales-date').emit('change');
    assert.equal(ui.get('day-sales-detail-code').textContent, 'V-000101');
});

test('cart items support ArrowDown and ArrowUp navigation when search results are hidden and keep F11 synced', async () => {
    const catalog = [
        { id: 21, name: 'Aceite 10W40', price: 100, wholesale_price: 80, tax_rate: 0, track_inventory: false, sale_mode: 'unit' },
        { id: 22, name: 'Filtro de aire', price: 150, wholesale_price: 120, tax_rate: 0, track_inventory: false, sale_mode: 'unit' },
    ];
    const ui = await pos({ products: catalog });

    // Add two items to cart
    ui.get('pos-search').value = '21';
    await ui.get('pos-search').emit('keydown', { key: 'Enter' });
    await ui.results('filtro');
    const searchRows = ui.get('pos-results').querySelectorAll('tbody tr[data-product-id]');
    await ui.get('pos-results').emit('click', { target: searchRows[1] });
    assert.equal(ui.get('pos-cart-body').children.length, 2);
    assert.equal(ui.get('pos-results').classList.contains('hidden'), true);

    const cartRows = ui.get('pos-cart-body').children;

    // ArrowDown from search input selects first cart row and scrolls
    const down1 = await ui.key('ArrowDown', ui.get('pos-search'));
    assert.equal(down1.defaultPrevented, true);
    assert.equal(cartRows[0].classList.contains('ring-1'), true);
    assert.equal(cartRows[0].scrolledWith?.block, 'nearest');

    // ArrowDown moves to second cart row
    await ui.key('ArrowDown', ui.get('pos-search'));
    assert.equal(cartRows[0].classList.contains('ring-1'), false);
    assert.equal(cartRows[1].classList.contains('ring-1'), true);
    assert.equal(cartRows[1].scrolledWith?.block, 'nearest');

    // F11 applies wholesale to the arrow-selected second row ($150 -> $120)
    await ui.key('F11', ui.get('pos-search'));
    assert.equal(ui.get('pos-total').textContent, '$220.00');

    // ArrowUp moves back to first cart row and clamps at 0
    await ui.key('ArrowUp', ui.get('pos-search'));
    assert.equal(ui.get('pos-cart-body').children[0].classList.contains('ring-1'), true);
    await ui.key('ArrowUp', ui.get('pos-search'));
    assert.equal(ui.get('pos-cart-body').children[0].classList.contains('ring-1'), true);

    // ArrowDown/ArrowUp inside a quantity input must NOT be intercepted
    const qtyInput = ui.element('INPUT');
    qtyInput.dataset = { action: 'quantity', index: '0' };
    const qtyKey = await ui.key('ArrowDown', qtyInput);
    assert.equal(qtyKey.defaultPrevented, undefined);
});

test('the payment modal renders five method buttons, the summary and keeps the method select contract', async () => {
    const view = readFileSync(new URL('../resources/views/pos/index.blade.php', import.meta.url), 'utf8');
    for (const method of ['cash', 'credit', 'card', 'mixed', 'transfer']) {
        assert.match(view, new RegExp(`data-payment-method="${method}"`));
    }
    assert.match(view, /id="payment-method"/);
    assert.match(view, /id="payment-notes"/);
    assert.match(view, /maxlength="500"/);
    assert.match(view, /id="payment-items-summary"/);
    assert.match(view, /id="payment-articles-count"/);

    const ui = await pos();
    await ui.scan();
    await ui.get('pos-charge').click();
    assert.match(ui.get('payment-items-summary').innerHTML, /Aceite/);
    assert.equal(ui.get('payment-articles-count').textContent, '1');

    await ui.paymentMethodButton('card').click();
    assert.equal(ui.get('payment-method').value, 'card');
    assert.equal(ui.paymentMethodButton('card').getAttribute('aria-pressed'), 'true');
    assert.equal(ui.paymentMethodButton('cash').getAttribute('aria-pressed'), 'false');
});

test('the credit icon maps to mixed, fills the total in credit and shows the customer fields', async () => {
    const ui = await pos();
    await ui.scan();
    await ui.get('pos-charge').click();
    await ui.paymentMethodButton('credit').click();

    assert.equal(ui.get('payment-method').value, 'mixed');
    assert.equal(ui.paymentMethodButton('credit').getAttribute('aria-pressed'), 'true');
    assert.equal(ui.get('payment-mixed-credit').value, '100.00');
    for (const method of ['cash', 'card', 'transfer']) {
        assert.equal(ui.get(`payment-mixed-${method}`).value, '0.00');
    }
    assert.equal(ui.get('payment-credit-fields').hidden, false);
    assert.equal(ui.get('payment-confirm').disabled, true);

    ui.get('payment-credit-new').checked = true;
    await ui.get('payment-credit-new').emit('change');
    ui.get('payment-credit-name').value = 'Cliente crédito';
    await ui.get('payment-credit-name').emit('input');
    assert.equal(ui.get('payment-confirm').disabled, false);
    await ui.get('payment-confirm').click();

    const [{ payload }] = ui.requests;
    assert.equal(payload.payment_method, 'mixed');
    assert.deepEqual(payload.payment_breakdown, { cash: '0.00', card: '0.00', transfer: '0.00', credit: '100.00' });
    assert.equal(payload.customer_name, 'Cliente crédito');
});

test('F4 reveals and focuses notes and sends the note on new and pending charges', async () => {
    const ui = await pos();
    await ui.scan();
    await ui.get('pos-charge').click();
    assert.equal(ui.get('payment-notes-group').hidden, true);

    const f4 = await ui.get('payment-dialog').emit('keydown', { key: 'F4' });
    assert.equal(f4.defaultPrevented, true);
    assert.equal(ui.get('payment-notes-group').hidden, false);
    assert.equal(ui.document.activeElement, ui.get('payment-notes'));

    ui.get('payment-notes').value = ' Entregar mañana ';
    await ui.get('payment-confirm').click();
    assert.equal(ui.requests[0].payload.notes, 'Entregar mañana');

    const pending = await pos({ pending: {
        id: 41, total: '100.00', payment_method: 'cash',
        items: [{ product_id: 7, name: 'Aceite', unit_price: 100, quantity: 1, tax_rate: 0 }],
    } });
    await pending.get('payment-dialog').emit('keydown', { key: 'F4' });
    pending.get('payment-notes').value = 'Nota pendiente';
    await pending.get('payment-confirm').click();
    assert.equal(pending.requests[0].url, '/sale/41/charge');
    assert.equal(pending.requests[0].payload.notes, 'Nota pendiente');
});

test('F1 charges and prints the saved sale while F2 charges without printing', async () => {
    const printed = await pos();
    await printed.scan();
    await printed.get('pos-charge').click();
    const f1 = await printed.get('payment-dialog').emit('keydown', { key: 'F1' });
    assert.equal(f1.defaultPrevented, true);
    assert.equal(printed.requests.length, 1);
    assert.equal(printed.requests[0].url, '/store');
    assert.deepEqual(printed.printRequests.map(({ url }) => url), ['/ticket/42']);

    const skipped = await pos();
    await skipped.scan();
    await skipped.get('pos-charge').click();
    const f2 = await skipped.get('payment-dialog').emit('keydown', { key: 'F2' });
    assert.equal(f2.defaultPrevented, true);
    assert.equal(skipped.requests.length, 1);
    assert.deepEqual(skipped.printRequests, []);

    const noPermission = await pos({ canPrint: false });
    await noPermission.scan();
    await noPermission.get('pos-charge').click();
    await noPermission.get('payment-confirm').click();
    assert.equal(noPermission.requests.length, 1);
    assert.deepEqual(noPermission.printRequests, []);
});

test('quantity promotions override wholesale and revert outside the range with a Promo badge', async () => {
    const product = {
        id: 7, name: 'Aceite', price: 100, wholesale_price: 80, tax_rate: 0, track_inventory: false, sale_mode: 'unit',
        promotions: [{ name: 'Mayoreo 3+', min_qty: 3, max_qty: 5, unit_price: 70 }],
    };
    const ui = await pos({ products: [product] });
    await ui.scan();
    assert.equal(ui.get('pos-total').textContent, '$100.00');
    assert.doesNotMatch(ui.get('pos-cart-body').children[0].innerHTML, /Promo/);

    await ui.selectCartRow(0);
    ui.get('pos-wholesale').checked = true;
    await ui.get('pos-wholesale').emit('change');
    assert.equal(ui.get('pos-total').textContent, '$80.00');

    await ui.editQuantity(3);
    assert.equal(ui.get('pos-total').textContent, '$210.00');
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /Promo/);

    await ui.editQuantity(6);
    assert.equal(ui.get('pos-total').textContent, '$480.00');
    assert.doesNotMatch(ui.get('pos-cart-body').children[0].innerHTML, /Promo/);
    assert.equal(ui.get('pos-wholesale').checked, true);

    await ui.editQuantity(4);
    assert.equal(ui.get('pos-total').textContent, '$280.00');
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /Promo/);

    await ui.get('pos-pending').click();
    assert.equal(ui.requests[0].payload.items[0].unit_price, null);
    assert.equal(ui.requests[0].payload.items[0].quantity, 4);
});

test('promotion applies when readding reaches the range and stacks selective discount over promo price', async () => {
    const product = {
        id: 7, name: 'Aceite', price: 100, wholesale_price: null, tax_rate: 0, track_inventory: false, sale_mode: 'unit',
        promotions: [{ name: 'Pareja', min_qty: 2, max_qty: 4, unit_price: 70 }],
    };
    const ui = await pos({ products: [product] });
    await ui.scan();
    assert.equal(ui.get('pos-total').textContent, '$100.00');
    await ui.scan();
    assert.equal(ui.get('pos-total').textContent, '$140.00');
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /Promo/);

    await ui.selectDiscount(0);
    await ui.chooseDiscount('10');
    assert.equal(ui.get('pos-total').textContent, '$126.00');

    await ui.editQuantity(5);
    assert.equal(ui.get('pos-total').textContent, '$450.00');
    assert.doesNotMatch(ui.get('pos-cart-body').children[0].innerHTML, /Promo/);
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /-10% Mayoreo/);
});

test('promotion applies to fractional bulk quantity range and manual price overrides it', async () => {
    const bulk = {
        id: 8, name: 'Aceite granel', sale_mode: 'bulk', price: 100, wholesale_price: null, tax_rate: 0,
        track_inventory: true, stock: 10,
        promotions: [{ name: 'Granel 1.5 a 2.5', min_qty: 1.5, max_qty: 2.5, unit_price: 60 }],
    };
    const ui = await pos({ products: [bulk] });
    await ui.scan();
    await ui.bulk(2);
    assert.equal(ui.get('pos-total').textContent, '$120.00');
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /Promo/);

    await ui.editQuantity(1.25);
    assert.equal(ui.get('pos-total').textContent, '$125.00');
    assert.doesNotMatch(ui.get('pos-cart-body').children[0].innerHTML, /Promo/);

    await ui.editQuantity(2);
    const price = ui.element('INPUT');
    price.dataset = { action: 'price', index: '0' };
    price.value = '55';
    await ui.get('pos-cart-body').emit('change', { target: price });
    assert.equal(ui.get('pos-total').textContent, '$110.00');
    assert.doesNotMatch(ui.get('pos-cart-body').children[0].innerHTML, /Promo/);
});

test('each search row has icon-only edit and delete actions that do not add the product to the cart', async () => {
    const product = {
        id: 7, name: 'Aceite 10W40', barcode: 'ACE-001', sku: 'SKU-7', price: 100,
        wholesale_price: null, tax_rate: 0, track_inventory: false, sale_mode: 'unit',
    };
    const ui = await pos({ products: [product] });
    await ui.results('aceite');

    const box = ui.get('pos-results');
    assert.doesNotMatch(box.innerHTML, /data-search-action/);
    assert.match(box.innerHTML, /<th[^>]*>Acciones<\/th>/);
    assert.match(box.innerHTML, /data-row-action="edit" data-product="7" title="Modificar producto" aria-label="Modificar producto"/);
    assert.match(box.innerHTML, /data-row-action="delete" data-product="7" title="Eliminar producto" aria-label="Eliminar producto"/);
    assert.match(box.innerHTML, /bg-blue-600 text-white[^"]*hover:bg-blue-700/);
    assert.match(box.innerHTML, /bg-red-600 text-white[^"]*hover:bg-red-700/);
    assert.match(box.innerHTML, /M16\.862 4\.487/);

    const edit = ui.element('BUTTON');
    edit.dataset = { rowAction: 'edit', product: '7' };
    const editEvent = await box.emit('click', { target: edit });
    assert.equal(editEvent.propagationStopped, true);
    assert.deepEqual(ui.navigations, ['/admin/productos/7/editar?from=pos']);
    assert.equal(ui.get('pos-cart-body').children.length, 0);

    const remove = ui.element('BUTTON');
    remove.dataset = { rowAction: 'delete', product: '7' };
    const removeEvent = await box.emit('click', { target: remove });
    assert.equal(removeEvent.propagationStopped, true);
    assert.deepEqual(ui.navigations, [
        '/admin/productos/7/editar?from=pos',
        '/admin/productos?search=ACE-001&from=pos',
    ]);
    assert.equal(ui.get('pos-cart-body').children.length, 0);
});

test('Minus subtracts one from the selected cart row, removes at zero, and is blocked in inputs or dialogs', async () => {
    const product = {
        id: 7, name: 'Aceite', price: 100, wholesale_price: null, tax_rate: 0, track_inventory: false, sale_mode: 'unit',
        promotions: [{ name: 'Pareja', min_qty: 2, max_qty: 4, unit_price: 70 }],
    };
    const ui = await pos({ products: [product] });
    await ui.scan();
    await ui.scan();
    assert.equal(ui.get('pos-total').textContent, '$140.00');

    await ui.selectCartRow(0);
    await ui.key('Minus');
    assert.equal(ui.get('pos-cart-body').children.length, 1);
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /value="1"/);
    assert.equal(ui.get('pos-total').textContent, '$100.00');
    assert.doesNotMatch(ui.get('pos-cart-body').children[0].innerHTML, /Promo/);

    await ui.editQuantity(3);
    await ui.selectCartRow(0);
    await ui.key('NumpadSubtract');
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /value="2"/);
    assert.equal(ui.get('pos-total').textContent, '$140.00');

    const blocked = await ui.key('Minus', ui.element('INPUT'));
    assert.equal(blocked.defaultPrevented, undefined);
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /value="2"/);

    ui.get('payment-dialog').showModal();
    const dialogBlocked = await ui.key('Minus');
    assert.equal(dialogBlocked.defaultPrevented, undefined);
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /value="2"/);
    ui.get('payment-dialog').close();

    await ui.selectCartRow(0);
    await ui.key('Minus');
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /value="1"/);
    await ui.selectCartRow(0);
    await ui.key('Minus');
    assert.equal(ui.get('pos-cart-body').children.length, 0);
    assert.equal(ui.get('pos-total').textContent, '$0.00');
});

test('Enter removes the selected cart row only without open search or search text and keeps the scanner working', async () => {
    const catalog = [
        { id: 7, name: 'Aceite', price: 100, wholesale_price: null, tax_rate: 0, track_inventory: false, sale_mode: 'unit' },
        { id: 8, name: 'Filtro', price: 50, wholesale_price: null, tax_rate: 0, track_inventory: false, sale_mode: 'unit' },
    ];
    const ui = await pos({ products: catalog });
    await ui.scan();
    await ui.results('filtro');
    const searchRows = ui.get('pos-results').querySelectorAll('tbody tr[data-product-id]');
    await ui.get('pos-results').emit('click', { target: searchRows[1] });
    assert.equal(ui.get('pos-cart-body').children.length, 2);

    await ui.selectCartRow(0);
    ui.get('pos-search').value = '750123';
    await ui.get('pos-search').emit('keydown', { key: 'Enter' });
    assert.equal(ui.get('pos-cart-body').children.length, 2);

    await ui.results('filtro');
    await ui.key('Enter');
    assert.equal(ui.get('pos-cart-body').children.length, 2);
    ui.document.emit('click', { target: ui.element() });
    ui.get('pos-search').value = '';

    const selectedRow = ui.get('pos-cart-body').children[0];
    const event = await ui.get('pos-cart-body').emit('keydown', { key: 'Enter', target: selectedRow });
    assert.equal(event.defaultPrevented, true);
    assert.equal(ui.get('pos-cart-body').children.length, 1);
    assert.match(ui.get('pos-cart-body').children[0].innerHTML, /Filtro/);
    assert.equal(ui.get('pos-total').textContent, '$50.00');

    await ui.selectCartRow(0);
    await ui.results('filtro');
    ui.get('pos-search').value = '';
    ui.get('pos-results').classList.add('hidden');
    const searchEnter = await ui.get('pos-search').emit('keydown', { key: 'Enter' });
    assert.equal(searchEnter.defaultPrevented, true);
    assert.equal(ui.get('pos-cart-body').children.length, 0);
    assert.equal(ui.get('pos-total').textContent, '$0.00');
});
