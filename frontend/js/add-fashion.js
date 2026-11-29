/**
 * ADD FASHION ITEM CONTROLLER (add-fashion.js)
 * Real-time math preview:
 * - Total Retail Valuation = Selling Price × Quantity
 * - Total Cost Valuation = Buying Price × Quantity
 * - Unit Margin & Profit % Calculation
 * - Saves item directly as isFashion=true into database
 */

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
  }

  nameInput?.addEventListener('input', updateLivePreview);
  catInput?.addEventListener('change', updateLivePreview);
  supplierInput?.addEventListener('input', updateLivePreview);
  sizeInput?.addEventListener('input', updateLivePreview);
  colorInput?.addEventListener('input', updateLivePreview);
  buyInput?.addEventListener('input', updateLivePreview);
  sellInput?.addEventListener('input', updateLivePreview);
  qtyInput?.addEventListener('input', updateLivePreview);
  thresholdInput?.addEventListener('input', updateLivePreview);

  updateLivePreview();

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
    const imageUrl = imageInput.value.trim();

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
      imageUrl: imageUrl || null,
      isFashion: true,
      isFashionProduct: true
    };

    const submitBtn = document.getElementById('btn-save-fashion');
    try {
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Saving to Fashion Stock…';
      }

      await window.API.createProduct(payload);

      await Swal.fire({
        icon: 'success',
        title: 'Fashion Item Saved!',
        html: `
          <div class="text-start">
            <p class="mb-2"><strong>${escapeHtml(name)}</strong> has been registered into the <strong>Clothing &amp; Fashion Inventory</strong>.</p>
            <ul class="list-unstyled small text-muted">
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
