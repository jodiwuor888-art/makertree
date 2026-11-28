/**
 * RECORD SALE CONTROLLER (record-sale.js)
 * Live calculation: Sale Amount = Unit Price × Quantity Sold
 * Prevents quantity exceeding stock, SweetAlert2 rich breakdown modal
 */

let availableProducts = [];
let selectedProduct = null;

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
      const variantDetails = [];
      if (p.size) variantDetails.push(`Size ${p.size}`);
      if (p.color) variantDetails.push(p.color);
      const variantTag = variantDetails.length > 0 ? ` [${variantDetails.join(', ')}]` : '';
      return `
        <option value="${p.id}" data-price="${p.unitPrice}" data-qty="${p.remainingQuantity}">
          ${p.name}${variantTag} (${p.remainingQuantity} in stock @ ${formatCurrency(p.unitPrice, false)})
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
  const qtyInput = document.getElementById('sale-qty-input');
  const form = document.getElementById('record-sale-form');
  const searchFilter = document.getElementById('pos-product-search');

  searchFilter?.addEventListener('input', (e) => {
    renderSaleProductOptions(e.target.value);
  });

  select?.addEventListener('change', (e) => {
    onProductSelected(e.target.value);
  });

  qtyInput?.addEventListener('input', () => {
    calculateSalePreview();
  });

  form?.addEventListener('submit', handleSaleSubmit);
}

let productVariantsList = [];
let selectedVariant = null;

async function onProductSelected(productId) {
  const qtyInput = document.getElementById('sale-qty-input');
  const submitBtn = document.getElementById('btn-submit-sale');
  const infoBox = document.getElementById('product-info-box');
  const variantGroup = document.getElementById('fashion-variant-group');
  const variantSelect = document.getElementById('sale-variant-select');

  selectedVariant = null;
  productVariantsList = [];

  if (!productId) {
    selectedProduct = null;
    qtyInput.disabled = true;
    qtyInput.value = '';
    submitBtn.disabled = true;
    infoBox.classList.add('d-none');
    if (variantGroup) variantGroup.classList.add('d-none');
    resetPreview();
    return;
  }

  selectedProduct = availableProducts.find((p) => String(p.id) === String(productId));
  if (!selectedProduct) return;

  // Check if fashion product or has variants
  if (selectedProduct.isFashionProduct || (selectedProduct.category && isFashionCategory(selectedProduct.category))) {
    try {
      productVariantsList = await window.API.getProductVariants(selectedProduct.id);
      if (productVariantsList && productVariantsList.length > 0) {
        if (variantGroup && variantSelect) {
          variantGroup.classList.remove('d-none');
          variantSelect.innerHTML = '<option value="">-- Choose Size & Colour --</option>' +
            productVariantsList.map(v => 
              `<option value="${v.id}" data-qty="${v.quantity}" data-price="${v.sellingPrice}">
                Size ${escapeHtml(v.size)} (${escapeHtml(v.colour)}) - ${v.quantity} units @ ${formatCurrency(v.sellingPrice)}
              </option>`
            ).join('');
          
          variantSelect.onchange = (e) => {
            const vId = e.target.value;
            selectedVariant = productVariantsList.find(v => String(v.id) === String(vId));
            if (selectedVariant) {
              document.getElementById('info-avail-stock').textContent = `${selectedVariant.quantity} units (Size ${selectedVariant.size})`;
              document.getElementById('info-unit-price').textContent = formatCurrency(selectedVariant.sellingPrice, true);
              qtyInput.max = selectedVariant.quantity;
            } else {
              document.getElementById('info-avail-stock').textContent = `${selectedProduct.remainingQuantity} units`;
              document.getElementById('info-unit-price').textContent = formatCurrency(selectedProduct.unitPrice, true);
              qtyInput.max = selectedProduct.remainingQuantity;
            }
            calculateSalePreview();
          };
        }
      } else {
        if (variantGroup) variantGroup.classList.add('d-none');
      }
    } catch (vErr) {
      console.warn('Could not fetch variants:', vErr);
      if (variantGroup) variantGroup.classList.add('d-none');
    }
  } else {
    if (variantGroup) variantGroup.classList.add('d-none');
  }

  infoBox.classList.remove('d-none');
  document.getElementById('info-avail-stock').textContent = `${selectedProduct.remainingQuantity} units`;
  document.getElementById('info-unit-price').textContent = formatCurrency(selectedProduct.unitPrice, true);

  qtyInput.disabled = false;
  qtyInput.max = selectedProduct.remainingQuantity;
  qtyInput.value = '1';
  submitBtn.disabled = false;

  calculateSalePreview();
}

function isFashionCategory(cat) {
  if (!cat) return false;
  const c = cat.toLowerCase();
  return c.includes('cloth') || c.includes('shoe') || c.includes('wear') || 
         c.includes('jacket') || c.includes('sandal') || c.includes('slipper') || 
         c.includes('handbag') || c.includes('belt') || c.includes('cap') || c.includes('fashion');
}

function calculateSalePreview() {
  if (!selectedProduct) return;

  const qtyInput = document.getElementById('sale-qty-input');
  const feedback = document.getElementById('qty-sale-feedback');
  const submitBtn = document.getElementById('btn-submit-sale');

  const qtySold = parseInt(qtyInput.value, 10) || 0;
  const unitPrice = Number(selectedProduct.unitPrice);
  const currentStock = Number(selectedProduct.remainingQuantity);

  let isInvalid = false;

  // Prevent user from entering quantity greater than available stock
  if (qtySold <= 0) {
    feedback.textContent = 'Quantity must be at least 1 unit.';
    feedback.classList.remove('d-none');
    qtyInput.classList.add('is-invalid');
    isInvalid = true;
  } else if (qtySold > currentStock) {
    feedback.textContent = `Cannot sell ${qtySold} units! Only ${currentStock} available in stock.`;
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
  const remainingQty = Math.max(0, currentStock - (isInvalid ? 0 : qtySold));
  const remainingVal = remainingQty * unitPrice;

  document.getElementById('preview-sale-item').textContent = selectedProduct.name;
  document.getElementById('preview-sale-price').textContent = formatCurrency(unitPrice, true);
  document.getElementById('preview-sale-qty').textContent = `${qtySold} units`;
  document.getElementById('preview-sale-amount').textContent = formatCurrency(saleAmount, true);
  document.getElementById('preview-remaining-qty').textContent = `${remainingQty} units`;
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

  if (isNaN(qtySold) || qtySold <= 0 || qtySold > selectedProduct.remainingQuantity) {
    return;
  }

  try {
    let saleRecord;
    if (selectedVariant) {
      saleRecord = await window.API.recordFashionSale({
        productId: selectedProduct.id,
        variantId: selectedVariant.id,
        quantitySold: qtySold,
        unitPrice: selectedVariant.sellingPrice,
        paymentMethod,
        notes: customerNote
      });
      saleRecord.productName = `${selectedProduct.name} (Size ${selectedVariant.size}, ${selectedVariant.colour})`;
      saleRecord.saleAmount = saleRecord.totalAmount;
      saleRecord.remainingQuantity = selectedProduct.remainingQuantity - qtySold;
      saleRecord.remainingStockValue = saleRecord.remainingQuantity * Number(selectedProduct.unitPrice);
    } else {
      saleRecord = await window.API.recordSale({
        productId: selectedProduct.id,
        quantitySold: qtySold,
        paymentMethod,
        customerNote
      });
    }

    // 8.3 ATTRACTIVE SWEETALERT2 SUCCESS MESSAGE (Exact Example Format)
    await Swal.fire({
      title: 'Sale Recorded Successfully!',
      html: `
        <div class="text-start p-3 bg-light rounded-3 border">
          <div class="mb-2"><strong>Item:</strong> ${saleRecord.productName}</div>
          <div class="mb-2"><strong>Quantity Sold:</strong> ${saleRecord.quantitySold} units</div>
          <div class="mb-2"><strong>Unit Price:</strong> ${formatCurrency(saleRecord.unitPrice, true)}</div>
          <div class="mb-2 fs-5 fw-bold text-success"><strong>Sale Amount:</strong> ${formatCurrency(saleRecord.saleAmount, true)}</div>
          <hr class="my-2">
          <div class="mb-1 text-muted"><strong>Remaining Quantity:</strong> <span class="fw-bold text-navy">${saleRecord.remainingQuantity} units</span></div>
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
            <div><strong>Item:</strong> ${escapeHtml(sale.productName)}</div>
            <div><strong>Quantity:</strong> ${sale.quantitySold} units</div>
            <div><strong>Total Paid:</strong> ${formatCurrency(sale.saleAmount, true)}</div>
            <div><strong>Remaining Stock:</strong> ${sale.remainingQuantity} units</div>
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
        <div class="flex"><span>Remaining Stock:</span><span>${sale.remainingQuantity} units</span></div>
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
