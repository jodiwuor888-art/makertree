/**
 * ADVANCED ADD ITEM CONTROLLER (add-item.js)
 * Real-time math preview: Total Amount = Unit Price × Quantity
 * Automatic Debounced AI Product Detection on Typing Pause, Blur, and Enter
 * Multi-Source Product Image Retrieval & Fallback
 */

let debounceTimer = null;
let lastDetectedQuery = '';

document.addEventListener('DOMContentLoaded', () => {
  const nameInput = document.getElementById('item-name');
  const catInput = document.getElementById('item-category');
  const subcatInput = document.getElementById('item-subcategory');
  const brandInput = document.getElementById('item-brand');
  const packInput = document.getElementById('item-packaging');
  const descInput = document.getElementById('ai-suggested-description');
  const priceInput = document.getElementById('unit-price');
  const qtyInput = document.getElementById('initial-quantity');
  const thresholdInput = document.getElementById('min-stock-threshold');
  const expiryInput = document.getElementById('expiry-date');
  const form = document.getElementById('add-item-form');

  // Preview elements
  const previewName = document.getElementById('preview-name');
  const previewCat = document.getElementById('preview-cat');
  const previewBrand = document.getElementById('preview-brand');
  const previewPrice = document.getElementById('preview-price');
  const previewQty = document.getElementById('preview-qty');
  const previewThreshold = document.getElementById('preview-threshold');
  const previewTotal = document.getElementById('preview-total');

  function updateLivePreview() {
    const name = nameInput?.value.trim() || '—';
    const cat = catInput?.value || 'General';
    const subcat = subcatInput?.value.trim();
    const brand = brandInput?.value.trim();
    const pack = packInput?.value.trim();

    const price = parseFloat(priceInput?.value) || 0;
    const qty = parseFloat(qtyInput?.value) || 0;
    const threshold = parseInt(thresholdInput?.value, 10) || 5;
    const total = price * qty;

    if (previewName) previewName.textContent = name;
    if (previewCat) previewCat.textContent = subcat ? `${cat} › ${subcat}` : cat;
    if (previewBrand) previewBrand.textContent = (brand || pack) ? `${brand || 'Generic'} (${pack || 'Standard'})` : 'Standard Package';
    if (previewPrice) previewPrice.textContent = price > 0 ? formatCurrency(price, true) : 'KSh 0.00';
    if (previewQty) previewQty.textContent = qty > 0 ? `${qty} units` : '0 units';
    if (previewThreshold) previewThreshold.textContent = `${threshold} units`;
    if (previewTotal) previewTotal.textContent = total > 0 ? formatCurrency(total, true) : 'KSh 0.00';
  }

  window.updateLivePreview = updateLivePreview;

  // ============================================================
  // AUTOMATIC AI PRODUCT DETECTION (DEBOUNCED, BLUR, ENTER)
  // ============================================================

  function triggerDetection() {
    const val = nameInput.value.trim();
    if (val.length >= 2 && val !== lastDetectedQuery) {
      lastDetectedQuery = val;
      if (window.AIProduct) {
        window.AIProduct.autoDetect(val);
      }
    }
  }

  // 1. Debounced on input (700ms pause)
  nameInput?.addEventListener('input', () => {
    updateLivePreview();
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      triggerDetection();
    }, 700);
  });

  // 2. On Blur (loss of focus)
  nameInput?.addEventListener('blur', () => {
    clearTimeout(debounceTimer);
    triggerDetection();
  });

  // 3. On Enter Key
  nameInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(debounceTimer);
      triggerDetection();
      priceInput?.focus();
    }
  });

  catInput?.addEventListener('change', updateLivePreview);
  subcatInput?.addEventListener('input', updateLivePreview);
  brandInput?.addEventListener('input', updateLivePreview);
  packInput?.addEventListener('input', updateLivePreview);
  priceInput?.addEventListener('input', updateLivePreview);
  qtyInput?.addEventListener('input', updateLivePreview);
  thresholdInput?.addEventListener('input', updateLivePreview);

  // Initial calculation render
  updateLivePreview();
  initSellingUnitsManager();

  // ============================================================
  // FORM SUBMISSION (USER REVIEW & FINAL CONFIRMATION)
  // ============================================================

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (!window.API.isAdmin()) {
      Swal.fire('Unauthorized', 'Cashiers are not authorized to register stock items. Please sign in as Administrator.', 'error');
      return;
    }

    const name = nameInput.value.trim();
    const category = catInput.value;
    const subcategory = subcatInput.value.trim();
    const brand = brandInput.value.trim();
    const packagingType = packInput.value.trim();
    const description = descInput.value.trim();
    const unitPrice = parseFloat(priceInput.value);
    const initialQuantity = parseInt(qtyInput.value, 10);
    const minStockThreshold = parseInt(thresholdInput.value, 10) || 5;
    const expiryDate = expiryInput.value ? expiryInput.value : null;

    // Image details from AIProduct module & inputs
    const imgData = window.AIProduct?.getImageData();
    const imageUrl = document.getElementById('product-image-url')?.value || '';
    const imageSource = document.getElementById('product-image-source')?.value || null;
    const imageType = document.getElementById('product-image-type')?.value || 'RETRIEVED';
    const imageSourceUrl = document.getElementById('product-image-source-url')?.value || '';
    const imageApproved = document.getElementById('product-image-approved')?.value === 'true';

    let isValid = true;

    if (!name) {
      document.getElementById('name-feedback').classList.remove('d-none');
      nameInput.classList.add('is-invalid');
      isValid = false;
    } else {
      document.getElementById('name-feedback').classList.add('d-none');
      nameInput.classList.remove('is-invalid');
    }

    if (isNaN(unitPrice) || unitPrice <= 0) {
      document.getElementById('price-feedback').classList.remove('d-none');
      priceInput.classList.add('is-invalid');
      isValid = false;
    } else {
      document.getElementById('price-feedback').classList.add('d-none');
      priceInput.classList.remove('is-invalid');
    }

    if (isNaN(initialQuantity) || initialQuantity <= 0) {
      document.getElementById('qty-feedback').classList.remove('d-none');
      qtyInput.classList.add('is-invalid');
      isValid = false;
    } else {
      document.getElementById('qty-feedback').classList.add('d-none');
      qtyInput.classList.remove('is-invalid');
    }

    if (!isValid) return;

    // Check if duplicate or highly similar products were detected before final submit
    const currentAnalysis = window.AIProduct?.getLastAnalysis();
    if (currentAnalysis && currentAnalysis.isDuplicate && Array.isArray(currentAnalysis.duplicateProducts) && currentAnalysis.duplicateProducts.length > 0) {
      const topMatch = currentAnalysis.duplicateProducts[0];
      const matchScore = Math.round(topMatch.similarityScore || 75);
      const isExact = matchScore >= 85 || topMatch.riskLevel === 'EXACT_DUPLICATE';

      const dupConfirm = await Swal.fire({
        title: isExact ? 'Potential Duplicate Detected!' : 'Similar Product in Catalogue!',
        html: `
          <div class="text-start p-3 bg-danger-subtle rounded border border-danger-subtle mb-3">
            <div class="fw-bold text-danger mb-1">
              <i class="bi bi-shield-exclamation me-1"></i> ${isExact ? 'Duplicate Entry Alert' : 'High Similarity Alert'} (${matchScore}% Match)
            </div>
            <div class="small text-dark mb-2">
              An existing item matches this product's name, brand, or packaging:
            </div>
            <div class="p-2 bg-white rounded border">
              <div class="fw-bold text-navy">${topMatch.name}</div>
              <div class="small text-secondary">
                ${topMatch.category || 'General'}${topMatch.brand ? ` • ${topMatch.brand}` : ''}${topMatch.packagingType ? ` • ${topMatch.packagingType}` : ''}
              </div>
              <div class="small text-danger fw-semibold mt-1">
                Current Stock: ${topMatch.remainingQuantity != null ? topMatch.remainingQuantity : 0} units | Price: KSh ${(topMatch.unitPrice || 0).toLocaleString()}
              </div>
            </div>
          </div>
          <p class="small text-muted mb-0">
            ${isExact ? 'Creating duplicates can cause inventory discrepancies. Are you sure you want to register this as a separate product?' : 'Do you wish to continue registering this new item anyway?'}
          </p>
        `,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#EF4444',
        cancelButtonColor: '#64748B',
        confirmButtonText: 'Yes, Register Anyway',
        cancelButtonText: 'Cancel & Review'
      });

      if (!dupConfirm.isConfirmed) {
        return;
      }
    }

    const payload = {
      name,
      category,
      subcategory,
      brand,
      packagingType,
      description,
      unitPrice,
      initialQuantity,
      minStockThreshold,
      expiryDate,
      // Image data
      imageUrl: imgData?.base64 ? '' : (imgData?.url || imageUrl || ''),
      imageSource: imageSource || (imgData?.source || 'MANUAL'),
      imageType: imageType || 'RETRIEVED',
      imageSourceUrl: imageSourceUrl || (imgData?.sourceUrl || ''),
      pinterestPinUrl: document.getElementById('product-pinterest-pin-url')?.value || imgData?.pinUrl || (imageSourceUrl.includes('pinterest.com') ? imageSourceUrl : null),
      creatorAttribution: document.getElementById('product-creator-attribution')?.value || imgData?.creatorAttribution || null,
      imageLicense: document.getElementById('product-image-license')?.value || imgData?.imageLicense || null,
      imageApprovalStatus: document.getElementById('check-product-approval')?.checked ? 'APPROVED' : 'PENDING',
      productApprovalStatus: document.getElementById('check-product-approval')?.checked ? 'APPROVED' : 'PENDING',
      imageApproved: document.getElementById('check-product-approval')?.checked ?? (imageApproved || !!imgData),
      imageBase64: imgData?.base64 || null,
      baseUnit: document.getElementById('base-unit')?.value || 'Piece',
      sellingUnits: getSellingUnitsPayload(),
      aiSuggestedCategory: window.AIProduct?.getLastAnalysis()?.suggestedCategory || null,
      aiSuggestedDescription: window.AIProduct?.getLastAnalysis()?.description || null
    };

    try {
      const submitBtn = document.getElementById('btn-save-product');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Saving to Database…';
      }

      const created = await window.API.createProduct(payload);
      const totalVal = unitPrice * initialQuantity;

      // Build confirmation preview image
      let imgTag = '';
      const displaySrc = imgData?.base64 || imgData?.url || imageUrl;
      if (displaySrc) {
        imgTag = `
          <div class="text-center mb-3">
            <img src="${displaySrc}" alt="${created.name}" style="max-height:120px;border-radius:10px;border:1px solid #e2e8f0;box-shadow:0 4px 12px rgba(0,0,0,0.08);">
            <div style="font-size:0.75rem;color:#64748B;margin-top:0.35rem;">
              <span class="badge ${imageType === 'AI_GENERATED' ? 'bg-primary-subtle text-primary' : 'bg-warning-subtle text-warning-emphasis'}">
                ${imageType === 'AI_GENERATED' ? 'AI-Generated Illustration' : 'Genuine Retrieved Photo'}
              </span>
            </div>
          </div>
        `;
      }

      await Swal.fire({
        title: 'Product Confirmed & Registered!',
        html: `
          ${imgTag}
          <div class="text-start p-3 bg-light rounded border">
            <p class="mb-1"><strong>Item Name:</strong> ${created.name}</p>
            <p class="mb-1"><strong>Category:</strong> ${created.category} ${created.subcategory ? `› ${created.subcategory}` : ''}</p>
            ${created.brand ? `<p class="mb-1"><strong>Brand:</strong> ${created.brand}</p>` : ''}
            <p class="mb-1"><strong>Unit Selling Price:</strong> ${formatCurrency(created.unitPrice, true)}</p>
            <p class="mb-1"><strong>Initial Stock Quantity:</strong> ${created.initialQuantity} units</p>
            <p class="mb-1 text-warning"><strong>Min Stock Alert:</strong> ${created.minStockThreshold} units</p>
            ${created.expiryDate ? `<p class="mb-1 text-danger"><strong>Expiry Date:</strong> ${created.expiryDate}</p>` : ''}
            <hr class="my-2">
            <p class="mb-0 text-success fs-6 fw-bold"><strong>Total Stock Value:</strong> ${formatCurrency(totalVal, true)}</p>
          </div>
        `,
        icon: 'success',
        confirmButtonColor: '#10B981',
        confirmButtonText: 'View Stock Inventory',
        showCancelButton: true,
        cancelButtonText: 'Register Another Product',
        cancelButtonColor: '#64748B'
      }).then((result) => {
        if (result.isConfirmed) {
          window.location.href = 'stock.html';
        } else {
          form.reset();
          thresholdInput.value = '5';
          lastDetectedQuery = '';
          window.AIProduct?.clearImage();
          window.AIProduct?.updateStatus('Type a product name to auto-detect details & image...', 'idle');
          document.getElementById('ai-duplicate-alert').style.display = 'none';
          updateLivePreview();
        }
      });

    } catch (err) {
      Swal.fire({
        title: 'Registration Error',
        text: err.message || 'Failed to save product record',
        icon: 'error',
        confirmButtonColor: '#EF4444'
      });
    } finally {
      const submitBtn = document.getElementById('btn-save-product');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="bi bi-check2-circle fs-5"></i><span>Save Stock Item</span>';
      }
    }
  });
});

/**
 * Handle manual photo upload
 */
function handlePhotoUpload(input) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];

  if (file.size > 8 * 1024 * 1024) {
    Swal.fire('File Too Large', 'Please choose an image under 8MB.', 'warning');
    input.value = '';
    return;
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    if (window.AIProduct) {
      window.AIProduct.setUploadedImage(e.target.result, file.name);
    }
  };
  reader.readAsDataURL(file);
}

/**
 * Trigger manual AI illustration generation
 */
async function manualGenerateAiIllustration() {
  const name = document.getElementById('item-name')?.value.trim();
  const desc = document.getElementById('ai-suggested-description')?.value.trim() || '';

  if (!name) {
    Swal.fire('Product Name Required', 'Please enter a product name first.', 'warning');
    return;
  }

  if (window.AIProduct) {
    window.AIProduct.updateStatus(`Generating AI illustration for "${name}"...`, 'loading');
    try {
      await window.AIProduct.generateImage(name, desc);
      window.AIProduct.updateStatus('AI illustration generated.', 'success');
      showToast('AI illustration generated', 'success');
    } catch (err) {
      window.AIProduct.updateStatus('AI illustration unavailable. Upload a photo or search Pinterest.', 'warning');
      showToast(err.message || 'AI illustration unavailable', 'info');
    }
  }
}

// ============================================================
// MULTIPLE SELLING UNITS & PACK PRICING CONTROLLER
// ============================================================
let customSellingUnits = [];

function initSellingUnitsManager() {
  const tbody = document.getElementById('selling-units-tbody');
  const addBtn = document.getElementById('btn-add-unit-row');
  const baseUnitSelect = document.getElementById('base-unit');
  const priceInput = document.getElementById('unit-price');

  function renderRows() {
    if (!tbody) return;
    const baseUnit = baseUnitSelect ? baseUnitSelect.value : 'Piece';
    const basePrice = parseFloat(priceInput ? priceInput.value : 0) || 0;
    const baseLabel = document.getElementById('base-unit-label');
    if (baseLabel) baseLabel.textContent = `${baseUnit}s`;

    let html = `
      <tr class="table-light">
        <td>
          <div class="fw-semibold text-dark">Single ${escapeHtml(baseUnit)} <span class="badge bg-success bg-opacity-10 text-success ms-1">Base Unit</span></div>
        </td>
        <td>
          <input type="number" class="form-control form-control-sm" value="1" disabled readonly>
        </td>
        <td>
          <div class="input-group input-group-sm">
            <span class="input-group-text bg-light">KSh</span>
            <input type="number" class="form-control form-control-sm fw-bold" id="base-unit-row-price" value="${basePrice}" disabled readonly>
          </div>
        </td>
        <td class="text-center text-muted small">—</td>
      </tr>
    `;

    customSellingUnits.forEach((unit, idx) => {
      html += `
        <tr>
          <td>
            <input type="text" class="form-control form-control-sm unit-name-input" data-idx="${idx}" value="${escapeHtml(unit.unitName)}" placeholder="e.g. Dozen, Carton (24 pcs), 500g">
          </td>
          <td>
            <div class="input-group input-group-sm">
              <input type="number" step="any" min="0.001" class="form-control form-control-sm unit-factor-input" data-idx="${idx}" value="${unit.conversionFactor}" placeholder="e.g. 12">
              <span class="input-group-text bg-light small">${escapeHtml(baseUnit)}s</span>
            </div>
          </td>
          <td>
            <div class="input-group input-group-sm">
              <span class="input-group-text bg-light">KSh</span>
              <input type="number" step="any" min="0" class="form-control form-control-sm unit-price-input fw-bold" data-idx="${idx}" value="${unit.sellingPrice}" placeholder="e.g. 540">
            </div>
          </td>
          <td class="text-center">
            <button type="button" class="btn btn-sm btn-outline-danger py-0 px-1 btn-del-unit" data-idx="${idx}" title="Remove this pack option">
              <i class="bi bi-trash"></i>
            </button>
          </td>
        </tr>
      `;
    });

    tbody.innerHTML = html;

    // Attach row listeners
    tbody.querySelectorAll('.unit-name-input').forEach(inp => {
      inp.addEventListener('input', (e) => {
        const i = parseInt(e.target.dataset.idx, 10);
        if (customSellingUnits[i]) customSellingUnits[i].unitName = e.target.value;
      });
    });
    tbody.querySelectorAll('.unit-factor-input').forEach(inp => {
      inp.addEventListener('input', (e) => {
        const i = parseInt(e.target.dataset.idx, 10);
        if (customSellingUnits[i]) customSellingUnits[i].conversionFactor = parseFloat(e.target.value) || 1;
      });
    });
    tbody.querySelectorAll('.unit-price-input').forEach(inp => {
      inp.addEventListener('input', (e) => {
        const i = parseInt(e.target.dataset.idx, 10);
        if (customSellingUnits[i]) customSellingUnits[i].sellingPrice = parseFloat(e.target.value) || 0;
      });
    });
    tbody.querySelectorAll('.btn-del-unit').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const i = parseInt(e.currentTarget.dataset.idx, 10);
        customSellingUnits.splice(i, 1);
        renderRows();
      });
    });
  }

  addBtn?.addEventListener('click', () => {
    const baseUnit = baseUnitSelect ? baseUnitSelect.value : 'Piece';
    const basePrice = parseFloat(priceInput ? priceInput.value : 0) || 0;
    const isFirst = customSellingUnits.length === 0;
    const factor = isFirst ? 12 : 24;
    const discount = isFirst ? 0.95 : 0.90;
    customSellingUnits.push({
      unitName: isFirst ? `Dozen (12 ${baseUnit}s)` : `Carton (24 ${baseUnit}s)`,
      conversionFactor: factor,
      sellingPrice: (basePrice * factor * discount).toFixed(0),
      isBaseUnit: false
    });
    renderRows();
  });

  baseUnitSelect?.addEventListener('change', renderRows);
  priceInput?.addEventListener('input', () => {
    const basePriceInput = document.getElementById('base-unit-row-price');
    if (basePriceInput) basePriceInput.value = priceInput.value;
  });

  renderRows();
}

function getSellingUnitsPayload() {
  const baseUnit = document.getElementById('base-unit')?.value || 'Piece';
  const basePrice = parseFloat(document.getElementById('unit-price')?.value || 0) || 0;

  const result = [
    {
      unitName: `Single ${baseUnit}`,
      conversionFactor: 1.0,
      sellingPrice: basePrice,
      isBaseUnit: true
    }
  ];

  customSellingUnits.forEach(u => {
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
