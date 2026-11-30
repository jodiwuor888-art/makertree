/**
 * CUSTOMER MONEY LEFT BEHIND & COLLECTION MODULE (customer-money.js)
 * Secure, auditable controller for recording money customers leave at the shop
 * and tracking partial / full collection payouts when they return.
 *
 * Key design rules:
 *  - Does NOT touch product stock, POS checkout, or sales revenue
 *  - Every payout transaction is permanently recorded (never deleted)
 *  - Full audit trail on all create / collect / cancel events
 *  - Partial collection supported: remaining balance auto-calculated
 */

'use strict';

// ============================================================================
// MODULE STATE
// ============================================================================

let allMoneyRecords = [];
let allCollectionPayouts = [];

let recordMoneyModalInstance = null;
let collectMoneyModalInstance = null;
let receiptModalInstance = null;
let cancelModalInstance = null;
let auditLogsModalInstance = null;

// ============================================================================
// INIT
// ============================================================================

document.addEventListener('DOMContentLoaded', async () => {
  // Initialize Bootstrap modals
  const recordMoneyEl = document.getElementById('modalRecordMoney');
  if (recordMoneyEl) recordMoneyModalInstance = new bootstrap.Modal(recordMoneyEl);

  const collectMoneyEl = document.getElementById('modalCollectMoney');
  if (collectMoneyEl) collectMoneyModalInstance = new bootstrap.Modal(collectMoneyEl);

  const receiptEl = document.getElementById('modalCustomerMoneyReceipt');
  if (receiptEl) receiptModalInstance = new bootstrap.Modal(receiptEl);

  const cancelEl = document.getElementById('modalCancelMoney');
  if (cancelEl) cancelModalInstance = new bootstrap.Modal(cancelEl);

  const auditEl = document.getElementById('modalAuditLogs');
  if (auditEl) auditLogsModalInstance = new bootstrap.Modal(auditEl);

  setupSearchListeners();
  await loadAllCustomerMoneyData();

  // Reload when backend comes online after offline mode
  window.addEventListener('shop:backend-online', async () => {
    await loadAllCustomerMoneyData();
  });
});

// ============================================================================
// LOAD ALL DATA
// ============================================================================

async function loadAllCustomerMoneyData() {
  await Promise.allSettled([
    loadDashboard(),
    loadLedger(),
    loadAllCollectionPayouts()
  ]);
}

async function loadDashboard() {
  try {
    const stats = await window.API.getCustomerMoneyDashboard();
    renderDashboardStats(stats);
  } catch (err) {
    console.warn('Customer money dashboard load error:', err);
  }
}

async function loadLedger(search = '', status = '') {
  try {
    const records = await window.API.getCustomerMoneyRecords(search, status);
    allMoneyRecords = records || [];
    renderLedger(allMoneyRecords);
  } catch (err) {
    console.error('Customer money ledger load error:', err);
    renderLedgerError();
  }
}

async function loadAllCollectionPayouts() {
  try {
    // For the payouts tab we aggregate all collections across all records
    // We use the local cache when possible
    const local = window.API._getLocal ? window.API._getLocal('smart_duka_cm_collections_v1') : null;
    if (local && local.length > 0) {
      allCollectionPayouts = local;
    }

    // Also try to refresh from backend for each record
    if (window.API.isBackendOnline) {
      const allRecords = await window.API.getCustomerMoneyRecords();
      const collected = allRecords.filter(r => r.status === 'PARTIALLY_COLLECTED' || r.status === 'COLLECTED');
      let allCols = [];
      for (const rec of collected) {
        try {
          const cols = await window.API.getCustomerMoneyCollections(rec.id);
          allCols = [...allCols, ...cols];
        } catch (e) { /* continue */ }
      }
      if (allCols.length > 0) {
        allCollectionPayouts = allCols.sort((a, b) =>
          new Date(b.collectionDate) - new Date(a.collectionDate)
        );
      }
    }

    renderPayouts(allCollectionPayouts);
  } catch (err) {
    console.warn('Collection payouts load error:', err);
    renderPayouts([]);
  }
}

// ============================================================================
// RENDER FUNCTIONS
// ============================================================================

function renderDashboardStats(stats) {
  const fmt = (n) => `KSh ${(Number(n) || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  safeSet('stat-total-held', fmt(stats.totalMoneyHeld));
  safeSet('stat-unclaimed-count', Number(stats.unclaimedCount || 0).toLocaleString());
  safeSet('stat-partial-count', Number(stats.partiallyCollectedCount || 0).toLocaleString());
  safeSet('stat-today-collected', fmt(stats.totalCollectedToday));
}

function renderLedger(records) {
  const tbody = document.getElementById('money-ledger-tbody');
  if (!tbody) return;

  if (!records || records.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="text-center py-5">
          <div class="text-muted">
            <i class="bi bi-safe2 fs-1 d-block mb-2 opacity-25"></i>
            <strong>No customer money records found.</strong><br>
            <span class="small">Click "Record Money Left Behind" to add the first record.</span>
          </div>
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = records.map(r => {
    const badge = statusBadge(r.status);
    const remaining = Number(r.remainingBalance) || 0;
    const collected = Number(r.amountCollected) || 0;
    const original = Number(r.amount) || 0;
    const date = formatDateTime(r.recordedAt);

    const canCollect = (r.status === 'UNCLAIMED' || r.status === 'PARTIALLY_COLLECTED') && remaining > 0;
    const canCancel = (r.status === 'UNCLAIMED') && collected === 0;

    return `
      <tr>
        <td><code class="text-primary fw-bold">${escHtml(r.referenceNumber || '—')}</code></td>
        <td><span class="fw-semibold">${escHtml(r.customerName || '—')}</span></td>
        <td class="text-muted">${escHtml(r.customerPhone || '—')}</td>
        <td class="fw-bold">KSh ${fmtKsh(original)}</td>
        <td class="${collected > 0 ? 'text-success fw-semibold' : 'text-muted'}">KSh ${fmtKsh(collected)}</td>
        <td class="${remaining > 0 ? 'text-warning fw-bold fs-6' : 'text-muted'}">KSh ${fmtKsh(remaining)}</td>
        <td>${badge}</td>
        <td class="text-muted small">${date}</td>
        <td class="small text-muted">${escHtml(r.staffName || 'Staff')}</td>
        <td class="text-end">
          <div class="d-flex gap-1 justify-content-end flex-wrap">
            ${canCollect ? `
              <button class="btn btn-success btn-sm py-0 px-2" onclick="openCollectModal(${r.id})" title="Release / Collect Funds">
                <i class="bi bi-cash-stack"></i> Collect
              </button>` : ''}
            <button class="btn btn-outline-secondary btn-sm py-0 px-2" onclick="viewAuditLogs(${r.id})" title="View Audit Trail">
              <i class="bi bi-shield-check"></i>
            </button>
            ${canCancel ? `
              <button class="btn btn-outline-danger btn-sm py-0 px-2" onclick="openCancelModal(${r.id}, '${escHtml(r.customerName || '')}')" title="Cancel Record">
                <i class="bi bi-x-circle"></i>
              </button>` : ''}
          </div>
        </td>
      </tr>`;
  }).join('');
}

function renderLedgerError() {
  const tbody = document.getElementById('money-ledger-tbody');
  if (tbody) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="text-center py-4 text-danger">
          <i class="bi bi-exclamation-triangle-fill me-2"></i>Failed to load records. Check your connection and try again.
        </td>
      </tr>`;
  }
}

function renderPayouts(collections) {
  const tbody = document.getElementById('payouts-tbody');
  if (!tbody) return;

  if (!collections || collections.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="text-center py-5 text-muted">
          <i class="bi bi-receipt fs-1 d-block mb-2 opacity-25"></i>
          <strong>No collection payouts recorded yet.</strong><br>
          <span class="small">When a customer returns to collect funds, the payout record appears here.</span>
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = collections.map(c => {
    const colDate = formatDateTime(c.collectionDate);
    const remaining = Number(c.remainingBalance) || 0;
    return `
      <tr>
        <td><code class="text-success fw-bold">${escHtml(c.receiptNumber || '—')}</code></td>
        <td><code class="text-primary">${escHtml(c.moneyReference || '—')}</code></td>
        <td><span class="fw-semibold">${escHtml(c.customerName || '—')}</span></td>
        <td class="text-success fw-bold">KSh ${fmtKsh(c.amountCollected)}</td>
        <td class="${remaining > 0 ? 'text-warning fw-semibold' : 'text-muted'}">KSh ${fmtKsh(remaining)}</td>
        <td><span class="badge bg-secondary">${escHtml(c.paymentMethod || 'CASH')}</span></td>
        <td>${escHtml(c.recipientName || '—')}${c.recipientPhone ? `<br><small class="text-muted">${escHtml(c.recipientPhone)}</small>` : ''}</td>
        <td class="small text-muted">${escHtml(c.releasedByName || 'Staff')}</td>
        <td class="small text-muted">${colDate}</td>
        <td class="text-end">
          <button class="btn btn-outline-primary btn-sm py-0 px-2" onclick="openReceiptModal(${JSON.stringify(c).replace(/"/g, '&quot;')})" title="View / Print Receipt">
            <i class="bi bi-printer"></i>
          </button>
        </td>
      </tr>`;
  }).join('');
}

// ============================================================================
// SEARCH & FILTERS
// ============================================================================

function setupSearchListeners() {
  const searchInput = document.getElementById('money-search-input');
  const statusFilter = document.getElementById('money-status-filter');

  if (searchInput) {
    let debounceTimer = null;
    searchInput.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => filterAndRenderLedger(), 300);
    });
  }

  if (statusFilter) {
    statusFilter.addEventListener('change', () => filterAndRenderLedger());
  }
}

async function filterAndRenderLedger() {
  const search = (document.getElementById('money-search-input')?.value || '').trim();
  const status = document.getElementById('money-status-filter')?.value || 'ALL';
  await loadLedger(search, status === 'ALL' ? '' : status);
}

function clearFilters() {
  const searchInput = document.getElementById('money-search-input');
  const statusFilter = document.getElementById('money-status-filter');
  if (searchInput) searchInput.value = '';
  if (statusFilter) statusFilter.value = 'ALL';
  loadLedger('', '');
}

// ============================================================================
// MODAL: RECORD MONEY LEFT BEHIND
// ============================================================================

function openRecordMoneyModal() {
  const form = document.getElementById('record-money-form');
  if (form) form.reset();
  if (recordMoneyModalInstance) recordMoneyModalInstance.show();
}

async function handleRecordMoneySubmit(event) {
  event.preventDefault();

  const btn = document.getElementById('btn-save-money');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Saving...';
  }

  const customerName = document.getElementById('rm-customer-name')?.value.trim();
  const customerPhone = document.getElementById('rm-customer-phone')?.value.trim() || null;
  const amountRaw = document.getElementById('rm-amount')?.value;
  const reason = document.getElementById('rm-reason')?.value.trim();
  const saleReference = document.getElementById('rm-sale-ref')?.value.trim() || null;

  const amount = parseFloat(amountRaw);

  if (!customerName) {
    showToast('Customer name is required.', 'danger');
    resetSaveBtn(btn, 'Save Record');
    return;
  }
  if (!amount || amount <= 0) {
    showToast('Amount must be greater than zero.', 'danger');
    resetSaveBtn(btn, 'Save Record');
    return;
  }
  if (!reason) {
    showToast('Reason or description is required.', 'danger');
    resetSaveBtn(btn, 'Save Record');
    return;
  }

  try {
    const payload = { customerName, customerPhone, amount, reason, saleReference };
    await window.API.recordCustomerMoney(payload);

    if (recordMoneyModalInstance) recordMoneyModalInstance.hide();
    showToast(`Money Left Behind record created for ${customerName} — KSh ${fmtKsh(amount)}`, 'success');

    await loadAllCustomerMoneyData();
  } catch (err) {
    showToast('Failed to save record: ' + (err.message || 'Unknown error'), 'danger');
  } finally {
    resetSaveBtn(btn, '<i class="bi bi-check-circle-fill me-1"></i>Save Record');
  }
}

// ============================================================================
// MODAL: COLLECT MONEY (PARTIAL / FULL)
// ============================================================================

let _currentCollectRecord = null;

async function openCollectModal(recordId) {
  const record = allMoneyRecords.find(r => String(r.id) === String(recordId))
    || await window.API.getCustomerMoneyRecord(recordId);

  if (!record) {
    showToast('Customer money record not found.', 'danger');
    return;
  }

  if (record.status === 'CANCELLED') {
    showToast('Cannot collect from a cancelled record.', 'danger');
    return;
  }

  _currentCollectRecord = record;

  safeSet('col-money-id', record.id, 'value');
  safeSet('col-summary-customer', escHtml(record.customerName));
  safeSet('col-summary-ref', escHtml(record.referenceNumber));
  safeSet('col-summary-original', 'KSh ' + fmtKsh(record.amount));
  safeSet('col-summary-collected', 'KSh ' + fmtKsh(record.amountCollected));
  safeSet('col-summary-remaining', 'KSh ' + fmtKsh(record.remainingBalance));
  safeSet('col-max-text', fmtKsh(record.remainingBalance));

  // Pre-fill recipient with customer name
  const recipientInput = document.getElementById('col-recipient-name');
  if (recipientInput) recipientInput.value = record.customerName;

  const recipientPhone = document.getElementById('col-recipient-phone');
  if (recipientPhone) recipientPhone.value = record.customerPhone || '';

  // Clear amount
  const amtInput = document.getElementById('col-amount');
  if (amtInput) {
    amtInput.value = '';
    amtInput.max = record.remainingBalance;
  }

  if (collectMoneyModalInstance) collectMoneyModalInstance.show();
}

function fillFullCollection() {
  if (!_currentCollectRecord) return;
  const amtInput = document.getElementById('col-amount');
  if (amtInput) amtInput.value = Number(_currentCollectRecord.remainingBalance).toFixed(2);
}

async function handleCollectMoneySubmit(event) {
  event.preventDefault();

  const btn = document.getElementById('btn-submit-collection');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Processing...';
  }

  const moneyId = document.getElementById('col-money-id')?.value;
  const amountRaw = document.getElementById('col-amount')?.value;
  const paymentMethod = document.getElementById('col-payment-method')?.value || 'CASH';
  const recipientName = document.getElementById('col-recipient-name')?.value.trim();
  const recipientPhone = document.getElementById('col-recipient-phone')?.value.trim() || null;
  const notes = document.getElementById('col-notes')?.value.trim() || null;

  const amount = parseFloat(amountRaw);

  if (!amount || amount <= 0) {
    showToast('Collection amount must be greater than zero.', 'danger');
    resetSaveBtn(btn, '<i class="bi bi-check2-circle me-1"></i>Confirm & Release Funds');
    return;
  }
  if (!recipientName) {
    showToast('Recipient name is required.', 'danger');
    resetSaveBtn(btn, '<i class="bi bi-check2-circle me-1"></i>Confirm & Release Funds');
    return;
  }

  if (_currentCollectRecord && amount > Number(_currentCollectRecord.remainingBalance)) {
    showToast(`Cannot collect KSh ${fmtKsh(amount)} — exceeds remaining balance of KSh ${fmtKsh(_currentCollectRecord.remainingBalance)}.`, 'danger');
    resetSaveBtn(btn, '<i class="bi bi-check2-circle me-1"></i>Confirm & Release Funds');
    return;
  }

  try {
    const collection = await window.API.collectCustomerMoney(moneyId, {
      amount, paymentMethod, recipientName, recipientPhone, notes
    });

    if (collectMoneyModalInstance) collectMoneyModalInstance.hide();
    showToast(`Successfully released KSh ${fmtKsh(amount)} to ${recipientName}. Receipt: ${collection.receiptNumber}`, 'success');

    // Show receipt automatically
    setTimeout(() => openReceiptModal(collection), 500);

    await loadAllCustomerMoneyData();
  } catch (err) {
    showToast('Failed to process collection: ' + (err.message || 'Unknown error'), 'danger');
  } finally {
    resetSaveBtn(btn, '<i class="bi bi-check2-circle me-1"></i>Confirm & Release Funds');
  }
}

// ============================================================================
// MODAL: RECEIPT / COLLECTION VOUCHER
// ============================================================================

function openReceiptModal(collection) {
  const container = document.getElementById('printable-receipt-card');
  if (!container) return;

  const now = formatDateTime(collection.collectionDate || new Date().toISOString());
  const prevBal = fmtKsh(collection.previousBalance);
  const collected = fmtKsh(collection.amountCollected);
  const remaining = fmtKsh(collection.remainingBalance);
  const isFullyCollected = Number(collection.remainingBalance) <= 0;

  container.innerHTML = `
    <div class="text-center border-bottom pb-3 mb-3">
      <div style="font-size:1.3rem; font-weight:bold; letter-spacing:0.5px;">MAMAVELMA SMART SHOP</div>
      <div style="font-size:0.8rem;">Customer Money Collection Receipt</div>
      <div style="font-size:0.75rem; color:#64748B;">— Secure Funds Released to Customer —</div>
    </div>

    <div class="mb-2">
      <div class="d-flex justify-content-between">
        <span>Receipt No.:</span><strong>${escHtml(collection.receiptNumber)}</strong>
      </div>
      <div class="d-flex justify-content-between">
        <span>Money Ref.:</span><strong>${escHtml(collection.moneyReference || '—')}</strong>
      </div>
      <div class="d-flex justify-content-between">
        <span>Date & Time:</span><span>${now}</span>
      </div>
    </div>

    <div class="border-top border-bottom py-2 my-2">
      <div class="d-flex justify-content-between">
        <span>Customer Name:</span><strong>${escHtml(collection.customerName || '—')}</strong>
      </div>
      <div class="d-flex justify-content-between">
        <span>Collected By:</span><span>${escHtml(collection.recipientName || '—')}</span>
      </div>
      ${collection.recipientPhone ? `
      <div class="d-flex justify-content-between">
        <span>Contact:</span><span>${escHtml(collection.recipientPhone)}</span>
      </div>` : ''}
      <div class="d-flex justify-content-between">
        <span>Cashier (Released By):</span><span>${escHtml(collection.releasedByName || 'Shop Staff')}</span>
      </div>
    </div>

    <div class="my-2">
      <div class="d-flex justify-content-between">
        <span>Balance Before Collection:</span><span>KSh ${prevBal}</span>
      </div>
      <div class="d-flex justify-content-between">
        <span>Amount Released:</span><strong style="color:#059669;">KSh ${collected}</strong>
      </div>
      <div class="d-flex justify-content-between border-top pt-1 mt-1">
        <span>Remaining Balance:</span>
        <strong style="color:${isFullyCollected ? '#059669' : '#D97706'};">KSh ${remaining}</strong>
      </div>
    </div>

    <div class="d-flex justify-content-between mt-1">
      <span>Payment Method:</span><strong>${escHtml(collection.paymentMethod || 'CASH')}</strong>
    </div>

    ${collection.notes ? `<div class="text-muted small mt-2 border-top pt-1">Note: ${escHtml(collection.notes)}</div>` : ''}

    <div class="text-center border-top pt-3 mt-3" style="font-size:0.75rem; color:#64748B;">
      ${isFullyCollected
        ? '<div style="font-weight:bold; color:#059669;">✓ FULLY COLLECTED — Balance is now KSh 0.00</div>'
        : `<div>Remaining KSh ${remaining} available for collection at any time.</div>`
      }
      <div class="mt-1">copyright2026 mamavelma smart shop</div>
      <div>designed by Joash Odiwuor</div>
    </div>`;

  if (receiptModalInstance) receiptModalInstance.show();
}

function printReceiptDirectly() {
  window.print();
}

// ============================================================================
// MODAL: CANCEL RECORD
// ============================================================================

function openCancelModal(recordId, customerName) {
  safeSet('cancel-money-id', recordId, 'value');
  safeSet('cancel-customer-name', escHtml(customerName));

  const reasonInput = document.getElementById('cancel-reason');
  if (reasonInput) reasonInput.value = '';

  if (cancelModalInstance) cancelModalInstance.show();
}

async function handleCancelMoneySubmit(event) {
  event.preventDefault();

  const moneyId = document.getElementById('cancel-money-id')?.value;
  const reason = document.getElementById('cancel-reason')?.value.trim();

  if (!reason) {
    showToast('Cancellation reason is required.', 'danger');
    return;
  }

  try {
    await window.API.cancelCustomerMoney(moneyId, reason);
    if (cancelModalInstance) cancelModalInstance.hide();
    showToast('Customer money record has been cancelled and logged.', 'warning');
    await loadAllCustomerMoneyData();
  } catch (err) {
    showToast('Cancellation failed: ' + (err.message || 'Unknown error'), 'danger');
  }
}

// ============================================================================
// MODAL: AUDIT LOGS
// ============================================================================

async function viewAuditLogs(recordId) {
  const tbody = document.getElementById('audit-logs-tbody');
  if (tbody) {
    tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted"><span class="spinner-border spinner-border-sm me-2"></span>Loading audit trail...</td></tr>';
  }

  if (auditLogsModalInstance) auditLogsModalInstance.show();

  try {
    const logs = await window.API.getCustomerMoneyAuditLogs(recordId);
    const record = allMoneyRecords.find(r => String(r.id) === String(recordId));

    if (!logs || logs.length === 0) {
      // Build a local fallback display from the record status itself
      if (record && tbody) {
        tbody.innerHTML = `
          <tr>
            <td>${formatDateTime(record.recordedAt)}</td>
            <td><span class="badge bg-primary">RECORDED</span></td>
            <td>${escHtml(record.staffName || 'Staff')}</td>
            <td>Recorded KSh ${fmtKsh(record.amount)} left behind by ${escHtml(record.customerName)}. Reason: ${escHtml(record.reason || '—')}</td>
            <td>KSh ${fmtKsh(record.amount)}</td>
          </tr>
          ${record.amountCollected > 0 ? `
          <tr>
            <td>${formatDateTime(record.updatedAt)}</td>
            <td><span class="badge bg-success">${record.status}</span></td>
            <td>Staff</td>
            <td>Partial / full collection processed. Remaining: KSh ${fmtKsh(record.remainingBalance)}</td>
            <td>KSh ${fmtKsh(record.remainingBalance)}</td>
          </tr>` : ''}`;
      } else if (tbody) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">No audit log entries found for this record.</td></tr>';
      }
      return;
    }

    if (tbody) {
      tbody.innerHTML = logs.map(log => {
        const actionBadge = getActionBadge(log.action);
        return `
          <tr>
            <td class="small">${formatDateTime(log.performedAt)}</td>
            <td>${actionBadge}</td>
            <td class="small">${escHtml(log.performedByName || 'System')}</td>
            <td class="small">${escHtml(log.description || '—')}</td>
            <td class="small fw-semibold">${log.newBalance != null ? 'KSh ' + fmtKsh(log.newBalance) : '—'}</td>
          </tr>`;
      }).join('');
    }
  } catch (err) {
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center text-danger">Failed to load audit trail: ${escHtml(err.message || 'Error')}</td></tr>`;
    }
  }
}

// ============================================================================
// EXPORT CSV
// ============================================================================

function exportCustomerMoneyCSV() {
  if (!allMoneyRecords || allMoneyRecords.length === 0) {
    showToast('No records to export.', 'warning');
    return;
  }

  const headers = ['Reference Number', 'Customer Name', 'Phone', 'Original Amount (KSh)',
    'Amount Collected (KSh)', 'Remaining Balance (KSh)', 'Status', 'Reason', 'Sale Ref', 'Recorded At', 'Staff'];
  const rows = allMoneyRecords.map(r => [
    r.referenceNumber || '',
    r.customerName || '',
    r.customerPhone || '',
    r.amount || 0,
    r.amountCollected || 0,
    r.remainingBalance || 0,
    r.status || '',
    (r.reason || '').replace(/,/g, ';'),
    r.saleReference || '',
    r.recordedAt ? new Date(r.recordedAt).toLocaleString('en-KE') : '',
    r.staffName || ''
  ]);

  const csvContent = [headers, ...rows].map(row => row.join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `customer_money_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  showToast('CSV exported successfully.', 'success');
}

// ============================================================================
// UTILITY HELPERS
// ============================================================================

function statusBadge(status) {
  const map = {
    'UNCLAIMED': '<span class="badge badge-status-unclaimed px-2 py-1 rounded-pill">⏳ Unclaimed</span>',
    'PARTIALLY_COLLECTED': '<span class="badge badge-status-partially px-2 py-1 rounded-pill">⟳ Partial</span>',
    'COLLECTED': '<span class="badge badge-status-collected px-2 py-1 rounded-pill">✓ Collected</span>',
    'CANCELLED': '<span class="badge badge-status-cancelled px-2 py-1 rounded-pill">✗ Cancelled</span>'
  };
  return map[status] || `<span class="badge bg-secondary">${escHtml(status || 'UNKNOWN')}</span>`;
}

function getActionBadge(action) {
  const map = {
    'RECORDED': '<span class="badge bg-primary">RECORDED</span>',
    'COLLECTED': '<span class="badge bg-success">COLLECTED</span>',
    'PARTIALLY_COLLECTED': '<span class="badge bg-info text-dark">PARTIAL COLLECT</span>',
    'EDITED': '<span class="badge bg-secondary">EDITED</span>',
    'CANCELLED': '<span class="badge bg-danger">CANCELLED</span>'
  };
  return map[action] || `<span class="badge bg-secondary">${escHtml(action)}</span>`;
}

function fmtKsh(value) {
  return (Number(value) || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDateTime(isoStr) {
  if (!isoStr) return '—';
  try {
    return new Date(isoStr).toLocaleString('en-KE', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true
    });
  } catch { return isoStr; }
}

function escHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeSet(id, value, prop = 'innerHTML') {
  const el = document.getElementById(id);
  if (el) el[prop] = value;
}

function resetSaveBtn(btn, label) {
  if (btn) {
    btn.disabled = false;
    btn.innerHTML = label;
  }
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container') || createToastContainer();
  const id = 'toast-' + Date.now();
  const colorMap = { success: 'bg-success', danger: 'bg-danger', warning: 'bg-warning text-dark', info: 'bg-info text-dark' };
  const colorClass = colorMap[type] || 'bg-secondary';

  const toastEl = document.createElement('div');
  toastEl.id = id;
  toastEl.className = `toast align-items-center text-white border-0 ${colorClass}`;
  toastEl.setAttribute('role', 'alert');
  toastEl.setAttribute('aria-live', 'assertive');
  toastEl.innerHTML = `
    <div class="d-flex">
      <div class="toast-body fw-semibold" style="font-size:0.9rem;">${escHtml(message)}</div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
    </div>`;

  container.appendChild(toastEl);
  const toast = new bootstrap.Toast(toastEl, { delay: 5000 });
  toast.show();
  toastEl.addEventListener('hidden.bs.toast', () => toastEl.remove());
}

function createToastContainer() {
  const div = document.createElement('div');
  div.id = 'toast-container';
  div.className = 'toast-container position-fixed top-0 end-0 p-3';
  div.style.zIndex = '9999';
  document.body.appendChild(div);
  return div;
}
