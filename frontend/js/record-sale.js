/**
 * RECORD SALE CONTROLLER  (record-sale.js)
 * -------------------------------------------------------------------------
 * Point of Sale (POS) single-transaction recorder with multi-unit / pack pricing:
 * - Dynamic pack pricing (e.g., Steel Wool: 1 piece @ 10sh, 3 pieces @ 20sh)
 * - Intelligent default pack suggestions for common retail items
 * - Custom pack / bulk pricing tier editor
 * - Real-time stock math & inventory deduction preview (matching add-item.html)
 * - Strict inventory constraints (cannot sell more base units than in stock)
 * - Direct submission to window.API.recordSale(...)
 * - Professional thermal receipt preview and direct printing (58mm/80mm)
 * -------------------------------------------------------------------------
 */

'use strict';

/* =========================================================================
   MODULE STATE
   ========================================================================= */
let availableProducts = [];
let selectedProduct = null;
let currentSellingOptions = [];
let selectedOption = null;

/* =========================================================================
   BILINGUAL SEARCH SYNONYMS (English ↔ Swahili)
   ========================================================================= */
const BILINGUAL_SALE_SYNONYMS = {
  unga:      ['flour', 'maize', 'wheat', 'ugali', 'meal', 'dola', 'jogoo', 'pembe'],
  flour:     ['unga', 'ngano', 'mahindi'],
  mafuta:    ['oil', 'cooking oil', 'fat', 'alizeti', 'sunflower', 'siagi', 'cowboy', 'golden fry'],
  oil:       ['mafuta', 'alizeti', 'kupikia', 'salit'],
  sabuni:    ['soap', 'detergent', 'bar soap', 'kuoga', 'omo', 'ariel', 'sunlight', 'geisha', 'jamaa'],
  soap:      ['sabuni', 'geisha', 'dettol', 'menengai', 'jamaa', 'ushindi'],
  maziwa:    ['milk', 'dairy', 'lala', 'mala', 'uht', 'kinangop', 'brookside', 'kcc'],
  milk:      ['maziwa', 'lala', 'mtindi'],
  sukari:    ['sugar', 'mumias', 'ndhiwa', 'sony'],
  sugar:     ['sukari'],
  mchele:    ['rice', 'wali', 'pishori', 'basmati', 'biryani'],
  rice:      ['mchele', 'wali', 'pishori'],
  chai:      ['tea', 'ketepa', 'fahari', 'majani'],
  tea:       ['chai', 'ketepa'],
  mkate:     ['bread', 'loaf', 'supaloaf', 'broadways', 'festive'],
  bread:     ['mkate', 'supaloaf', 'toast'],
  mayai:     ['egg', 'eggs', 'yai', 'trei'],
  eggs:      ['mayai', 'egg'],
  chumvi:    ['salt', 'kensalt'],
  salt:      ['chumvi'],
  dawa:      ['medicine', 'panadol', 'paracetamol', 'mara moja', 'cough'],
  kuku:      ['chicken'],
  nyama:     ['meat', 'beef', 'mbuzi'],
  samaki:    ['fish', 'omena', 'ngege', 'mbuta'],
  steelwool: ['steel wool', 'chuma', 'scrubber', 'cleaning', 'wire'],
  wire:      ['steelwool', 'steel wool']
};

/* =========================================================================
   INITIALIZATION
   ========================================================================= */
document.addEventListener('DOMContentLoaded', async () => {
  initDateDisplay();
  checkApiStatus();
  await loadSaleProducts();
  checkUrlParamsForProduct();
  setupEventListeners();

  window.addEventListener('shop:stock-updated', async () => {
    await loadSaleProducts();
  });
  window.addEventListener('shop:backend-online', async () => {
    checkApiStatus();
    await loadSaleProducts();
  });
});

function initDateDisplay() {
  const dateEl = document.getElementById('topbar-current-date');
  if (dateEl) {
    const now = new Date();
    dateEl.innerHTML = `<i class="bi bi-calendar3"></i> ${now.toLocaleDateString('en-KE', {
      timeZone: 'Africa/Nairobi',
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    })}`;
  }
}

async function checkApiStatus() {
  const badge = document.getElementById('backend-status-badge');
  if (!badge) return;

  if (window.API && typeof window.API.checkBackendStatus === 'function') {
    try {
      const isOnline = await window.API.checkBackendStatus();
      if (isOnline) {
        badge.className = 'badge bg-success-subtle text-success-emphasis border border-success-subtle d-inline-flex align-items-center gap-1';
        badge.innerHTML = '<i class="bi bi-check-circle-fill text-success"></i> API Online';
      } else {
        badge.className = 'badge bg-warning-subtle text-warning-emphasis border border-warning-subtle d-inline-flex align-items-center gap-1';
        badge.innerHTML = '<i class="bi bi-exclamation-triangle-fill text-warning"></i> Local Storage Mode';
      }
    } catch {
      badge.className = 'badge bg-secondary-subtle text-secondary border d-inline-flex align-items-center gap-1';
      badge.innerHTML = '<i class="bi bi-hdd-network"></i> Offline';
    }
  }
}

/* =========================================================================
   DEPARTMENT SEPARATION (PRODUCTS vs CLOTHES & FASHION)
   ========================================================================= */
let currentPosDepartment = 'ALL'; // 'ALL' | 'PRODUCTS' | 'FASHION'

function isProductFashion(p) {
  if (!p) return false;
  if (p.isFashion === false && p.isFashionProduct === false) return false;
  if (p.isFashion === true || p.isFashionProduct === true) return true;
  const cat = (p.category || '').toLowerCase();
  const keywords = ['cloth','shoe','wear','jacket','sandal','fashion','trouser','shirt','dress','sneaker','handbag','backpack','belt','apparel','boot','heel','skirt','hoodie','coat'];
  return keywords.some(k => cat.includes(k));
}

window.setPosDepartment = function(dept) {
  currentPosDepartment = dept;
  document.getElementById('btn-dep-all')?.classList.toggle('active', dept === 'ALL');
  document.getElementById('btn-dep-products')?.classList.toggle('active', dept === 'PRODUCTS');
  document.getElementById('btn-dep-fashion')?.classList.toggle('active', dept === 'FASHION');
  const searchVal = document.getElementById('pos-product-search')?.value || '';
  renderProductDropdown(searchVal);
};

/* =========================================================================
   PRODUCT LOADING & SEARCH
   ========================================================================= */
async function loadSaleProducts() {
  if (!window.API) return;
  try {
    const products = await window.API.getProducts();
    // Only products with remaining stock > 0 can be sold
    availableProducts = (products || []).filter(p => Number(p.remainingQuantity) > 0);
    renderProductDropdown('');
  } catch (err) {
    console.error('Failed to load products for sale:', err);
    const sel = document.getElementById('sale-product-select');
    if (sel) {
      sel.innerHTML = '<option value="">⚠ Could not load stock. Please refresh.</option>';
    }
  }
}

function renderProductDropdown(filterTerm) {
  const select = document.getElementById('sale-product-select');
  if (!select) return;

  const term = (filterTerm || '').toLowerCase().trim();
  let filtered = availableProducts;

  // 1. Filter by Department (Strictly separate Products from Clothes & Fashion)
  if (currentPosDepartment === 'PRODUCTS') {
    filtered = filtered.filter(p => !isProductFashion(p));
  } else if (currentPosDepartment === 'FASHION') {
    filtered = filtered.filter(p => isProductFashion(p));
  }

  // 2. Filter by search term
  if (term) {
    filtered = filtered.filter(p => {
      const haystack = [p.name, p.category, p.subcategory, p.brand, p.description, p.size, p.color]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (haystack.includes(term)) return true;
      const synonyms = BILINGUAL_SALE_SYNONYMS[term] || [];
      return synonyms.some(s => haystack.includes(s));
    });
  }

  if (availableProducts.length === 0) {
    select.innerHTML = '<option value="">No inventory in stock — please restock first.</option>';
    onProductSelected(null);
    return;
  }

  if (filtered.length === 0) {
    const deptName = currentPosDepartment === 'PRODUCTS' ? 'Shop Products' : currentPosDepartment === 'FASHION' ? 'Clothes & Fashion' : 'Stock';
    select.innerHTML = `<option value="">No match in ${deptName} for "${escapeHtml(filterTerm)}"</option>`;
    onProductSelected(null);
    return;
  }

  const renderOption = (p) => {
    const isFashion = isProductFashion(p);
    const tag = isFashion
      ? ` [${[p.size && 'Size ' + p.size, p.color].filter(Boolean).join(' · ')}]`
      : '';
    const baseUnit = p.baseUnit || 'Piece';
    return `<option value="${p.id}">${escapeHtml(p.name)}${tag} — ${p.remainingQuantity} ${baseUnit}s @ KSh ${Number(p.unitPrice).toFixed(2)}</option>`;
  };

  if (currentPosDepartment === 'ALL') {
    const regularProds = filtered.filter(p => !isProductFashion(p));
    const fashionProds = filtered.filter(p => isProductFashion(p));
    let html = `<option value="">-- Choose an item (${filtered.length} available) --</option>`;
    if (regularProds.length > 0) {
      html += `<optgroup label="📦 Shop Products & Groceries (${regularProds.length})">` +
        regularProds.map(renderOption).join('') + `</optgroup>`;
    }
    if (fashionProds.length > 0) {
      html += `<optgroup label="👗 Clothes & Fashion Items (${fashionProds.length})">` +
        fashionProds.map(renderOption).join('') + `</optgroup>`;
    }
    select.innerHTML = html;
  } else if (currentPosDepartment === 'PRODUCTS') {
    select.innerHTML = `<option value="">-- Choose a Shop Product (${filtered.length} available) --</option>` +
      `<optgroup label="📦 Shop Products & Groceries">` +
      filtered.map(renderOption).join('') + `</optgroup>`;
  } else {
    select.innerHTML = `<option value="">-- Choose Clothes or Fashion Item (${filtered.length} available) --</option>` +
      `<optgroup label="👗 Clothes & Fashion Items">` +
      filtered.map(renderOption).join('') + `</optgroup>`;
  }

  // If search matches exactly one item, auto-select it
  if (filtered.length === 1 && term.length >= 2) {
    select.value = filtered[0].id;
    onProductSelected(String(filtered[0].id));
  }
}

/* =========================================================================
   SELLING METHOD HELPERS & PACK OPTIONS GENERATION
   ========================================================================= */
function getProductSellingMethod(product) {
  if (!product) return 'STANDARD';
  if (product.sellingMethod === 'MULTIPLE_OPTIONS') return 'MULTIPLE_OPTIONS';
  if (product.sellingMethod === 'STANDARD') return 'STANDARD';
  if (Array.isArray(product.sellingUnits) && product.sellingUnits.filter(u => u.isActive !== false && Number(u.conversionFactor) > 1).length > 0) {
    return 'MULTIPLE_OPTIONS';
  }
  return 'STANDARD';
}

function generateSellingOptions(product) {
  const baseUnit = product.baseUnit || 'Piece';
  const basePrice = Number(product.unitPrice) || 0;
  const stock = Number(product.remainingQuantity) || 0;
  const nameDesc = `${product.name} ${product.description || ''}`.toLowerCase();
  const isFashion = isProductFashion(product);
  const sellingMethod = getProductSellingMethod(product);

  const options = [];

  // Method A: Standard Unit Price (or Fashion Apparel)
  if (sellingMethod === 'STANDARD' || isFashion) {
    const variantTag = isFashion ? [product.size && `Size: ${product.size}`, product.color && `Color: ${product.color}`].filter(Boolean).join(' · ') : '';
    options.push({
      id: 'base_unit',
      unitName: `1 ${baseUnit}${variantTag ? ` (${variantTag})` : ''}`,
      conversionFactor: 1,
      price: basePrice,
      isCustom: false,
      badge: isFashion ? 'Individual Piece' : 'Standard Price'
    });
    return options;
  }

  // Method B: Multiple Selling Options
  // Option 1: Standard Base Unit
  options.push({
    id: 'base_unit',
    unitName: `1 ${baseUnit}`,
    conversionFactor: 1,
    price: basePrice,
    isCustom: false,
    badge: 'Single Piece'
  });

  // Pre-configured selling units from product object if defined
  if (Array.isArray(product.sellingUnits) && product.sellingUnits.length > 0) {
    product.sellingUnits.forEach((su, idx) => {
      if (su.isActive === false) return;
      const factor = Number(su.conversionFactor) || 1;
      const price = Number(su.sellingPrice || su.unitPrice || (basePrice * factor));
      if (factor > 1 && !options.some(o => o.conversionFactor === factor)) {
        options.push({
          id: `product_su_${idx}`,
          sellingUnitId: su.id || null,
          unitName: su.unitName || `${factor}-Pack`,
          conversionFactor: factor,
          price: price,
          isCustom: false,
          badge: su.badge || `${factor} × ${baseUnit}s`
        });
      }
    });
  }

  // Optional Kenya retail presets for Method B ONLY when no custom DB pack tiers exist yet
  const hasSavedExtraTiers = Array.isArray(product.sellingUnits) && product.sellingUnits.some(u => u.isActive !== false && Number(u.conversionFactor) > 1);
  if (!hasSavedExtraTiers && (nameDesc.includes('steelwool') || nameDesc.includes('steel wool') || nameDesc.includes('scrubber'))) {
    if (!options.some(o => o.conversionFactor === 3)) {
      options.push({
        id: 'preset_steelwool_3',
        unitName: 'Pack of 3 Pieces',
        conversionFactor: 3,
        price: basePrice > 0 ? Math.round(basePrice * 3) : 30,
        isCustom: false,
        badge: `3 × ${baseUnit}s`
      });
    }
  }

  // Eggs / Mayai presets
  if (nameDesc.includes('egg') || nameDesc.includes('mayai') || nameDesc.includes('yai')) {
    if (stock >= 15 && !options.some(o => o.conversionFactor === 15)) {
      options.push({
        id: 'preset_eggs_half_tray',
        unitName: 'Half Tray (15 Eggs)',
        conversionFactor: 15,
        price: Math.round(basePrice * 15 * 0.95),
        isCustom: false,
        badge: 'Half Tray'
      });
    }
    if (stock >= 30 && !options.some(o => o.conversionFactor === 30)) {
      options.push({
        id: 'preset_eggs_full_tray',
        unitName: 'Full Tray (30 Eggs)',
        conversionFactor: 30,
        price: Math.round(basePrice * 30 * 0.92),
        isCustom: false,
        badge: 'Full Tray (Save 8%)'
      });
    }
  }

  return options;
}

/* =========================================================================
   ON PRODUCT SELECTED
   ========================================================================= */
function onProductSelected(productId) {
  const infoBox = document.getElementById('product-info-box');
  const methodCard = document.getElementById('pos-selling-method-card');
  const optionGroup = document.getElementById('sale-option-group');
  const qtyInput = document.getElementById('sale-qty-input');
  const submitBtn = document.getElementById('btn-submit-sale');
  const addCartBtn = document.getElementById('btn-add-to-cart');

  if (!productId) {
    selectedProduct = null;
    selectedOption = null;
    currentSellingOptions = [];

    if (infoBox) infoBox.classList.add('d-none');
    if (methodCard) {
      methodCard.classList.remove('d-none');
      const stdRadio = document.getElementById('pos-method-standard');
      const multRadio = document.getElementById('pos-method-multiple');
      if (stdRadio) { stdRadio.checked = true; stdRadio.disabled = true; }
      if (multRadio) { multRadio.checked = false; multRadio.disabled = true; }
      document.getElementById('pos-method-empty-hint')?.classList.remove('d-none');
      document.getElementById('pos-method-config-panel')?.classList.add('d-none');
      document.getElementById('pos-save-method-row')?.classList.add('d-none');
    }
    if (optionGroup) optionGroup.classList.add('d-none');
    if (qtyInput) {
      qtyInput.disabled = true;
      qtyInput.value = '1';
    }
    if (submitBtn) submitBtn.disabled = true;
    if (addCartBtn) addCartBtn.disabled = true;

    if (saleCart.length === 0) {
      resetLiveCalculation();
    } else {
      renderCartView();
    }
    return;
  }

  selectedProduct = availableProducts.find(p => String(p.id) === String(productId));
  if (!selectedProduct) {
    onProductSelected(null);
    return;
  }

  const baseUnit = selectedProduct.baseUnit || 'Piece';
  const stock = Number(selectedProduct.remainingQuantity) || 0;
  const basePrice = Number(selectedProduct.unitPrice) || 0;
  const sellingMethod = getProductSellingMethod(selectedProduct);
  const isMultiple = (sellingMethod === 'MULTIPLE_OPTIONS');
  const isFashion = isProductFashion(selectedProduct);

  // Show quick info box with thumbnail & details
  if (infoBox) {
    infoBox.classList.remove('d-none');
    const thumbEl = document.getElementById('info-product-thumb');
    if (thumbEl) {
      if (selectedProduct.imageUrl) {
        thumbEl.src = selectedProduct.imageUrl;
        thumbEl.classList.remove('d-none');
      } else {
        thumbEl.classList.add('d-none');
        thumbEl.src = '';
      }
    }
    const typeBadge = document.getElementById('info-product-type-badge');
    const catBadge = document.getElementById('info-product-category');
    const detailEl = document.getElementById('info-fashion-details');
    const availEl = document.getElementById('info-avail-stock');
    const priceEl = document.getElementById('info-unit-price');

    if (typeBadge) {
      if (isFashion) {
        typeBadge.className = 'badge bg-info-subtle text-info border border-info-subtle px-2 py-1';
        typeBadge.innerHTML = '<i class="bi bi-tag-fill me-1"></i> Clothes &amp; Fashion';
      } else if (isMultiple) {
        typeBadge.className = 'badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1';
        typeBadge.innerHTML = '<i class="bi bi-diagram-3 me-1"></i> Multiple Selling Options';
      } else {
        typeBadge.className = 'badge bg-success-subtle text-success border border-success-subtle px-2 py-1';
        typeBadge.innerHTML = '<i class="bi bi-box-seam me-1"></i> Standard Pricing';
      }
    }

    if (catBadge) {
      catBadge.textContent = selectedProduct.category || (isFashion ? 'Fashion' : 'Groceries');
    }

    if (detailEl) {
      detailEl.classList.remove('d-none');
      if (isFashion) {
        detailEl.innerHTML = `
          <div class="d-flex justify-content-between align-items-center">
            <span><i class="bi bi-palette text-info me-1"></i>Color: <strong>${escapeHtml(selectedProduct.color || 'Standard')}</strong></span>
            <span><i class="bi bi-rulers text-info me-1"></i>Size: <strong>${escapeHtml(selectedProduct.size || 'Standard')}</strong></span>
            ${selectedProduct.brand ? `<span><i class="bi bi-bookmark text-info me-1"></i>Brand: <strong>${escapeHtml(selectedProduct.brand)}</strong></span>` : ''}
          </div>`;
      } else if (isMultiple) {
        detailEl.innerHTML = `
          <div class="d-flex justify-content-between align-items-center">
            <span><i class="bi bi-boxes text-primary me-1"></i>Selling Method: <strong>Method B (Pack Options)</strong></span>
            <span><i class="bi bi-layers text-primary me-1"></i>Base Unit: <strong>${escapeHtml(baseUnit)}</strong></span>
          </div>`;
      } else {
        detailEl.innerHTML = `
          <div class="d-flex justify-content-between align-items-center">
            <span><i class="bi bi-tag text-success me-1"></i>Selling Method: <strong>Method A (Standard)</strong></span>
            <span><i class="bi bi-layers text-success me-1"></i>Base Unit: <strong>${escapeHtml(baseUnit)}</strong></span>
          </div>`;
      }
    }

    if (availEl) availEl.textContent = `${stock} ${baseUnit}${stock !== 1 ? 's' : ''}`;
    if (priceEl) priceEl.textContent = `KSh ${basePrice.toFixed(2)} per ${baseUnit}`;
  }

  // Populate & show POS Product Selling Method Card (Shop Products only — Fashion stays distinct)
  if (methodCard) {
    if (isFashion) {
      methodCard.classList.add('d-none');
    } else {
      methodCard.classList.remove('d-none');
      document.getElementById('pos-method-empty-hint')?.classList.add('d-none');
      const stdRadio = document.getElementById('pos-method-standard');
      const multRadio = document.getElementById('pos-method-multiple');
      if (stdRadio) stdRadio.checked = !isMultiple;
      if (multRadio) multRadio.checked = isMultiple;

      const isAdmin = window.API && typeof window.API.isAdmin === 'function' ? window.API.isAdmin() : false;
      if (stdRadio) stdRadio.disabled = false;
      if (multRadio) multRadio.disabled = false;
      highlightPosMethodCard(isMultiple ? 'MULTIPLE_OPTIONS' : 'STANDARD');

      const cfgPanel = document.getElementById('pos-method-config-panel');
      if (cfgPanel) {
        cfgPanel.classList.toggle('d-none', !isAdmin || !isMultiple);
        if (isAdmin && isMultiple) {
          renderPosMethodConfigRows();
        }
      }
      const saveRow = document.getElementById('pos-save-method-row');
      if (saveRow) saveRow.classList.toggle('d-none', !isAdmin);
    }
  }

  // Generate options
  currentSellingOptions = generateSellingOptions(selectedProduct);
  selectedOption = currentSellingOptions[0]; // Default to base unit

  // Method A (Standard): HIDE selling options container!
  // Method B (Multiple Selling Options): SHOW selling options container!
  if (optionGroup) {
    if (isMultiple) {
      optionGroup.classList.remove('d-none');
      renderSellingOptionsContainer();
    } else {
      optionGroup.classList.add('d-none');
    }
  }

  // Enable Qty input and actions
  if (qtyInput) {
    qtyInput.disabled = false;
    qtyInput.value = '1';
    qtyInput.min = '1';
  }
  if (submitBtn) submitBtn.disabled = false;
  if (addCartBtn) addCartBtn.disabled = false;

  updateCalculation();
}

/* =========================================================================
   POS PRODUCT SELLING METHOD CONFIGURATOR (Method A vs Method B on Checkout)
   ========================================================================= */
function highlightPosMethodCard(method) {
  const stdCard = document.getElementById('pos-card-standard');
  const multCard = document.getElementById('pos-card-multiple');
  if (stdCard) {
    stdCard.classList.toggle('border-success', method !== 'MULTIPLE_OPTIONS');
    stdCard.classList.toggle('bg-success-subtle', method !== 'MULTIPLE_OPTIONS');
    stdCard.classList.toggle('bg-white', method === 'MULTIPLE_OPTIONS');
  }
  if (multCard) {
    multCard.classList.toggle('border-primary', method === 'MULTIPLE_OPTIONS');
    multCard.classList.toggle('bg-primary-subtle', method === 'MULTIPLE_OPTIONS');
    multCard.classList.toggle('bg-white', method !== 'MULTIPLE_OPTIONS');
  }
}

window.selectPosSellingMethod = function(method) {
  if (!selectedProduct) return;
  const stdRadio = document.getElementById('pos-method-standard');
  const multRadio = document.getElementById('pos-method-multiple');
  if (method === 'MULTIPLE_OPTIONS' && multRadio) {
    multRadio.checked = true;
  } else if (stdRadio) {
    stdRadio.checked = true;
  }
  window.onPosSellingMethodSwitch(method);
};

window.onPosSellingMethodSwitch = function(method) {
  if (!selectedProduct) return;

  selectedProduct.sellingMethod = method;
  const isMultiple = (method === 'MULTIPLE_OPTIONS');
  highlightPosMethodCard(method);

  const isAdmin = window.API && typeof window.API.isAdmin === 'function' ? window.API.isAdmin() : false;
  const saveRow = document.getElementById('pos-save-method-row');
  if (saveRow) saveRow.classList.toggle('d-none', !isAdmin);

  const cfgPanel = document.getElementById('pos-method-config-panel');
  if (cfgPanel) {
    cfgPanel.classList.toggle('d-none', !isAdmin || !isMultiple);
    if (isAdmin && isMultiple) {
      renderPosMethodConfigRows();
      syncPosTableToSellingOptions();
    }
  }

  // Update info box badge immediately
  const baseUnit = selectedProduct.baseUnit || 'Piece';
  const typeBadge = document.getElementById('info-product-type-badge');
  const detailEl = document.getElementById('info-fashion-details');
  if (typeBadge) {
    typeBadge.className = isMultiple
      ? 'badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1'
      : 'badge bg-success-subtle text-success border border-success-subtle px-2 py-1';
    typeBadge.innerHTML = isMultiple
      ? '<i class="bi bi-diagram-3 me-1"></i> Multiple Selling Options'
      : '<i class="bi bi-box-seam me-1"></i> Standard Pricing';
  }
  if (detailEl) {
    detailEl.innerHTML = isMultiple
      ? `<div class="d-flex justify-content-between align-items-center"><span><i class="bi bi-boxes text-primary me-1"></i>Selling Method: <strong>Method B (Pack Options)</strong></span><span><i class="bi bi-layers text-primary me-1"></i>Base Unit: <strong>${escapeHtml(baseUnit)}</strong></span></div>`
      : `<div class="d-flex justify-content-between align-items-center"><span><i class="bi bi-tag text-success me-1"></i>Selling Method: <strong>Method A (Standard)</strong></span><span><i class="bi bi-layers text-success me-1"></i>Base Unit: <strong>${escapeHtml(baseUnit)}</strong></span></div>`;
  }

  currentSellingOptions = generateSellingOptions(selectedProduct);
  selectedOption = currentSellingOptions[0];

  const optionGroup = document.getElementById('sale-option-group');
  if (optionGroup) {
    if (isMultiple) {
      optionGroup.classList.remove('d-none');
      renderSellingOptionsContainer();
    } else {
      optionGroup.classList.add('d-none');
    }
  }
  updateCalculation();
};

function renderPosMethodConfigRows() {
  const tbody = document.getElementById('pos-selling-units-tbody');
  if (!tbody || !selectedProduct) return;

  const baseUnit = selectedProduct.baseUnit || 'Piece';
  const basePrice = Number(selectedProduct.unitPrice) || 0;
  tbody.innerHTML = '';

  const existing = Array.isArray(selectedProduct.sellingUnits)
    ? selectedProduct.sellingUnits.filter(u => u.isActive !== false)
    : [];

  if (existing.length > 0) {
    // Ensure base unit is first
    const baseRow = existing.find(u => Number(u.conversionFactor) === 1) || {
      unitName: `1 ${baseUnit}`,
      conversionFactor: 1,
      sellingPrice: basePrice
    };
    appendPosSellingUnitTr(tbody, baseRow.unitName || `1 ${baseUnit}`, 1, Number(baseRow.sellingPrice) || basePrice, true);
    existing
      .filter(u => Number(u.conversionFactor) > 1)
      .forEach(u => {
        appendPosSellingUnitTr(tbody, u.unitName || 'Pack', Number(u.conversionFactor) || 1, Number(u.sellingPrice) || basePrice, false);
      });
  } else {
    appendPosSellingUnitTr(tbody, `Single ${baseUnit}`, 1, basePrice, true);
  }
}

function appendPosSellingUnitTr(tbody, name = '', factor = 1, price = '', isBase = false) {
  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td>
      <input type="text" class="form-control form-control-sm pos-su-name" value="${escapeHtml(name)}" placeholder="e.g. Single Piece, 3-Pack, Carton" oninput="syncPosTableToSellingOptions()" required>
    </td>
    <td>
      <input type="number" class="form-control form-control-sm pos-su-factor" min="0.01" step="any" value="${factor}" placeholder="1" ${isBase ? 'readonly' : ''} oninput="syncPosTableToSellingOptions()" required>
    </td>
    <td>
      <input type="number" class="form-control form-control-sm pos-su-price" min="0.01" step="any" value="${price}" placeholder="KSh" ${isBase ? 'readonly' : ''} oninput="syncPosTableToSellingOptions()" required>
    </td>
    <td class="text-center">
      ${isBase
        ? '<span class="badge bg-success-subtle text-success" style="font-size:0.65rem;">Base</span>'
        : '<button type="button" class="btn btn-sm btn-outline-danger" onclick="this.closest(\'tr\').remove(); syncPosTableToSellingOptions();" title="Remove option"><i class="bi bi-trash"></i></button>'}
    </td>
  `;
  tbody.appendChild(tr);
}

window.posAddSellingUnitRow = function(name = '', factor = 3, price = '') {
  if (!selectedProduct) return;
  const tbody = document.getElementById('pos-selling-units-tbody');
  if (!tbody) return;
  const baseUnit = selectedProduct.baseUnit || 'Piece';
  const basePrice = Number(selectedProduct.unitPrice) || 10;
  if (tbody.children.length === 0) {
    appendPosSellingUnitTr(tbody, `Single ${baseUnit}`, 1, basePrice, true);
  }
  const nextFactor = factor || 3;
  const nextPrice = price !== '' ? price : Math.round(basePrice * nextFactor);
  appendPosSellingUnitTr(tbody, name, nextFactor, nextPrice, false);
  syncPosTableToSellingOptions();
};

window.posAddQuick3PackOption = function() {
  if (!selectedProduct) return;
  const tbody = document.getElementById('pos-selling-units-tbody');
  if (!tbody) return;
  const baseUnit = selectedProduct.baseUnit || 'Piece';
  const basePrice = Number(selectedProduct.unitPrice) || 10;
  if (tbody.children.length === 0) {
    appendPosSellingUnitTr(tbody, `Single ${baseUnit}`, 1, basePrice, true);
  }
  const packPrice = (basePrice === 10) ? 20 : Math.round(basePrice * 3 * 0.9);
  appendPosSellingUnitTr(tbody, 'Pack of 3', 3, packPrice, false);
  syncPosTableToSellingOptions();
};

function readPosSellingUnitsFromTable() {
  if (!selectedProduct) return [];
  const baseUnit = selectedProduct.baseUnit || 'Piece';
  const basePrice = Number(selectedProduct.unitPrice) || 0;
  const rows = document.querySelectorAll('#pos-selling-units-tbody tr');
  const units = [];
  rows.forEach(tr => {
    const uName = tr.querySelector('.pos-su-name')?.value.trim();
    const factor = parseFloat(tr.querySelector('.pos-su-factor')?.value) || 1.0;
    const sPrice = parseFloat(tr.querySelector('.pos-su-price')?.value) || basePrice;
    if (uName) {
      units.push({
        unitName: uName,
        conversionFactor: factor,
        sellingPrice: sPrice,
        isBaseUnit: Math.abs(factor - 1.0) < 0.0001,
        isActive: true
      });
    }
  });
  if (!units.some(u => Math.abs(u.conversionFactor - 1.0) < 0.0001)) {
    units.unshift({
      unitName: `1 ${baseUnit}`,
      conversionFactor: 1.0,
      sellingPrice: basePrice,
      isBaseUnit: true,
      isActive: true
    });
  }
  return units;
}

window.syncPosTableToSellingOptions = function() {
  if (!selectedProduct) return;
  selectedProduct.sellingUnits = readPosSellingUnitsFromTable();
  currentSellingOptions = generateSellingOptions(selectedProduct);
  const prevId = selectedOption ? selectedOption.id : null;
  selectedOption = currentSellingOptions.find(o => o.id === prevId) || currentSellingOptions[0];
  renderSellingOptionsContainer();
  updateCalculation();
};

window.savePosSellingMethodToProduct = async function() {
  if (!selectedProduct || !window.API) return;
  const btn = document.getElementById('btn-save-pos-method');
  const method = getProductSellingMethod(selectedProduct);
  const baseUnit = selectedProduct.baseUnit || 'Piece';
  const basePrice = Number(selectedProduct.unitPrice) || 0;

  const sellingUnits = method === 'MULTIPLE_OPTIONS'
    ? readPosSellingUnitsFromTable()
    : [{ unitName: `1 ${baseUnit}`, conversionFactor: 1, sellingPrice: basePrice, isBaseUnit: true, isActive: true }];

  try {
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Saving...';
    }
    const updated = await window.API.updateProduct(selectedProduct.id, {
      sellingMethod: method,
      sellingUnits: sellingUnits
    });
    Object.assign(selectedProduct, updated);

    // Immediately sync selling options & UI badges with saved DB sellingUnitIds
    const isMultipleNow = getProductSellingMethod(selectedProduct) === 'MULTIPLE_OPTIONS';
    currentSellingOptions = generateSellingOptions(selectedProduct);
    selectedOption = currentSellingOptions[0];
    const optionGroup = document.getElementById('sale-option-group');
    if (optionGroup) {
      optionGroup.classList.toggle('d-none', !isMultipleNow);
      if (isMultipleNow) renderSellingOptionsContainer();
    }
    if (isMultipleNow) renderPosMethodConfigRows();
    updateCalculation();

    showToast(`Saved ${method === 'MULTIPLE_OPTIONS' ? 'Method B: Multiple Selling Options' : 'Method A: Standard Unit Price'} for ${selectedProduct.name}`, 'success');
  } catch (err) {
    Swal.fire('Save Failed', err.message || 'Could not update product selling method.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="bi bi-cloud-check me-1"></i>Apply &amp; Save Setting';
    }
  }
};

/* =========================================================================
   RENDER SELLING OPTION CARDS
   ========================================================================= */
function renderSellingOptionsContainer() {
  const container = document.getElementById('selling-options-container');
  if (!container || !selectedProduct) return;

  const baseUnit = selectedProduct.baseUnit || 'Piece';

  let html = currentSellingOptions.map(opt => {
    const isSelected = selectedOption && selectedOption.id === opt.id;
    return `
      <div class="selling-option-card ${isSelected ? 'active' : ''}" onclick="selectSellingOption('${opt.id}')">
        <div class="d-flex align-items-center">
          <input type="radio" name="selling_option_choice" id="radio_${opt.id}" value="${opt.id}" ${isSelected ? 'checked' : ''}>
          <div>
            <label class="mb-0 fw-bold text-dark cursor-pointer" for="radio_${opt.id}">
              ${escapeHtml(opt.unitName)}
            </label>
            <div class="small text-muted" style="font-size:0.75rem;">
              Deducts ${opt.conversionFactor} × ${escapeHtml(baseUnit)}${opt.conversionFactor > 1 ? 's' : ''} from stock
            </div>
          </div>
        </div>
        <div class="text-end">
          <span class="fw-bold text-emerald fs-6">KSh ${Number(opt.price).toFixed(2)}</span>
          ${opt.badge ? `<div class="badge bg-success-subtle text-success border border-success-subtle d-block" style="font-size:0.65rem;">${escapeHtml(opt.badge)}</div>` : ''}
        </div>
      </div>
    `;
  }).join('');

  // Add Custom Pack Option Card (Admin only so frontend price always matches backend pricing rules)
  const isAdmin = window.API && typeof window.API.isAdmin === 'function' ? window.API.isAdmin() : false;
  const isCustom = isAdmin && selectedOption && selectedOption.id === 'custom';
  if (isAdmin) {
    html += `
      <div class="selling-option-card ${isCustom ? 'active' : ''}" onclick="selectSellingOption('custom')">
        <div class="d-flex align-items-center">
          <input type="radio" name="selling_option_choice" id="radio_custom" value="custom" ${isCustom ? 'checked' : ''}>
          <div>
            <label class="mb-0 fw-bold text-dark cursor-pointer" for="radio_custom">
              <i class="bi bi-plus-circle-fill text-primary me-1"></i> Custom Pack / Deal Option
            </label>
            <div class="small text-muted" style="font-size:0.75rem;">
              Set custom quantity pieces &amp; bundle price
            </div>
          </div>
        </div>
        <div class="text-end">
          <span class="badge bg-primary-subtle text-primary border border-primary-subtle">Custom</span>
        </div>
      </div>
    `;
  }

  container.innerHTML = html;

  // Toggle custom panel visibility
  const customPanel = document.getElementById('custom-option-panel');
  if (customPanel) {
    if (isCustom) {
      customPanel.classList.remove('d-none');
    } else {
      customPanel.classList.add('d-none');
    }
  }
}

/* =========================================================================
   SELECT OPTION
   ========================================================================= */
function selectSellingOption(optionId) {
  if (optionId === 'custom') {
    const nameInput = document.getElementById('custom-pack-name');
    const convInput = document.getElementById('custom-pack-conversion');
    const priceInput = document.getElementById('custom-pack-price');

    const convVal = Math.max(1, parseInt(convInput ? convInput.value : '3', 10) || 3);
    const priceVal = Math.max(0.01, parseFloat(priceInput ? priceInput.value : '20') || 20);
    const nameVal = (nameInput && nameInput.value.trim()) || `${convVal}-Pack`;

    selectedOption = {
      id: 'custom',
      unitName: nameVal,
      conversionFactor: convVal,
      price: priceVal,
      isCustom: true,
      badge: 'Custom'
    };
  } else {
    selectedOption = currentSellingOptions.find(o => o.id === optionId) || currentSellingOptions[0];
  }

  renderSellingOptionsContainer();
  updateCalculation();
}
window.selectSellingOption = selectSellingOption;

function handleCustomInputChanged() {
  if (selectedOption && selectedOption.id === 'custom') {
    selectSellingOption('custom');
  }
}

/* =========================================================================
   LIVE MATH CALCULATION & INVENTORY AUDIT
   ========================================================================= */
function updateCalculation() {
  const qtyInput = document.getElementById('sale-qty-input');
  const unitLabel = document.getElementById('qty-input-unit-label');
  const hintText = document.getElementById('deduction-hint-text');
  const feedback = document.getElementById('qty-sale-feedback');
  const submitBtn = document.getElementById('btn-submit-sale');
  const addCartBtn = document.getElementById('btn-add-to-cart');

  if (!selectedProduct || !selectedOption) {
    resetLiveCalculation();
    return;
  }

  const baseUnit = selectedProduct.baseUnit || 'Piece';
  const remainingStock = Number(selectedProduct.remainingQuantity) || 0;
  const basePrice = Number(selectedProduct.unitPrice) || 0;
  const sellingMethod = getProductSellingMethod(selectedProduct);
  const isMultiple = (sellingMethod === 'MULTIPLE_OPTIONS');

  // Account for items of same product already in cart
  const inCartDeduction = saleCart
    .filter(it => String(it.productId) === String(selectedProduct.id))
    .reduce((sum, it) => sum + it.baseUnitsDeducted, 0);
  const effectiveStock = Math.max(0, remainingStock - inCartDeduction);

  // Update input unit label
  if (unitLabel) {
    unitLabel.textContent = isMultiple && selectedOption.conversionFactor > 1 ? 'Packs' : `${baseUnit}s`;
  }

  const qtySold = parseInt(qtyInput ? qtyInput.value : '1', 10) || 0;
  const piecesToDeduct = Math.round(qtySold * selectedOption.conversionFactor);
  const lineTotal = Math.round(qtySold * selectedOption.price * 100) / 100;
  const postStock = effectiveStock - piecesToDeduct;
  const postStockValue = Math.max(0, postStock) * basePrice;

  // Deduction hint
  if (hintText) {
    if (isMultiple) {
      hintText.innerHTML = `Selling ${qtySold} × ${escapeHtml(selectedOption.unitName)} deducts <strong>${piecesToDeduct}</strong> ${baseUnit}${piecesToDeduct !== 1 ? 's' : ''} from stock (${Math.max(0, postStock)} remaining)`;
    } else {
      hintText.innerHTML = `Standard sale deducts <strong>${qtySold}</strong> ${baseUnit}${qtySold !== 1 ? 's' : ''} from stock (${Math.max(0, postStock)} remaining)`;
    }
  }

  // Stock & Qty Validation
  let isValid = true;
  let errorMsg = '';

  if (qtySold <= 0) {
    isValid = false;
    errorMsg = 'Please enter a valid quantity of at least 1.';
  } else if (piecesToDeduct > effectiveStock) {
    isValid = false;
    const maxPacks = Math.floor(effectiveStock / selectedOption.conversionFactor);
    errorMsg = `Stock Exceeded! Only ${effectiveStock} ${baseUnit}s available${inCartDeduction > 0 ? ` (${inCartDeduction} already in cart)` : ''}. Max ${maxPacks} ${selectedOption.unitName}.`;
  }

  if (!isValid) {
    if (feedback) {
      feedback.textContent = errorMsg;
      feedback.classList.remove('d-none');
    }
    if (qtyInput) qtyInput.classList.add('is-invalid');
    if (submitBtn) submitBtn.disabled = true;
    if (addCartBtn) addCartBtn.disabled = true;
  } else {
    if (feedback) {
      feedback.textContent = '';
      feedback.classList.add('d-none');
    }
    if (qtyInput) qtyInput.classList.remove('is-invalid');
    if (submitBtn) submitBtn.disabled = false;
    if (addCartBtn) addCartBtn.disabled = false;
  }

  // Update Right Column Single Item Preview
  const el = id => document.getElementById(id);
  if (el('preview-selling-method')) {
    el('preview-selling-method').textContent = isMultiple ? 'Method B: Multiple Selling Options' : 'Method A: Standard Unit Price';
    el('preview-selling-method').className = isMultiple ? 'text-primary fw-bold' : 'text-emerald fw-bold';
  }
  if (el('preview-sale-item'))    el('preview-sale-item').textContent = selectedProduct.name;
  if (el('preview-sale-option'))  el('preview-sale-option').textContent = isMultiple ? `${selectedOption.unitName} (${selectedOption.conversionFactor} × ${baseUnit})` : `1 ${baseUnit} (Standard)`;
  if (el('preview-sale-price'))   el('preview-sale-price').textContent = `KSh ${Number(selectedOption.price).toFixed(2)}`;
  if (el('preview-sale-qty'))     el('preview-sale-qty').textContent = `${qtySold} ${isMultiple && selectedOption.conversionFactor > 1 ? 'pack' : baseUnit}${qtySold !== 1 ? 's' : ''}`;
  if (el('preview-stock-deduct')) el('preview-stock-deduct').textContent = `${piecesToDeduct} ${baseUnit}${piecesToDeduct !== 1 ? 's' : ''}`;
  if (saleCart.length === 0) {
    if (el('preview-sale-amount'))  el('preview-sale-amount').textContent = `KSh ${lineTotal.toFixed(2)}`;
    if (el('preview-remaining-qty')) el('preview-remaining-qty').textContent = isValid ? `${postStock} ${baseUnit}s` : '—';
    if (el('preview-remaining-val')) el('preview-remaining-val').textContent = isValid ? `${piecesToDeduct} units deducted` : '—';
  }
}

function resetLiveCalculation() {
  const el = id => document.getElementById(id);
  if (el('preview-sale-item'))    el('preview-sale-item').textContent = '—';
  if (el('preview-sale-option'))  el('preview-sale-option').textContent = '—';
  if (el('preview-sale-price'))   el('preview-sale-price').textContent = 'KSh 0.00';
  if (el('preview-sale-qty'))     el('preview-sale-qty').textContent = '0';
  if (el('preview-stock-deduct')) el('preview-stock-deduct').textContent = '0 units';
  if (el('preview-sale-amount'))  el('preview-sale-amount').textContent = 'KSh 0.00';
  if (el('preview-remaining-qty')) el('preview-remaining-qty').textContent = '—';
  if (el('preview-remaining-val')) el('preview-remaining-val').textContent = '—';
}

/* =========================================================================
   STEPPER HELPERS (EXPOSED GLOBALLY)
   ========================================================================= */
window.setQuickQty = function(val) {
  if (!selectedProduct || !selectedOption) return;
  const qtyInput = document.getElementById('sale-qty-input');
  if (!qtyInput) return;

  const remaining = Number(selectedProduct.remainingQuantity) || 0;
  const inCart = saleCart.filter(it => String(it.productId) === String(selectedProduct.id)).reduce((s, it) => s + it.baseUnitsDeducted, 0);
  const effective = Math.max(0, remaining - inCart);
  const factor = Number(selectedOption.conversionFactor) || 1;
  const maxPacks = Math.max(1, Math.floor(effective / factor));

  qtyInput.value = Math.min(val, maxPacks);
  updateCalculation();
};

window.setMaxQty = function() {
  if (!selectedProduct || !selectedOption) return;
  const qtyInput = document.getElementById('sale-qty-input');
  if (!qtyInput) return;

  const remaining = Number(selectedProduct.remainingQuantity) || 0;
  const inCart = saleCart.filter(it => String(it.productId) === String(selectedProduct.id)).reduce((s, it) => s + it.baseUnitsDeducted, 0);
  const effective = Math.max(0, remaining - inCart);
  const factor = Number(selectedOption.conversionFactor) || 1;
  const maxPacks = Math.max(1, Math.floor(effective / factor));

  qtyInput.value = maxPacks;
  updateCalculation();
};

/* =========================================================================
   CHECKOUT CART MANAGEMENT
   ========================================================================= */
let saleCart = [];

window.handleAddToCart = function() {
  if (!selectedProduct || !selectedOption) {
    Swal.fire('Item Required', 'Please select an item first.', 'warning');
    return;
  }

  const qtyInput = document.getElementById('sale-qty-input');
  const qtySold = parseInt(qtyInput ? qtyInput.value : '1', 10) || 1;
  const factor = Number(selectedOption.conversionFactor) || 1.0;
  const piecesToDeduct = Math.round(qtySold * factor);
  const remainingStock = Number(selectedProduct.remainingQuantity) || 0;
  const baseUnit = selectedProduct.baseUnit || 'Piece';

  const alreadyInCartDeduction = saleCart
    .filter(it => String(it.productId) === String(selectedProduct.id))
    .reduce((sum, it) => sum + it.baseUnitsDeducted, 0);

  if (alreadyInCartDeduction + piecesToDeduct > remainingStock) {
    Swal.fire({
      icon: 'error',
      title: 'Stock Exceeded',
      text: `Cannot add to cart. Only ${remainingStock} ${baseUnit}s available (${alreadyInCartDeduction} already in cart).`,
      confirmButtonColor: '#EF4444'
    });
    return;
  }

  const unitPrice = Number(selectedOption.price);
  const lineTotal = Math.round(qtySold * unitPrice * 100) / 100;
  const sellingMethod = getProductSellingMethod(selectedProduct);

  const cartItem = {
    id: 'cart_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
    productId: selectedProduct.id,
    sellingUnitId: selectedOption.sellingUnitId || null,
    productName: selectedProduct.name,
    sellingMethod: sellingMethod,
    unitName: selectedOption.unitName,
    conversionFactor: factor,
    unitPrice: unitPrice,
    quantitySold: qtySold,
    lineTotal: lineTotal,
    baseUnitsDeducted: piecesToDeduct,
    baseUnit: baseUnit,
    isFashion: isProductFashion(selectedProduct)
  };

  saleCart.push(cartItem);
  renderCartView();
  showToast(`Added "${selectedProduct.name}" to sale cart!`, 'success');

  // Reset selection ready for next product
  const sel = document.getElementById('sale-product-select');
  if (sel) sel.value = '';
  const searchInp = document.getElementById('pos-product-search');
  if (searchInp) searchInp.value = '';
  renderProductDropdown('');
  onProductSelected(null);
};

window.removeCartItem = function(index) {
  if (index >= 0 && index < saleCart.length) {
    const removed = saleCart.splice(index, 1)[0];
    showToast(`Removed "${removed.productName}" from cart`, 'info');
    renderCartView();
    if (selectedProduct) updateCalculation();
  }
};

window.clearSaleCart = function() {
  if (saleCart.length === 0) return;
  saleCart = [];
  renderCartView();
  showToast('Cart cleared', 'info');
  if (selectedProduct) updateCalculation();
};

function renderCartView() {
  const container = document.getElementById('cart-items-container');
  const tbody = document.getElementById('cart-table-tbody');
  const countBadge = document.getElementById('cart-items-count');
  const clearBtn = document.getElementById('btn-clear-cart');
  const checkoutActions = document.getElementById('cart-checkout-actions');
  const checkoutBtnTotal = document.getElementById('cart-checkout-btn-total');
  const totalAmountEl = document.getElementById('preview-sale-amount');
  const totalTitleEl = document.getElementById('calc-total-title');
  const singlePreviewBox = document.getElementById('single-item-preview-box');

  const count = saleCart.length;
  if (countBadge) countBadge.textContent = `${count} item${count !== 1 ? 's' : ''}`;
  const submitBtn = document.getElementById('btn-submit-sale');

  if (count === 0) {
    if (container) container.classList.add('d-none');
    if (clearBtn) clearBtn.classList.add('d-none');
    if (checkoutActions) checkoutActions.classList.add('d-none');
    if (singlePreviewBox) singlePreviewBox.classList.remove('d-none');
    if (totalTitleEl) totalTitleEl.textContent = 'Total Amount Payable';
    if (submitBtn) {
      submitBtn.innerHTML = '<i class="bi bi-lightning-charge-fill fs-5"></i><span>Instant Single Sale</span>';
      if (!selectedProduct) submitBtn.disabled = true;
    }
    resetLiveCalculation();
    return;
  }

  // When cart has 1+ items:
  if (container) container.classList.remove('d-none');
  if (clearBtn) clearBtn.classList.remove('d-none');
  if (checkoutActions) checkoutActions.classList.remove('d-none');
  if (totalTitleEl) totalTitleEl.textContent = 'Overall Cart Total';
  if (submitBtn) {
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<i class="bi bi-check2-circle fs-5"></i><span>Complete Cart Checkout</span>';
  }

  let cartTotal = 0;
  let totalDeductions = 0;

  if (tbody) {
    tbody.innerHTML = saleCart.map((it, idx) => {
      cartTotal += it.lineTotal;
      totalDeductions += it.baseUnitsDeducted;
      const isMulti = it.sellingMethod === 'MULTIPLE_OPTIONS';
      const badgeClass = isMulti ? 'bg-primary text-white' : 'bg-success text-white';
      const methodLabel = isMulti ? `${escapeHtml(it.unitName)} (${it.conversionFactor} pcs)` : `${escapeHtml(it.unitName)}`;
      return `
        <tr>
          <td>
            <div class="fw-bold text-white text-truncate" style="max-width: 140px;">${escapeHtml(it.productName)}</div>
            <div class="badge ${badgeClass}" style="font-size: 0.65rem;">${methodLabel}</div>
          </td>
          <td class="text-center fw-bold text-white">${it.quantitySold}</td>
          <td class="text-end text-white-50">KSh ${it.unitPrice.toFixed(2)}</td>
          <td class="text-end fw-bold text-emerald">KSh ${it.lineTotal.toFixed(2)}</td>
          <td class="text-center">
            <button type="button" class="btn btn-sm btn-outline-danger py-0 px-1 border-0" onclick="removeCartItem(${idx})" title="Remove item">
              <i class="bi bi-x-circle text-danger"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');
  }

  if (totalAmountEl) totalAmountEl.textContent = `KSh ${cartTotal.toFixed(2)}`;
  if (checkoutBtnTotal) checkoutBtnTotal.textContent = `KSh ${cartTotal.toFixed(2)}`;
  const valEl = document.getElementById('preview-remaining-val');
  if (valEl) valEl.textContent = `${totalDeductions} units deducted`;
}

/* =========================================================================
   FORM SUBMISSION: INSTANT SALE & CART CHECKOUT
   ========================================================================= */
async function handleSaleSubmit(e) {
  if (e) e.preventDefault();

  // If cart has items, proceed with complete cart checkout!
  if (saleCart.length > 0) {
    return handleCartCheckoutSubmit();
  }

  // Otherwise, handle instant single sale of currently selected product
  if (!selectedProduct || !selectedOption) {
    Swal.fire({
      icon: 'warning',
      title: 'Item Required',
      text: 'Please select an in-stock product or add items to cart.',
      confirmButtonColor: '#10B981'
    });
    return;
  }

  const qtyInput = document.getElementById('sale-qty-input');
  const qtySold = parseInt(qtyInput ? qtyInput.value : '1', 10) || 1;
  const conversionFactor = Number(selectedOption.conversionFactor) || 1;
  const piecesToDeduct = Math.round(qtySold * conversionFactor);
  const remainingStock = Number(selectedProduct.remainingQuantity) || 0;
  const baseUnit = selectedProduct.baseUnit || 'Piece';

  if (piecesToDeduct > remainingStock) {
    Swal.fire({
      icon: 'error',
      title: 'Insufficient Inventory',
      text: `Cannot sell ${piecesToDeduct} ${baseUnit}s. Only ${remainingStock} are available in stock.`,
      confirmButtonColor: '#EF4444'
    });
    return;
  }

  const paymentMethod = document.getElementById('sale-payment-method').value || 'Cash';
  const customerNote = (document.getElementById('sale-note').value || '').trim();
  const unitPrice = Number(selectedOption.price);
  const totalAmount = Math.round(qtySold * unitPrice * 100) / 100;

  // Confirmation dialog
  const confirmResult = await Swal.fire({
    title: '<i class="bi bi-lightning-charge-fill text-warning me-2"></i>Confirm Instant Sale',
    html: `
      <div class="text-start p-2">
        <div class="d-flex justify-content-between mb-1">
          <span class="text-muted small">Product:</span>
          <strong>${escapeHtml(selectedProduct.name)}</strong>
        </div>
        <div class="d-flex justify-content-between mb-1">
          <span class="text-muted small">Selling Option:</span>
          <span class="badge bg-emerald-subtle text-emerald border">${escapeHtml(selectedOption.unitName)}</span>
        </div>
        <div class="d-flex justify-content-between mb-1">
          <span class="text-muted small">Quantity Sold:</span>
          <span>${qtySold} (${piecesToDeduct} ${escapeHtml(baseUnit)}${piecesToDeduct !== 1 ? 's' : ''} deducted)</span>
        </div>
        <div class="d-flex justify-content-between mb-1">
          <span class="text-muted small">Unit / Pack Price:</span>
          <span>KSh ${unitPrice.toFixed(2)}</span>
        </div>
        <div class="d-flex justify-content-between mb-1">
          <span class="text-muted small">Payment Method:</span>
          <span>${escapeHtml(paymentMethod)}</span>
        </div>
        <div class="d-flex justify-content-between fw-bold fs-5 mt-2 pt-2 border-top">
          <span>TOTAL PAYABLE:</span>
          <span class="text-emerald">KSh ${totalAmount.toFixed(2)}</span>
        </div>
      </div>
    `,
    icon: 'question',
    showCancelButton: true,
    confirmButtonText: '<i class="bi bi-printer me-1"></i> Confirm &amp; Print Receipt',
    cancelButtonText: 'Cancel',
    confirmButtonColor: '#10B981',
    cancelButtonColor: '#6B7280'
  });

  if (!confirmResult.isConfirmed) return;

  Swal.fire({
    title: 'Recording Sale...',
    html: '<p class="text-muted small">Updating stock balance and generating receipt...</p>',
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });

  const isFashion = isProductFashion(selectedProduct);
  const salePayload = {
    productId: selectedProduct.id,
    productName: selectedProduct.name,
    baseUnit: baseUnit,
    sellingUnitId: selectedOption.sellingUnitId || null,
    quantitySold: qtySold,
    unitPrice: unitPrice,
    lineTotal: totalAmount,
    unitName: selectedOption.unitName,
    conversionFactor: conversionFactor,
    baseUnitsDeducted: piecesToDeduct,
    paymentMethod: paymentMethod,
    notes: customerNote,
    customerNote: customerNote,
    isFashion: isFashion,
    isFashionProduct: isFashion,
    size: selectedProduct.size || '',
    color: selectedProduct.color || ''
  };

  try {
    const saleResult = await window.API.recordSale(salePayload);
    Swal.close();

    const receiptNo = saleResult.receiptNo || ('REC-' + Date.now().toString().slice(-6));
    printThermalReceipt([salePayload], paymentMethod, customerNote, totalAmount, receiptNo);

    resetSaleForm();
    await loadSaleProducts();

    Swal.fire({
      icon: 'success',
      title: 'Sale Recorded!',
      text: `Receipt #${receiptNo} generated successfully.`,
      confirmButtonColor: '#10B981'
    });
  } catch (err) {
    Swal.close();
    console.error('Failed to record sale:', err);
    Swal.fire({
      icon: 'error',
      title: 'Sale Failed',
      text: err.message || 'Could not record sale. Please try again.',
      confirmButtonColor: '#EF4444'
    });
  }
}

window.handleCartCheckoutSubmit = async function() {
  if (saleCart.length === 0) {
    Swal.fire('Cart Empty', 'Please add items to cart before checking out.', 'info');
    return;
  }

  const paymentMethod = document.getElementById('sale-payment-method')?.value || 'Cash';
  const customerNote = (document.getElementById('sale-note')?.value || '').trim();
  const cartTotal = saleCart.reduce((sum, item) => sum + item.lineTotal, 0);

  const confirmRes = await Swal.fire({
    title: '<i class="bi bi-cart-check-fill text-emerald me-2"></i>Confirm Cart Checkout',
    html: `
      <div class="text-start p-2">
        <div class="mb-2 text-muted small">Checking out <strong>${saleCart.length} item(s)</strong>:</div>
        <div class="bg-light p-2 rounded border small mb-2 font-monospace" style="max-height: 140px; overflow-y:auto;">
          ${saleCart.map(it => `
            <div class="d-flex justify-content-between mb-1 pb-1 border-bottom">
              <span>${escapeHtml(it.productName)} [${escapeHtml(it.unitName)}]<br><small class="text-muted">${it.quantitySold} × KSh ${it.unitPrice.toFixed(2)} (${it.baseUnitsDeducted} ${escapeHtml(it.baseUnit)}s)</small></span>
              <strong class="text-dark">KSh ${it.lineTotal.toFixed(2)}</strong>
            </div>
          `).join('')}
        </div>
        <div class="d-flex justify-content-between mb-1">
          <span class="text-muted small">Payment Method:</span>
          <strong>${escapeHtml(paymentMethod)}</strong>
        </div>
        <div class="d-flex justify-content-between fw-bold fs-5 mt-2 pt-2 border-top">
          <span>TOTAL PAYABLE:</span>
          <span class="text-emerald">KSh ${cartTotal.toFixed(2)}</span>
        </div>
      </div>
    `,
    icon: 'question',
    showCancelButton: true,
    confirmButtonText: '<i class="bi bi-printer me-1"></i> Confirm &amp; Print Receipt',
    cancelButtonText: 'Cancel',
    confirmButtonColor: '#10B981',
    cancelButtonColor: '#6B7280'
  });

  if (!confirmRes.isConfirmed) return;

  Swal.fire({
    title: 'Processing Checkout...',
    html: '<p class="text-muted small">Saving transaction and updating inventory atomically...</p>',
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });

  try {
    const checkoutData = {
      items: saleCart,
      paymentMethod: paymentMethod,
      notes: customerNote
    };

    const res = await window.API.checkoutCart(checkoutData);
    Swal.close();

    const receiptNo = res.receiptNo || ('REC-' + Date.now().toString().slice(-6));
    printThermalReceipt(saleCart, paymentMethod, customerNote, cartTotal, receiptNo);

    // Reset Cart & Form
    saleCart = [];
    renderCartView();
    resetSaleForm();
    await loadSaleProducts();

    Swal.fire({
      icon: 'success',
      title: 'Checkout Complete!',
      text: `Receipt #${receiptNo} for KSh ${cartTotal.toFixed(2)} completed successfully.`,
      confirmButtonColor: '#10B981'
    });
  } catch (err) {
    Swal.close();
    Swal.fire({
      icon: 'error',
      title: 'Checkout Failed',
      text: err.message || 'Could not complete sale.',
      confirmButtonColor: '#EF4444'
    });
  }
};

function resetSaleForm() {
  const form = document.getElementById('record-sale-form');
  if (form) form.reset();
  const searchInput = document.getElementById('pos-product-search');
  if (searchInput) searchInput.value = '';
  onProductSelected(null);
}

/* =========================================================================
   THERMAL RECEIPT PRINTING (58mm / 80mm — MULTI-ITEM & SINGLE ITEM SUPPORT)
   ========================================================================= */
function printThermalReceipt(items, paymentMethod = 'Cash', customerNote = '', totalAmount = 0, customReceiptNo = null) {
  const receiptNo = String(customReceiptNo || 'REC-' + Date.now().toString().slice(-6)).toUpperCase();
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-KE', { timeZone: 'Africa/Nairobi', day: '2-digit', month: 'short', year: 'numeric' });
  const timeStr = now.toLocaleTimeString('en-KE', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit' });
  const cashier = (window.API && window.API.getCurrentUser && window.API.getCurrentUser()?.name) || 'Attendant';
  const itemList = Array.isArray(items) ? items : [items];

  const lineItemsHtml = itemList.map(it => {
    const pName = escapeHtml(it.productName || it.name || 'Item');
    const uName = escapeHtml(it.unitName || '1 Unit');
    const qSold = it.quantitySold || 1;
    const uPrice = Number(it.unitPrice || 0).toFixed(2);
    const lTotal = Number(it.lineTotal || (qSold * uPrice)).toFixed(2);
    const deduct = it.baseUnitsDeducted || qSold;
    const bUnit = escapeHtml(it.baseUnit || 'pc');

    return `
      <div style="margin-bottom: 5px;">
        <div class="item-title">${pName}</div>
        <div class="flex-row small" style="color: #444;">
          <span>${uName} (Deducts ${deduct} ${bUnit}s)</span>
        </div>
        <div class="flex-row small">
          <span>${qSold} × KSh ${uPrice}</span>
          <span class="bold">KSh ${lTotal}</span>
        </div>
      </div>
    `;
  }).join('');

  const receiptHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Receipt #${receiptNo}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Courier New', Courier, monospace;
      font-size: 12px;
      color: #000;
      padding: 12px;
      width: 280px;
      margin: 0 auto;
    }
    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .bold { font-weight: bold; }
    .dashed-line {
      border-top: 1px dashed #000;
      margin: 6px 0;
    }
    .double-line {
      border-top: 2px solid #000;
      margin: 6px 0;
    }
    .flex-row {
      display: flex;
      justify-content: space-between;
      margin-bottom: 3px;
    }
    .item-title {
      font-weight: bold;
      margin-bottom: 2px;
    }
    .small {
      font-size: 10px;
    }
    @media print {
      body { width: 100%; padding: 4px; }
      @page { margin: 0; }
    }
  </style>
</head>
<body>
  <div class="text-center bold" style="font-size: 15px;">MAMAVELMA SMART SHOP</div>
  <div class="text-center small">General Merchandise &amp; Provisions</div>
  <div class="text-center small">Tel: +254 700 000 000</div>
  
  <div class="dashed-line"></div>
  
  <div class="flex-row small"><span>Receipt:</span><span class="bold">#${receiptNo}</span></div>
  <div class="flex-row small"><span>Date:</span><span>${dateStr} ${timeStr}</span></div>
  <div class="flex-row small"><span>Cashier:</span><span>${escapeHtml(cashier)}</span></div>
  <div class="flex-row small"><span>Payment:</span><span>${escapeHtml(paymentMethod)}</span></div>
  
  <div class="dashed-line"></div>
  
  ${lineItemsHtml}
  
  <div class="double-line"></div>
  
  <div class="flex-row bold" style="font-size: 13px;">
    <span>TOTAL:</span>
    <span>KSh ${Number(totalAmount).toFixed(2)}</span>
  </div>
  <div class="flex-row small" style="margin-top: 2px;">
    <span>PAID VIA:</span>
    <span>${escapeHtml(paymentMethod.toUpperCase())}</span>
  </div>
  ${customerNote ? `<div class="small text-muted mt-1">Note: ${escapeHtml(customerNote)}</div>` : ''}
  
  <div class="dashed-line"></div>
  
  <div class="text-center small" style="margin-top: 8px;">
    Asante kwa kununua nasi!<br>
    Karibu tena MamaVelma Smart Shop 🛒
  </div>
</body>
</html>`;

  const printWindow = window.open('', '_blank', 'width=340,height=520,scrollbars=yes');
  if (printWindow) {
    printWindow.document.write(receiptHtml);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 250);
  } else {
    // If popups are blocked in the browser, fallback to modal preview
    Swal.fire({
      title: `Receipt #${receiptNo}`,
      html: `
        <div class="text-start font-monospace p-3 bg-light rounded border" style="font-size: 12px;">
          <div class="text-center fw-bold">MAMAVELMA SMART SHOP</div>
          <div class="text-center small text-muted">${dateStr} ${timeStr} · ${escapeHtml(paymentMethod)}</div>
          <hr class="my-2">
          ${itemList.map(it => `
            <div class="fw-bold">${escapeHtml(it.productName || it.name)}</div>
            <div class="small text-muted">${escapeHtml(it.unitName)} (${it.baseUnitsDeducted || it.quantitySold} deducted)</div>
            <div class="d-flex justify-content-between mt-1 mb-1">
              <span>${it.quantitySold} × KSh ${Number(it.unitPrice).toFixed(2)}</span>
              <span class="fw-bold">KSh ${Number(it.lineTotal || (it.quantitySold * it.unitPrice)).toFixed(2)}</span>
            </div>
          `).join('')}
          <hr class="my-2">
          <div class="d-flex justify-content-between fw-bold fs-6">
            <span>TOTAL PAID:</span>
            <span>KSh ${Number(totalAmount).toFixed(2)}</span>
          </div>
        </div>
      `,
      confirmButtonText: '<i class="bi bi-printer me-1"></i> Print Receipt',
      confirmButtonColor: '#10B981'
    }).then(() => {
      window.print();
    });
  }
}

/* =========================================================================
   URL PARAM PRE-SELECT (e.g. from Dashboard or Stock page)
   ========================================================================= */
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

/* =========================================================================
   EVENT LISTENERS SETUP
   ========================================================================= */
function setupEventListeners() {
  const on = (id, evt, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(evt, fn);
  };

  // Product search filter
  on('pos-product-search', 'input', e => renderProductDropdown(e.target.value));

  // Product select dropdown
  on('sale-product-select', 'change', e => onProductSelected(e.target.value));

  // Quantity input
  on('sale-qty-input', 'input', updateCalculation);

  // Custom pack inputs
  on('custom-pack-name', 'input', handleCustomInputChanged);
  on('custom-pack-conversion', 'input', handleCustomInputChanged);
  on('custom-pack-price', 'input', handleCustomInputChanged);

  // Form submission
  on('record-sale-form', 'submit', handleSaleSubmit);
}

/* =========================================================================
   UTILITIES
   ========================================================================= */
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
