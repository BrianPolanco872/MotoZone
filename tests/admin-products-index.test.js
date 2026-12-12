import assert from 'node:assert/strict';
import test from 'node:test';
import { initAdminProductsIndex } from '../resources/js/admin/products-index.js';

function createElement(tagName = 'DIV', extra = {}) {
    const listeners = new Map();
    const classes = new Set();
    return {
        tagName,
        dataset: {},
        attributes: {},
        isContentEditable: false,
        scrolledWith: null,
        classList: {
            add: (...names) => names.forEach((n) => classes.add(n)),
            remove: (...names) => names.forEach((n) => classes.delete(n)),
            contains: (n) => classes.has(n),
            toggle: (n, force) => (force === undefined ? (classes.has(n) ? classes.delete(n) : classes.add(n)) : (force ? classes.add(n) : classes.delete(n))),
        },
        setAttribute(name, value) {
            this.attributes[name] = value;
        },
        scrollIntoView(opts) {
            this.scrolledWith = opts ?? true;
        },
        addEventListener(type, cb) {
            listeners.set(type, [...(listeners.get(type) || []), cb]);
        },
        emit(type, event = {}) {
            event.type ??= type;
            event.target ??= this;
            event.preventDefault ??= () => { event.defaultPrevented = true; };
            for (const cb of listeners.get(type) || []) {
                cb(event);
            }
            return event;
        },
        closest() {
            return null;
        },
        ...extra,
    };
}

function setupAdminProducts({ rowsCount = 3, openDialog = false, openDismissable = false } = {}) {
    const rows = Array.from({ length: rowsCount }, (_, i) => {
        const row = createElement('TR');
        row.dataset.editUrl = `/admin/products/${i + 1}/edit`;
        row.classList.add('hover:bg-mz-bg-surface-2');
        row.closest = (selector) => (selector === 'tr[data-product-row]' ? row : null);
        return row;
    });

    const tbody = createElement('TBODY', {
        querySelectorAll: (selector) => (selector === 'tr[data-product-row]' ? rows : []),
    });
    const searchInput = createElement('INPUT');
    const docListeners = new Map();
    const navigated = [];

    const doc = {
        getElementById: (id) => {
            if (id === 'admin-products-tbody') return tbody;
            if (id === 'admin-search') return searchInput;
            return null;
        },
        querySelector: (selector) => {
            if (selector === 'dialog[open]') return openDialog ? createElement('DIALOG') : null;
            if (selector === 'details[data-dismissable][open]') return openDismissable ? createElement('DETAILS') : null;
            return null;
        },
        addEventListener(type, cb) {
            docListeners.set(type, [...(docListeners.get(type) || []), cb]);
        },
        emitKey(key, target = createElement('BODY')) {
            const event = {
                key,
                target,
                defaultPrevented: false,
                preventDefault() {
                    this.defaultPrevented = true;
                },
            };
            for (const cb of docListeners.get('keydown') || []) {
                cb(event);
            }
            return event;
        },
    };

    const api = initAdminProductsIndex(doc, (url) => navigated.push(url));
    return { doc, tbody, searchInput, rows, navigated, api };
}

test('admin products table navigates with ArrowDown, ArrowUp, Enter, and resets on search input', () => {
    const { doc, searchInput, rows, navigated, api } = setupAdminProducts();

    // Enter without selection preserves form submission
    const initialEnter = doc.emitKey('Enter', searchInput);
    assert.equal(initialEnter.defaultPrevented, false);
    assert.deepEqual(navigated, []);

    // ArrowDown from search input selects first row
    const down1 = doc.emitKey('ArrowDown', searchInput);
    assert.equal(down1.defaultPrevented, true);
    assert.equal(api.getSelectedIndex(), 0);
    assert.equal(rows[0].classList.contains('bg-mz-accent-primary/10'), true);
    assert.equal(rows[0].classList.contains('ring-1'), true);
    assert.equal(rows[0].attributes['aria-selected'], 'true');
    assert.equal(rows[0].scrolledWith?.block, 'nearest');

    // ArrowDown again selects second row
    doc.emitKey('ArrowDown', searchInput);
    assert.equal(api.getSelectedIndex(), 1);
    assert.equal(rows[0].classList.contains('bg-mz-accent-primary/10'), false);
    assert.equal(rows[1].classList.contains('bg-mz-accent-primary/10'), true);
    assert.equal(rows[1].scrolledWith?.block, 'nearest');

    // ArrowUp goes back to first row and clamps at 0
    doc.emitKey('ArrowUp');
    assert.equal(api.getSelectedIndex(), 0);
    doc.emitKey('ArrowUp');
    assert.equal(api.getSelectedIndex(), 0);

    // Typing in search resets selection
    searchInput.emit('input');
    assert.equal(api.getSelectedIndex(), -1);
    assert.equal(rows[0].classList.contains('bg-mz-accent-primary/10'), false);

    // ArrowDown twice then Enter opens edit URL of second product
    doc.emitKey('ArrowDown', searchInput);
    doc.emitKey('ArrowDown', searchInput);
    const editEnter = doc.emitKey('Enter', searchInput);
    assert.equal(editEnter.defaultPrevented, true);
    assert.deepEqual(navigated, ['/admin/products/2/edit']);
});

test('admin products table syncs selection on mouseover', () => {
    const { tbody, rows, api } = setupAdminProducts();
    const cell = createElement('TD');
    cell.closest = (selector) => (selector === 'tr[data-product-row]' ? rows[2] : null);

    tbody.emit('mouseover', { target: cell });
    assert.equal(api.getSelectedIndex(), 2);
    assert.equal(rows[2].classList.contains('bg-mz-accent-primary/10'), true);
});

test('admin products keyboard navigation does not interfere with selects, open modals, or dismissable menus', () => {
    const { doc, api } = setupAdminProducts();

    const selectEl = createElement('SELECT');
    const selectEvent = doc.emitKey('ArrowDown', selectEl);
    assert.equal(selectEvent.defaultPrevented, false);
    assert.equal(api.getSelectedIndex(), -1);

    const fileInput = createElement('INPUT');
    fileInput.closest = (selector) => (selector === 'details[open]' ? createElement('DETAILS') : null);
    const importEvent = doc.emitKey('ArrowDown', fileInput);
    assert.equal(importEvent.defaultPrevented, false);
    assert.equal(api.getSelectedIndex(), -1);

    const withDialog = setupAdminProducts({ openDialog: true });
    assert.equal(withDialog.doc.emitKey('ArrowDown').defaultPrevented, false);

    const withMenu = setupAdminProducts({ openDismissable: true });
    assert.equal(withMenu.doc.emitKey('ArrowDown').defaultPrevented, false);
});
