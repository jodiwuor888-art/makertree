/**
 * CLOTHING, SHOES & FASHION INVENTORY CONTROLLER (fashion.js)
 * Implements simplified product registration and stock management:
 * - Each item is an ordinary product with name, category, buying price, selling price,
 *   quantity, min stock, supplier, image, description, size, and colour.
 * - Integrates directly with existing stock management, purchases, and sales.
 * - Real-time metrics from actual user records (Total products, Stock units, Stock value, Low stock).
 */

let fashionProducts = [];

document.addEventListener('DOMContentLoaded', async () => {
  await loadFashionInventory();

  // Search input filter
  const searchInput = document.getElementById('fashion-search-input');
  searchInput?.addEventListener('input', () => {
    filterFashionTable();
  });

  const categoryFilter = document.getElementById('fashion-category-filter');
  categoryFilter?.addEventListener('change', () => {
    filterFashionTable();
  });
});

const FASHION_CATEGORIES = [
  "Men's Clothing",
  "Women's Clothing",
  "Children's Clothing",
  "Shoes & Sneakers",
  "Sandals & Slippers",
  "School Shoes",
  "Sportswear",
  "Jackets & Coats",
  "Handbags & Backpacks",
  "Belts & Accessories",
  "Other Fashion"
];

function isFashionProduct(product) {
  if (!product) return false;
  if (product.isFashionProduct) return true;
  if (product.size || product.color) return true;
  const cat = (product.category || '').toLowerCase();
  return cat.includes('cloth') || cat.includes('shoe') || cat.includes('wear') ||
         cat.includes('jacket') || cat.includes('sandal') || cat.includes('slipper') ||
         cat.includes('handbag') || cat.includes('backpack') || cat.includes('belt') ||
         cat.includes('cap') || cat.includes('fashion') || cat.includes('trouser') ||
         cat.includes('shirt') || cat.includes('dress') || cat.includes('sneaker');
}

async function loadFashionInventory() {
  const tbody = document.getElementById('fashion-inventory-tbody');
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="10" class="text-center py-4 text-muted"><div class="spinner-border spinner-border-sm me-2"></div> Loading fashion inventory...</td></tr>`;
  }

  try {
    const allProducts = await window.API.getProducts();
    fashionProducts = allProducts.filter(isFashionProduct);

    // Compute live metrics
    let totalUnits = 0;
    let totalVal = 0;
    let lowStockCount = 0;

    fashionProducts.forEach(p => {
      const qty = Number(p.remainingQuantity) || 0;
      const price = Number(p.unitPrice) || 0;
      const minStock = Number(p.minStockThreshold) || 5;

      totalUnits += qty;
      totalVal += (qty * price);
      if (qty <= minStock) {
        lowStockCount++;
      }
    });

    document.getElementById('stat-fashion-count').textContent = fashionProducts.length;
    document.getElementById('stat-fashion-units').textContent = totalUnits;
    document.getElementById('stat-fashion-val').textContent = formatCurrency(totalVal);
    document.getElementById('stat-fashion-low').textContent = lowStockCount;

    renderFashionTable(fashionProducts);
  } catch (err) {
    console.error('Error loading fashion inventory:', err);
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="10" class="text-center text-muted py-4">No clothing, shoes or fashion items registered yet. Click <strong>"Register Fashion Item"</strong> above to add one.</td></tr>`;
    }
  }
}

function filterFashionTable() {
  const term = document.getElementById('fashion-search-input')?.value.toLowerCase().trim() || '';
  const selectedCat = document.getElementById('fashion-category-filter')?.value || '';

  const filtered = fashionProducts.filter(p => {
    const nameMatch = (p.name || '').toLowerCase().includes(term);
    const catMatch = (p.category || '').toLowerCase().includes(term);
    const sizeMatch = (p.size || '').toLowerCase().includes(term);
    const colorMatch = (p.color || '').toLowerCase().includes(term);
    const supplierMatch = (p.supplier || '').toLowerCase().includes(term);

    const matchesSearch = !term || nameMatch || catMatch || sizeMatch || colorMatch || supplierMatch;
    const matchesCategory = !selectedCat || (p.category && p.category.toLowerCase() === selectedCat.toLowerCase());

    return matchesSearch && matchesCategory;
  });

  renderFashionTable(filtered);
}

function renderFashionTable(items) {
  const tbody = document.getElementById('fashion-inventory-tbody');
  if (!tbody) return;

  if (!items || items.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="text-center py-5 text-muted">
          <i class="bi bi-tag fs-2 text-secondary d-block mb-2"></i>
          No fashion products match your filter criteria.<br>
          <button class="btn btn-primary btn-sm mt-3" onclick="openNewFashionProductModal()">
            <i class="bi bi-plus-circle me-1"></i> Register New Fashion Item
          </button>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = items.map(p => {
    const qty = Number(p.remainingQuantity) || 0;
    const minThreshold = Number(p.minStockThreshold) || 5;
    const buyingPrice = Number(p.buyingPrice) || 0;
    const sellingPrice = Number(p.unitPrice) || 0;

    let statusBadge = '<span class="badge bg-success bg-opacity-25 text-success border border-success border-opacity-25">IN STOCK</span>';
    if (qty === 0) {
      statusBadge = '<span class="badge bg-danger bg-opacity-25 text-danger border border-danger border-opacity-25">SOLD OUT</span>';
    } else if (qty <= minThreshold) {
      statusBadge = '<span class="badge bg-warning bg-opacity-25 text-warning border border-warning border-opacity-25">LOW STOCK</span>';
    }

    const imgDisplay = p.imageUrl
      ? `<img src="${p.imageUrl}" class="fashion-item-thumb" alt="${escapeHtml(p.name)}" onerror="this.onerror=null;this.parentElement.innerHTML='<div class=\\'fashion-item-thumb\\'><i class=\\'bi bi-tag\\'></i></div>';">`
      : `<div class="fashion-item-thumb"><i class="bi bi-tag"></i></div>`;

    const sizeDisplay = p.size ? `<span class="fashion-pill pill-size">${escapeHtml(p.size)}</span>` : '<span class="text-muted small">—</span>';
    const colorDisplay = p.color ? `<span class="fashion-pill pill-color">${escapeHtml(p.color)}</span>` : '<span class="text-muted small">—</span>';

    return `
      <tr>
        <td class="ps-4">
          <div class="d-flex align-items-center gap-3">
            ${imgDisplay}
            <div>
              <div class="fw-bold text-white">${escapeHtml(p.name)}</div>
              <small class="text-muted">${escapeHtml(p.brand || p.description || '')}</small>
            </div>
          </div>
        </td>
        <td><span class="badge bg-secondary bg-opacity-25 text-light">${escapeHtml(p.category || 'Fashion')}</span></td>
        <td>${sizeDisplay}</td>
        <td>${colorDisplay}</td>
        <td class="text-muted small">${escapeHtml(p.supplier || '—')}</td>
        <td class="text-muted">${formatCurrency(buyingPrice)}</td>
        <td class="fw-bold text-success">${formatCurrency(sellingPrice)}</td>
        <td class="fw-bold fs-6">${qty}</td>
        <td>${statusBadge}</td>
        <td class="text-end pe-4">
          <div class="btn-group btn-group-sm">
            <button class="btn btn-outline-info" title="Add Stock / Replenish" onclick="openReplenishModal(${p.id}, '${escapeHtml(p.name)}')">
              <i class="bi bi-plus-lg"></i>
            </button>
            <button class="btn btn-outline-light" title="Sell Item" onclick="sellFashionItemDirect(${p.id})">
              <i class="bi bi-cart-check"></i>
            </button>
            <button class="btn btn-outline-danger" title="Delete / Deactivate" onclick="deleteFashionItem(${p.id}, '${escapeHtml(p.name)}')">
              <i class="bi bi-trash"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

/**
 * Register a fashion item using the simple product registration form.
 * Contains: Product name, Category, Buying price, Selling price, Quantity, Minimum stock level, Supplier, Size, Colour, Image, Description.
 */
async function openNewFashionProductModal() {
  const categoryOptions = FASHION_CATEGORIES.map(c => `<option value="${c}">${c}</option>`).join('');

  const { value: formValues } = await Swal.fire({
    title: 'Register Clothing / Shoes / Fashion Item',
    background: '#0F172A',
    color: '#F8FAFC',
    width: '640px',
    html: `
      <div class="text-start p-2">
        <div class="row g-2 mb-3">
          <div class="col-md-7">
            <label class="form-label small fw-bold text-white">Product Name <span class="text-danger">*</span></label>
            <input id="swal-f-name" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="e.g. Men's Casual Shirt, Nike Sneakers" required>
          </div>
          <div class="col-md-5">
            <label class="form-label small fw-bold text-white">Category <span class="text-danger">*</span></label>
            <select id="swal-f-cat" class="form-select" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;">
              ${categoryOptions}
            </select>
          </div>
        </div>

        <div class="row g-2 mb-3">
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Size <span class="text-info">(e.g. 42, 44, XL, M)</span></label>
            <input id="swal-f-size" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="e.g. 42 or XL">
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Colour <span class="text-info">(e.g. Black, Navy Blue)</span></label>
            <input id="swal-f-color" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="e.g. Black, Blue">
          </div>
        </div>

        <div class="row g-2 mb-3">
          <div class="col-md-4">
            <label class="form-label small fw-bold text-white">Buying Price (KSh) <span class="text-danger">*</span></label>
            <input id="swal-f-buy" type="number" step="0.01" min="0" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="e.g. 1500" required>
          </div>
          <div class="col-md-4">
            <label class="form-label small fw-bold text-white">Selling Price (KSh) <span class="text-danger">*</span></label>
            <input id="swal-f-sell" type="number" step="0.01" min="0.01" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="e.g. 2000" required>
          </div>
          <div class="col-md-4">
            <label class="form-label small fw-bold text-white">Initial Quantity <span class="text-danger">*</span></label>
            <input id="swal-f-qty" type="number" min="0" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="e.g. 10" value="10" required>
          </div>
        </div>

        <div class="row g-2 mb-3">
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Supplier / Brand</label>
            <input id="swal-f-supplier" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="e.g. Eastleigh Wholesalers, Gikomba">
          </div>
          <div class="col-md-6">
            <label class="form-label small fw-bold text-white">Min Stock Alert Level</label>
            <input id="swal-f-min" type="number" min="0" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" value="3">
          </div>
        </div>

        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Description / Notes</label>
          <textarea id="swal-f-desc" class="form-control" rows="2" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="Product description, style, or notes"></textarea>
        </div>
      </div>
    `,
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonText: '<i class="bi bi-check-circle me-1"></i> Save Fashion Item',
    cancelButtonText: 'Cancel',
    confirmButtonColor: '#2563EB',
    cancelButtonColor: '#64748B',
    preConfirm: () => {
      const name = document.getElementById('swal-f-name').value.trim();
      const category = document.getElementById('swal-f-cat').value;
      const size = document.getElementById('swal-f-size').value.trim();
      const color = document.getElementById('swal-f-color').value.trim();
      const buyPrice = parseFloat(document.getElementById('swal-f-buy').value) || 0;
      const sellPrice = parseFloat(document.getElementById('swal-f-sell').value) || 0;
      const qty = parseInt(document.getElementById('swal-f-qty').value, 10) || 0;
      const supplier = document.getElementById('swal-f-supplier').value.trim();
      const minStock = parseInt(document.getElementById('swal-f-min').value, 10) || 3;
      const description = document.getElementById('swal-f-desc').value.trim();

      if (!name) {
        Swal.showValidationMessage('Product name is required.');
        return false;
      }
      if (sellPrice <= 0) {
        Swal.showValidationMessage('Selling price must be greater than 0.');
        return false;
      }
      return {
        name,
        category,
        size,
        color,
        buyingPrice: buyPrice,
        unitPrice: sellPrice,
        initialQuantity: qty,
        remainingQuantity: qty,
        supplier,
        brand: supplier,
        minStockThreshold: minStock,
        description,
        isFashionProduct: true
      };
    }
  });

  if (formValues) {
    try {
      Swal.fire({
        title: 'Saving Item...',
        background: '#0F172A',
        color: '#F8FAFC',
        didOpen: () => Swal.showLoading()
      });

      await window.API.createProduct(formValues);

      await Swal.fire({
        toast: true,
        position: 'top',
        icon: 'success',
        title: 'Fashion item registered successfully!',
        timer: 2000,
        showConfirmButton: false
      });

      await loadFashionInventory();
    } catch (err) {
      Swal.fire({
        title: 'Error Saving Item',
        text: err.message || 'Failed to save product.',
        icon: 'error',
        background: '#0F172A',
        color: '#F8FAFC',
        confirmButtonColor: '#2563EB'
      });
    }
  }
}

/**
 * Add stock / Replenish fashion products (Buying integration)
 */
async function openReplenishModal(productId, productName) {
  const { value: qty } = await Swal.fire({
    title: `Add Stock: ${productName}`,
    input: 'number',
    inputLabel: 'Quantity of units received from supplier:',
    inputValue: 10,
    inputAttributes: { min: 1, step: 1 },
    background: '#0F172A',
    color: '#F8FAFC',
    showCancelButton: true,
    confirmButtonText: 'Add to Stock',
    confirmButtonColor: '#2563EB',
    cancelButtonColor: '#64748B',
    preConfirm: (val) => {
      const parsed = parseInt(val, 10);
      if (!parsed || parsed <= 0) {
        Swal.showValidationMessage('Please enter a valid quantity of 1 or more.');
        return false;
      }
      return parsed;
    }
  });

  if (qty) {
    try {
      await window.API.replenishStock(productId, qty, 'Stock purchased from supplier');
      await Swal.fire({
        toast: true,
        position: 'top',
        icon: 'success',
        title: `Added ${qty} units to stock!`,
        timer: 2000,
        showConfirmButton: false
      });
      await loadFashionInventory();
    } catch (err) {
      Swal.fire('Replenishment Failed', err.message || 'Could not update stock.', 'error');
    }
  }
}

/**
 * Quick direct link to sell fashion item in checkout
 */
function sellFashionItemDirect(productId) {
  window.location.href = `record-sale.html?productId=${productId}`;
}

/**
 * Deactivate / Delete fashion product
 */
async function deleteFashionItem(productId, productName) {
  const result = await Swal.fire({
    title: 'Delete Fashion Item?',
    text: `Are you sure you want to remove "${productName}" from the system?`,
    icon: 'warning',
    background: '#0F172A',
    color: '#F8FAFC',
    showCancelButton: true,
    confirmButtonText: 'Yes, Delete',
    cancelButtonText: 'Cancel',
    confirmButtonColor: '#EF4444',
    cancelButtonColor: '#64748B'
  });

  if (result.isConfirmed) {
    try {
      await window.API.deleteProduct(productId);
      await Swal.fire({
        toast: true,
        position: 'top',
        icon: 'success',
        title: 'Item removed from inventory.',
        timer: 2000,
        showConfirmButton: false
      });
      await loadFashionInventory();
    } catch (err) {
      Swal.fire('Delete Failed', err.message || 'Could not delete product.', 'error');
    }
  }
}

function openFashionPurchaseModal() {
  openNewFashionProductModal();
}
