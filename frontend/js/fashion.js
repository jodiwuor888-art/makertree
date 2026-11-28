/**
 * FASHION INVENTORY CONTROLLER (fashion.js)
 * Implements:
 * - Multi-size and multi-colour product variants table
 * - Supplier Purchase Orders & Goods Received confirmation
 * - Size & Colour exchanges with stock adjustments
 * - Configurable fashion categories
 * - Fashion dashboard stats
 */

let allProductsList = [];
let allVariantsList = [];
let categoriesList = [];

function showFashionTab(tabName) {
  const tabs = ['inventory', 'purchases', 'exchanges', 'categories'];
  tabs.forEach(t => {
    const btn = document.getElementById(`tab-${t}-btn`);
    const pane = document.getElementById(`pane-${t}`);
    if (t === tabName) {
      btn?.classList.add('active');
      if (pane) pane.style.display = 'block';
    } else {
      btn?.classList.remove('active');
      if (pane) pane.style.display = 'none';
    }
  });

  if (tabName === 'purchases') loadPurchaseOrders();
  if (tabName === 'exchanges') loadExchanges();
  if (tabName === 'categories') loadCategories();
}

document.addEventListener('DOMContentLoaded', async () => {
  await loadCategories();
  await loadFashionDashboard();

  // Search input filter
  const searchInput = document.getElementById('fashion-search-input');
  searchInput?.addEventListener('input', (e) => {
    const term = e.target.value.toLowerCase().trim();
    filterVariantsTable(term);
  });
});

async function loadFashionDashboard() {
  const tbody = document.getElementById('fashion-variants-tbody');
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="10" class="text-center py-4 text-muted"><div class="spinner-border spinner-border-sm me-2"></div> Loading fashion stock...</td></tr>`;
  }

  try {
    // Load stats
    const stats = await window.API.getFashionDashboard();
    document.getElementById('stat-fashion-variants').textContent = stats.totalVariants || 0;
    document.getElementById('stat-fashion-stock-qty').textContent = stats.totalStockQuantity || 0;
    document.getElementById('stat-fashion-stock-val').textContent = formatCurrency(stats.totalStockValueKsh || 0);
    document.getElementById('stat-fashion-low-stock').textContent = (stats.lowStockCount || 0) + (stats.outOfStockCount || 0);

    // Load all products and fetch their variants
    allProductsList = await window.API.getProducts();
    const fashionProducts = allProductsList.filter(p => p.isFashionProduct || isFashionCategory(p.category));

    allVariantsList = [];
    for (const p of fashionProducts) {
      try {
        const variants = await window.API.getProductVariants(p.id);
        variants.forEach(v => {
          v._productName = p.name;
          v._productCategory = p.category;
          allVariantsList.push(v);
        });
      } catch (err) {
        console.warn('Error fetching variants for', p.id, err);
      }
    }

    renderVariantsTable(allVariantsList);
  } catch (err) {
    console.error('Error loading fashion dashboard:', err);
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="10" class="text-center text-muted py-4">No fashion variants registered yet. Click <strong>"Register Variant"</strong> above to add clothes or shoes.</td></tr>`;
    }
  }
}

function isFashionCategory(cat) {
  if (!cat) return false;
  const c = cat.toLowerCase();
  return c.includes('cloth') || c.includes('shoe') || c.includes('wear') || 
         c.includes('jacket') || c.includes('sandal') || c.includes('slipper') || 
         c.includes('handbag') || c.includes('belt') || c.includes('cap') || c.includes('fashion');
}

function renderVariantsTable(variants) {
  const tbody = document.getElementById('fashion-variants-tbody');
  if (!tbody) return;

  if (!variants || variants.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="text-center py-5 text-muted">
          <i class="bi bi-tag fs-2 d-block mb-2 text-secondary"></i>
          No fashion stock variants found. Click <strong>"Register Variant"</strong> to set sizes and colours.
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = variants.map(v => {
    const isOut = v.quantity <= 0;
    const isLow = v.quantity <= (v.minStockAlert || 2) && !isOut;

    let badge = `<span class="badge bg-success-subtle text-success">IN STOCK</span>`;
    if (isOut) badge = `<span class="badge bg-danger-subtle text-danger">OUT OF STOCK</span>`;
    else if (isLow) badge = `<span class="badge bg-warning-subtle text-warning">LOW STOCK</span>`;

    return `
      <tr>
        <td class="ps-4 fw-bold text-white">${escapeHtml(v._productName || 'Product #' + v.productId)}</td>
        <td><span class="badge bg-dark border border-secondary">${escapeHtml(v._productCategory || 'Fashion')}</span></td>
        <td><span class="badge bg-primary bg-opacity-25 text-info fw-bold">${escapeHtml(v.size)}</span></td>
        <td>
          <span class="badge-variant-pill">
            <span class="color-dot" style="background-color: ${getColorHex(v.colour)};"></span>
            ${escapeHtml(v.colour)}
          </span>
        </td>
        <td><code>${escapeHtml(v.sku || '—')}</code></td>
        <td class="text-muted">${formatCurrency(v.buyingPrice || 0)}</td>
        <td class="text-info fw-bold">${formatCurrency(v.sellingPrice || 0)}</td>
        <td class="fw-bold ${isOut ? 'text-danger' : (isLow ? 'text-warning' : 'text-white')}">${v.quantity}</td>
        <td>${badge}</td>
        <td class="text-end pe-4">
          <button class="btn btn-sm btn-outline-info me-1" onclick="openSaleModal(${v.product?.id || v.productId}, ${v.id}, '${escapeHtml(v.size)}', '${escapeHtml(v.colour)}', ${v.sellingPrice}, ${v.quantity})">
            <i class="bi bi-cart-plus me-1"></i> Sell
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

function filterVariantsTable(term) {
  if (!term) {
    renderVariantsTable(allVariantsList);
    return;
  }
  const filtered = allVariantsList.filter(v => {
    const name = (v._productName || '').toLowerCase();
    const size = (v.size || '').toLowerCase();
    const colour = (v.colour || '').toLowerCase();
    const sku = (v.sku || '').toLowerCase();
    return name.includes(term) || size.includes(term) || colour.includes(term) || sku.includes(term);
  });
  renderVariantsTable(filtered);
}

function getColorHex(colourName) {
  if (!colourName) return '#94A3B8';
  const c = colourName.toLowerCase();
  if (c.includes('black')) return '#000000';
  if (c.includes('white')) return '#FFFFFF';
  if (c.includes('blue')) return '#2563EB';
  if (c.includes('red')) return '#EF4444';
  if (c.includes('green')) return '#10B981';
  if (c.includes('yellow')) return '#F59E0B';
  if (c.includes('brown')) return '#854D0E';
  if (c.includes('grey') || c.includes('gray')) return '#64748B';
  if (c.includes('pink')) return '#EC4899';
  if (c.includes('purple')) return '#8B5CF6';
  return '#94A3B8';
}

// =========================================================================
// ACTION MODALS
// =========================================================================

window.openNewCategoryModal = async function() {
  const { value: formValues } = await Swal.fire({
    title: 'Create Fashion Category',
    background: '#0F172A',
    color: '#F8FAFC',
    html: `
      <div class="text-start p-2">
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Category Name</label>
          <input id="swal-cat-name" class="form-control" style="background:#17223B; color:#fff; border:1px solid #334155;" placeholder="e.g. Sports Jackets" required>
        </div>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Target Gender / Age</label>
          <select id="swal-cat-gender" class="form-select" style="background:#17223B; color:#fff; border:1px solid #334155;">
            <option value="UNISEX" selected>Unisex</option>
            <option value="MEN">Men</option>
            <option value="WOMEN">Women</option>
            <option value="KIDS">Kids</option>
          </select>
        </div>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Description</label>
          <input id="swal-cat-desc" class="form-control" style="background:#17223B; color:#fff; border:1px solid #334155;" placeholder="e.g. Athletic and casual sports jackets">
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'Save Category',
    confirmButtonColor: '#2563EB',
    cancelButtonColor: '#64748B',
    preConfirm: () => {
      const name = document.getElementById('swal-cat-name').value.trim();
      const gender = document.getElementById('swal-cat-gender').value;
      const desc = document.getElementById('swal-cat-desc').value.trim();
      if (!name) {
        Swal.showValidationMessage('Category name is required.');
        return false;
      }
      return { name, genderTarget: gender, description: desc };
    }
  });

  if (formValues) {
    try {
      await window.API.createFashionCategory(formValues);
      Swal.fire({
        toast: true,
        position: 'top',
        icon: 'success',
        title: `Category "${formValues.name}" created!`,
        timer: 2000
      });
      await loadCategories();
    } catch (err) {
      Swal.fire('Error', err.message, 'error');
    }
  }
};

window.openNewPOModal = async function() {
  if (allProductsList.length === 0) {
    allProductsList = await window.API.getProducts();
  }

  let suppliers = [];
  try {
    suppliers = await window.API.getFashionSuppliers();
  } catch (err) {}

  let supplierOptions = '';
  if (suppliers.length > 0) {
    supplierOptions = suppliers.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
  } else {
    // If no supplier registered, allow instant auto-creation
    supplierOptions = '<option value="1">Primary Wholesale Supplier</option>';
  }

  const productOptions = allProductsList.map(p => 
    `<option value="${p.id}">${escapeHtml(p.name)}</option>`
  ).join('');

  const { value: formValues } = await Swal.fire({
    title: 'Create Supplier Purchase Order',
    background: '#0F172A',
    color: '#F8FAFC',
    html: `
      <div class="text-start p-2">
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Supplier</label>
          <select id="swal-po-sup" class="form-select" style="background:#17223B; color:#fff; border:1px solid #334155;">
            ${supplierOptions}
          </select>
        </div>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Invoice / Receipt Reference</label>
          <input id="swal-po-inv" class="form-control" style="background:#17223B; color:#fff; border:1px solid #334155;" placeholder="e.g. INV-2026-001">
        </div>
        <hr class="border-secondary my-2">
        <h6 class="text-info fw-bold mb-2">Order Line Item</h6>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Product</label>
          <select id="swal-po-prod" class="form-select" style="background:#17223B; color:#fff; border:1px solid #334155;">
            ${productOptions}
          </select>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-6">
            <label class="form-label small fw-bold text-white">Size</label>
            <input id="swal-po-size" class="form-control" style="background:#17223B; color:#fff; border:1px solid #334155;" placeholder="e.g. 42 or L" required>
          </div>
          <div class="col-6">
            <label class="form-label small fw-bold text-white">Colour</label>
            <input id="swal-po-colour" class="form-control" style="background:#17223B; color:#fff; border:1px solid #334155;" placeholder="e.g. Black" required>
          </div>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-6">
            <label class="form-label small fw-bold text-white">Quantity</label>
            <input id="swal-po-qty" type="number" class="form-control" style="background:#17223B; color:#fff; border:1px solid #334155;" value="10" min="1">
          </div>
          <div class="col-6">
            <label class="form-label small fw-bold text-white">Buying Cost per Unit (KSh)</label>
            <input id="swal-po-cost" type="number" class="form-control" style="background:#17223B; color:#fff; border:1px solid #334155;" placeholder="e.g. 800">
          </div>
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'Submit Purchase Order',
    confirmButtonColor: '#2563EB',
    cancelButtonColor: '#64748B',
    preConfirm: () => {
      const supId = document.getElementById('swal-po-sup').value;
      const inv = document.getElementById('swal-po-inv').value.trim();
      const prodId = document.getElementById('swal-po-prod').value;
      const size = document.getElementById('swal-po-size').value.trim();
      const colour = document.getElementById('swal-po-colour').value.trim();
      const qty = parseInt(document.getElementById('swal-po-qty').value, 10);
      const cost = parseFloat(document.getElementById('swal-po-cost').value);

      if (!size || !colour || !qty || isNaN(cost) || cost <= 0) {
        Swal.showValidationMessage('Please provide size, colour, quantity, and valid buying price.');
        return false;
      }

      return {
        supplierId: supId ? parseInt(supId, 10) : 1,
        invoiceReference: inv || 'INV-' + Date.now(),
        notes: `Purchase batch size ${size} ${colour}`,
        items: [{
          productId: parseInt(prodId, 10),
          size,
          colour,
          quantity: qty,
          buyingPrice: cost
        }]
      };
    }
  });

  if (formValues) {
    try {
      // Ensure at least one supplier exists
      if (suppliers.length === 0) {
        try {
          const sup = await window.API.saveFashionSupplier({
            name: 'Primary Wholesale Supplier',
            phone: '0700000000',
            location: 'Nairobi CBD'
          });
          formValues.supplierId = sup.id;
        } catch (e) {}
      }

      const po = await window.API.createFashionPurchase(formValues);
      Swal.fire({
        title: 'Purchase Order Created!',
        html: `PO: <strong>${po.orderNumber}</strong><br>Total Cost: <strong>${formatCurrency(po.totalCost)}</strong><br><small class="text-muted">Click "Receive Stock" when delivery arrives to update size inventory.</small>`,
        icon: 'success',
        confirmButtonColor: '#2563EB'
      });
      loadPurchaseOrders();
    } catch (err) {
      Swal.fire('PO Failed', err.message, 'error');
    }
  }
};

window.openNewVariantModal = async function() {
  if (allProductsList.length === 0) {
    allProductsList = await window.API.getProducts();
  }

  const productOptions = allProductsList.map(p => 
    `<option value="${p.id}">${escapeHtml(p.name)} (${escapeHtml(p.category || 'General')})</option>`
  ).join('');

  const { value: formValues } = await Swal.fire({
    title: 'Register Fashion Variant',
    background: '#0F172A',
    color: '#F8FAFC',
    html: `
      <div class="text-start p-2">
        <p class="small text-muted mb-3">Add exact size and colour stock combinations to your catalog.</p>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Select Product</label>
          <select id="swal-var-product" class="form-select" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;">
            ${productOptions}
          </select>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-6">
            <label class="form-label small fw-bold text-white">Size (e.g. 42, XL, S)</label>
            <input id="swal-var-size" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="e.g. 42 or XL" required>
          </div>
          <div class="col-6">
            <label class="form-label small fw-bold text-white">Colour</label>
            <input id="swal-var-colour" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="e.g. Black or Navy" required>
          </div>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-6">
            <label class="form-label small fw-bold text-white">Buying Price (KSh)</label>
            <input id="swal-var-buy" type="number" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="0.00" value="0">
          </div>
          <div class="col-6">
            <label class="form-label small fw-bold text-white">Selling Price (KSh)</label>
            <input id="swal-var-sell" type="number" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="Selling Price">
          </div>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-6">
            <label class="form-label small fw-bold text-white">Initial Quantity</label>
            <input id="swal-var-qty" type="number" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" value="1" min="0">
          </div>
          <div class="col-6">
            <label class="form-label small fw-bold text-white">Low Stock Alert Level</label>
            <input id="swal-var-min" type="number" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" value="2" min="1">
          </div>
        </div>
      </div>
    `,
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonText: 'Save Variant',
    confirmButtonColor: '#2563EB',
    cancelButtonColor: '#64748B',
    preConfirm: () => {
      const pid = document.getElementById('swal-var-product').value;
      const size = document.getElementById('swal-var-size').value.trim();
      const colour = document.getElementById('swal-var-colour').value.trim();
      const buy = document.getElementById('swal-var-buy').value;
      const sell = document.getElementById('swal-var-sell').value;
      const qty = document.getElementById('swal-var-qty').value;
      const min = document.getElementById('swal-var-min').value;

      if (!size || !colour) {
        Swal.showValidationMessage('Please provide both size and colour.');
        return false;
      }
      return {
        productId: pid,
        size,
        colour,
        buyingPrice: parseFloat(buy) || 0,
        sellingPrice: parseFloat(sell) || null,
        quantity: parseInt(qty, 10) || 0,
        minStockAlert: parseInt(min, 10) || 2
      };
    }
  });

  if (formValues) {
    try {
      await window.API.addProductVariant(formValues.productId, formValues);
      Swal.fire({
        toast: true,
        position: 'top',
        icon: 'success',
        title: `Variant Size ${formValues.size} (${formValues.colour}) registered!`,
        timer: 2000
      });
      await loadFashionDashboard();
    } catch (err) {
      Swal.fire('Error', err.message, 'error');
    }
  }
};

window.openSaleModal = async function(productId, variantId, size, colour, sellingPrice, maxQty) {
  const { value: formValues } = await Swal.fire({
    title: `Sell Size ${size} (${colour})`,
    background: '#0F172A',
    color: '#F8FAFC',
    html: `
      <div class="text-start p-2">
        <p class="small text-muted mb-3">Available stock: <strong>${maxQty} units</strong></p>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Quantity</label>
          <input id="swal-sale-qty" type="number" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" value="1" min="1" max="${maxQty}">
        </div>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Selling Price (KSh)</label>
          <input id="swal-sale-price" type="number" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" value="${sellingPrice}">
        </div>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Payment Method</label>
          <select id="swal-sale-method" class="form-select" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;">
            <option value="CASH" selected>Cash</option>
            <option value="MPESA">M-Pesa</option>
            <option value="BANK">Bank Transfer</option>
          </select>
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'Complete Sale',
    confirmButtonColor: '#10B981',
    cancelButtonColor: '#64748B',
    preConfirm: () => {
      const q = parseInt(document.getElementById('swal-sale-qty').value, 10);
      const p = parseFloat(document.getElementById('swal-sale-price').value);
      const m = document.getElementById('swal-sale-method').value;
      if (!q || q <= 0 || q > maxQty) {
        Swal.showValidationMessage(`Please choose a quantity between 1 and ${maxQty}.`);
        return false;
      }
      return { quantitySold: q, unitPrice: p, paymentMethod: m };
    }
  });

  if (formValues) {
    try {
      const payload = {
        productId,
        variantId,
        quantitySold: formValues.quantitySold,
        unitPrice: formValues.unitPrice,
        paymentMethod: formValues.paymentMethod,
        notes: `Fashion sale Size ${size} ${colour}`
      };
      const sale = await window.API.recordFashionSale(payload);
      Swal.fire({
        title: 'Sale Completed!',
        html: `Receipt: <strong>${sale.receiptNo}</strong><br>Total: <strong>${formatCurrency(sale.totalAmount)}</strong>`,
        icon: 'success',
        confirmButtonColor: '#10B981'
      });
      await loadFashionDashboard();
    } catch (err) {
      Swal.fire('Sale Failed', err.message, 'error');
    }
  }
};

window.openExchangeModal = async function() {
  if (allVariantsList.length === 0) {
    Swal.fire('No Variants Available', 'Please register fashion variants before recording exchanges.', 'info');
    return;
  }

  const options = allVariantsList.map(v => 
    `<option value="${v.id}">${escapeHtml(v._productName)} - Size ${escapeHtml(v.size)} (${escapeHtml(v.colour)}) [Qty: ${v.quantity}]</option>`
  ).join('');

  const { value: formValues } = await Swal.fire({
    title: 'Customer Return & Size Exchange',
    background: '#0F172A',
    color: '#F8FAFC',
    html: `
      <div class="text-start p-2">
        <p class="small text-muted mb-3">Customer returns a wrong size or colour and receives replacement item.</p>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Returned Item (Restocked)</label>
          <select id="swal-exch-ret" class="form-select" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;">
            ${options}
          </select>
        </div>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Replacement Item (Deducted)</label>
          <select id="swal-exch-rep" class="form-select" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;">
            <option value="">-- Pure Return / Refund (No replacement) --</option>
            ${options}
          </select>
        </div>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Reason for Exchange</label>
          <input id="swal-exch-reason" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="e.g. Size 40 too small, exchanged for Size 42">
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: 'Confirm Exchange',
    confirmButtonColor: '#38BDF8',
    cancelButtonColor: '#64748B',
    preConfirm: () => {
      const retId = document.getElementById('swal-exch-ret').value;
      const repId = document.getElementById('swal-exch-rep').value;
      const reason = document.getElementById('swal-exch-reason').value.trim();

      if (!retId) {
        Swal.showValidationMessage('Please select the returned item.');
        return false;
      }
      return {
        returnedVariantId: retId,
        returnedQuantity: 1,
        replacementVariantId: repId ? repId : null,
        replacementQuantity: repId ? 1 : 0,
        reason: reason || 'Customer size/colour exchange'
      };
    }
  });

  if (formValues) {
    try {
      const exchange = await window.API.recordFashionExchange(formValues);
      Swal.fire({
        title: 'Exchange Recorded!',
        text: `Exchange reference: ${exchange.exchangeNumber}`,
        icon: 'success',
        confirmButtonColor: '#38BDF8'
      });
      await loadFashionDashboard();
    } catch (err) {
      Swal.fire('Exchange Failed', err.message, 'error');
    }
  }
};

async function loadCategories() {
  try {
    categoriesList = await window.API.getFashionCategories();
    const select = document.getElementById('fashion-category-filter');
    if (select && categoriesList) {
      select.innerHTML = '<option value="">All Fashion Categories</option>' + 
        categoriesList.map(c => `<option value="${c.name}">${escapeHtml(c.name)}</option>`).join('');
    }
    const container = document.getElementById('categories-cards-container');
    if (container && categoriesList) {
      container.innerHTML = categoriesList.map(c => `
        <div class="col-sm-6 col-md-4">
          <div class="p-3 rounded-3 border" style="background: var(--navy-surface, #14213D);">
            <div class="d-flex align-items-center gap-2 mb-1">
              <i class="bi ${c.iconClass || 'bi-tag'} text-info fs-5"></i>
              <h6 class="mb-0 text-white fw-bold">${escapeHtml(c.name)}</h6>
            </div>
            <small class="text-muted d-block">${escapeHtml(c.description || 'Fashion category')}</small>
          </div>
        </div>
      `).join('');
    }
  } catch (err) {
    console.warn('Could not load categories:', err);
  }
}

async function loadPurchaseOrders() {
  const tbody = document.getElementById('fashion-po-tbody');
  if (!tbody) return;
  try {
    const orders = await window.API.getFashionPurchases();
    if (!orders || orders.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-muted">No purchase orders found.</td></tr>`;
      return;
    }
    tbody.innerHTML = orders.map(po => `
      <tr>
        <td class="ps-4 fw-bold"><code>${escapeHtml(po.orderNumber)}</code></td>
        <td>${escapeHtml(po.supplier?.name || 'Supplier')}</td>
        <td class="text-info fw-bold">${formatCurrency(po.totalCost)}</td>
        <td><span class="badge ${po.status === 'CONFIRMED_RECEIVED' ? 'bg-success' : 'bg-warning'}">${po.status}</span></td>
        <td><small class="text-muted">${new Date(po.createdAt).toLocaleDateString()}</small></td>
        <td class="text-end pe-4">
          ${po.status === 'PENDING' ? `
            <button class="btn btn-sm btn-outline-success" onclick="confirmPOReceipt(${po.id})">
              <i class="bi bi-check-lg me-1"></i> Receive Stock
            </button>
          ` : '<span class="text-muted small">Received</span>'}
        </td>
      </tr>
    `).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-muted">Error loading orders.</td></tr>`;
  }
}

window.confirmPOReceipt = async function(poId) {
  try {
    await window.API.confirmFashionPurchaseReceipt(poId);
    Swal.fire({
      toast: true,
      position: 'top',
      icon: 'success',
      title: 'Goods received and variant stock updated!',
      timer: 2000
    });
    loadPurchaseOrders();
    loadFashionDashboard();
  } catch (err) {
    Swal.fire('Error', err.message, 'error');
  }
};

async function loadExchanges() {
  const tbody = document.getElementById('fashion-exchanges-tbody');
  if (!tbody) return;
  try {
    const stats = await window.API.getFashionDashboard();
    const list = stats.recentExchanges || [];
    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-muted">No customer exchanges recorded yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = list.map(e => `
      <tr>
        <td class="ps-4"><code>${escapeHtml(e.exchangeNumber)}</code></td>
        <td>${escapeHtml(e.receiptNo || '—')}</td>
        <td>Size ${escapeHtml(e.returnedVariant?.size || '—')} (${escapeHtml(e.returnedVariant?.colour || '—')})</td>
        <td>${e.replacementVariant ? `Size ${escapeHtml(e.replacementVariant.size)} (${escapeHtml(e.replacementVariant.colour)})` : '<span class="text-danger">Refund</span>'}</td>
        <td class="fw-bold ${e.priceDifference > 0 ? 'text-success' : (e.priceDifference < 0 ? 'text-danger' : 'text-muted')}">${formatCurrency(e.priceDifference)}</td>
        <td><small class="text-muted">${escapeHtml(e.authorizedBy?.username || 'Staff')}</small></td>
        <td><small class="text-muted">${new Date(e.createdAt).toLocaleDateString()}</small></td>
      </tr>
    `).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-muted">Error loading exchanges.</td></tr>`;
  }
}
