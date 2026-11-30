/**
 * RECORD SALE / POS CONTROLLER  (record-sale.js)
 * ------------------------------------------------
 * Multi-product shopping cart with pack-tier selling options.
 * - Products with sellingUnits → show each defined pack tier
 * - Products without sellingUnits → auto-create "Single <baseUnit>" option
 * - Quantity entered = number of packs/units sold
 * - Stock deducted  = qty × conversionFactor  (base units)
 * - Cart checkout   → POST /api/sales/checkout  (atomic, transactional)
 * - Falls back to sequential recordSale() calls offline
 */

'use strict';

/* ================================================================
   MODULE STATE
   ================================================================ */
let availableProducts  = [];   // in-stock products from API
let selectedProduct    = null; // product currently loaded in the form
let selectedSellingUnit = null; // the unit option currently chosen
let saleCart           = [];   // array of cart-item objects

/* ================================================================
   BILINGUAL SEARCH SYNONYMS (English ↔ Swahili)
   ================================================================ */
const BILINGUAL_SALE_SYNONYMS = {
  unga:      ['flour', 'maize', 'wheat', 'ugali', 'meal'],
  flour:     ['unga', 'ngano', 'mahindi'],
  mafuta:    ['oil', 'cooking oil', 'fat', 'alizeti', 'sunflower', 'siagi'],
  oil:       ['mafuta', 'alizeti', 'kupikia'],
  sabuni:    ['soap', 'detergent', 'bar soap', 'kuoga', 'omo', 'ariel', 'sunlight'],
  soap:      ['sabuni', 'geisha', 'dettol', 'menengai'],
  maziwa:    ['milk', 'dairy', 'lala', 'mala', 'uht'],
  milk:      ['maziwa', 'lala', 'mtindi'],
  sukari:    ['sugar', 'mumias'],
  sugar:     ['sukari'],
  mchele:    ['rice', 'wali', 'pishori', 'basmati'],
  rice:      ['mchele', 'wali', 'pishori'],
  chai:      ['tea', 'ketepa'],
  tea:       ['chai', 'ketepa'],
  mkate:     ['bread', 'loaf', 'supaloaf'],
  bread:     ['mkate', 'supaloaf'],
  mayai:     ['egg', 'eggs', 'yai'],
  eggs:      ['mayai'],
  chumvi:    ['salt', 'kensalt'],
  salt:      ['chumvi'],
  dawa:      ['medicine', 'panadol', 'paracetamol'],
  kuku:      ['chicken'],
  nyama:     ['meat', 'beef', 'mbuzi'],
  samaki:    ['fish', 'omena'],
  maharage:  ['beans'],
  soda:      ['coke', 'fanta', 'sprite', 'soft drink']
};

/* ================================================================
   BOOT
   ================================================================ */
document.addEventListener('DOMContentLoaded', async () => {
  await loadSaleProducts();
  checkUrlParamsForProduct();
  setupEventListeners();
  window.addEventListener('shop:stock-updated', async () => {
    await loadSaleProducts();
  });
  window.addEventListener('shop:backend-online', async () => {
    await loadSaleProducts();
  });
});

/* ================================================================
   LOAD PRODUCTS
   ================================================================ */
async function loadSaleProducts() {
  if (!window.API) return;
  try {
    const products = await window.API.getProducts();
    availableProducts = products.filter(p => Number(p.remainingQuantity) > 0);
    renderSaleProductOptions('');
  } catch (err) {
    console.error('Failed to load sale products:', err);
    const sel = document.getElementById('sale-product-select');
    if (sel) sel.innerHTML = '<option value="">⚠ Could not load products. Check connection.</option>';
  }
}

/* ================================================================
   RENDER PRODUCT DROPDOWN
   ================================================================ */
function renderSaleProductOptions(filterTerm) {
  const select = document.getElementById('sale-product-select');
  if (!select) return;

  const term = (filterTerm || '').toLowerCase().trim();
  let filtered = availableProducts;

  if (term) {
    filtered = availableProducts.filter(p => {
      const haystack = [p.name, p.category, p.subcategory, p.brand, p.description]
        .join(' ').toLowerCase();
      if (haystack.includes(term)) return true;
      const synonyms = BILINGUAL_SALE_SYNONYMS[term] || [];
      return synonyms.some(s => haystack.includes(s));
    });
  }

  if (availableProducts.length === 0) {
    select.innerHTML = '<option value="">No products in stock — restock first.</option>';
    return;
  }

  if (filtered.length === 0) {
    select.innerHTML = `<option value="">No match for "${escapeHtml(filterTerm)}" — try another term.</option>`;
    onProductSelected(null);
    return;
  }

  select.innerHTML =
    `<option value="">— Choose item from stock (${filtered.length} available) —</option>` +
    filtered.map(p => {
      const isFashion = p.isFashion || p.isFashionProduct || p.size || p.color;
      const tag = isFashion
        ? ` [${[p.size && 'Size ' + p.size, p.color].filter(Boolean).join(' · ')}]`
        : '';
      const baseUnit = p.baseUnit || 'Piece';
      return `<option value="${p.id}">${escapeHtml(p.name)}${tag} — ${p.remainingQuantity} ${baseUnit}s in stock</option>`;
    }).join('');

  // Auto-select when exactly one result matches
  if (filtered.length === 1 && term.length >= 2) {
    select.value = filtered[0].id;
    onProductSelected(String(filtered[0].id));
  }
}

/* ================================================================
   GET SELLING UNITS (fall back to single base unit if none defined)
   ================================================================ */
function getProductSellingUnits(p) {
  if (Array.isArray(p.sellingUnits) && p.sellingUnits.length > 0) {
    return p.sellingUnits;
  }
  const baseUnit = p.baseUnit || 'Piece';
  return [{
    unitName: `Single ${baseUnit}`,
    conversionFactor: 1.0,
    sellingPrice: Number(p.unitPrice) || 0,
    isBaseUnit: true
  }];
}

/* ================================================================
   PRODUCT SELECTED
   ================================================================ */
function onProductSelected(productId) {
  const qtyInput   = document.getElementById('sale-qty-input');
  const priceInput = document.getElementById('sale-price-input');
  const unitSelect = document.getElementById('sale-unit-select');
  const addBtn     = document.getElementById('btn-add-to-cart');
  const infoBox    = document.getElementById('product-info-box');

  if (!productId) {
    selectedProduct     = null;
    selectedSellingUnit = null;
    if (qtyInput)   { qtyInput.disabled = true;   qtyInput.value = '1'; }
    if (priceInput) { priceInput.disabled = true;  priceInput.value = ''; }
    if (unitSelect) { unitSelect.disabled = true;  unitSelect.innerHTML = '<option value="">— Select a product first —</option>'; }
    if (addBtn)     addBtn.disabled = true;
    if (infoBox)    infoBox.classList.add('d-none');
    resetLineCalc();
    return;
  }

  selectedProduct = availableProducts.find(p => String(p.id) === String(productId));
  if (!selectedProduct) return;

  /* Info box */
  const baseUnit = selectedProduct.baseUnit || 'Piece';
  infoBox && infoBox.classList.remove('d-none');

  const infoStock    = document.getElementById('info-avail-stock');
  const infoBaseUnit = document.getElementById('info-base-unit');
  if (infoStock) {
    // Subtract what's already in cart for this product
    const alreadyDeducted = cartDeductionsFor(selectedProduct.id);
    const effectiveStock  = Number(selectedProduct.remainingQuantity) - alreadyDeducted;
    infoStock.textContent = `${effectiveStock} ${baseUnit}s available`;
  }
  if (infoBaseUnit) infoBaseUnit.textContent = baseUnit;

  /* Selling unit dropdown */
  const units = getProductSellingUnits(selectedProduct);
  selectedSellingUnit = units[0];

  if (unitSelect) {
    unitSelect.disabled = false;
    unitSelect.innerHTML = units.map((u, i) => {
      const label = `${u.unitName} — KSh ${Number(u.sellingPrice).toFixed(2)} (${u.conversionFactor} ${baseUnit}${Number(u.conversionFactor) > 1 ? 's' : ''})`;
      return `<option value="${i}"${u.isBaseUnit ? ' selected' : ''}>${escapeHtml(label)}</option>`;
    }).join('');
  }

  /* Conversion badge */
  updateConversionBadge();

  /* Price field */
  if (priceInput) {
    priceInput.disabled = false;
    priceInput.value    = Number(selectedSellingUnit.sellingPrice).toFixed(2);
  }

  /* Qty field */
  if (qtyInput) {
    qtyInput.disabled = false;
    qtyInput.value    = '1';
  }

  updateLineCalc();
}

/* ================================================================
   UNIT OPTION SELECTED
   ================================================================ */
function onUnitSelected(unitIndex) {
  if (!selectedProduct) return;
  const units = getProductSellingUnits(selectedProduct);
  const idx   = parseInt(unitIndex, 10);
  selectedSellingUnit = isNaN(idx) ? units[0] : (units[idx] || units[0]);

  updateConversionBadge();

  const priceInput = document.getElementById('sale-price-input');
  if (priceInput) priceInput.value = Number(selectedSellingUnit.sellingPrice).toFixed(2);

  updateLineCalc();
}

function updateConversionBadge() {
  if (!selectedSellingUnit || !selectedProduct) return;
  const baseUnit = selectedProduct.baseUnit || 'Piece';
  const badge    = document.getElementById('unit-conversion-badge');
  if (badge) {
    badge.textContent = `1 ${selectedSellingUnit.unitName} = ${selectedSellingUnit.conversionFactor} ${baseUnit}${Number(selectedSellingUnit.conversionFactor) > 1 ? 's' : ''}`;
  }
  /* update qty label */
  const qtyLabel = document.getElementById('qty-input-unit-label');
  if (qtyLabel) qtyLabel.textContent = selectedSellingUnit.unitName || 'Packs';
}

/* ================================================================
   LIVE LINE CALCULATION
   ================================================================ */
function updateLineCalc() {
  const qtyInput   = document.getElementById('sale-qty-input');
  const priceInput = document.getElementById('sale-price-input');
  const feedback   = document.getElementById('qty-sale-feedback');
  const addBtn     = document.getElementById('btn-add-to-cart');

  const lineTotal     = document.getElementById('line-calc-total');
  const lineDeduction = document.getElementById('line-calc-deduction');
  const lineRemaining = document.getElementById('line-calc-remaining');

  if (!selectedProduct || !selectedSellingUnit) {
    resetLineCalc();
    return;
  }

  const qty      = parseFloat(qtyInput  ? qtyInput.value  : '0') || 0;
  const price    = parseFloat(priceInput ? priceInput.value : '0') || 0;
  const factor   = Number(selectedSellingUnit.conversionFactor) || 1;
  const baseUnit = selectedProduct.baseUnit || 'Piece';

  /* How many base units already in cart for this product */
  const alreadyDeducted = cartDeductionsFor(selectedProduct.id);
  const effectiveStock  = Number(selectedProduct.remainingQuantity) - alreadyDeducted;

  const baseUnitsDeducted = Math.round(qty * factor * 100) / 100;
  const totalAfterSale    = effectiveStock - baseUnitsDeducted;

  let invalid = false;
  if (!qtyInput || !priceInput) return;

  if (qty <= 0 || !Number.isFinite(qty)) {
    showFeedback(feedback, qtyInput, 'Enter a quantity of at least 1.');
    invalid = true;
  } else if (price <= 0) {
    showFeedback(feedback, qtyInput, 'Enter a valid selling price.');
    invalid = true;
  } else if (baseUnitsDeducted > effectiveStock) {
    showFeedback(feedback, qtyInput,
      `Only ${effectiveStock} ${baseUnit}s available${alreadyDeducted > 0 ? ' (after cart reservations)' : ''}. ` +
      `This requires ${baseUnitsDeducted} ${baseUnit}s.`);
    invalid = true;
  } else {
    clearFeedback(feedback, qtyInput);
  }

  if (addBtn) addBtn.disabled = invalid;

  const amount = invalid ? 0 : qty * price;

  if (lineTotal)     lineTotal.textContent     = `KSh ${amount.toFixed(2)}`;
  if (lineDeduction) lineDeduction.textContent  = `${invalid ? 0 : baseUnitsDeducted} ${baseUnit}${baseUnitsDeducted !== 1 ? 's' : ''} deducted`;
  if (lineRemaining) {
    lineRemaining.textContent = invalid
      ? '—'
      : `${Math.max(0, totalAfterSale)} ${baseUnit}s remaining`;
  }
}

function resetLineCalc() {
  const lineTotal     = document.getElementById('line-calc-total');
  const lineDeduction = document.getElementById('line-calc-deduction');
  const lineRemaining = document.getElementById('line-calc-remaining');
  const addBtn        = document.getElementById('btn-add-to-cart');
  if (lineTotal)     lineTotal.textContent     = 'KSh 0.00';
  if (lineDeduction) lineDeduction.textContent  = '0 units';
  if (lineRemaining) lineRemaining.textContent  = '—';
  if (addBtn)        addBtn.disabled            = true;
}

function showFeedback(fbEl, inputEl, msg) {
  if (fbEl) { fbEl.textContent = msg; fbEl.classList.remove('d-none'); }
  if (inputEl) inputEl.classList.add('is-invalid');
}

function clearFeedback(fbEl, inputEl) {
  if (fbEl) { fbEl.textContent = ''; fbEl.classList.add('d-none'); }
  if (inputEl) inputEl.classList.remove('is-invalid');
}

/* ================================================================
   CART: how many base units are already in cart for a product
   ================================================================ */
function cartDeductionsFor(productId) {
  return saleCart
    .filter(item => String(item.productId) === String(productId))
    .reduce((sum, item) => sum + item.baseUnitsDeducted, 0);
}

/* ================================================================
   ADD TO CART
   ================================================================ */
function addToCart() {
  if (!selectedProduct || !selectedSellingUnit) return;

  const qtyInput   = document.getElementById('sale-qty-input');
  const priceInput = document.getElementById('sale-price-input');

  const qty   = parseFloat(qtyInput  ? qtyInput.value  : '1') || 1;
  const price = parseFloat(priceInput ? priceInput.value : selectedSellingUnit.sellingPrice) || Number(selectedSellingUnit.sellingPrice);
  const factor       = Number(selectedSellingUnit.conversionFactor) || 1;
  const baseUnit     = selectedProduct.baseUnit || 'Piece';
  const alreadyDeducted = cartDeductionsFor(selectedProduct.id);
  const effectiveStock  = Number(selectedProduct.remainingQuantity) - alreadyDeducted;
  const baseUnitsDeducted = Math.round(qty * factor * 100) / 100;

  if (qty <= 0 || price <= 0 || baseUnitsDeducted > effectiveStock) {
    updateLineCalc(); // show validation messages
    return;
  }

  const cartItem = {
    id:                    Date.now() + Math.random(), // unique for removal
    productId:             selectedProduct.id,
    productName:           selectedProduct.name,
    baseUnit:              baseUnit,
    remainingQuantityBefore: effectiveStock,
    unitName:              selectedSellingUnit.unitName,
    conversionFactor:      factor,
    sellingPrice:          price,
    quantitySold:          qty,
    baseUnitsDeducted:     baseUnitsDeducted,
    lineTotal:             qty * price
  };

  saleCart.push(cartItem);
  renderCart();

  /* Reset left panel for next item */
  const productSelect = document.getElementById('sale-product-select');
  const searchInput   = document.getElementById('pos-product-search');
  if (productSelect) productSelect.value = '';
  if (searchInput)   searchInput.value   = '';
  onProductSelected(null);

  /* Toast */
  showToast(`✓ ${escapeHtml(cartItem.productName)} (${qty} × ${cartItem.unitName}) added to cart`, 'success');
}

/* ================================================================
   RENDER CART
   ================================================================ */
function renderCart() {
  const cartList        = document.getElementById('cart-items-list');
  const emptyPlaceholder = document.getElementById('cart-empty-placeholder');
  const countBadge      = document.getElementById('cart-item-count');
  const clearBtn        = document.getElementById('btn-clear-cart');
  const checkoutBtn     = document.getElementById('btn-complete-checkout');

  const isEmpty = saleCart.length === 0;

  if (emptyPlaceholder) emptyPlaceholder.style.display = isEmpty ? '' : 'none';
  if (cartList)         cartList.style.display          = isEmpty ? 'none' : 'flex';
  if (countBadge)       countBadge.textContent           = `${saleCart.length} item${saleCart.length !== 1 ? 's' : ''}`;
  if (clearBtn)         clearBtn.style.display           = isEmpty ? 'none' : '';
  if (checkoutBtn)      checkoutBtn.disabled             = isEmpty;

  if (!cartList) return;

  cartList.innerHTML = saleCart.map(item => {
    const itemId = CSS.escape ? String(item.id) : item.id;
    return `
      <div class="d-flex justify-content-between align-items-start p-2 bg-white rounded-3 border mb-1 shadow-sm" id="cart-row-${item.id}">
        <div class="flex-grow-1 me-2">
          <div class="fw-semibold text-dark small text-truncate" style="max-width:220px;" title="${escapeHtml(item.productName)}">${escapeHtml(item.productName)}</div>
          <div class="text-muted" style="font-size:0.78rem;">
            ${item.quantitySold} × <span class="badge bg-primary bg-opacity-10 text-primary border border-primary border-opacity-25">${escapeHtml(item.unitName)}</span>
            @ KSh ${item.sellingPrice.toFixed(2)}
            = <strong class="text-success">KSh ${item.lineTotal.toFixed(2)}</strong>
          </div>
          <div class="text-warning-emphasis" style="font-size:0.73rem;">
            <i class="bi bi-box-arrow-up me-1"></i>${item.baseUnitsDeducted} ${escapeHtml(item.baseUnit)}${item.baseUnitsDeducted !== 1 ? 's' : ''} deducted from stock
          </div>
        </div>
        <button class="btn btn-sm btn-outline-danger py-0 px-2 flex-shrink-0" style="font-size:1rem; line-height:1.6;"
          onclick="removeFromCart(${item.id})" title="Remove item">
          <i class="bi bi-x-lg"></i>
        </button>
      </div>`;
  }).join('');

  updateCartTotals();
}

/* ================================================================
   REMOVE FROM CART
   ================================================================ */
function removeFromCart(itemId) {
  saleCart = saleCart.filter(i => i.id !== itemId);
  renderCart();
  /* Refresh line calc in case the removed item freed stock */
  updateLineCalc();
}

/* ================================================================
   UPDATE CART TOTALS
   ================================================================ */
function updateCartTotals() {
  const subtotal      = saleCart.reduce((s, i) => s + i.lineTotal, 0);
  const totalDeducted = saleCart.reduce((s, i) => s + i.baseUnitsDeducted, 0);
  const discount      = parseFloat((document.getElementById('cart-discount-input') || {}).value || '0') || 0;
  const finalTotal    = Math.max(0, subtotal - discount);

  const el = id => document.getElementById(id);
  if (el('cart-summary-items'))      el('cart-summary-items').textContent      = `${saleCart.length} line item${saleCart.length !== 1 ? 's' : ''}`;
  if (el('cart-summary-deductions')) el('cart-summary-deductions').textContent = `${totalDeducted} base units`;
  if (el('cart-summary-subtotal'))   el('cart-summary-subtotal').textContent   = `KSh ${subtotal.toFixed(2)}`;
  if (el('cart-final-total'))        el('cart-final-total').textContent        = `KSh ${finalTotal.toFixed(2)}`;
}

/* ================================================================
   CLEAR CART
   ================================================================ */
function clearCart() {
  if (saleCart.length === 0) return;
  Swal.fire({
    title: 'Clear cart?',
    text: 'All items will be removed from the cart.',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'Yes, clear',
    cancelButtonText: 'Cancel',
    confirmButtonColor: '#EF4444',
    cancelButtonColor: '#6B7280'
  }).then(res => {
    if (res.isConfirmed) {
      saleCart = [];
      renderCart();
      updateLineCalc();
    }
  });
}

/* ================================================================
   CHECKOUT
   ================================================================ */
async function handleCheckout() {
  if (saleCart.length === 0) {
    Swal.fire({ icon: 'info', title: 'Cart is empty', text: 'Add at least one product before checking out.' });
    return;
  }

  const paymentMethod = (document.getElementById('cart-payment-method') || {}).value || 'CASH';
  const notes         = (document.getElementById('cart-notes-input') || {}).value || '';
  const discount      = parseFloat((document.getElementById('cart-discount-input') || {}).value || '0') || 0;
  const subtotal      = saleCart.reduce((s, i) => s + i.lineTotal, 0);
  const finalTotal    = Math.max(0, subtotal - discount);

  /* Confirm dialog */
  const itemLines = saleCart.map(i =>
    `<div class="d-flex justify-content-between border-bottom py-1">
       <span class="text-start small">${escapeHtml(i.productName)}<br>
         <span class="text-muted" style="font-size:0.75rem;">${i.quantitySold} × ${escapeHtml(i.unitName)}</span></span>
       <span class="fw-bold small">KSh ${i.lineTotal.toFixed(2)}</span>
     </div>`
  ).join('');

  const confirmed = await Swal.fire({
    title: '<i class="bi bi-cart-check text-success me-2"></i>Confirm Checkout',
    html: `
      <div class="text-start">
        ${itemLines}
        <div class="d-flex justify-content-between mt-2">
          <span class="text-muted small">Subtotal</span>
          <span>KSh ${subtotal.toFixed(2)}</span>
        </div>
        ${discount > 0 ? `<div class="d-flex justify-content-between text-danger small"><span>Discount</span><span>− KSh ${discount.toFixed(2)}</span></div>` : ''}
        <div class="d-flex justify-content-between fw-bold fs-5 mt-1 pt-1 border-top">
          <span>TOTAL</span><span class="text-success">KSh ${finalTotal.toFixed(2)}</span>
        </div>
        <div class="mt-2 text-muted small"><i class="bi bi-credit-card me-1"></i>${paymentMethod.replace('_', ' ')}</div>
      </div>`,
    icon: 'question',
    showCancelButton: true,
    confirmButtonText: '<i class="bi bi-check2-circle me-1"></i> Complete Sale',
    cancelButtonText:  'Review Cart',
    confirmButtonColor: '#10B981',
    cancelButtonColor:  '#6B7280',
    width: 420
  });

  if (!confirmed.isConfirmed) return;

  /* Show processing */
  Swal.fire({
    title: 'Processing sale…',
    html: '<p class="text-muted small">Deducting stock and saving records...</p>',
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });

  try {
    const checkoutPayload = {
      items: saleCart.map(i => ({
        productId:         i.productId,
        quantitySold:      i.quantitySold,
        unitPrice:         i.sellingPrice,
        unitName:          i.unitName,
        conversionFactor:  i.conversionFactor,
        baseUnitsDeducted: i.baseUnitsDeducted
      })),
      paymentMethod,
      discount,
      notes
    };

    const result = await window.API.checkoutCart(checkoutPayload);

    Swal.close();

    const receiptNo = result.receiptNo || result.id || 'N/A';
    const totalPaid = result.totalAmount || finalTotal;
    const cashier   = result.cashier || 'Staff';

    await Swal.fire({
      title: '<i class="bi bi-check-circle-fill text-success me-2"></i>Sale Complete!',
      html: `
        <div class="text-start p-2">
          <div class="d-flex justify-content-between mb-1">
            <span class="text-muted small">Receipt #</span>
            <strong class="font-monospace">${escapeHtml(String(receiptNo))}</strong>
          </div>
          <div class="d-flex justify-content-between mb-1">
            <span class="text-muted small">Cashier</span><span>${escapeHtml(cashier)}</span>
          </div>
          <div class="d-flex justify-content-between mb-1">
            <span class="text-muted small">Items Sold</span><span>${saleCart.length}</span>
          </div>
          ${discount > 0 ? `<div class="d-flex justify-content-between mb-1"><span class="text-muted small">Discount</span><span class="text-danger">− KSh ${discount.toFixed(2)}</span></div>` : ''}
          <div class="d-flex justify-content-between fw-bold fs-5 mt-2 pt-2 border-top">
            <span>TOTAL PAID</span><span class="text-success">KSh ${Number(totalPaid).toFixed(2)}</span>
          </div>
        </div>`,
      icon: 'success',
      showCancelButton: true,
      confirmButtonText: '<i class="bi bi-printer me-1"></i> Print Receipt',
      cancelButtonText:  'New Sale',
      confirmButtonColor: '#10B981',
      cancelButtonColor:  '#14213D'
    }).then(res => {
      if (res.isConfirmed) {
        printCartReceipt(result, saleCart, { paymentMethod, discount, notes });
      }
    });

    /* Reset everything */
    saleCart = [];
    renderCart();
    onProductSelected(null);
    if (document.getElementById('cart-discount-input')) document.getElementById('cart-discount-input').value = '0';
    if (document.getElementById('cart-notes-input'))    document.getElementById('cart-notes-input').value    = '';
    if (document.getElementById('pos-product-search'))  document.getElementById('pos-product-search').value  = '';

    /* Refresh available products */
    await loadSaleProducts();

  } catch (err) {
    Swal.close();
    Swal.fire({
      title: 'Checkout Failed',
      text:  err.message || 'Could not complete the sale. Check your connection.',
      icon:  'error',
      confirmButtonColor: '#EF4444'
    });
    console.error('Checkout error:', err);
  }
}

/* ================================================================
   PRINT CART RECEIPT
   ================================================================ */
function printCartReceipt(checkoutResult, cartSnapshot, opts) {
  const receiptNo     = String(checkoutResult.receiptNo || checkoutResult.id || 'REC').slice(-10).toUpperCase();
  const paymentMethod = (opts && opts.paymentMethod) || checkoutResult.paymentMethod || 'Cash';
  const discount      = Number((opts && opts.discount) || checkoutResult.discount || 0);
  const cashier       = checkoutResult.cashier || 'Staff';
  const now           = new Date();
  const dateStr       = now.toLocaleDateString('en-KE', { day: '2-digit', month: 'short', year: 'numeric' });
  const timeStr       = now.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' });

  /* Use returned sales data if available, fall back to cart snapshot */
  const items = Array.isArray(checkoutResult.sales) && checkoutResult.sales.length > 0
    ? checkoutResult.sales
    : cartSnapshot || [];

  const subtotal = items.reduce((s, i) => s + (Number(i.totalAmount || i.lineTotal) || 0), 0);
  const totalPaid = Number(checkoutResult.totalAmount || checkoutResult.cartSubtotal || subtotal) - 0 ;
  const finalPaid = discount > 0 ? Math.max(0, subtotal - discount) : subtotal;

  const lineItems = items.map(i => {
    const name    = escapeHtml(i.productName || i.name || '');
    const unit    = escapeHtml(i.unitName    || '');
    const qty     = Number(i.quantitySold   || i.quantity || 0);
    const price   = Number(i.unitPrice      || i.sellingPrice || 0);
    const amount  = Number(i.totalAmount    || i.lineTotal   || qty * price);
    const deduct  = Number(i.baseUnitsDeducted || 0);
    const base    = escapeHtml(i.baseUnit   || '');

    return `
      <div class="line">
        <div class="bold">${name}</div>
        <div class="small-text">${unit}${deduct > 0 && base ? ` (${deduct} ${base}s deducted)` : ''}</div>
        <div class="flex">
          <span>${qty} × ${formatCurrency ? formatCurrency(price, false) : 'KSh ' + price.toFixed(2)}</span>
          <span class="bold">${formatCurrency ? formatCurrency(amount, true) : 'KSh ' + amount.toFixed(2)}</span>
        </div>
      </div>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Receipt #${receiptNo}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Courier New', monospace; font-size: 12px; margin: 0; padding: 16px; line-height: 1.5; color: #111; max-width: 320px; }
    .center { text-align: center; }
    .bold   { font-weight: bold; }
    .flex   { display: flex; justify-content: space-between; align-items: baseline; }
    .dashed { border-bottom: 1px dashed #555; margin: 8px 0; }
    .small-text { font-size: 11px; color: #555; }
    .total-row  { font-size: 15px; font-weight: bold; border-top: 2px solid #111; padding-top: 6px; margin-top: 6px; }
    .footer     { margin-top: 16px; font-size: 11px; color: #444; }
    .line       { margin-bottom: 8px; }
    @media print { body { margin: 0; padding: 8px; } }
  </style>
</head>
<body>
  <div class="center bold" style="font-size:16px;">SMART SHOP RETAIL</div>
  <div class="center small-text">Kenya Retail POS System</div>
  <div class="center small-text">Tel: +254 712 345 678</div>
  <div class="dashed"></div>

  <div class="flex"><span>Receipt #:</span><span class="bold">${receiptNo}</span></div>
  <div class="flex"><span>Date:</span><span>${dateStr} ${timeStr}</span></div>
  <div class="flex"><span>Cashier:</span><span>${escapeHtml(cashier)}</span></div>
  <div class="flex"><span>Payment:</span><span>${escapeHtml(paymentMethod.replace('_', ' '))}</span></div>
  <div class="dashed"></div>

  ${lineItems}

  <div class="dashed"></div>
  <div class="flex"><span>Subtotal:</span><span>KSh ${subtotal.toFixed(2)}</span></div>
  ${discount > 0 ? `<div class="flex"><span>Discount:</span><span>- KSh ${discount.toFixed(2)}</span></div>` : ''}
  <div class="flex total-row">
    <span>TOTAL PAID:</span>
    <span>KSh ${(discount > 0 ? Math.max(0, subtotal - discount) : subtotal).toFixed(2)}</span>
  </div>

  <div class="dashed"></div>
  <div class="center footer">
    Asante sana kwa biashara!<br>
    Karibu tena! 🛒
  </div>
</body>
</html>`;

  /* Try popup first, fall back to SweetAlert */
  const popup = window.open('', '_blank', 'width=400,height=600,scrollbars=yes');
  if (popup) {
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    setTimeout(() => popup.print(), 300);
  } else {
    /* Popup blocked — show in SweetAlert */
    Swal.fire({
      title: `Receipt #${receiptNo}`,
      html: `<div class="text-start font-monospace p-2 bg-light rounded border" style="font-size:12px; white-space:pre-wrap;">
        <strong>SMART SHOP RETAIL</strong><br>
        ${dateStr} ${timeStr} · ${escapeHtml(paymentMethod)}<br>
        ──────────────────────<br>
        ${items.map(i => `${escapeHtml(i.productName||'')} ${i.quantitySold}×KSh${Number(i.unitPrice||i.sellingPrice||0).toFixed(2)} = KSh${Number(i.totalAmount||i.lineTotal||0).toFixed(2)}`).join('<br>')}
        <br>──────────────────────<br>
        <strong>TOTAL: KSh ${(discount > 0 ? Math.max(0, subtotal - discount) : subtotal).toFixed(2)}</strong>
      </div>`,
      confirmButtonText: 'Print Page',
      confirmButtonColor: '#10B981'
    }).then(() => window.print());
  }
}

/* ================================================================
   QUICK QTY STEPPERS
   ================================================================ */
function setQuickQty(qty) {
  if (!selectedProduct || !selectedSellingUnit) return;
  const qtyInput = document.getElementById('sale-qty-input');
  if (!qtyInput) return;
  const factor         = Number(selectedSellingUnit.conversionFactor) || 1;
  const alreadyIn      = cartDeductionsFor(selectedProduct.id);
  const effectiveStock = Number(selectedProduct.remainingQuantity) - alreadyIn;
  const maxPacks       = Math.floor(effectiveStock / factor);
  qtyInput.value       = Math.min(qty, maxPacks);
  updateLineCalc();
}

function setMaxQty() {
  if (!selectedProduct || !selectedSellingUnit) return;
  const qtyInput = document.getElementById('sale-qty-input');
  if (!qtyInput) return;
  const factor         = Number(selectedSellingUnit.conversionFactor) || 1;
  const alreadyIn      = cartDeductionsFor(selectedProduct.id);
  const effectiveStock = Number(selectedProduct.remainingQuantity) - alreadyIn;
  const maxPacks       = Math.floor(effectiveStock / factor);
  qtyInput.value       = maxPacks;
  updateLineCalc();
}

/* ================================================================
   URL PARAM PRE-SELECT (e.g. from Dashboard "Sell" button)
   ================================================================ */
function checkUrlParamsForProduct() {
  const urlParams = new URLSearchParams(window.location.search);
  const productId = urlParams.get('productId');
  if (!productId) return;
  const sel = document.getElementById('sale-product-select');
  if (sel) {
    sel.value = productId;
    onProductSelected(productId);
  }
}

/* ================================================================
   EVENT LISTENERS
   ================================================================ */
function setupEventListeners() {
  const on = (id, evt, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(evt, fn);
  };

  on('pos-product-search',   'input',  e => renderSaleProductOptions(e.target.value));
  on('sale-product-select',  'change', e => onProductSelected(e.target.value));
  on('sale-unit-select',     'change', e => onUnitSelected(e.target.value));
  on('sale-price-input',     'input',  updateLineCalc);
  on('sale-qty-input',       'input',  updateLineCalc);
  on('btn-add-to-cart',      'click',  addToCart);
  on('btn-clear-cart',       'click',  clearCart);
  on('btn-complete-checkout','click',  handleCheckout);
  on('cart-discount-input',  'input',  updateCartTotals);
}

/* ================================================================
   TINY TOAST  (non-blocking feedback)
   ================================================================ */
function showToast(msg, type) {
  const bg = type === 'success' ? '#10B981' : '#3B82F6';
  const toast = document.createElement('div');
  toast.style.cssText = `
    position:fixed; bottom:24px; left:50%; transform:translateX(-50%);
    background:${bg}; color:#fff; padding:10px 20px; border-radius:8px;
    font-size:13px; font-weight:600; z-index:9999; box-shadow:0 4px 12px rgba(0,0,0,.2);
    animation: fadeInUp 0.3s ease;`;
  toast.textContent = msg;

  if (!document.getElementById('toast-anim-style')) {
    const s = document.createElement('style');
    s.id = 'toast-anim-style';
    s.textContent = `@keyframes fadeInUp{from{opacity:0;transform:translateX(-50%) translateY(12px)}to{opacity:1;transform:translateX(-50%) translateY(0)}}`;
    document.head.appendChild(s);
  }

  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 2800);
}
