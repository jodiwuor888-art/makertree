/**
 * ADD FASHION ITEM CONTROLLER (add-fashion.js)
 * Implements:
 * - Real-time math preview (Buying Cost, Retail Price, Margin %, Valuations)
 * - Automatic AI Product & Apparel Detection on Typing Pause, Blur, and Enter
 * - Multi-source genuine photo discovery from Pinterest & fashion catalogs
 * - Direct photo upload from phone camera / device
 * - Direct Pinterest Pin URL resolution
 * - Fallback AI image illustration generator
 * - Strict isolation: saves items directly as isFashion=true into database
 */

let debounceTimer = null;
let lastDetectedQuery = '';

document.addEventListener('DOMContentLoaded', () => {
  const nameInput = document.getElementById('fashion-name');
  const catInput = document.getElementById('fashion-category');
  const supplierInput = document.getElementById('fashion-supplier');
  const sizeInput = document.getElementById('fashion-size');
  const colorInput = document.getElementById('fashion-color');
  const descInput = document.getElementById('fashion-description');
  const buyInput = document.getElementById('fashion-buy-price');
  const sellInput = document.getElementById('fashion-sell-price');
  const qtyInput = document.getElementById('fashion-quantity');
  const thresholdInput = document.getElementById('fashion-threshold');
  const imageInput = document.getElementById('fashion-image-url');
  const form = document.getElementById('add-fashion-form');

  // Preview elements
  const previewName = document.getElementById('preview-name');
  const previewCat = document.getElementById('preview-cat');
  const previewVariants = document.getElementById('preview-variants');
  const previewSupplier = document.getElementById('preview-supplier');
  const previewBuy = document.getElementById('preview-buy');
  const previewPrice = document.getElementById('preview-price');
  const previewMargin = document.getElementById('preview-margin');
  const previewQty = document.getElementById('preview-qty');
  const previewThreshold = document.getElementById('preview-threshold');
  const previewTotal = document.getElementById('preview-total');
  const previewCostTotal = document.getElementById('preview-cost-total');
  const previewImageStatus = document.getElementById('preview-image-status');

  function updateLivePreview() {
    const name = nameInput?.value.trim() || '—';
    const cat = catInput?.value || "Men's Clothing";
    const supplier = supplierInput?.value.trim() || '—';
    const size = sizeInput?.value.trim();
    const color = colorInput?.value.trim();

    const buyPrice = parseFloat(buyInput?.value) || 0;
    const sellPrice = parseFloat(sellInput?.value) || 0;
    const qty = parseFloat(qtyInput?.value) || 0;
    const threshold = parseInt(thresholdInput?.value, 10) || 3;

    const totalSell = sellPrice * qty;
    const totalBuy = buyPrice * qty;
    const unitMargin = sellPrice - buyPrice;
    const marginPercent = buyPrice > 0 ? ((unitMargin / buyPrice) * 100).toFixed(1) : 0;

    let variantText = '—';
    if (size && color) {
      variantText = `Size: ${size} | Colour: ${color}`;
    } else if (size) {
      variantText = `Size: ${size}`;
    } else if (color) {
      variantText = `Colour: ${color}`;
    }

    if (previewName) previewName.textContent = name;
    if (previewCat) previewCat.textContent = cat;
    if (previewVariants) previewVariants.textContent = variantText;
    if (previewSupplier) previewSupplier.textContent = supplier;
    if (previewBuy) previewBuy.textContent = buyPrice > 0 ? formatCurrency(buyPrice, true) : 'KSh 0.00';
    if (previewPrice) previewPrice.textContent = sellPrice > 0 ? formatCurrency(sellPrice, true) : 'KSh 0.00';
    if (previewMargin) {
      if (sellPrice > 0 && buyPrice > 0) {
        previewMargin.textContent = `${formatCurrency(unitMargin, true)} (${marginPercent}%)`;
        previewMargin.className = unitMargin >= 0 ? 'calc-value text-success' : 'calc-value text-danger';
      } else {
        previewMargin.textContent = 'KSh 0.00 (0%)';
        previewMargin.className = 'calc-value text-muted';
      }
    }
    if (previewQty) previewQty.textContent = qty > 0 ? `${qty} pieces` : '0 pieces';
    if (previewThreshold) previewThreshold.textContent = `${threshold} pieces`;
    if (previewTotal) previewTotal.textContent = totalSell > 0 ? formatCurrency(totalSell, true) : 'KSh 0.00';
    if (previewCostTotal) previewCostTotal.textContent = `Total Cost: ${formatCurrency(totalBuy, true)}`;

    if (previewImageStatus) {
      const imgData = window.AIProduct?.getImageData();
      const directUrl = imageInput?.value?.trim();
      if (imgData?.sourceType) {
        previewImageStatus.textContent = `Photo: ${imgData.sourceName || imgData.sourceType}`;
        previewImageStatus.className = 'calc-value text-success small';
      } else if (directUrl) {
        previewImageStatus.textContent = 'Photo: Linked URL';
        previewImageStatus.className = 'calc-value text-success small';
      } else {
        previewImageStatus.textContent = 'Photo: None';
        previewImageStatus.className = 'calc-value text-info small';
      }
    }
  }

  window.updateLivePreview = updateLivePreview;

  // ============================================================
  // AUTOMATIC AI DETECTION ON TYPING PAUSE (DEBOUNCED, BLUR, ENTER)
  // ============================================================
  function triggerFashionDetection() {
    const val = nameInput?.value.trim();
    if (val && val.length >= 2 && val !== lastDetectedQuery) {
      lastDetectedQuery = val;
      if (window.AIProduct) {
        window.AIProduct.autoDetect(val);
      }
    }
  }

  nameInput?.addEventListener('input', () => {
    updateLivePreview();
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      triggerFashionDetection();
    }, 700);
  });

  nameInput?.addEventListener('blur', () => {
    clearTimeout(debounceTimer);
    triggerFashionDetection();
  });

  nameInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(debounceTimer);
      triggerFashionDetection();
      buyInput?.focus();
    }
  });

  catInput?.addEventListener('change', updateLivePreview);
  supplierInput?.addEventListener('input', updateLivePreview);
  sizeInput?.addEventListener('input', updateLivePreview);
  colorInput?.addEventListener('input', updateLivePreview);
  buyInput?.addEventListener('input', updateLivePreview);
  sellInput?.addEventListener('input', updateLivePreview);
  qtyInput?.addEventListener('input', updateLivePreview);
  thresholdInput?.addEventListener('input', updateLivePreview);
  imageInput?.addEventListener('input', updateLivePreview);

  updateLivePreview();
  initFashionSellingUnitsManager();

  // Form Submission
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const name = nameInput.value.trim();
    const category = catInput.value;
    const supplier = supplierInput.value.trim();
    const size = sizeInput.value.trim();
    const color = colorInput.value.trim();
    const description = descInput.value.trim();
    const buyingPrice = parseFloat(buyInput.value) || 0;
    const unitPrice = parseFloat(sellInput.value) || 0;
    const initialQuantity = parseInt(qtyInput.value, 10) || 0;
    const minStockThreshold = parseInt(thresholdInput.value, 10) || 3;
    const directImageUrl = imageInput.value.trim();

    // Validation
    let hasError = false;
    if (!name) {
      document.getElementById('name-feedback')?.classList.remove('d-none');
      nameInput.classList.add('is-invalid');
      hasError = true;
    } else {
      document.getElementById('name-feedback')?.classList.add('d-none');
      nameInput.classList.remove('is-invalid');
    }

    if (unitPrice <= 0) {
      document.getElementById('sell-feedback')?.classList.remove('d-none');
      sellInput.classList.add('is-invalid');
      hasError = true;
    } else {
      document.getElementById('sell-feedback')?.classList.add('d-none');
      sellInput.classList.remove('is-invalid');
    }

    if (initialQuantity < 1) {
      document.getElementById('qty-feedback')?.classList.remove('d-none');
      qtyInput.classList.add('is-invalid');
      hasError = true;
    } else {
      document.getElementById('qty-feedback')?.classList.add('d-none');
      qtyInput.classList.remove('is-invalid');
    }

    if (hasError) return;

    // Retrieve AI & Pinterest Image details
    const imgData = window.AIProduct?.getImageData();
    const finalImageUrl = imgData?.base64 ? '' : (imgData?.url || directImageUrl || '');
    const finalImageSource = imgData?.source || (directImageUrl ? 'MANUAL' : null);
    const finalImageType = imgData?.sourceType || 'RETRIEVED';
    const finalImageApproved = document.getElementById('check-product-approval')?.checked ?? (!!imgData || !!directImageUrl);

    const payload = {
      name,
      category,
      brand: supplier || 'Fashion',
      supplier,
      size,
      color,
      description,
      buyingPrice,
      unitPrice,
      initialQuantity,
      remainingQuantity: initialQuantity,
      minStockThreshold,
      // Image payload
      imageUrl: finalImageUrl,
      imageSource: finalImageSource,
      imageType: finalImageType,
      imageSourceUrl: imgData?.sourceUrl || (finalImageUrl.startsWith('http') ? finalImageUrl : null),
      pinterestPinUrl: document.getElementById('product-pinterest-pin-url')?.value || imgData?.pinUrl || null,
      creatorAttribution: document.getElementById('product-creator-attribution')?.value || imgData?.creatorAttribution || null,
      imageLicense: document.getElementById('product-image-license')?.value || imgData?.imageLicense || null,
      imageApprovalStatus: finalImageApproved ? 'APPROVED' : 'PENDING',
      productApprovalStatus: 'APPROVED',
      imageApproved: finalImageApproved,
      imageBase64: imgData?.base64 || null,
      isFashion: true,
      isFashionProduct: true,
      baseUnit: document.getElementById('fashion-base-unit')?.value || 'Piece',
      sellingUnits: getFashionSellingUnitsPayload()
    };

    const submitBtn = document.getElementById('btn-save-fashion');
    try {
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Saving to Fashion Stock…';
      }

      await window.API.createProduct(payload);

      let imgPreviewTag = '';
      if (imgData?.base64 || finalImageUrl) {
        imgPreviewTag = `
          <div class="text-center my-2">
            <img src="${imgData?.base64 || finalImageUrl}" style="max-height:120px; border-radius:10px; border:1px solid #334155;">
          </div>
        `;
      }

      await Swal.fire({
        icon: 'success',
        title: 'Fashion Item Saved!',
        html: `
          <div class="text-start">
            ${imgPreviewTag}
            <p class="mb-2"><strong>${escapeHtml(name)}</strong> has been registered into the <strong>Clothing &amp; Fashion Inventory</strong>.</p>
            <ul class="list-unstyled small text-muted">
              <li>• Category: ${escapeHtml(category)}</li>
              <li>• Size: ${escapeHtml(size || 'Standard')} | Colour: ${escapeHtml(color || 'Standard')}</li>
              <li>• Buying Price: ${formatCurrency(buyingPrice, true)} | Selling Price: ${formatCurrency(unitPrice, true)}</li>
              <li>• Initial Stock: ${initialQuantity} pieces</li>
            </ul>
          </div>
        `,
        confirmButtonText: 'Go to Fashion Stock',
        showCancelButton: true,
        cancelButtonText: 'Register Another'
      }).then((result) => {
        if (result.isConfirmed) {
          window.location.href = 'fashion.html';
        } else {
          form.reset();
          qtyInput.value = '10';
          thresholdInput.value = '3';
          window.AIProduct?.clearImage();
          updateLivePreview();
        }
      });

    } catch (err) {
      Swal.fire('Error', err.message || 'Failed to save fashion product.', 'error');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="bi bi-check2-circle fs-5"></i><span>Save Fashion Item</span>';
      }
    }
  });
});

// ============================================================
// FASHION IMAGE ACTION HELPERS
// ============================================================

function searchFashionPinterest() {
  const name = document.getElementById('fashion-name')?.value.trim();
  if (!name) {
    Swal.fire('Apparel Name Required', 'Please enter a clothing or shoe name first to search Pinterest.', 'warning');
    return;
  }
  if (window.AIProduct) {
    window.AIProduct.searchPinterestImage(name, true);
  }
}

async function manualGenerateFashionAiIllustration() {
  const name = document.getElementById('fashion-name')?.value.trim();
  const desc = document.getElementById('fashion-description')?.value.trim();

  if (!name) {
    Swal.fire('Apparel Name Required', 'Enter a clothing or shoe name to generate an AI illustration.', 'warning');
    return;
  }

  Swal.fire({
    title: 'Generating Fashion Illustration...',
    html: `Creating high-resolution AI illustration for <strong>${escapeHtml(name)}</strong>...`,
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });

  try {
    if (window.AIProduct) {
      await window.AIProduct.generateImage(name, desc);
      Swal.close();
      if (typeof window.updateLivePreview === 'function') window.updateLivePreview();
    }
  } catch (err) {
    Swal.fire('AI Illustration Notice', err.message || 'Could not generate illustration. You can upload a photo or search Pinterest.', 'info');
  }
}

function handleFashionPhotoUpload(input) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];

  if (!file.type.startsWith('image/')) {
    Swal.fire('Invalid File', 'Please select an image file (PNG, JPG, WebP).', 'warning');
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    Swal.fire('File Too Large', 'Please upload a photo smaller than 5MB.', 'warning');
    return;
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    const base64 = e.target.result;
    if (window.AIProduct) {
      window.AIProduct.setManualUploadedImage(base64, file.name);
      if (typeof window.updateLivePreview === 'function') window.updateLivePreview();
    }
  };
  reader.readAsDataURL(file);
}

// ============================================================
// FASHION MULTIPLE SELLING UNITS & PACK PRICING CONTROLLER
// ============================================================
let customFashionSellingUnits = [];

function initFashionSellingUnitsManager() {
  const tbody = document.getElementById('selling-units-tbody');
  const addBtn = document.getElementById('btn-add-unit-row');
  const baseUnitSelect = document.getElementById('fashion-base-unit');
  const priceInput = document.getElementById('fashion-sell-price');

  function renderRows() {
    if (!tbody) return;
    const baseUnit = baseUnitSelect ? baseUnitSelect.value : 'Piece';
    const basePrice = parseFloat(priceInput ? priceInput.value : 0) || 0;
    const baseLabel = document.getElementById('base-unit-label');
    if (baseLabel) baseLabel.textContent = `${baseUnit}s`;

    let html = `
      <tr class="table-light">
        <td>
          <div class="fw-semibold text-dark">Single ${escapeHtml(baseUnit)} <span class="badge bg-primary bg-opacity-10 text-primary ms-1">Base Unit</span></div>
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

    customFashionSellingUnits.forEach((unit, idx) => {
      html += `
        <tr>
          <td>
            <input type="text" class="form-control form-control-sm unit-name-input" data-idx="${idx}" value="${escapeHtml(unit.unitName)}" placeholder="e.g. Pack of 3, Half Dozen, Bale (50 pcs)">
          </td>
          <td>
            <div class="input-group input-group-sm">
              <input type="number" step="any" min="0.001" class="form-control form-control-sm unit-factor-input" data-idx="${idx}" value="${unit.conversionFactor}" placeholder="e.g. 3">
              <span class="input-group-text bg-light small">${escapeHtml(baseUnit)}s</span>
            </div>
          </td>
          <td>
            <div class="input-group input-group-sm">
              <span class="input-group-text bg-light">KSh</span>
              <input type="number" step="any" min="0" class="form-control form-control-sm unit-price-input fw-bold" data-idx="${idx}" value="${unit.sellingPrice}" placeholder="e.g. 4800">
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

    // Attach row events
    tbody.querySelectorAll('.unit-name-input').forEach(inp => {
      inp.addEventListener('input', (e) => {
        const i = parseInt(e.target.dataset.idx, 10);
        if (customFashionSellingUnits[i]) customFashionSellingUnits[i].unitName = e.target.value;
      });
    });
    tbody.querySelectorAll('.unit-factor-input').forEach(inp => {
      inp.addEventListener('input', (e) => {
        const i = parseInt(e.target.dataset.idx, 10);
        if (customFashionSellingUnits[i]) customFashionSellingUnits[i].conversionFactor = parseFloat(e.target.value) || 1;
      });
    });
    tbody.querySelectorAll('.unit-price-input').forEach(inp => {
      inp.addEventListener('input', (e) => {
        const i = parseInt(e.target.dataset.idx, 10);
        if (customFashionSellingUnits[i]) customFashionSellingUnits[i].sellingPrice = parseFloat(e.target.value) || 0;
      });
    });
    tbody.querySelectorAll('.btn-del-unit').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const i = parseInt(e.currentTarget.dataset.idx, 10);
        customFashionSellingUnits.splice(i, 1);
        renderRows();
      });
    });
  }

  addBtn?.addEventListener('click', () => {
    const baseUnit = baseUnitSelect ? baseUnitSelect.value : 'Piece';
    const basePrice = parseFloat(priceInput ? priceInput.value : 0) || 0;
    const isFirst = customFashionSellingUnits.length === 0;
    const factor = isFirst ? 3 : 12;
    const discount = isFirst ? 0.95 : 0.90;
    customFashionSellingUnits.push({
      unitName: isFirst ? `Pack of 3 (${baseUnit}s)` : `Dozen (12 ${baseUnit}s)`,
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

function getFashionSellingUnitsPayload() {
  const baseUnit = document.getElementById('fashion-base-unit')?.value || 'Piece';
  const basePrice = parseFloat(document.getElementById('fashion-sell-price')?.value || 0) || 0;

  const result = [
    {
      unitName: `Single ${baseUnit}`,
      conversionFactor: 1.0,
      sellingPrice: basePrice,
      isBaseUnit: true
    }
  ];

  customFashionSellingUnits.forEach(u => {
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
