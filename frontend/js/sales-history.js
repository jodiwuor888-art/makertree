/**
 * ADVANCED SALES HISTORY CONTROLLER (sales-history.js)
 * Filtering, CSV export, receipt re-print, and authorized sale reversals with stock restoration
 */

let allSales = [];
let currentSalesPage = 1;
const salesPerPage = 10;
let currentSalesTypeFilter = 'ALL';

function setSalesTypeFilter(type) {
  currentSalesTypeFilter = type;
  currentSalesPage = 1;
  document.getElementById('btn-sales-filter-all')?.classList.toggle('active', type === 'ALL');
  document.getElementById('btn-sales-filter-general')?.classList.toggle('active', type === 'GENERAL');
  document.getElementById('btn-sales-filter-fashion')?.classList.toggle('active', type === 'FASHION');
  renderSalesView();
}

function checkIsFashionSale(s) {
  if (!s) return false;
  if (s.isFashion === false && s.isFashionProduct === false) return false;
  if (s.isFashion === true || s.isFashionProduct === true) return true;
  const cat = (s.category || '').toLowerCase();
  const fashionKeywords = ['cloth','shoe','wear','jacket','sandal','fashion','trouser','shirt','dress','sneaker','handbag','backpack','belt','apparel','boot','heel','skirt','hoodie','coat'];
  return fashionKeywords.some(k => cat.includes(k));
}

document.addEventListener('DOMContentLoaded', async () => {
  await loadSalesData();
  setupFilterListeners();
  window.addEventListener('shop:role-changed', () => {
    renderSalesView();
  });
  window.addEventListener('shop:backend-online', async () => {
    await loadSalesData();
  });
  window.addEventListener('shop:stock-updated', async () => {
    await loadSalesData();
  });
});

async function loadSalesData() {
  if (!window.API) return;

  try {
    allSales = await window.API.getSales();
    renderSalesView();
  } catch (err) {
    console.error('Failed to load sales data:', err);
  }
}

function setupFilterListeners() {
  document.getElementById('sales-search-input')?.addEventListener('input', () => {
    currentSalesPage = 1;
    renderSalesView();
  });
  document.getElementById('sales-date-filter')?.addEventListener('change', () => {
    currentSalesPage = 1;
    renderSalesView();
  });
  document.getElementById('sales-payment-filter')?.addEventListener('change', () => {
    currentSalesPage = 1;
    renderSalesView();
  });
  document.getElementById('sales-status-filter')?.addEventListener('change', () => {
    currentSalesPage = 1;
    renderSalesView();
  });
}

function getFilteredSales() {
  const query = (document.getElementById('sales-search-input')?.value || '').toLowerCase().trim();
  const dateFilter = document.getElementById('sales-date-filter')?.value || 'ALL';
  const paymentFilter = document.getElementById('sales-payment-filter')?.value || 'ALL';
  const statusFilter = document.getElementById('sales-status-filter')?.value || 'ALL';

  const toKeIso = (d) => (typeof window.getKenyaDateISO === 'function' ? window.getKenyaDateISO(d) : d.toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' }));
  const todayStr = toKeIso(new Date());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = toKeIso(yesterday);

  return allSales.filter((s) => {
    const isFashion = checkIsFashionSale(s);
    if (currentSalesTypeFilter === 'GENERAL' && isFashion) return false;
    if (currentSalesTypeFilter === 'FASHION' && !isFashion) return false;

    // Search
    if (query) {
      const matchName = (s.productName || '').toLowerCase().includes(query);
      const matchReceipt = (s.receiptNo || String(s.id || '')).toLowerCase().includes(query);
      const matchCashier = (s.cashier || '').toLowerCase().includes(query);
      const matchSize = (s.size || '').toLowerCase().includes(query);
      const matchColor = (s.color || '').toLowerCase().includes(query);
      if (!matchName && !matchReceipt && !matchCashier && !matchSize && !matchColor) return false;
    }

    // Payment
    if (paymentFilter !== 'ALL' && s.paymentMethod !== paymentFilter) {
      return false;
    }

    // Status (Active vs Reversed)
    if (statusFilter === 'ACTIVE' && s.reversed) return false;
    if (statusFilter === 'REVERSED' && !s.reversed) return false;

    // Date
    if (dateFilter === 'TODAY' && s.date !== todayStr) return false;
    if (dateFilter === 'YESTERDAY' && s.date !== yesterdayStr) return false;
    if (dateFilter === 'WEEK') {
      const diff = (new Date() - new Date(s.date)) / (1000 * 60 * 60 * 24);
      if (diff > 7) return false;
    }
    if (dateFilter === 'MONTH') {
      const diff = (new Date() - new Date(s.date)) / (1000 * 60 * 60 * 24);
      if (diff > 30) return false;
    }

    return true;
  });
}

function renderSalesView() {
  const filtered = getFilteredSales();
  const tbody = document.getElementById('sales-table-tbody');
  const isAdmin = window.API ? window.API.isAdmin() : true;

  // Active revenue totals (excluding reversed transactions)
  const activeSales = filtered.filter((s) => !s.reversed);
  const totalRev = activeSales.reduce((sum, s) => sum + (Number(s.saleAmount) || 0), 0);
  const totalUnits = activeSales.reduce((sum, s) => sum + (Number(s.quantitySold) || 0), 0);
  const reversedCount = filtered.filter((s) => s.reversed).length;

  document.getElementById('sales-total-revenue').textContent = formatCurrency(totalRev, true);
  document.getElementById('sales-total-units').textContent = `${formatNumber(totalUnits)} units`;
  document.getElementById('sales-count').textContent = `${activeSales.length} valid receipts`;
  document.getElementById('sales-reversed-count').textContent = `${reversedCount} reversed / void`;

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="11" class="text-center py-5">
          <div class="py-3">
            <i class="bi bi-receipt fs-1 text-muted d-block mb-2"></i>
            <h5 class="fw-bold text-navy">No transactions found</h5>
            <p class="text-muted small">No sales match the specified filters or date range.</p>
          </div>
        </td>
      </tr>`;
    renderSalesPagination(0);
    return;
  }

  const start = (currentSalesPage - 1) * salesPerPage;
  const end = Math.min(start + salesPerPage, filtered.length);
  const pageItems = filtered.slice(start, end);

  tbody.innerHTML = pageItems.map((s, idx) => {
    const isReversed = s.reversed;
    const receiptCode = s.receiptNo || '#' + (s.id ? String(s.id).slice(-6).toUpperCase() : '000000');
    const escProductName = typeof escapeHtml === 'function' ? escapeHtml(s.productName) : s.productName;
    const escCategory = typeof escapeHtml === 'function' ? escapeHtml(s.category || 'General') : (s.category || 'General');
    const escCashier = typeof escapeHtml === 'function' ? escapeHtml(s.cashier || 'Cashier') : (s.cashier || 'Cashier');
    const escReceipt = typeof escapeHtml === 'function' ? escapeHtml(receiptCode) : receiptCode;

    const isFashion = checkIsFashionSale(s);
    let variantBadge = '';
    if (isFashion) {
      const parts = [];
      if (s.size) parts.push(`Size: ${typeof escapeHtml === 'function' ? escapeHtml(s.size) : s.size}`);
      if (s.color) parts.push(`Colour: ${typeof escapeHtml === 'function' ? escapeHtml(s.color) : s.color}`);
      variantBadge = `<div class="mt-0.5"><span class="badge bg-info-subtle text-info border border-info-subtle small">${parts.join(' | ') || 'Apparel'}</span></div>`;
    }

    return `
      <tr class="${isReversed ? 'table-light text-muted' : ''}">
        <td class="text-muted small">${start + idx + 1}</td>
        <td>
          <div class="fw-bold ${isReversed ? 'text-decoration-line-through text-muted' : 'text-navy'}">${formatDate(s.date)}</div>
          <small class="text-muted font-monospace">${s.time || ''}</small>
        </td>
        <td>
          <span class="badge ${isReversed ? 'bg-secondary text-white' : 'bg-light text-navy border'} font-monospace">
            ${escReceipt}
          </span>
        </td>
        <td>
          <div class="fw-bold ${isReversed ? 'text-decoration-line-through text-muted' : 'text-navy'}">${escProductName}</div>
          <small class="text-muted">${escCategory}</small>
          ${variantBadge}
        </td>
        <td class="text-center">
          <span class="badge bg-light text-dark border px-2 py-1">${s.quantitySold}</span>
          ${s.unitName ? `<div class="small text-muted mt-1" style="font-size:0.72rem;">${typeof escapeHtml === 'function' ? escapeHtml(s.unitName) : s.unitName}</div>` : ''}
        </td>
        <td class="align-number text-secondary fw-semibold">
          ${formatCurrency(s.unitPrice, true)}
        </td>
        <td class="align-number fw-bold ${isReversed ? 'text-decoration-line-through text-muted' : 'text-success'} fs-6">
          ${formatCurrency(s.saleAmount, true)}
        </td>
        <td class="text-center">
          <span class="badge bg-light text-secondary border px-2 py-1">${typeof escapeHtml === 'function' ? escapeHtml(s.paymentMethod || 'Cash') : (s.paymentMethod || 'Cash')}</span>
        </td>
        <td class="text-center small">${escCashier}</td>
        <td class="text-center">
          ${isReversed 
            ? '<span class="badge bg-danger-subtle text-danger border border-danger-subtle" title="Reversed by: ' + (s.reversedBy || 'Admin') + '"><i class="bi bi-arrow-counterclockwise"></i> REVERSED</span>' 
            : '<span class="badge bg-success-subtle text-success border border-success-subtle"><i class="bi bi-check2"></i> COMPLETED</span>'
          }
        </td>
        <td class="text-center">
          <div class="d-inline-flex gap-1">
            <button class="btn btn-sm btn-outline-secondary" onclick="reprintReceipt('${s.id}')" title="Print Receipt">
              <i class="bi bi-printer"></i>
            </button>

            <!-- Reversal Action Button (Admin Only) -->
            ${!isReversed && isAdmin ? `
              <button class="btn btn-sm btn-outline-danger" onclick="confirmReverseSale('${s.id}', '${s.productName}', '${receiptCode}', ${s.saleAmount})" title="Cancel / Reverse Sale">
                <i class="bi bi-arrow-counterclockwise"></i> Reverse
              </button>
            ` : ''}
          </div>
        </td>
      </tr>
    `;
  }).join('');

  renderSalesPagination(filtered.length);
}

function renderSalesPagination(totalItems) {
  const info = document.getElementById('sales-pagination-info');
  const controls = document.getElementById('sales-pagination-controls');

  if (totalItems === 0) {
    info.textContent = 'Showing 0 to 0 of 0 entries';
    controls.innerHTML = '';
    return;
  }

  const totalPages = Math.ceil(totalItems / salesPerPage);
  const start = (currentSalesPage - 1) * salesPerPage + 1;
  const end = Math.min(currentSalesPage * salesPerPage, totalItems);

  info.textContent = `Showing ${start} to ${end} of ${totalItems} entries`;

  let buttons = `
    <button class="page-btn" ${currentSalesPage === 1 ? 'disabled' : ''} onclick="goToSalesPage(${currentSalesPage - 1})">
      <i class="bi bi-chevron-left"></i>
    </button>
  `;

  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || (p >= currentSalesPage - 1 && p <= currentSalesPage + 1)) {
      buttons += `
        <button class="page-btn ${p === currentSalesPage ? 'active' : ''}" onclick="goToSalesPage(${p})">
          ${p}
        </button>
      `;
    }
  }

  buttons += `
    <button class="page-btn" ${currentSalesPage === totalPages ? 'disabled' : ''} onclick="goToSalesPage(${currentSalesPage + 1})">
      <i class="bi bi-chevron-right"></i>
    </button>
  `;

  controls.innerHTML = buttons;
}

function goToSalesPage(p) {
  currentSalesPage = p;
  renderSalesView();
}

/**
 * 4. SALE CANCELLATION OR REVERSAL (Admin Only)
 * Restores product stock and audits reversal in movement history
 */
async function confirmReverseSale(saleId, productName, receiptCode, amount) {
  if (!window.API.isAdmin()) {
    Swal.fire('Unauthorized', 'Only an Administrator can cancel or reverse sales transactions.', 'error');
    return;
  }

  const { value: reason } = await Swal.fire({
    title: `Reverse Sale: ${receiptCode}?`,
    html: `
      <div class="text-start p-2">
        <div class="alert alert-warning py-2 small mb-3">
          <i class="bi bi-exclamation-triangle-fill me-1"></i>
          This will restore the sold quantity back to inventory stock and void the receipt. Financial logs are preserved for auditing.
        </div>
        <p class="mb-1"><strong>Item:</strong> ${productName}</p>
        <p class="mb-3"><strong>Refund Value:</strong> ${formatCurrency(amount, true)}</p>
        
        <label class="form-label small fw-bold">Mandatory Cancellation / Return Reason *</label>
        <textarea id="swal-rev-reason" class="form-control" rows="2" placeholder="e.g. Customer returned wrong item / cashier entered incorrect quantity" required></textarea>
      </div>
    `,
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonColor: '#EF4444',
    confirmButtonText: 'Yes, Reverse Sale & Restore Stock',
    cancelButtonColor: '#64748B',
    preConfirm: () => {
      const val = document.getElementById('swal-rev-reason').value.trim();
      if (!val) {
        Swal.showValidationMessage('A reason for the reversal is mandatory.');
        return false;
      }
      return val;
    }
  });

  if (reason) {
    try {
      const reversed = await window.API.reverseSale({ saleId, reason });

      Swal.fire({
        title: 'Sale Reversal Complete',
        html: `
          <div class="text-start p-2 bg-light rounded border">
            <div><strong>Receipt:</strong> ${reversed.receiptNo}</div>
            <div><strong>Product Stock Restored:</strong> +${reversed.quantitySold} units</div>
            <div><strong>Reversal Reason:</strong> ${reversed.reversalReason}</div>
            <div class="small text-muted mt-1">Authorized By: ${reversed.reversedBy}</div>
          </div>
        `,
        icon: 'success',
        confirmButtonColor: '#10B981'
      });

      await loadSalesData();
    } catch (err) {
      Swal.fire('Reversal Error', err.message || 'Failed to reverse sale', 'error');
    }
  }
}

/**
 * Export Sales Transactions to CSV
 */
function exportSalesCSV() {
  const filtered = getFilteredSales();
  if (filtered.length === 0) {
    showToast('No sales records to export!', 'info');
    return;
  }

  const headers = ['Receipt No', 'Date', 'Time', 'Product Name', 'Category / Apparel Variant', 'Quantity Sold', 'Unit Price (KSh)', 'Total Sale Amount (KSh)', 'Payment Method', 'Cashier', 'Status', 'Reversal Reason'];
  const rows = filtered.map((s) => {
    const isFashion = checkIsFashionSale(s);
    const catStr = isFashion ? `Apparel${s.size ? ' Size ' + s.size : ''}${s.color ? ' ' + s.color : ''}` : (s.category || 'General');
    return [
      s.receiptNo || s.id,
      s.date,
      s.time || '',
      `"${s.productName.replace(/"/g, '""')}"`,
      `"${catStr.replace(/"/g, '""')}"`,
      s.quantitySold,
      s.unitPrice,
      s.saleAmount,
      s.paymentMethod || 'Cash',
      `"${(s.cashier || 'Cashier').replace(/"/g, '""')}"`,
      s.reversed ? 'REVERSED' : 'ACTIVE',
      `"${(s.reversalReason || '').replace(/"/g, '""')}"`
    ];
  });

  const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const encoded = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encoded);
  link.setAttribute('download', `Smart_Shop_Sales_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('Sales records exported to CSV!');
}

function reprintReceipt(saleId) {
  const sale = allSales.find((s) => s.id === saleId);
  if (!sale) return;

  const isVoid = sale.reversed;

  /* Group all sales sharing the same receipt prefix (multi-item cart) */
  const baseReceiptNo = (sale.receiptNo || String(sale.id || '')).replace(/-\d+$/, '');
  const receiptSales = allSales.filter(s => {
    const sBase = (s.receiptNo || String(s.id || '')).replace(/-\d+$/, '');
    return sBase === baseReceiptNo;
  });
  const cartSales = receiptSales.length > 1 ? receiptSales : [sale];
  const displayReceiptNo = sale.receiptNo || String(sale.id || '').slice(-8).toUpperCase();

  const cartTotal = cartSales.reduce((sum, s) => sum + (Number(s.saleAmount) || Number(s.totalAmount) || 0), 0);

  const lineItems = cartSales.map(s => {
    const unitLabel = s.unitName ? ` <span style="color:#555;font-size:11px;">[${s.unitName}]</span>` : '';
    const deductNote = (s.baseUnitsDeducted && Number(s.baseUnitsDeducted) > 1)
      ? `<div style="font-size:11px;color:#777;">${s.baseUnitsDeducted} ${s.baseUnit || 'units'} deducted</div>` : '';
    return `
      <div style="margin-bottom:6px;">
        <div class="bold">${s.productName || ''}${unitLabel}</div>
        ${s.size || s.color ? `<div style="font-size:11px;color:#555;">[Apparel${s.size ? ' · Size ' + s.size : ''}${s.color ? ' · ' + s.color : ''}]</div>` : ''}
        ${deductNote}
        <div class="flex">
          <span>${s.quantitySold} × ${formatCurrency(s.unitPrice, false)}</span>
          <span class="bold">${formatCurrency(s.saleAmount || s.totalAmount, true)}</span>
        </div>
      </div>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>Receipt ${displayReceiptNo}</title>
  <style>
    body { font-family: 'Courier New', monospace; font-size: 12px; margin: 0; padding: 16px; line-height: 1.5; color: #111; max-width: 320px; }
    .center { text-align: center; }
    .bold   { font-weight: bold; }
    .flex   { display: flex; justify-content: space-between; }
    .line   { border-bottom: 1px dashed #555; margin: 8px 0; }
    .total-row { font-size: 14px; font-weight: bold; border-top: 2px solid #111; padding-top: 6px; margin-top: 6px; }
    .void-stamp { color: #dc2626; font-size: 14px; font-weight: bold; border: 2px dashed #dc2626; padding: 4px; text-align: center; margin: 8px 0; }
    @media print { body { margin: 0; padding: 8px; } }
  </style>
</head>
<body>
  ${isVoid ? '<div class="void-stamp">*** VOID / REVERSED TRANSACTION ***</div>' : ''}
  <div class="center bold" style="font-size:16px;">MAMAVELMA SMART SHOP</div>
  <div class="center" style="font-size:11px;">Kenya Retail POS System</div>
  <div class="center" style="font-size:11px;">Tel: +254 712 345 678</div>
  <div class="line"></div>
  <div class="flex"><span>Receipt #:</span><span class="bold">${displayReceiptNo}</span></div>
  <div class="flex"><span>Date/Time:</span><span>${sale.date || ''} ${sale.time || ''}</span></div>
  <div class="flex"><span>Cashier:</span><span>${sale.cashier || 'Cashier'}</span></div>
  <div class="flex"><span>Payment:</span><span>${sale.paymentMethod || 'Cash'}</span></div>
  <div class="line"></div>
  ${lineItems}
  <div class="line"></div>
  <div class="flex total-row">
    <span>TOTAL PAID:</span>
    <span>${formatCurrency(cartTotal, true)}</span>
  </div>
  ${isVoid ? `<div class="line"></div><div style="color:#dc2626;font-size:11px;"><strong>Reversal Reason:</strong> ${sale.reversalReason || 'Cancelled'}</div>` : ''}
  <div class="line"></div>
  <div class="center" style="margin-top:14px; font-size:11px;">
    ${isVoid ? 'TRANSACTION REVERSED' : 'Asante sana kwa biashara!<br>Karibu tena MamaVelma Smart Shop! 🛒'}
  </div>
</body>
</html>`;

  const receiptWindow = window.open('', '_blank', 'width=400,height=620,scrollbars=yes');
  if (receiptWindow) {
    receiptWindow.document.write(html);
    receiptWindow.document.close();
    receiptWindow.focus();
    setTimeout(() => receiptWindow.print(), 300);
  } else {
    Swal.fire({
      title: `Receipt #${displayReceiptNo}`,
      html: `<div class="text-start font-monospace p-2 bg-light rounded border small">${cartSales.map(s => `${s.productName}: ${s.quantitySold}× = ${formatCurrency(s.saleAmount, true)}`).join('<br>')}<hr><strong>TOTAL: ${formatCurrency(cartTotal, true)}</strong></div>`,
      confirmButtonText: 'Print',
      confirmButtonColor: '#10B981'
    }).then(() => window.print());
  }
}
