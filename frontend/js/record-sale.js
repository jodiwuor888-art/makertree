/**
 * RECORD SALE CONTROLLER (record-sale.js)
 * Live calculation: Sale Amount = Unit Price × Quantity Sold
 * Prevents quantity exceeding stock, SweetAlert2 rich breakdown modal
 */

let availableProducts = [];
let selectedProduct = null;
let selectedSellingUnit = null;

document.addEventListener('DOMContentLoaded', async () => {
  await loadSaleProducts();
  checkUrlParamsForProduct();
  setupEventListeners();
});

const BILINGUAL_SALE_SYNONYMS = {
  unga: ['flour', 'maize', 'wheat', 'ugali', 'meal'],
  flour: ['unga', 'ngano', 'mahindi'],
  mafuta: ['oil', 'cooking oil', 'fat', 'alizeti', 'sunflower', 'siagi'],
  oil: ['mafuta', 'alizeti', 'kupikia'],
  sabuni: ['soap', 'detergent', 'bar soap', 'kuoga', 'omo', 'ariel', 'sunlight'],
  soap: ['sabuni', 'geisha', 'dettol', 'menengai'],
  maziwa: ['milk', 'dairy', 'lala', 'mala', 'uht'],
  milk: ['maziwa', 'lala', 'mtindi'],
  sukari: ['sugar', 'mumias'],
  sugar: ['sukari'],
  mchele: ['rice', 'wali', 'pishori', 'basmati'],
  rice: ['mchele', 'wali', 'pishori'],
  chai: ['tea', 'ketepa'],
  tea: ['chai', 'ketepa'],
  mkate: ['bread', 'loaf', 'supaloaf'],
  bread: ['mkate', 'supaloaf'],
  mayai: ['egg', 'eggs', 'yai'],
  eggs: ['mayai'],
  chumvi: ['salt', 'kensalt'],
  salt: ['chumvi'],
  dawa: ['medicine', 'panadol', 'paracetamol'],
  kuku: ['chicken'],
  nyama: ['meat', 'beef', 'mbuzi'],
  samaki: ['fish', 'omena'],
  maharage: ['beans'],
  soda: ['coke', 'fanta', 'sprite', 'soft drink']
};

function renderSaleProductOptions(filterTerm = '') {
  const select = document.getElementById('sale-product-select');
  if (!select) return;

  const term = (filterTerm || '').toLowerCase().trim();
  let filtered = availableProducts;

  if (term) {
    filtered = availableProducts.filter(p => {
      const fullText = [
        p.name || '',
        p.category || '',
        p.subcategory || '',
        p.brand || '',
        p.description || ''
      ].join(' ').toLowerCase();

      if (fullText.includes(term)) return true;

      const synonyms = BILINGUAL_SALE_SYNONYMS[term] || [];
      for (const syn of synonyms) {
        if (fullText.includes(syn)) return true;
      }
      return false;
    });
  }

  if (filtered.length === 0) {
    select.innerHTML = '<option value="">No matching items found for "' + filterTerm + '"</option>';
    onProductSelected(null);
    return;
  }

  select.innerHTML = '<option value="">-- Choose an item from stock (' + filtered.length + ' available) --</option>' +
    filtered.map((p) => {
      const isFashion = p.isFashion || p.isFashionProduct || p.size || p.color;
      const tag = isFashion ? ` [Apparel${p.size ? ' • Size ' + p.size : ''}${p.color ? ' • ' + p.color : ''}]` : '';
      return `
        <option value="${p.id}" data-price="${p.unitPrice}" data-qty="${p.remainingQuantity}">
          ${escapeHtml(p.name)}${tag} (${p.remainingQuantity} in stock @ ${formatCurrency(p.unitPrice, false)})
        </option>
      `;
    }).join('');

  if (filtered.length === 1 && term.length >= 3) {
    select.value = filtered[0].id;
    onProductSelected(filtered[0].id);
  }
}

async function loadSaleProducts() {
  if (!window.API) return;

  try {
    const products = await window.API.getProducts();
    // Only in-stock products can be sold
    availableProducts = products.filter((p) => Number(p.remainingQuantity) > 0);

    const select = document.getElementById('sale-product-select');
    if (!select) return;

    if (availableProducts.length === 0) {
      select.innerHTML = '<option value="">No products in stock! Add or restock items first.</option>';
      return;
    }

    renderSaleProductOptions('');
  } catch (err) {
    console.error('Failed to load sale products:', err);
  }
}

function checkUrlParamsForProduct() {
  const urlParams = new URLSearchParams(window.location.search);
  const productId = urlParams.get('productId');
  if (productId) {
    const select = document.getElementById('sale-product-select');
    if (select) {
      select.value = productId;
      onProductSelected(productId);
    }
  }
}

function setupEventListeners() {
  const select = document.getElementById('sale-product-select');
  const unitSelect = document.getElementById('sale-unit-select');
  const qtyInput = document.getElementById('sale-qty-input');
  const form = document.getElementById('record-sale-form');
  const searchFilter = document.getElementById('pos-product-search');

  searchFilter?.addEventListener('input', (e) => {
    renderSaleProductOptions(e.target.value);
  });

  select?.addEventListener('change', (e) => {
    onProductSelected(e.target.value);
  });

  unitSelect?.addEventListener('change', (e) => {
    onUnitSelected(e.target.value);
  });

  qtyInput?.addEventListener('input', () => {
    calculateSalePreview();
  });

  form?.addEventListener('submit', handleSaleSubmit);
}

function onUnitSelected(unitIndex) {
  if (!selectedProduct) return;
  const units = getProductSellingUnits(selectedProduct);
  const idx = parseInt(unitIndex, 10);
  selectedSellingUnit = units[idx] || units[0];

  const convBadge = document.getElementById('unit-conversion-badge');
  const baseUnit = selectedProduct.baseUnit || 'Piece';
  if (convBadge && selectedSellingUnit) {
    convBadge.textContent = `1 ${selectedSellingUnit.unitName} = ${selectedSellingUnit.conversionFactor} ${baseUnit}${selectedSellingUnit.conversionFactor > 1 ? 's' : ''}`;
  }

  const priceEl = document.getElementById('info-unit-price');
  if (priceEl && selectedSellingUnit) {
    priceEl.textContent = formatCurrency(selectedSellingUnit.sellingPrice, true);
  }

  calculateSalePreview();
}

function getProductSellingUnits(p) {
  if (Array.isArray(p.sellingUnits) && p.sellingUnits.length > 0) {
    return p.sellingUnits;
  }
  const baseUnit = p.baseUnit || 'Piece';
  return [
    {
      unitName: `Single ${baseUnit}`,
      conversionFactor: 1.0,
      sellingPrice: Number(p.unitPrice),
      isBaseUnit: true
    }
  ];
}

async function onProductSelected(productId) {
  const qtyInput = document.getElementById('sale-qty-input');
  const unitSelect = document.getElementById('sale-unit-select');
  const submitBtn = document.getElementById('btn-submit-sale');
  const infoBox = document.getElementById('product-info-box');

  if (!productId) {
    selectedProduct = null;
    selectedSellingUnit = null;
    qtyInput.disabled = true;
    qtyInput.value = '';
    if (unitSelect) {
      unitSelect.disabled = true;
      unitSelect.innerHTML = '<option value="">-- Select a product first --</option>';
    }
    submitBtn.disabled = true;
    infoBox.classList.add('d-none');
    resetPreview();
    return;
  }

  selectedProduct = availableProducts.find((p) => String(p.id) === String(productId));
  if (!selectedProduct) return;

  infoBox.classList.remove('d-none');
  const isFashion = selectedProduct.isFashion || selectedProduct.isFashionProduct || selectedProduct.size || selectedProduct.color;
  let variantNotice = '';
  if (isFashion) {
    const parts = [];
    if (selectedProduct.size) parts.push(`Size: ${selectedProduct.size}`);
    if (selectedProduct.color) parts.push(`Colour: ${selectedProduct.color}`);
    if (selectedProduct.supplier) parts.push(`Brand: ${selectedProduct.supplier}`);
    variantNotice = ` • ${parts.join(' | ') || 'Apparel'}`;
  }

  const baseUnit = selectedProduct.baseUnit || 'Piece';
  document.getElementById('info-avail-stock').textContent = `${selectedProduct.remainingQuantity} ${baseUnit}s${variantNotice}`;

  // Populate Selling Options / Pack Tiers
  const units = getProductSellingUnits(selectedProduct);
  selectedSellingUnit = units[0];

  if (unitSelect) {
    unitSelect.disabled = false;
    unitSelect.innerHTML = units.map((u, i) => `
      <option value="${i}" ${u.isBaseUnit ? 'selected' : ''}>
        ${escapeHtml(u.unitName)} — ${formatCurrency(u.sellingPrice, false)} (${u.conversionFactor} ${baseUnit}${u.conversionFactor > 1 ? 's' : ''})
      </option>
    `).join('');
  }

  const convBadge = document.getElementById('unit-conversion-badge');
  if (convBadge && selectedSellingUnit) {
    convBadge.textContent = `1 ${selectedSellingUnit.unitName} = ${selectedSellingUnit.conversionFactor} ${baseUnit}${selectedSellingUnit.conversionFactor > 1 ? 's' : ''}`;
  }

  document.getElementById('info-unit-price').textContent = formatCurrency(selectedSellingUnit.sellingPrice, true);

  qtyInput.disabled = false;
  qtyInput.value = '1';
  submitBtn.disabled = false;

  calculateSalePreview();
}

function calculateSalePreview() {
  if (!selectedProduct) return;

  const qtyInput = document.getElementById('sale-qty-input');
  const feedback = document.getElementById('qty-sale-feedback');
  const submitBtn = document.getElementById('btn-submit-sale');

  const qtySold = parseInt(qtyInput.value, 10) || 0;
  const factor = Number(selectedSellingUnit?.conversionFactor) || 1.0;
  const unitPrice = Number(selectedSellingUnit?.sellingPrice) || Number(selectedProduct.unitPrice);
  const currentStock = Number(selectedProduct.remainingQuantity);
  const baseUnit = selectedProduct.baseUnit || 'Piece';

  const baseUnitsDeducted = Math.round(qtySold * factor);

  let isInvalid = false;

  // Prevent user from entering quantity greater than available stock
  if (qtySold <= 0) {
    feedback.textContent = 'Quantity must be at least 1 unit.';
    feedback.classList.remove('d-none');
    qtyInput.classList.add('is-invalid');
    isInvalid = true;
  } else if (baseUnitsDeducted > currentStock) {
    feedback.textContent = `Cannot sell ${qtySold} ${selectedSellingUnit?.unitName || 'packs'}! Requires ${baseUnitsDeducted} ${baseUnit}s, but only ${currentStock} ${baseUnit}s available in stock.`;
    feedback.classList.remove('d-none');
    qtyInput.classList.add('is-invalid');
    isInvalid = true;
  } else {
    feedback.classList.add('d-none');
    qtyInput.classList.remove('is-invalid');
  }

  submitBtn.disabled = isInvalid;

  // Live Math calculations
  const saleAmount = isInvalid ? 0 : unitPrice * qtySold;
  const remainingQty = Math.max(0, currentStock - (isInvalid ? 0 : baseUnitsDeducted));
  const remainingVal = remainingQty * Number(selectedProduct.unitPrice);

  const previewOption = document.getElementById('preview-sale-option');
  if (previewOption) previewOption.textContent = selectedSellingUnit?.unitName || 'Base Unit';

  document.getElementById('preview-sale-item').textContent = selectedProduct.name;
  document.getElementById('preview-sale-price').textContent = formatCurrency(unitPrice, true);
  document.getElementById('preview-sale-qty').textContent = `${qtySold} pack${qtySold > 1 ? 's' : ''}`;
  
  const previewDeduction = document.getElementById('preview-sale-deduction');
  if (previewDeduction) previewDeduction.textContent = `${baseUnitsDeducted} ${baseUnit}${baseUnitsDeducted > 1 ? 's' : ''}`;

  document.getElementById('preview-sale-amount').textContent = formatCurrency(saleAmount, true);
  document.getElementById('preview-remaining-qty').textContent = `${remainingQty} ${baseUnit}s`;
  document.getElementById('preview-remaining-val').textContent = formatCurrency(remainingVal, true);
}

function resetPreview() {
  document.getElementById('preview-sale-item').textContent = '—';
  document.getElementById('preview-sale-price').textContent = 'KSh 0.00';
  document.getElementById('preview-sale-qty').textContent = '0 units';
  document.getElementById('preview-sale-amount').textContent = 'KSh 0.00';
  document.getElementById('preview-remaining-qty').textContent = '—';
  document.getElementById('preview-remaining-val').textContent = '—';
}

function setQuickQty(qty) {
  if (!selectedProduct) return;
  const qtyInput = document.getElementById('sale-qty-input');
  const max = Number(selectedProduct.remainingQuantity);
  qtyInput.value = Math.min(qty, max);
  calculateSalePreview();
}

function setMaxQty() {
  if (!selectedProduct) return;
  const qtyInput = document.getElementById('sale-qty-input');
  qtyInput.value = selectedProduct.remainingQuantity;
  calculateSalePreview();
}

async function handleSaleSubmit(e) {
  e.preventDefault();

  if (!selectedProduct) return;
  const qtyInput = document.getElementById('sale-qty-input');
  const qtySold = parseInt(qtyInput.value, 10);
  const paymentMethod = document.getElementById('sale-payment-method').value;
  const customerNote = document.getElementById('sale-note').value;

  const factor = Number(selectedSellingUnit?.conversionFactor) || 1.0;
  const baseUnitsDeducted = Math.round(qtySold * factor);
  const baseUnit = selectedProduct.baseUnit || 'Piece';

  if (isNaN(qtySold) || qtySold <= 0 || baseUnitsDeducted > selectedProduct.remainingQuantity) {
    return;
  }

  try {
    const saleRecord = await window.API.recordSale({
      productId: selectedProduct.id,
      quantitySold: qtySold,
      unitPrice: selectedSellingUnit?.sellingPrice || selectedProduct.unitPrice,
      unitName: selectedSellingUnit?.unitName || `Single ${baseUnit}`,
      conversionFactor: factor,
      baseUnitsDeducted: baseUnitsDeducted,
      paymentMethod,
      customerNote
    });

    const unitLabel = saleRecord.unitName || `Single ${baseUnit}`;
    const deductionNotice = factor > 1 ? ` (${baseUnitsDeducted} ${baseUnit}s deducted from stock)` : '';

    await Swal.fire({
      title: 'Sale Recorded Successfully!',
      html: `
        <div class="text-start p-3 bg-light rounded-3 border">
          <div class="mb-2"><strong>Item:</strong> ${escapeHtml(saleRecord.productName)}</div>
          <div class="mb-2"><strong>Selling Unit:</strong> <span class="badge bg-primary bg-opacity-10 text-primary">${escapeHtml(unitLabel)}</span></div>
          <div class="mb-2"><strong>Packs Sold:</strong> ${saleRecord.quantitySold} pack${saleRecord.quantitySold > 1 ? 's' : ''}${deductionNotice}</div>
          <div class="mb-2"><strong>Pack Price:</strong> ${formatCurrency(saleRecord.unitPrice, true)}</div>
          <div class="mb-2 fs-5 fw-bold text-success"><strong>Sale Amount:</strong> ${formatCurrency(saleRecord.saleAmount, true)}</div>
          <hr class="my-2">
          <div class="mb-1 text-muted"><strong>Remaining Stock:</strong> <span class="fw-bold text-navy">${saleRecord.remainingQuantity} ${baseUnit}s</span></div>
          <div class="mb-0 text-muted"><strong>Remaining Stock Value:</strong> <span class="fw-bold text-navy">${formatCurrency(saleRecord.remainingStockValue, true)}</span></div>
        </div>
      `,
      icon: 'success',
      confirmButtonColor: '#10B981',
      confirmButtonText: 'Print Receipt',
      showCancelButton: true,
      cancelButtonText: 'Record Another Sale',
      cancelButtonColor: '#14213D'
    }).then((res) => {
      if (res.isConfirmed) {
        printThermalReceipt(saleRecord);
      }
      // Reload products list
      loadSaleProducts();
      document.getElementById('record-sale-form').reset();
      onProductSelected('');
    });

  } catch (err) {
    Swal.fire({
      title: 'Sale Failed',
      text: err.message || 'Could not record transaction.',
      icon: 'error',
      confirmButtonColor: '#EF4444'
    });
  }
}

/**
 * Printable Thermal Receipt Generator
 */
function printThermalReceipt(sale) {
  const receiptNo = String(sale.receiptNo || sale.id || 'SALE').slice(-6).toUpperCase();
  const unitLabel = sale.unitName ? ` [${sale.unitName}]` : '';
  const baseUnit = sale.baseUnit || 'units';
  const receiptWindow = window.open('', '_blank', 'width=380,height=550');
  if (!receiptWindow) {
    if (window.Swal) {
      Swal.fire({
        title: `Receipt #${receiptNo}`,
        html: `
          <div class="text-start font-monospace p-3 bg-white text-dark rounded border" style="font-size: 13px;">
            <div class="text-center fw-bold fs-6">SMART SHOP RETAIL</div>
            <div class="text-center text-muted small">Kenya Retail POS System</div>
            <div class="border-bottom my-2"></div>
            <div><strong>Receipt #:</strong> ${receiptNo}</div>
            <div><strong>Item:</strong> ${escapeHtml(sale.productName)}${escapeHtml(unitLabel)}</div>
            <div><strong>Quantity:</strong> ${sale.quantitySold} pack(s)</div>
            <div><strong>Total Paid:</strong> ${formatCurrency(sale.saleAmount, true)}</div>
            <div><strong>Remaining Stock:</strong> ${sale.remainingQuantity} ${escapeHtml(baseUnit)}</div>
          </div>
        `,
        confirmButtonText: 'Print',
        confirmButtonColor: '#10B981'
      }).then(() => window.print());
    } else {
      window.print();
    }
    return;
  }
  receiptWindow.document.write(`
    <html>
      <head>
        <title>Receipt #${receiptNo}</title>
        <style>
          body { font-family: monospace; font-size: 12px; margin: 20px; line-height: 1.4; }
          .center { text-align: center; }
          .bold { font-weight: bold; }
          .line { border-bottom: 1px dashed #000; margin: 8px 0; }
          .flex { display: flex; justify-content: space-between; }
        </style>
      </head>
      <body>
        <div class="center bold" style="font-size: 15px;">SMART SHOP RETAIL</div>
        <div class="center">Kenya Retail POS System</div>
        <div class="center">Tel: +254 712 345 678</div>
        <div class="line"></div>
        <div class="flex"><span>Receipt #:</span><span>${receiptNo}</span></div>
        <div class="flex"><span>Date/Time:</span><span>${sale.date || ''} ${sale.time || ''}</span></div>
        <div class="flex"><span>Payment:</span><span>${sale.paymentMethod || 'Cash'}</span></div>
        <div class="line"></div>
        <div class="bold">${sale.productName}</div>
        <div class="small text-muted">${sale.unitName || ''}</div>
        <div class="flex">
          <span>${sale.quantitySold} x ${formatCurrency(sale.unitPrice, false)}</span>
          <span class="bold">${formatCurrency(sale.saleAmount, true)}</span>
        </div>
        <div class="line"></div>
        <div class="flex bold" style="font-size: 14px;">
          <span>TOTAL PAID:</span>
          <span>${formatCurrency(sale.saleAmount, true)}</span>
        </div>
        <div class="line"></div>
        <div class="flex"><span>Remaining Stock:</span><span>${sale.remainingQuantity} ${baseUnit}</span></div>
        <div class="center" style="margin-top: 15px;">
          Asante sana kwa biashara!<br>
          Karibu tena!
        </div>
      </body>
    </html>
  `);
  receiptWindow.document.close();
  receiptWindow.focus();
  setTimeout(() => { receiptWindow.print(); }, 250);
}
