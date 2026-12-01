/**
 * ADVANCED STOCK MANAGEMENT CONTROLLER (stock.js)
 * Manages search, category filtering, per-product threshold detection,
 * Replenishment (restocking with notes), Controlled Stock Adjustments (Admin only),
 * pagination, sorting, and deletion.
 */

let allProducts = [];
let currentPage = 1;
const rowsPerPage = 10;
let globalLowThreshold = 5;

document.addEventListener('DOMContentLoaded', async () => {
  await loadStockData();
  setupFilterListeners();
  window.addEventListener('shop:role-changed', () => {
    renderStockView();
  });
  window.addEventListener('shop:stock-updated', async () => {
    await loadStockData();
  });
  window.addEventListener('shop:backend-online', async () => {
    await loadStockData();
  });
});

async function loadStockData() {
  if (!window.API) return;

  try {
    const settings = await window.API.getSettings();
    globalLowThreshold = Number(settings.lowStockThreshold) || 5;

    allProducts = await window.API.getProducts();
    populateCategoryDropdown(allProducts);
    renderStockView();
  } catch (err) {
    console.error('Failed to load stock data:', err);
  }
}

function populateCategoryDropdown(products) {
  const catSelect = document.getElementById('stock-category-filter');
  if (!catSelect) return;

  const cats = Array.from(new Set(products.map((p) => p.category || 'General')));
  catSelect.innerHTML = '<option value="ALL">All Categories</option>' + 
    cats.map((c) => `<option value="${c}">${c}</option>`).join('');
}

function setupFilterListeners() {
  document.getElementById('stock-search-input')?.addEventListener('input', () => {
    currentPage = 1;
    renderStockView();
  });
  document.getElementById('stock-category-filter')?.addEventListener('change', () => {
    currentPage = 1;
    renderStockView();
  });
  document.getElementById('stock-status-filter')?.addEventListener('change', () => {
    currentPage = 1;
    renderStockView();
  });
  document.getElementById('stock-sort-filter')?.addEventListener('change', () => {
    renderStockView();
  });
}

// Bilingual (Swahili <-> English) Search Synonym Engine
const BILINGUAL_SYNONYMS = {
  unga: ['flour', 'maize', 'wheat', 'ugali', 'meal', 'sembe'],
  flour: ['unga', 'ngano', 'mahindi'],
  mafuta: ['oil', 'cooking oil', 'fat', 'edible', 'alizeti', 'sunflower', 'siagi'],
  oil: ['mafuta', 'alizeti', 'kupikia'],
  sabuni: ['soap', 'detergent', 'bar soap', 'kuoga', 'omo', 'ariel', 'sunlight'],
  soap: ['sabuni', 'geisha', 'dettol', 'menengai'],
  maziwa: ['milk', 'dairy', 'lala', 'mala', 'uht', 'fresh'],
  milk: ['maziwa', 'lala', 'mtindi'],
  sukari: ['sugar', 'sweetener', 'mumias'],
  sugar: ['sukari'],
  mchele: ['rice', 'wali', 'biryani', 'pishori', 'basmati'],
  rice: ['mchele', 'wali', 'pishori'],
  chai: ['tea', 'ketepa', 'fahari'],
  tea: ['chai', 'ketepa'],
  mkate: ['bread', 'loaf', 'supaloaf', 'broadways'],
  bread: ['mkate', 'supaloaf'],
  mayai: ['egg', 'eggs', 'yai'],
  eggs: ['mayai', 'yai'],
  egg: ['mayai', 'yai'],
  chumvi: ['salt', 'kensalt'],
  salt: ['chumvi'],
  dawa: ['medicine', 'drugs', 'panadol', 'paracetamol', 'painkiller'],
  medicine: ['dawa'],
  kuku: ['chicken', 'poultry'],
  chicken: ['kuku'],
  nyama: ['meat', 'beef', 'mbuzi', 'goat'],
  meat: ['nyama', 'ngombe'],
  samaki: ['fish', 'omena', 'dagaa', 'tilapia'],
  fish: ['samaki', 'omena'],
  maharage: ['beans', 'kidney beans'],
  beans: ['maharage', 'maharagwe'],
  dengu: ['green grams', 'grams', 'mung'],
  sukuma: ['kale', 'greens', 'spinach', 'mboga'],
  mboga: ['vegetables', 'greens', 'sukuma', 'spinach'],
  vitunguu: ['onion', 'onions', 'garlic', 'saumu'],
  onions: ['vitunguu'],
  nyanya: ['tomato', 'tomatoes'],
  tomatoes: ['nyanya'],
  pampers: ['diapers', 'nappies', 'baby'],
  diapers: ['pampers', 'pampas'],
  soda: ['soft drink', 'coca cola', 'fanta', 'sprite'],
  biskuti: ['biscuits', 'cookies'],
  biscuits: ['biskuti']
};

function getFilteredProducts() {
  const searchTerm = (document.getElementById('stock-search-input')?.value || '').toLowerCase().trim();
  const selectedCat = document.getElementById('stock-category-filter')?.value || 'ALL';
  const selectedStatus = document.getElementById('stock-status-filter')?.value || 'ALL';
  const sortMode = document.getElementById('stock-sort-filter')?.value || 'name_asc';

  return allProducts.filter((product) => {
    // Exclude dedicated fashion items from General Products Stock (they have their own Fashion Stock page)
    if (product.isFashion === true || product.isFashionProduct === true) {
      return false;
    }

    const effectiveThreshold = product.minStockThreshold !== undefined ? Number(product.minStockThreshold) : globalLowThreshold;
    const qty = Number(product.remainingQuantity) || 0;

    // Bilingual Search (matches name, category, subcategory, brand, description in Swahili & English)
    if (searchTerm) {
      const fullText = [
        product.name || '',
        product.category || '',
        product.subcategory || '',
        product.brand || '',
        product.description || '',
        product.packagingType || ''
      ].join(' ').toLowerCase();

      let isMatch = fullText.includes(searchTerm);
      if (!isMatch) {
        const synonyms = BILINGUAL_SYNONYMS[searchTerm] || [];
        for (const syn of synonyms) {
          if (fullText.includes(syn)) {
            isMatch = true;
            break;
          }
        }
      }
      if (!isMatch) return false;
    }

    // Category
    if (selectedCat !== 'ALL' && product.category !== selectedCat) {
      return false;
    }

    // Status based on per-product threshold
    if (selectedStatus === 'IN_STOCK' && qty <= effectiveThreshold) return false;
    if (selectedStatus === 'LOW_STOCK' && (qty <= 0 || qty > effectiveThreshold)) return false;
    if (selectedStatus === 'SOLD_OUT' && qty > 0) return false;

    return true;
  }).sort((a, b) => {
    if (sortMode === 'name_asc') return a.name.localeCompare(b.name);
    if (sortMode === 'qty_desc') return b.remainingQuantity - a.remainingQuantity;
    if (sortMode === 'qty_asc') return a.remainingQuantity - b.remainingQuantity;
    if (sortMode === 'price_desc') return b.unitPrice - a.unitPrice;
    if (sortMode === 'val_desc') {
      const valA = a.unitPrice * a.remainingQuantity;
      const valB = b.unitPrice * b.remainingQuantity;
      return valB - valA;
    }
    return 0;
  });
}

function renderStockView() {
  const filtered = getFilteredProducts();
  const tbody = document.getElementById('stock-table-tbody');
  const isAdmin = window.API ? window.API.isAdmin() : true;

  // Update Summary numbers
  const totalVal = filtered.reduce((sum, p) => sum + (Number(p.unitPrice) * Number(p.remainingQuantity)), 0);
  const totalUnits = filtered.reduce((sum, p) => sum + (Number(p.remainingQuantity) || 0), 0);

  document.getElementById('summary-total-valuation').textContent = formatCurrency(totalVal, true);
  document.getElementById('summary-total-units').textContent = `${formatNumber(totalUnits)} units`;
  document.getElementById('summary-item-count').textContent = `${filtered.length} items`;

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="text-center py-5">
          <div class="py-3">
            <i class="bi bi-box-seam fs-1 text-muted d-block mb-2"></i>
            <h5 class="fw-bold text-navy">No matching stock items found</h5>
            <p class="text-muted small">Try adjusting your filters, or click below to register new stock.</p>
            ${isAdmin ? `
              <a href="add-item.html" class="btn btn-sm btn-success mt-2" style="background-color: var(--emerald-green); border-color: var(--emerald-green);">
                <i class="bi bi-plus-lg"></i> Add New Product
              </a>
            ` : ''}
          </div>
        </td>
      </tr>`;
    renderPagination(0);
    return;
  }

  // Pagination slice
  const startIndex = (currentPage - 1) * rowsPerPage;
  const endIndex = Math.min(startIndex + rowsPerPage, filtered.length);
  const pageItems = filtered.slice(startIndex, endIndex);

  tbody.innerHTML = pageItems.map((product, idx) => {
    const totalRemainingAmount = Number(product.unitPrice) * Number(product.remainingQuantity);
    const qty = Number(product.remainingQuantity);
    const threshold = product.minStockThreshold !== undefined ? Number(product.minStockThreshold) : globalLowThreshold;

    // Stock Status Badge
    let statusBadge = '';
    if (qty <= 0) {
      statusBadge = '<span class="badge-sold-out"><i class="bi bi-x-circle-fill"></i> SOLD OUT</span>';
    } else if (qty <= threshold) {
      statusBadge = `<span class="badge-low-stock" title="Min threshold: ${threshold}"><i class="bi bi-exclamation-triangle-fill"></i> LOW STOCK (${qty})</span>`;
    } else {
      statusBadge = `<span class="badge-in-stock"><i class="bi bi-check-circle-fill"></i> IN STOCK (${qty})</span>`;
    }

    const escName = typeof escapeHtml === 'function' ? escapeHtml(product.name) : product.name;
    const escCategory = typeof escapeHtml === 'function' ? escapeHtml(product.category || 'General') : (product.category || 'General');
    const escSubcategory = product.subcategory && typeof escapeHtml === 'function' ? escapeHtml(product.subcategory) : product.subcategory;
    const escBrand = product.brand && typeof escapeHtml === 'function' ? escapeHtml(product.brand) : product.brand;
    const escExpiry = product.expiryDate && typeof escapeHtml === 'function' ? escapeHtml(product.expiryDate) : product.expiryDate;
    const escImageUrl = product.imageUrl && typeof escapeAttr === 'function' ? escapeAttr(product.imageUrl) : product.imageUrl;

    return `
      <tr>
        <td class="text-muted small">${startIndex + idx + 1}</td>
        <td>
          <div class="d-flex align-items-center gap-2">
            ${escImageUrl ? `
              <img src="${escImageUrl}" alt="${escName}" onclick="previewProductPhoto(${product.id})" title="Click to preview photo" class="rounded-3 border shadow-sm" style="width: 46px; height: 46px; object-fit: contain; background: #fff; flex-shrink: 0; cursor: pointer; transition: transform 0.2s;" onmouseover="this.style.transform='scale(1.08)'" onmouseout="this.style.transform='scale(1)'" onerror="this.style.display='none'">
            ` : `
              <div class="rounded-3 border d-flex align-items-center justify-content-center text-muted bg-light" style="width: 46px; height: 46px; flex-shrink: 0;"><i class="bi bi-box-seam"></i></div>
            `}
            <div>
              <div class="fw-bold text-navy">${escName}</div>
              <div class="d-flex align-items-center gap-1 mt-0.5 flex-wrap">
                <span class="badge bg-light text-secondary border" style="font-size: 10px;">${escCategory}${escSubcategory ? ` › ${escSubcategory}` : ''}</span>
                ${escBrand ? `<span class="badge bg-light text-primary border" style="font-size: 10px;">${escBrand}</span>` : ''}
                ${escExpiry ? `<span class="badge bg-light text-danger border" style="font-size: 10px;"><i class="bi bi-calendar-event"></i> Exp: ${escExpiry}</span>` : ''}
              </div>
            </div>
          </div>
        </td>
        <td class="align-number text-secondary fw-semibold">
          ${formatCurrency(product.unitPrice, true)}
          ${Array.isArray(product.sellingUnits) && product.sellingUnits.length > 1 ? `
            <div class="small text-primary mt-0.5" style="font-size: 10px;" title="${product.sellingUnits.map(u => `${u.unitName}: KSh ${u.sellingPrice}`).join(' | ')}">
              <i class="bi bi-boxes me-1"></i>${product.sellingUnits.length} pack tiers
            </div>
          ` : (product.baseUnit ? `<div class="small text-muted" style="font-size: 10px;">per ${typeof escapeHtml === 'function' ? escapeHtml(product.baseUnit) : product.baseUnit}</div>` : '')}
        </td>
        <td class="text-center">
          <span class="stock-qty-badge">${qty}</span>
          <div class="text-muted" style="font-size: 10px;">${typeof escapeHtml === 'function' ? escapeHtml(product.baseUnit || 'units') : (product.baseUnit || 'units')} • Min: ${threshold}</div>
        </td>
        <td class="align-number fw-bold text-navy">
          ${formatCurrency(totalRemainingAmount, true)}
        </td>
        <td class="text-center">
          ${statusBadge}
        </td>
        <td class="text-center">
          <div class="action-btn-group">
            ${qty > 0 ? `
              <a href="record-sale.html?productId=${encodeURIComponent(product.id)}" class="btn-table-action btn-sell" title="Record Sale">
                <i class="bi bi-cart-check"></i> Sell
              </a>
            ` : ''}

            <!-- Stock Replenishment Action Button (+Units) -->
            <button class="btn-table-action bg-success-subtle text-success border-success-subtle" onclick="openReplenishModal('${product.id}')" title="Replenish Stock (+Units)">
              <i class="bi bi-plus-square"></i>
            </button>

            <!-- Admin Only: Edit Product Details & Stock Adjustments & Deletion -->
            ${isAdmin ? `
              <button class="btn-table-action bg-primary-subtle text-primary border-primary-subtle" onclick="openEditModal('${product.id}')" title="Edit Product Details">
                <i class="bi bi-pencil-square"></i>
              </button>

              <button class="btn-table-action bg-warning-subtle text-warning-emphasis border-warning-subtle" onclick="openAdjustModal('${product.id}')" title="Adjust Stock (Recount/Discrepancy)">
                <i class="bi bi-sliders"></i>
              </button>

              <button class="btn-table-action btn-delete" onclick="confirmDelete('${product.id}')" title="Delete Product">
                <i class="bi bi-trash"></i>
              </button>
            ` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');

  renderPagination(filtered.length);
}

function renderPagination(totalItems) {
  const info = document.getElementById('pagination-info');
  const controls = document.getElementById('pagination-controls');

  if (totalItems === 0) {
    info.textContent = 'Showing 0 to 0 of 0 entries';
    controls.innerHTML = '';
    return;
  }

  const totalPages = Math.ceil(totalItems / rowsPerPage);
  const start = (currentPage - 1) * rowsPerPage + 1;
  const end = Math.min(currentPage * rowsPerPage, totalItems);

  info.textContent = `Showing ${start} to ${end} of ${totalItems} entries`;

  let buttons = `
    <button class="page-btn" ${currentPage === 1 ? 'disabled' : ''} onclick="goToPage(${currentPage - 1})">
      <i class="bi bi-chevron-left"></i>
    </button>
  `;

  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || (p >= currentPage - 1 && p <= currentPage + 1)) {
      buttons += `
        <button class="page-btn ${p === currentPage ? 'active' : ''}" onclick="goToPage(${p})">
          ${p}
        </button>
      `;
    } else if (p === currentPage - 2 || p === currentPage + 2) {
      buttons += `<span class="px-1 text-muted">...</span>`;
    }
  }

  buttons += `
    <button class="page-btn" ${currentPage === totalPages ? 'disabled' : ''} onclick="goToPage(${currentPage + 1})">
      <i class="bi bi-chevron-right"></i>
    </button>
  `;

  controls.innerHTML = buttons;
}

function goToPage(p) {
  currentPage = p;
  renderStockView();
}

let currentEditSellingUnits = [];

/**
 * 1.5. EDIT REGISTERED PRODUCT MODAL (Admin Only)
 */
function openEditModal(productId) {
  if (!window.API.isAdmin()) {
    Swal.fire('Unauthorized', 'Only an Administrator can edit registered products.', 'error');
    return;
  }

  const product = allProducts.find((p) => String(p.id) === String(productId));
  if (!product) {
    Swal.fire('Error', 'Product not found in registry.', 'error');
    return;
  }

  document.getElementById('edit-product-id').value = product.id;
  document.getElementById('edit-product-name').value = product.name || '';
  document.getElementById('edit-product-category').value = product.category || '';
  document.getElementById('edit-product-brand').value = product.brand || '';
  document.getElementById('edit-product-price').value = product.unitPrice || '';
  document.getElementById('edit-product-threshold').value = product.minStockThreshold !== undefined ? product.minStockThreshold : 5;
  document.getElementById('edit-product-description').value = product.description || '';

  const baseUnitSelect = document.getElementById('edit-product-base-unit');
  if (baseUnitSelect) {
    baseUnitSelect.value = product.baseUnit || 'Piece';
  }

  // Load custom selling units (e.g. 3 for 20)
  currentEditSellingUnits = [];
  if (Array.isArray(product.sellingUnits) && product.sellingUnits.length > 0) {
    product.sellingUnits.forEach(u => {
      if (!u.isBaseUnit && Number(u.conversionFactor) !== 1.0) {
        currentEditSellingUnits.push({
          unitName: u.unitName,
          conversionFactor: Number(u.conversionFactor) || 1,
          sellingPrice: Number(u.sellingPrice) || product.unitPrice
        });
      }
    });
  }

  renderEditSellingUnitsTable();

  // Attach button listeners if not already done
  const addBtn = document.getElementById('btn-edit-add-selling-unit');
  if (addBtn) {
    addBtn.onclick = () => {
      const bu = document.getElementById('edit-product-base-unit')?.value || 'Piece';
      const bp = parseFloat(document.getElementById('edit-product-price')?.value) || 0;
      currentEditSellingUnits.push({
        unitName: `Pack of 3 (${bu}s)`,
        conversionFactor: 3,
        sellingPrice: (bp * 3 * 0.9).toFixed(0)
      });
      renderEditSellingUnitsTable();
    };
  }

  const quick3Btn = document.getElementById('btn-edit-add-3pack');
  if (quick3Btn) {
    quick3Btn.onclick = () => {
      const bu = document.getElementById('edit-product-base-unit')?.value || 'Piece';
      const bp = parseFloat(document.getElementById('edit-product-price')?.value) || 10;
      // Steelwools default: 1 for 10, 3 for 20
      const default3Price = bp === 10 ? 20 : (bp * 3 * 0.85).toFixed(0);
      currentEditSellingUnits.push({
        unitName: `3 ${bu}s`,
        conversionFactor: 3,
        sellingPrice: default3Price
      });
      renderEditSellingUnitsTable();
    };
  }

  const baseUnitElem = document.getElementById('edit-product-base-unit');
  if (baseUnitElem) {
    baseUnitElem.onchange = () => renderEditSellingUnitsTable();
  }

  const priceElem = document.getElementById('edit-product-price');
  if (priceElem) {
    priceElem.oninput = () => renderEditSellingUnitsTable();
  }

  const modalEl = document.getElementById('modalEditProduct');
  if (modalEl && window.bootstrap) {
    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    modal.show();
  }
}

function renderEditSellingUnitsTable() {
  const tbody = document.getElementById('edit-selling-units-tbody');
  if (!tbody) return;

  const baseUnit = document.getElementById('edit-product-base-unit')?.value || 'Piece';
  const basePrice = parseFloat(document.getElementById('edit-product-price')?.value) || 0;

  let html = `
    <tr class="table-light">
      <td>
        <span class="badge bg-primary text-white me-1">Base Option</span>
        <strong class="text-navy">1 ${escapeHtml(baseUnit)} (Single)</strong>
      </td>
      <td>
        <span class="badge bg-secondary font-monospace">1.0 ${escapeHtml(baseUnit)}</span>
      </td>
      <td>
        <strong class="text-emerald">KSh ${basePrice.toFixed(2)}</strong>
      </td>
      <td class="text-center text-muted small">—</td>
    </tr>
  `;

  currentEditSellingUnits.forEach((unit, idx) => {
    html += `
      <tr>
        <td>
          <input type="text" class="form-control form-control-sm edit-unit-name" data-idx="${idx}" value="${escapeHtml(unit.unitName)}" placeholder="e.g. 3 Pieces, Pack of 3, Dozen">
        </td>
        <td>
          <div class="input-group input-group-sm">
            <input type="number" step="any" min="0.01" class="form-control form-control-sm edit-unit-factor" data-idx="${idx}" value="${unit.conversionFactor}" placeholder="e.g. 3">
            <span class="input-group-text bg-light small">${escapeHtml(baseUnit)}s</span>
          </div>
        </td>
        <td>
          <div class="input-group input-group-sm">
            <span class="input-group-text bg-light small">KSh</span>
            <input type="number" step="any" min="0" class="form-control form-control-sm edit-unit-price fw-bold" data-idx="${idx}" value="${unit.sellingPrice}" placeholder="e.g. 20">
          </div>
        </td>
        <td class="text-center">
          <button type="button" class="btn btn-sm btn-outline-danger py-0 px-1 btn-del-edit-unit" data-idx="${idx}" title="Delete option">
            <i class="bi bi-trash"></i>
          </button>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;

  tbody.querySelectorAll('.edit-unit-name').forEach(inp => {
    inp.addEventListener('input', (e) => {
      const idx = parseInt(e.target.dataset.idx, 10);
      if (currentEditSellingUnits[idx]) currentEditSellingUnits[idx].unitName = e.target.value;
    });
  });
  tbody.querySelectorAll('.edit-unit-factor').forEach(inp => {
    inp.addEventListener('input', (e) => {
      const idx = parseInt(e.target.dataset.idx, 10);
      if (currentEditSellingUnits[idx]) currentEditSellingUnits[idx].conversionFactor = parseFloat(e.target.value) || 1;
    });
  });
  tbody.querySelectorAll('.edit-unit-price').forEach(inp => {
    inp.addEventListener('input', (e) => {
      const idx = parseInt(e.target.dataset.idx, 10);
      if (currentEditSellingUnits[idx]) currentEditSellingUnits[idx].sellingPrice = parseFloat(e.target.value) || 0;
    });
  });
  tbody.querySelectorAll('.btn-del-edit-unit').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt(e.currentTarget.dataset.idx, 10);
      currentEditSellingUnits.splice(idx, 1);
      renderEditSellingUnitsTable();
    });
  });
}

function getEditSellingUnitsPayload(baseUnit, basePrice) {
  const result = [
    {
      unitName: `1 ${baseUnit}`,
      conversionFactor: 1.0,
      sellingPrice: basePrice,
      isBaseUnit: true
    }
  ];

  currentEditSellingUnits.forEach(u => {
    if (u.unitName && u.unitName.trim()) {
      result.push({
        unitName: u.unitName.trim(),
        conversionFactor: Number(u.conversionFactor) || 1.0,
        sellingPrice: Number(u.sellingPrice) || basePrice,
        isBaseUnit: false
      });
    }
  });

  return result;
}

async function handleEditProductSubmit(e) {
  e.preventDefault();
  if (!window.API.isAdmin()) {
    Swal.fire('Unauthorized', 'Only an Administrator can update product details.', 'error');
    return;
  }

  const id = document.getElementById('edit-product-id').value;
  const name = document.getElementById('edit-product-name').value.trim();
  const category = document.getElementById('edit-product-category').value.trim();
  const brand = document.getElementById('edit-product-brand').value.trim();
  const unitPrice = parseFloat(document.getElementById('edit-product-price').value);
  const baseUnit = document.getElementById('edit-product-base-unit')?.value || 'Piece';
  const minStockThreshold = parseInt(document.getElementById('edit-product-threshold').value, 10);
  const description = document.getElementById('edit-product-description').value.trim();
  const submitBtn = document.getElementById('btn-save-edit-product');

  if (!name || isNaN(unitPrice) || unitPrice < 0) {
    Swal.fire('Invalid Input', 'Please enter a valid product name and non-negative selling price.', 'warning');
    return;
  }

  try {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Saving...';

    const sellingUnits = getEditSellingUnitsPayload(baseUnit, unitPrice);
    const sellingMethod = (sellingUnits.length > 1) ? 'MULTIPLE_OPTIONS' : 'STANDARD';

    const updates = {
      name,
      category,
      brand,
      unitPrice,
      baseUnit,
      sellingMethod,
      sellingUnits,
      minStockThreshold: isNaN(minStockThreshold) ? 5 : minStockThreshold,
      description
    };

    await window.API.updateProduct(id, updates);

    const modalEl = document.getElementById('modalEditProduct');
    if (modalEl && window.bootstrap) {
      bootstrap.Modal.getInstance(modalEl)?.hide();
    }

    showToast(`"${name}" updated successfully with selling options!`, 'success');
    await loadStockData();
  } catch (err) {
    Swal.fire('Update Failed', err.message || 'Could not update product details.', 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<i class="bi bi-check2-circle"></i> Save Changes';
  }
}

/**
 * 2. STOCK REPLENISHMENT MODAL
 * Records new quantity added, supplier, notes, logs to movements as REPLENISHMENT
 */
async function openReplenishModal(productId, productName) {
  const product = allProducts.find((p) => String(p.id) === String(productId));
  if (!product) return;
  const displayName = productName || product.name || 'Item';

  const { value: formValues } = await Swal.fire({
    title: `Replenish Stock: ${typeof escapeHtml === 'function' ? escapeHtml(displayName) : displayName}`,
    html: `
      <div class="text-start p-2">
        <p class="small text-muted mb-3">Add new stock received from delivery or supplier. Available units and valuation will update automatically.</p>
        
        <div class="mb-3">
          <label class="form-label small fw-bold">Quantity to Add (+Units) *</label>
          <input id="swal-rep-qty" type="number" min="1" step="1" class="form-control" placeholder="e.g. 25" required>
        </div>

        <div class="mb-3">
          <label class="form-label small fw-bold">Supplier / Distributor (Optional)</label>
          <input id="swal-rep-supplier" type="text" class="form-control" placeholder="e.g. Dola Millers Nairobi">
        </div>

        <div class="mb-3">
          <label class="form-label small fw-bold">Delivery / Invoice Ref (Optional)</label>
          <input id="swal-rep-ref" type="text" class="form-control" placeholder="e.g. INV-2026-902">
        </div>

        <div class="mb-2">
          <label class="form-label small fw-bold">Notes / Batch Remarks</label>
          <input id="swal-rep-notes" type="text" class="form-control" placeholder="e.g. Received intact, shelf restocked">
        </div>
      </div>
    `,
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonColor: '#10B981',
    confirmButtonText: '<i class="bi bi-plus-circle me-1"></i> Confirm Replenishment',
    cancelButtonColor: '#64748B',
    preConfirm: () => {
      const qty = document.getElementById('swal-rep-qty').value;
      if (!qty || Number(qty) <= 0) {
        Swal.showValidationMessage('Please enter a valid replenishment quantity of 1 or more.');
        return false;
      }
      return {
        quantityAdded: Number(qty),
        supplier: document.getElementById('swal-rep-supplier').value.trim(),
        invoiceRef: document.getElementById('swal-rep-ref').value.trim(),
        notes: document.getElementById('swal-rep-notes').value.trim()
      };
    }
  });

  if (formValues) {
    try {
      const rep = await window.API.replenishStock({
        productId,
        ...formValues
      });

      Swal.fire({
        title: 'Stock Replenished!',
        html: `
          <div class="text-start p-2 bg-light rounded border">
            <div><strong>Item:</strong> ${rep.productName}</div>
            <div><strong>Quantity Added:</strong> <span class="text-success fw-bold">+${rep.quantityAdded} units</span></div>
            <div><strong>New Stock Level:</strong> ${rep.newQuantity} units</div>
            <div><strong>New Stock Value:</strong> ${formatCurrency(rep.newStockValuation, true)}</div>
            <div class="small text-muted mt-1">Recorded by: ${rep.responsibleUser}</div>
          </div>
        `,
        icon: 'success',
        confirmButtonColor: '#10B981'
      });

      await loadStockData();
    } catch (err) {
      Swal.fire('Error', err.message || 'Failed to replenish stock', 'error');
    }
  }
}

/**
 * 8. CONTROLLED STOCK ADJUSTMENT MODAL (Admin Only)
 * For inventory discrepancies, recounts, shrinkage
 */
async function openAdjustModal(productId, productName, currentQty) {
  if (!window.API.isAdmin()) {
    Swal.fire('Unauthorized', 'Only an Administrator can perform manual stock adjustments.', 'error');
    return;
  }

  const product = allProducts.find((p) => String(p.id) === String(productId));
  const displayName = productName || (product ? product.name : 'Item');
  const actualQty = currentQty !== undefined ? currentQty : (product ? Number(product.remainingQuantity) || 0 : 0);

  const { value: formValues } = await Swal.fire({
    title: `Stock Adjustment: ${typeof escapeHtml === 'function' ? escapeHtml(displayName) : displayName}`,
    html: `
      <div class="text-start p-2">
        <div class="alert alert-warning py-2 small mb-3">
          <i class="bi bi-shield-exclamation me-1"></i>
          This is an audited administrative action for correcting stock count discrepancies.
        </div>

        <div class="mb-3">
          <label class="form-label small fw-bold">Current System Quantity</label>
          <input type="text" class="form-control" value="${actualQty} units" disabled readonly>
        </div>

        <div class="mb-3">
          <label class="form-label small fw-bold">Actual Verified Physical Quantity *</label>
          <input id="swal-adj-qty" type="number" min="0" step="1" class="form-control" placeholder="e.g. ${actualQty}" required>
        </div>

        <div class="mb-2">
          <label class="form-label small fw-bold">Mandatory Justification Reason *</label>
          <textarea id="swal-adj-reason" class="form-control" rows="2" placeholder="e.g. End of month physical recount discrepancy / breakage" required></textarea>
        </div>
      </div>
    `,
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonColor: '#F59E0B',
    confirmButtonText: 'Apply Verified Adjustment',
    cancelButtonColor: '#64748B',
    preConfirm: () => {
      const qty = document.getElementById('swal-adj-qty').value;
      const reason = document.getElementById('swal-adj-reason').value.trim();

      if (qty === '' || Number(qty) < 0) {
        Swal.showValidationMessage('Please enter a valid non-negative physical quantity.');
        return false;
      }
      if (!reason) {
        Swal.showValidationMessage('A detailed justification reason is mandatory.');
        return false;
      }
      return {
        newQuantity: Number(qty),
        reason
      };
    }
  });

  if (formValues) {
    try {
      const adj = await window.API.adjustStock({
        productId,
        ...formValues
      });

      Swal.fire({
        title: 'Stock Adjustment Logged',
        html: `
          <div class="text-start p-2 bg-light rounded border">
            <div><strong>Product:</strong> ${adj.productName}</div>
            <div><strong>Previous Stock:</strong> ${adj.previousQuantity} units</div>
            <div><strong>New Stock Level:</strong> <span class="fw-bold text-navy">${adj.newQuantity} units</span></div>
            <div><strong>Adjustment Variance:</strong> <span class="${adj.difference >= 0 ? 'text-success' : 'text-danger'} fw-bold">${adj.difference >= 0 ? '+' : ''}${adj.difference} units</span></div>
            <div class="mt-1 small"><strong>Reason:</strong> ${adj.reason}</div>
            <div class="small text-muted">Audited By: ${adj.responsibleUser}</div>
          </div>
        `,
        icon: 'info',
        confirmButtonColor: '#10B981'
      });

      await loadStockData();
    } catch (err) {
      Swal.fire('Adjustment Error', err.message || 'Failed to adjust stock', 'error');
    }
  }
}

/**
 * Delete product action with SweetAlert2 confirmation (Admin Only)
 */
async function confirmDelete(id, name) {
  if (!window.API.isAdmin()) {
    Swal.fire('Unauthorized', 'Cashiers cannot delete products. Contact an Administrator.', 'error');
    return;
  }

  const product = allProducts.find((p) => String(p.id) === String(id));
  const displayName = name || (product ? product.name : 'this item');

  const result = await Swal.fire({
    title: `Delete ${typeof escapeHtml === 'function' ? escapeHtml(displayName) : displayName}?`,
    text: 'This will remove the item from inventory and log the removal in stock movement history.',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#EF4444',
    cancelButtonColor: '#64748B',
    confirmButtonText: 'Yes, Delete Item'
  });

  if (result.isConfirmed) {
    try {
      await window.API.deleteProduct(id);
      showToast(`${displayName} was deleted successfully.`);
      await loadStockData();
      if (typeof updateSidebarBadges === 'function') {
        updateSidebarBadges();
      }
    } catch (err) {
      Swal.fire('Delete Failed', err.message || 'Could not delete product.', 'error');
    }
  }
}

window.previewProductPhoto = function(productId) {
  const product = allProducts.find((p) => String(p.id) === String(productId));
  if (!product || !product.imageUrl) return;
  const escName = typeof escapeHtml === 'function' ? escapeHtml(product.name) : product.name;
  const escCat = typeof escapeHtml === 'function' ? escapeHtml(product.category || 'General') : (product.category || 'General');
  const escBrand = product.brand ? (typeof escapeHtml === 'function' ? escapeHtml(product.brand) : product.brand) : '';
  const escImg = typeof escapeAttr === 'function' ? escapeAttr(product.imageUrl) : product.imageUrl;
  const qty = Number(product.remainingQuantity) || 0;
  const stockValue = (Number(product.unitPrice) || 0) * qty;

  Swal.fire({
    title: escName,
    html: `
      <div style="background:radial-gradient(circle,#1e293b 0%,#0f172a 100%);padding:1rem;border-radius:14px;margin-bottom:0.85rem;">
        <img src="${escImg}" alt="${escName}" style="max-height:340px;max-width:100%;object-fit:contain;border-radius:8px;">
      </div>
      <div class="d-flex justify-content-center gap-2 flex-wrap mb-3">
        <span class="badge bg-light text-dark border">${escCat}</span>
        ${escBrand ? `<span class="badge bg-primary-subtle text-primary border">${escBrand}</span>` : ''}
        <span class="badge bg-secondary-subtle text-secondary border">${product.sellingMethod === 'MULTIPLE_OPTIONS' ? 'Method B: Multi-Pack' : 'Method A: Standard'}</span>
      </div>
      <div class="row g-2 text-start bg-light p-2.5 rounded-3 border small">
        <div class="col-4">
          <div class="text-muted">Unit Price</div>
          <div class="fw-bold text-success">${formatCurrency(product.unitPrice, true)}</div>
        </div>
        <div class="col-4">
          <div class="text-muted">In Stock</div>
          <div class="fw-bold text-navy">${qty} ${typeof escapeHtml === 'function' ? escapeHtml(product.baseUnit || 'units') : (product.baseUnit || 'units')}</div>
        </div>
        <div class="col-4">
          <div class="text-muted">Stock Value</div>
          <div class="fw-bold text-dark">${formatCurrency(stockValue, true)}</div>
        </div>
      </div>
    `,
    width: 540,
    showCancelButton: qty > 0,
    confirmButtonText: qty > 0 ? '<i class="bi bi-cart-check me-1"></i> Record Sale' : 'Close',
    cancelButtonText: 'Close',
    confirmButtonColor: '#10B981'
  }).then((res) => {
    if (res.isConfirmed && qty > 0) {
      window.location.href = `record-sale.html?productId=${encodeURIComponent(product.id)}`;
    }
  });
};
