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
   PACK PRICING & SELLING UNITS GENERATION
   ========================================================================= */
function generateSellingOptions(product) {
  const baseUnit = product.baseUnit || 'Piece';
  const basePrice = Number(product.unitPrice) || 0;
  const stock = Number(product.remainingQuantity) || 0;
  const nameDesc = `${product.name} ${product.description || ''}`.toLowerCase();
  const isFashion = isProductFashion(product);

  const options = [];

  // If this is a Clothes & Fashion item:
  // Clothes are distinct apparel items sold by piece/pair with their size and color
  if (isFashion) {
    const variantTag = [product.size && `Size: ${product.size}`, product.color && `Color: ${product.color}`].filter(Boolean).join(' · ');
    options.push({
      id: 'base_unit',
      unitName: `1 ${baseUnit}${variantTag ? ` (${variantTag})` : ''}`,
      conversionFactor: 1,
      price: basePrice,
      isCustom: false,
      badge: 'Individual Piece'
    });
    return options; // Fashion items do not use grocery multi-pack pricing
  }

  // Option 1: Standard Base Unit for Shop Products
  options.push({
    id: 'base_unit',
    unitName: `1 ${baseUnit}`,
    conversionFactor: 1,
    price: basePrice,
    isCustom: false,
    badge: 'Base Price'
  });

  // Pre-configured selling units from product object if defined
  if (Array.isArray(product.sellingUnits) && product.sellingUnits.length > 0) {
    product.sellingUnits.forEach((su, idx) => {
      const factor = Number(su.conversionFactor) || 1;
      const price = Number(su.sellingPrice || su.unitPrice || (basePrice * factor));
      if (factor > 1) {
        options.push({
          id: `product_su_${idx}`,
          unitName: su.unitName || `${factor}-Pack`,
          conversionFactor: factor,
          price: price,
          isCustom: false,
          badge: su.badge || `${factor} × ${baseUnit}s`
        });
      }
    });
  }

  // Intelligent Kenya retail presets:
  // 1. Steel wool special: 1 for 10sh, 3 for 20sh (User's specific example!)
  if (nameDesc.includes('steelwool') || nameDesc.includes('steel wool') || nameDesc.includes('scrubber')) {
    const alreadyHas3 = options.some(o => o.conversionFactor === 3);
    if (!alreadyHas3) {
      options.push({
        id: 'preset_steelwool_3',
        unitName: '3 Pieces (Special Deal)',
        conversionFactor: 3,
        price: 20.00,
        isCustom: false,
        badge: 'Popular: 3 for 20/-'
      });
    }
  }

  // 2. Eggs / Mayai presets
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

  // 3. General retail multiples for items sold by Piece/Item/Bottle/Packet
  if (options.length === 1 && (baseUnit.toLowerCase() === 'piece' || baseUnit.toLowerCase() === 'item' || baseUnit.toLowerCase() === 'packet')) {
    if (stock >= 3) {
      options.push({
        id: 'preset_gen_3',
        unitName: `3-Pack (${baseUnit}s)`,
        conversionFactor: 3,
        price: Math.round(basePrice * 3),
        isCustom: false,
        badge: '3 Units'
      });
    }
    if (stock >= 6) {
      options.push({
        id: 'preset_gen_6',
        unitName: `Half Dozen (6 ${baseUnit}s)`,
        conversionFactor: 6,
        price: Math.round(basePrice * 6),
        isCustom: false,
        badge: '6 Units'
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
  const optionGroup = document.getElementById('sale-option-group');
  const qtyInput = document.getElementById('sale-qty-input');
  const submitBtn = document.getElementById('btn-submit-sale');

  if (!productId) {
    selectedProduct = null;
    selectedOption = null;
    currentSellingOptions = [];

    if (infoBox) infoBox.classList.add('d-none');
    if (optionGroup) optionGroup.classList.add('d-none');
    if (qtyInput) {
      qtyInput.disabled = true;
      qtyInput.value = '1';
    }
    if (submitBtn) submitBtn.disabled = true;

    resetLiveCalculation();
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

  // Show quick info box with clear product vs fashion differentiation
  if (infoBox) {
    infoBox.classList.remove('d-none');
    const isFashion = isProductFashion(selectedProduct);
    const typeBadge = document.getElementById('info-product-type-badge');
    const catBadge = document.getElementById('info-product-category');
    const detailEl = document.getElementById('info-fashion-details');
    const availEl = document.getElementById('info-avail-stock');
    const priceEl = document.getElementById('info-unit-price');

    if (typeBadge) {
      if (isFashion) {
        typeBadge.className = 'badge bg-info-subtle text-info border border-info-subtle px-2 py-1';
        typeBadge.innerHTML = '<i class="bi bi-tag-fill me-1"></i> Clothes &amp; Fashion';
      } else {
        typeBadge.className = 'badge bg-success-subtle text-success border border-success-subtle px-2 py-1';
        typeBadge.innerHTML = '<i class="bi bi-box-seam me-1"></i> Shop Product';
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
      } else {
        detailEl.innerHTML = `
          <div class="d-flex justify-content-between align-items-center">
            <span><i class="bi bi-box text-success me-1"></i>Packaging: <strong>${escapeHtml(selectedProduct.packagingType || 'Retail Unit')}</strong></span>
            <span><i class="bi bi-layers text-success me-1"></i>Base Unit: <strong>${escapeHtml(baseUnit)}</strong></span>
            ${selectedProduct.brand ? `<span>Brand: <strong>${escapeHtml(selectedProduct.brand)}</strong></span>` : ''}
          </div>`;
      }
    }

    if (availEl) availEl.textContent = `${stock} ${baseUnit}${stock !== 1 ? 's' : ''}`;
    if (priceEl) priceEl.textContent = `KSh ${basePrice.toFixed(2)} per ${baseUnit}`;
  }

  // Generate options
  currentSellingOptions = generateSellingOptions(selectedProduct);
  selectedOption = currentSellingOptions[0]; // Default to base unit

  renderSellingOptionsContainer();

  // Show options section
  if (optionGroup) optionGroup.classList.remove('d-none');

  // Enable Qty input
  if (qtyInput) {
    qtyInput.disabled = false;
    qtyInput.value = '1';
    qtyInput.min = '1';
  }

  updateCalculation();
}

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

  // Add Custom Pack Option Card
  const isCustom = selectedOption && selectedOption.id === 'custom';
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

  if (!selectedProduct || !selectedOption) {
    resetLiveCalculation();
    return;
  }

  const baseUnit = selectedProduct.baseUnit || 'Piece';
  const remainingStock = Number(selectedProduct.remainingQuantity) || 0;
  const basePrice = Number(selectedProduct.unitPrice) || 0;

  // Update input unit label
  if (unitLabel) {
    unitLabel.textContent = selectedOption.conversionFactor > 1 ? 'Packs' : `${baseUnit}s`;
  }

  const qtySold = parseInt(qtyInput ? qtyInput.value : '1', 10) || 0;
  const piecesToDeduct = Math.round(qtySold * selectedOption.conversionFactor);
  const lineTotal = Math.round(qtySold * selectedOption.price * 100) / 100;
  const postStock = remainingStock - piecesToDeduct;
  const postStockValue = Math.max(0, postStock) * basePrice;

  // Deduction hint
  if (hintText) {
    hintText.innerHTML = `Deducts <strong>${piecesToDeduct}</strong> ${baseUnit}${piecesToDeduct !== 1 ? 's' : ''} from inventory (${Math.max(0, postStock)} remaining)`;
  }

  // Stock & Qty Validation
  let isValid = true;
  let errorMsg = '';

  if (qtySold <= 0) {
    isValid = false;
    errorMsg = 'Please enter a valid quantity of at least 1.';
  } else if (piecesToDeduct > remainingStock) {
    isValid = false;
    const maxPacks = Math.floor(remainingStock / selectedOption.conversionFactor);
    errorMsg = `Stock Exceeded! Only ${remainingStock} ${baseUnit}s available. You can sell at most ${maxPacks} ${selectedOption.unitName}${maxPacks !== 1 ? 's' : ''}.`;
  }

  if (!isValid) {
    if (feedback) {
      feedback.textContent = errorMsg;
      feedback.classList.remove('d-none');
    }
    if (qtyInput) qtyInput.classList.add('is-invalid');
    if (submitBtn) submitBtn.disabled = true;
  } else {
    if (feedback) {
      feedback.textContent = '';
      feedback.classList.add('d-none');
    }
    if (qtyInput) qtyInput.classList.remove('is-invalid');
    if (submitBtn) submitBtn.disabled = false;
  }

  // Update Right Column: Live Sale Calculation Card
  const el = id => document.getElementById(id);
  if (el('preview-sale-item'))    el('preview-sale-item').textContent = selectedProduct.name;
  if (el('preview-sale-option'))  el('preview-sale-option').textContent = `${selectedOption.unitName} (${selectedOption.conversionFactor} × ${baseUnit})`;
  if (el('preview-sale-price'))   el('preview-sale-price').textContent = `KSh ${Number(selectedOption.price).toFixed(2)}`;
  if (el('preview-sale-qty'))     el('preview-sale-qty').textContent = `${qtySold} ${selectedOption.conversionFactor > 1 ? 'pack' : baseUnit}${qtySold !== 1 ? 's' : ''}`;
  if (el('preview-stock-deduct')) el('preview-stock-deduct').textContent = `${piecesToDeduct} ${baseUnit}${piecesToDeduct !== 1 ? 's' : ''}`;
  if (el('preview-sale-amount'))  el('preview-sale-amount').textContent = `KSh ${lineTotal.toFixed(2)}`;
  if (el('preview-remaining-qty')) el('preview-remaining-qty').textContent = isValid ? `${postStock} ${baseUnit}s` : '—';
  if (el('preview-remaining-val')) el('preview-remaining-val').textContent = isValid ? `KSh ${postStockValue.toFixed(2)}` : '—';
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
  const factor = Number(selectedOption.conversionFactor) || 1;
  const maxPacks = Math.max(1, Math.floor(remaining / factor));

  qtyInput.value = Math.min(val, maxPacks);
  updateCalculation();
};

window.setMaxQty = function() {
  if (!selectedProduct || !selectedOption) return;
  const qtyInput = document.getElementById('sale-qty-input');
  if (!qtyInput) return;

  const remaining = Number(selectedProduct.remainingQuantity) || 0;
  const factor = Number(selectedOption.conversionFactor) || 1;
  const maxPacks = Math.max(1, Math.floor(remaining / factor));

  qtyInput.value = maxPacks;
  updateCalculation();
};

/* =========================================================================
   FORM SUBMISSION (RECORD SALE)
   ========================================================================= */
async function handleSaleSubmit(e) {
  if (e) e.preventDefault();

  if (!selectedProduct || !selectedOption) {
    Swal.fire({
      icon: 'warning',
      title: 'Item Required',
      text: 'Please select an in-stock product to record sale.',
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
    title: '<i class="bi bi-cart-check text-emerald me-2"></i>Confirm Transaction',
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
    confirmButtonText: '<i class="bi bi-check2-circle me-1"></i> Confirm &amp; Save',
    cancelButtonText: 'Cancel',
    confirmButtonColor: '#10B981',
    cancelButtonColor: '#6B7280'
  });

  if (!confirmResult.isConfirmed) return;

  // Show loading modal
  Swal.fire({
    title: 'Recording Sale...',
    html: '<p class="text-muted small">Updating stock balance and generating receipt...</p>',
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });

  const isFashion = isProductFashion(selectedProduct);
  const salePayload = {
    productId: selectedProduct.id,
    quantitySold: qtySold,
    unitPrice: unitPrice,
    unitName: selectedOption.unitName,
    conversionFactor: conversionFactor,
    baseUnitsDeducted: piecesToDeduct,
    paymentMethod: paymentMethod,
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
    const postRemaining = Math.max(0, remainingStock - piecesToDeduct);

    // Show Success Modal with thermal receipt print button
    await Swal.fire({
      title: '<i class="bi bi-check-circle-fill text-success me-2"></i>Sale Recorded!',
      html: `
        <div class="text-start p-2">
          <div class="d-flex justify-content-between mb-1">
            <span class="text-muted small">Receipt #:</span>
            <strong class="font-monospace text-navy">${escapeHtml(receiptNo)}</strong>
          </div>
          <div class="d-flex justify-content-between mb-1">
            <span class="text-muted small">Item:</span>
            <span>${escapeHtml(selectedProduct.name)}</span>
          </div>
          <div class="d-flex justify-content-between mb-1">
            <span class="text-muted small">Option:</span>
            <span>${escapeHtml(selectedOption.unitName)}</span>
          </div>
          <div class="d-flex justify-content-between mb-1">
            <span class="text-muted small">Deducted Stock:</span>
            <span class="text-warning-emphasis fw-bold">−${piecesToDeduct} ${escapeHtml(baseUnit)}s</span>
          </div>
          <div class="d-flex justify-content-between mb-1">
            <span class="text-muted small">Remaining Stock:</span>
            <span class="fw-bold">${postRemaining} ${escapeHtml(baseUnit)}s</span>
          </div>
          <div class="d-flex justify-content-between fw-bold fs-5 mt-2 pt-2 border-top">
            <span>TOTAL COLLECTED:</span>
            <span class="text-emerald">KSh ${totalAmount.toFixed(2)}</span>
          </div>
        </div>
      `,
      icon: 'success',
      showCancelButton: true,
      confirmButtonText: '<i class="bi bi-printer me-1"></i> Print Thermal Receipt',
      cancelButtonText: '<i class="bi bi-plus-circle me-1"></i> Record Next Sale',
      confirmButtonColor: '#10B981',
      cancelButtonColor: '#14213D'
    }).then(res => {
      if (res.isConfirmed) {
        printThermalReceipt(saleResult, salePayload, selectedProduct);
      }
    });

    // Reset Form & Reload Stock
    resetSaleForm();
    await loadSaleProducts();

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

function resetSaleForm() {
  const form = document.getElementById('record-sale-form');
  if (form) form.reset();
  const searchInput = document.getElementById('pos-product-search');
  if (searchInput) searchInput.value = '';
  onProductSelected(null);
}

/* =========================================================================
   THERMAL RECEIPT PRINTING (58mm / 80mm)
   ========================================================================= */
function printThermalReceipt(saleResult, saleData, product) {
  const receiptNo = String(saleResult.receiptNo || 'REC-' + Date.now().toString().slice(-6)).toUpperCase();
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-KE', { day: '2-digit', month: 'short', year: 'numeric' });
  const timeStr = now.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' });
  const cashier = (window.API && window.API.getCurrentUser && window.API.getCurrentUser()?.name) || 'Attendant';
  const paymentMethod = saleData.paymentMethod || 'Cash';
  const totalAmount = Number(saleResult.saleAmount || (saleData.quantitySold * saleData.unitPrice)).toFixed(2);
  const baseUnit = product.baseUnit || 'Piece';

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
  
  <div class="item-title">${escapeHtml(product.name)}</div>
  <div class="flex-row small">
    <span>Option:</span>
    <span>${escapeHtml(saleData.unitName)}</span>
  </div>
  <div class="flex-row small">
    <span>Deduction:</span>
    <span>${saleData.baseUnitsDeducted} ${escapeHtml(baseUnit)}${saleData.baseUnitsDeducted !== 1 ? 's' : ''}</span>
  </div>
  <div class="flex-row" style="margin-top: 4px;">
    <span>${saleData.quantitySold} × KSh ${Number(saleData.unitPrice).toFixed(2)}</span>
    <span class="bold">KSh ${totalAmount}</span>
  </div>
  
  <div class="double-line"></div>
  
  <div class="flex-row bold" style="font-size: 13px;">
    <span>TOTAL:</span>
    <span>KSh ${totalAmount}</span>
  </div>
  <div class="flex-row small" style="margin-top: 2px;">
    <span>PAID VIA:</span>
    <span>${escapeHtml(paymentMethod.toUpperCase())}</span>
  </div>
  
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
          <div class="fw-bold">${escapeHtml(product.name)}</div>
          <div class="small text-muted">${escapeHtml(saleData.unitName)} (${saleData.baseUnitsDeducted} ${escapeHtml(baseUnit)}s deducted)</div>
          <div class="d-flex justify-content-between mt-1">
            <span>${saleData.quantitySold} × KSh ${Number(saleData.unitPrice).toFixed(2)}</span>
            <span class="fw-bold">KSh ${totalAmount}</span>
          </div>
          <hr class="my-2">
          <div class="d-flex justify-content-between fw-bold fs-6">
            <span>TOTAL PAID:</span>
            <span>KSh ${totalAmount}</span>
          </div>
        </div>
      `,
      confirmButtonText: '<i class="bi bi-printer me-1"></i> Print Page',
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
