/**
 * CUSTOMER MONEY LEFT BEHIND & COLLECTION MODULE (customer-money.js)
 * Secure, auditable controller for recording money customers leave at the shop,
 * managing pending collections, processing partial/full payouts, generating receipts,
 * viewing immutable audit trails, and generating filtered reports.
 */

'use strict';

// ============================================================================
// MODULE STATE
// ============================================================================

let allMoneyRecords = [];
let allCollectionPayouts = [];
let lastReportRecords = [];

let recordMoneyModalInstance = null;
let editMoneyModalInstance = null;
let collectMoneyModalInstance = null;
let receiptModalInstance = null;
let cancelModalInstance = null;
let auditLogsModalInstance = null;

// ============================================================================
// INIT
// ============================================================================

document.addEventListener('DOMContentLoaded', async () => {
  const bindModal = (id) => {
    const el = document.getElementById(id);
    return el ? new bootstrap.Modal(el) : null;
  };

  recordMoneyModalInstance = bindModal('modalRecordMoney');
  editMoneyModalInstance = bindModal('modalEditMoney');
  collectMoneyModalInstance = bindModal('modalCollectMoney');
  receiptModalInstance = bindModal('modalCustomerMoneyReceipt');
  cancelModalInstance = bindModal('modalCancelMoney');
  auditLogsModalInstance = bindModal('modalAuditLogs');

  initReportDates();
  setupSearchListeners();
  await loadAllCustomerMoneyData();

  window.addEventListener('shop:backend-online', async () => {
    await loadAllCustomerMoneyData();
  });
});

function initReportDates() {
  const endEl = document.getElementById('rep-end-date');
  const startEl = document.getElementById('rep-start-date');
  if (!endEl || !startEl) return;

  const today = new Date();
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(today.getDate() - 30);

  endEl.value = today.toISOString().slice(0, 10);
  startEl.value = thirtyDaysAgo.toISOString().slice(0, 10);
}

// ============================================================================
// LOAD ALL DATA
// ============================================================================

async function loadAllCustomerMoneyData() {
  await Promise.allSettled([
    loadDashboard(),
    loadLedger(),
    loadAllCollectionPayouts()
  ]);
  populateStaffDropdown();
  await runCustomerMoneyReport();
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
    if (!search && (!status || status === 'ALL')) {
      allMoneyRecords = records || [];
      renderPendingQueue(allMoneyRecords);
    }
    renderLedger(records || []);
  } catch (err) {
    console.error('Customer money ledger load error:', err);
    renderLedgerError();
  }
}

async function loadAllCollectionPayouts(searchQuery = '') {
  try {
    const payouts = await window.API.getAllCustomerMoneyCollections(
      searchQuery ? { customer: searchQuery } : {}
    );
    allCollectionPayouts = payouts || [];
    renderPayouts(allCollectionPayouts);
  } catch (err) {
    console.warn('Collection payouts load error:', err);
    renderPayouts([]);
  }
}

function populateStaffDropdown() {
  const select = document.getElementById('rep-staff-filter');
  if (!select) return;

  const currentVal = select.value;
  const staffSet = new Set();
  allMoneyRecords.forEach(r => {
    if (r.staffName) staffSet.add(r.staffName);
  });
  allCollectionPayouts.forEach(c => {
    if (c.releasedByName) staffSet.add(c.releasedByName);
  });

  const options = ['<option value="ALL">All Staff</option>'];
  Array.from(staffSet).sort().forEach(name => {
    options.push(`<option value="${escAttr(name)}">${escHtml(name)}</option>`);
  });
  select.innerHTML = options.join('');
  if (currentVal && staffSet.has(currentVal)) {
    select.value = currentVal;
  }
}

// ============================================================================
// PERMISSION HELPERS (UI MIRROR OF BACKEND RULES)
// ============================================================================

function canUserPerform(permCode, allowStandardCashier = true) {
  const user = window.API ? window.API.getCurrentUser() : null;
  if (!user) return false;
  const role = (user.role || '').toUpperCase();
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return true;
  const perms = (user.permissions || '').split(',').map(p => p.trim().toUpperCase()).filter(Boolean);
  if (perms.includes('ALL') || perms.includes('*') || perms.includes(permCode.toUpperCase())) return true;
  if (allowStandardCashier && role === 'CASHIER' && perms.length === 0) return true;
  return false;
}

// ============================================================================
// RENDER FUNCTIONS
// ============================================================================

function renderDashboardStats(stats) {
  const held = Number(stats.totalMoneyHeld) || 0;
  const awaiting = stats.totalAwaitingCollection !== undefined ? Number(stats.totalAwaitingCollection) : held;
  const unclaimed = Number(stats.unclaimedCount || 0);
  const partial = Number(stats.partiallyCollectedCount || 0);

  safeSet('stat-total-held', 'KSh ' + fmtKsh(held));
  safeSet('stat-unclaimed-count', unclaimed.toLocaleString());
  safeSet('stat-partial-count', partial.toLocaleString());
  safeSet('stat-today-collected', 'KSh ' + fmtKsh(stats.totalCollectedToday));
  safeSet('stat-awaiting-collection', 'KSh ' + fmtKsh(awaiting));
  safeSet('stat-pending-total-count', (unclaimed + partial).toLocaleString());
  safeSet('tab-pending-badge', (unclaimed + partial).toLocaleString());
}

function renderPendingQueue(records) {
  const tbody = document.getElementById('pending-collection-tbody');
  if (!tbody) return;

  const q = (document.getElementById('pending-search-input')?.value || '').trim().toLowerCase();
  let pending = (records || []).filter(r =>
    (r.status === 'UNCLAIMED' || r.status === 'PARTIALLY_COLLECTED') && Number(r.remainingBalance) > 0
  );

  if (q) {
    pending = pending.filter(r =>
      (r.customerName || '').toLowerCase().includes(q) ||
      (r.customerPhone || '').toLowerCase().includes(q) ||
      (r.referenceNumber || '').toLowerCase().includes(q)
    );
  }

  const totalRemaining = pending.reduce((sum, r) => sum + (Number(r.remainingBalance) || 0), 0);
  safeSet('pending-sum-display', 'KSh ' + fmtKsh(totalRemaining));

  if (pending.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" class="text-center py-5 text-muted">
          <i class="bi bi-check2-all fs-1 d-block mb-2 text-success opacity-50"></i>
          <strong>No pending customer collections right now.</strong><br>
          <span class="small">All recorded customer money has either been collected or cleared.</span>
        </td>
      </tr>`;
    return;
  }

  const canRelease = canUserPerform('RELEASE_CUSTOMER_MONEY', true);

  tbody.innerHTML = pending.map(r => {
    const remaining = Number(r.remainingBalance) || 0;
    const collected = Number(r.amountCollected) || 0;
    const original = Number(r.amount) || 0;
    return `
      <tr>
        <td><code class="text-primary fw-bold">${escHtml(r.referenceNumber)}</code></td>
        <td>
          <div class="fw-semibold text-navy">${escHtml(r.customerName)}</div>
          <small class="text-muted">${escHtml(r.reason || '')}</small>
        </td>
        <td class="text-muted">${escHtml(r.customerPhone || '—')}</td>
        <td class="fw-bold">KSh ${fmtKsh(original)}</td>
        <td class="${collected > 0 ? 'text-success fw-semibold' : 'text-muted'}">KSh ${fmtKsh(collected)}</td>
        <td class="text-warning fw-bold fs-6">KSh ${fmtKsh(remaining)}</td>
        <td>${statusBadge(r.status)}</td>
        <td class="small text-muted">${formatDateTime(r.recordedAt)}</td>
        <td class="text-end">
          <div class="d-flex gap-1 justify-content-end">
            ${canRelease ? `
              <button class="btn btn-success btn-sm fw-semibold px-3" onclick="openCollectModal(${r.id})">
                <i class="bi bi-cash-stack me-1"></i>Collect
              </button>` : ''}
            <button class="btn btn-outline-secondary btn-sm" onclick="viewAuditLogs(${r.id})" title="View Details & Audit History">
              <i class="bi bi-eye"></i>
            </button>
          </div>
        </td>
      </tr>`;
  }).join('');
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
            <span class="small">Click "Record Money Left Behind" to add a new record.</span>
          </div>
        </td>
      </tr>`;
    return;
  }

  const canRelease = canUserPerform('RELEASE_CUSTOMER_MONEY', true);
  const canEdit = canUserPerform('RECORD_CUSTOMER_MONEY', true);
  const canCancel = canUserPerform('CANCEL_CUSTOMER_MONEY', false);

  tbody.innerHTML = records.map(r => {
    const badge = statusBadge(r.status);
    const remaining = Number(r.remainingBalance) || 0;
    const collected = Number(r.amountCollected) || 0;
    const original = Number(r.amount) || 0;
    const date = formatDateTime(r.recordedAt);

    const isCollectible = (r.status === 'UNCLAIMED' || r.status === 'PARTIALLY_COLLECTED') && remaining > 0;
    const isCancellable = (r.status === 'UNCLAIMED') && collected === 0;
    const isEditable = r.status !== 'CANCELLED';

    return `
      <tr>
        <td>
          <code class="text-primary fw-bold">${escHtml(r.referenceNumber || '—')}</code>
          ${r.saleReference ? `<div class="small text-muted">Sale: ${escHtml(r.saleReference)}</div>` : ''}
        </td>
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
            ${isCollectible && canRelease ? `
              <button class="btn btn-success btn-sm py-0 px-2" onclick="openCollectModal(${r.id})" title="Release / Collect Funds">
                <i class="bi bi-cash-stack"></i> Collect
              </button>` : ''}
            ${isEditable && canEdit ? `
              <button class="btn btn-outline-primary btn-sm py-0 px-2" onclick="openEditModal(${r.id})" title="Edit Record">
                <i class="bi bi-pencil"></i>
              </button>` : ''}
            <button class="btn btn-outline-secondary btn-sm py-0 px-2" onclick="viewAuditLogs(${r.id})" title="View Details & Audit Trail">
              <i class="bi bi-shield-check"></i>
            </button>
            ${isCancellable && canCancel ? `
              <button class="btn btn-outline-danger btn-sm py-0 px-2" onclick="openCancelModal(${r.id}, '${escAttr(r.customerName || '')}')" title="Cancel Record">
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
          <span class="small">When a customer returns to collect funds, the permanent payout record appears here.</span>
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = collections.map(c => {
    const colDate = formatDateTime(c.collectionDate);
    const remaining = Number(c.remainingBalance) || 0;
    const encoded = encodeURIComponent(JSON.stringify(c));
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
          <button class="btn btn-outline-primary btn-sm py-0 px-2" onclick="openReceiptFromEncoded('${encoded}')" title="View / Print Receipt">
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
  const pendingInput = document.getElementById('pending-search-input');
  const payoutInput = document.getElementById('payout-search-input');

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

  if (pendingInput) {
    pendingInput.addEventListener('input', () => renderPendingQueue(allMoneyRecords));
  }

  if (payoutInput) {
    let payoutTimer = null;
    payoutInput.addEventListener('input', () => {
      clearTimeout(payoutTimer);
      payoutTimer = setTimeout(() => loadAllCollectionPayouts(payoutInput.value.trim()), 300);
    });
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

async function openRecordMoneyModal() {
  const form = document.getElementById('record-money-form');
  if (form) form.reset();

  const currentUser = window.API ? window.API.getCurrentUser() : null;
  safeSet('rm-staff-display', escHtml(currentUser ? (currentUser.fullName || currentUser.name || currentUser.username) : 'Authorized Staff'));
  safeSet('rm-datetime-display', new Date().toLocaleString('en-KE', {
    timeZone: 'Africa/Nairobi',
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }));

  // Optional convenience: populate recent sale receipt numbers into datalist without modifying sales
  try {
    const datalist = document.getElementById('recent-sale-refs');
    if (datalist && window.API && window.API.getSales) {
      const sales = await window.API.getSales({ includeReversed: false });
      const recent = (sales || []).slice(0, 25);
      datalist.innerHTML = recent.map(s => {
        const ref = s.receiptNo || `SALE-${s.id}`;
        return `<option value="${escAttr(ref)}">${escHtml(ref)} — ${escHtml(s.productName || 'Sale')} (KSh ${fmtKsh(s.saleAmount || s.totalAmount)})</option>`;
      }).join('');
    }
  } catch (_) {}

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
    notifyMsg('Customer name is required.', 'danger');
    resetSaveBtn(btn, '<i class="bi bi-check-circle-fill me-1"></i>Save Record');
    return;
  }
  if (!amount || amount <= 0) {
    notifyMsg('Amount must be greater than zero.', 'danger');
    resetSaveBtn(btn, '<i class="bi bi-check-circle-fill me-1"></i>Save Record');
    return;
  }
  if (!reason) {
    notifyMsg('Reason or description is required.', 'danger');
    resetSaveBtn(btn, '<i class="bi bi-check-circle-fill me-1"></i>Save Record');
    return;
  }

  try {
    const payload = { customerName, customerPhone, amount, reason, saleReference };
    const saved = await window.API.recordCustomerMoney(payload);

    if (recordMoneyModalInstance) recordMoneyModalInstance.hide();
    notifyMsg(`Recorded ${saved.referenceNumber || ''} for ${customerName} — KSh ${fmtKsh(amount)}`, 'success');

    await loadAllCustomerMoneyData();
  } catch (err) {
    notifyMsg('Failed to save record: ' + (err.message || 'Unknown error'), 'danger');
  } finally {
    resetSaveBtn(btn, '<i class="bi bi-check-circle-fill me-1"></i>Save Record');
  }
}

// ============================================================================
// MODAL: EDIT RECORD METADATA
// ============================================================================

async function openEditModal(recordId) {
  const record = allMoneyRecords.find(r => String(r.id) === String(recordId))
    || await window.API.getCustomerMoneyRecord(recordId);

  if (!record) {
    notifyMsg('Record not found.', 'danger');
    return;
  }

  safeSet('em-id', record.id, 'value');
  safeSet('em-ref', record.referenceNumber || '', 'value');
  safeSet('em-customer-name', record.customerName || '', 'value');
  safeSet('em-customer-phone', record.customerPhone || '', 'value');
  safeSet('em-amount', Number(record.amount || 0).toFixed(2), 'value');
  safeSet('em-reason', record.reason || '', 'value');
  safeSet('em-sale-ref', record.saleReference || '', 'value');

  const amtEl = document.getElementById('em-amount');
  const noteEl = document.getElementById('em-amount-note');
  const canEditAmt = record.status === 'UNCLAIMED' && Number(record.amountCollected || 0) === 0;
  if (amtEl) amtEl.readOnly = !canEditAmt;
  if (noteEl) {
    noteEl.textContent = canEditAmt
      ? 'Original amount can be adjusted while record is UNCLAIMED.'
      : 'Original amount is locked because collection has already started.';
  }

  if (editMoneyModalInstance) editMoneyModalInstance.show();
}

async function handleEditMoneySubmit(event) {
  event.preventDefault();
  const id = document.getElementById('em-id')?.value;
  const customerName = document.getElementById('em-customer-name')?.value.trim();
  const customerPhone = document.getElementById('em-customer-phone')?.value.trim() || null;
  const reason = document.getElementById('em-reason')?.value.trim();
  const saleReference = document.getElementById('em-sale-ref')?.value.trim() || null;
  const amtInput = document.getElementById('em-amount');
  const payload = { customerName, customerPhone, reason, saleReference };
  if (amtInput && !amtInput.readOnly && amtInput.value) {
    payload.amount = parseFloat(amtInput.value);
  }

  try {
    await window.API.editCustomerMoney(id, payload);
    if (editMoneyModalInstance) editMoneyModalInstance.hide();
    notifyMsg('Record updated and logged in audit trail.', 'success');
    await loadAllCustomerMoneyData();
  } catch (err) {
    notifyMsg('Update failed: ' + (err.message || 'Unknown error'), 'danger');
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
    notifyMsg('Customer money record not found.', 'danger');
    return;
  }

  if (record.status === 'CANCELLED') {
    notifyMsg('Cannot collect from a cancelled record.', 'danger');
    return;
  }

  _currentCollectRecord = record;

  // Fresh unique idempotency key per modal session prevents duplicate double-submit payouts
  const idempKey = `CMC-${record.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  safeSet('col-idempotency-key', idempKey, 'value');
  safeSet('col-money-id', record.id, 'value');
  safeSet('col-summary-customer', escHtml(record.customerName));
  safeSet('col-summary-ref', escHtml(record.referenceNumber));
  safeSet('col-summary-original', 'KSh ' + fmtKsh(record.amount));
  safeSet('col-summary-collected', 'KSh ' + fmtKsh(record.amountCollected));
  safeSet('col-summary-remaining', 'KSh ' + fmtKsh(record.remainingBalance));
  safeSet('col-max-text', fmtKsh(record.remainingBalance));
  safeSet('col-after-preview', 'KSh ' + fmtKsh(record.remainingBalance));

  const recipientInput = document.getElementById('col-recipient-name');
  if (recipientInput) recipientInput.value = record.customerName;

  const recipientPhone = document.getElementById('col-recipient-phone');
  if (recipientPhone) recipientPhone.value = record.customerPhone || '';

  const notesEl = document.getElementById('col-notes');
  if (notesEl) notesEl.value = '';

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
  if (amtInput) {
    amtInput.value = Number(_currentCollectRecord.remainingBalance).toFixed(2);
    updateRemainingPreview();
  }
}

function updateRemainingPreview() {
  if (!_currentCollectRecord) return;
  const currentRem = Number(_currentCollectRecord.remainingBalance) || 0;
  const entering = parseFloat(document.getElementById('col-amount')?.value) || 0;
  const after = currentRem - entering;
  const el = document.getElementById('col-after-preview');
  if (!el) return;

  if (entering > currentRem) {
    el.textContent = 'Exceeds balance!';
    el.className = 'text-danger fw-bold';
  } else {
    el.textContent = 'KSh ' + fmtKsh(Math.max(0, after));
    el.className = after === 0 ? 'text-success fw-bold' : 'text-navy fw-bold';
  }
}

async function handleCollectMoneySubmit(event) {
  event.preventDefault();

  const btn = document.getElementById('btn-submit-collection');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Processing...';
  }

  const moneyId = document.getElementById('col-money-id')?.value;
  const idempotencyKey = document.getElementById('col-idempotency-key')?.value;
  const amountRaw = document.getElementById('col-amount')?.value;
  const paymentMethod = document.getElementById('col-payment-method')?.value || 'CASH';
  const recipientName = document.getElementById('col-recipient-name')?.value.trim();
  const recipientPhone = document.getElementById('col-recipient-phone')?.value.trim() || null;
  const notes = document.getElementById('col-notes')?.value.trim() || null;

  const amount = parseFloat(amountRaw);

  if (!amount || amount <= 0) {
    notifyMsg('Collection amount must be greater than zero.', 'danger');
    resetSaveBtn(btn, '<i class="bi bi-check2-circle me-1"></i>Confirm & Release Funds');
    return;
  }
  if (!recipientName) {
    notifyMsg('Recipient name is required.', 'danger');
    resetSaveBtn(btn, '<i class="bi bi-check2-circle me-1"></i>Confirm & Release Funds');
    return;
  }
  if (_currentCollectRecord && amount > Number(_currentCollectRecord.remainingBalance)) {
    notifyMsg(`Cannot collect KSh ${fmtKsh(amount)} — exceeds remaining balance of KSh ${fmtKsh(_currentCollectRecord.remainingBalance)}.`, 'danger');
    resetSaveBtn(btn, '<i class="bi bi-check2-circle me-1"></i>Confirm & Release Funds');
    return;
  }

  try {
    const collection = await window.API.collectCustomerMoney(moneyId, {
      amount, paymentMethod, recipientName, recipientPhone, notes, idempotencyKey
    });

    if (collectMoneyModalInstance) collectMoneyModalInstance.hide();
    notifyMsg(`Released KSh ${fmtKsh(amount)} to ${recipientName}. Receipt: ${collection.receiptNumber}`, 'success');

    setTimeout(() => openReceiptModal(collection), 400);
    await loadAllCustomerMoneyData();
  } catch (err) {
    notifyMsg('Collection failed: ' + (err.message || 'Unknown error'), 'danger');
  } finally {
    resetSaveBtn(btn, '<i class="bi bi-check2-circle me-1"></i>Confirm & Release Funds');
  }
}

// ============================================================================
// MODAL: RECEIPT / COLLECTION VOUCHER
// ============================================================================

function openReceiptFromEncoded(encoded) {
  try {
    const obj = JSON.parse(decodeURIComponent(encoded));
    openReceiptModal(obj);
  } catch (e) {
    notifyMsg('Could not open receipt preview.', 'danger');
  }
}

function openReceiptModal(collection) {
  const container = document.getElementById('printable-receipt-card');
  if (!container) return;

  const currentUser = window.API ? window.API.getCurrentUser() : null;
  const shopName = (currentUser && currentUser.shopName) ? currentUser.shopName.toUpperCase() : 'MAMAVELMA SMART SHOP';
  const now = formatDateTime(collection.collectionDate || new Date().toISOString());
  const prevBal = fmtKsh(collection.previousBalance);
  const collected = fmtKsh(collection.amountCollected);
  const remaining = fmtKsh(collection.remainingBalance);
  const isFullyCollected = Number(collection.remainingBalance) <= 0;

  container.innerHTML = `
    <div class="text-center border-bottom pb-3 mb-3">
      <div style="font-size:1.25rem; font-weight:bold; letter-spacing:0.5px;">${escHtml(shopName)}</div>
      <div style="font-size:0.82rem;">Customer Money Collection Receipt</div>
      <div style="font-size:0.75rem; color:#64748B;">Official Customer Funds Release Voucher</div>
    </div>

    <div class="mb-2">
      <div class="d-flex justify-content-between">
        <span>Receipt No.:</span><strong>${escHtml(collection.receiptNumber)}</strong>
      </div>
      <div class="d-flex justify-content-between">
        <span>Money Ref.:</span><strong>${escHtml(collection.moneyReference || '—')}</strong>
      </div>
      <div class="d-flex justify-content-between">
        <span>Date &amp; Time:</span><span>${now}</span>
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
        <span>Contact Phone:</span><span>${escHtml(collection.recipientPhone)}</span>
      </div>` : ''}
      <div class="d-flex justify-content-between">
        <span>Released By (Staff):</span><span>${escHtml(collection.releasedByName || 'Shop Staff')}</span>
      </div>
    </div>

    <div class="my-2">
      ${collection.originalAmount != null ? `
      <div class="d-flex justify-content-between">
        <span>Original Money Left:</span><span>KSh ${fmtKsh(collection.originalAmount)}</span>
      </div>` : ''}
      <div class="d-flex justify-content-between">
        <span>Balance Before Payout:</span><span>KSh ${prevBal}</span>
      </div>
      <div class="d-flex justify-content-between">
        <span>Amount Released Now:</span><strong style="color:#059669;">KSh ${collected}</strong>
      </div>
      <div class="d-flex justify-content-between border-top pt-1 mt-1">
        <span>Remaining Balance:</span>
        <strong style="color:${isFullyCollected ? '#059669' : '#D97706'};">KSh ${remaining}</strong>
      </div>
    </div>

    <div class="d-flex justify-content-between mt-1">
      <span>Release Method:</span><strong>${escHtml(collection.paymentMethod || 'CASH')}</strong>
    </div>

    ${collection.notes ? `<div class="text-muted small mt-2 border-top pt-1">Note: ${escHtml(collection.notes)}</div>` : ''}

    <div class="text-center border-top pt-3 mt-3" style="font-size:0.75rem; color:#64748B;">
      ${isFullyCollected
        ? '<div style="font-weight:bold; color:#059669;">✓ FULLY COLLECTED — Balance is now KSh 0.00</div>'
        : `<div>Remaining balance KSh ${remaining} held safely for future collection.</div>`
      }
      <div class="mt-2">copyright2026 mamavelma smart shop at all rights resevered and designed by Joash Odiwuor</div>
    </div>`;

  if (receiptModalInstance) receiptModalInstance.show();
}

function printReceiptDirectly() {
  document.body.classList.add('printing-receipt');
  window.print();
  setTimeout(() => document.body.classList.remove('printing-receipt'), 500);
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
    notifyMsg('Cancellation reason is required.', 'danger');
    return;
  }

  try {
    await window.API.cancelCustomerMoney(moneyId, reason);
    if (cancelModalInstance) cancelModalInstance.hide();
    notifyMsg('Customer money record has been cancelled and logged.', 'warning');
    await loadAllCustomerMoneyData();
  } catch (err) {
    notifyMsg('Cancellation failed: ' + (err.message || 'Unknown error'), 'danger');
  }
}

// ============================================================================
// MODAL: DETAILS + COLLECTION HISTORY + AUDIT LOGS
// ============================================================================

async function viewAuditLogs(recordId) {
  const summaryEl = document.getElementById('detail-record-summary');
  const colTbody = document.getElementById('detail-collections-tbody');
  const auditTbody = document.getElementById('audit-logs-tbody');

  if (colTbody) colTbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted">Loading...</td></tr>';
  if (auditTbody) auditTbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted"><span class="spinner-border spinner-border-sm me-2"></span>Loading audit trail...</td></tr>';

  if (auditLogsModalInstance) auditLogsModalInstance.show();

  const record = allMoneyRecords.find(r => String(r.id) === String(recordId))
    || await window.API.getCustomerMoneyRecord(recordId);

  if (summaryEl && record) {
    summaryEl.innerHTML = `
      <div class="row g-2 small">
        <div class="col-md-4">
          <div class="text-muted">Reference</div>
          <strong class="text-primary">${escHtml(record.referenceNumber)}</strong>
        </div>
        <div class="col-md-4">
          <div class="text-muted">Customer</div>
          <strong>${escHtml(record.customerName)}</strong> ${record.customerPhone ? `<span class="text-muted">(${escHtml(record.customerPhone)})</span>` : ''}
        </div>
        <div class="col-md-4">
          <div class="text-muted">Status</div>
          ${statusBadge(record.status)}
        </div>
        <div class="col-md-4">
          <div class="text-muted">Original Left Behind</div>
          <strong>KSh ${fmtKsh(record.amount)}</strong>
        </div>
        <div class="col-md-4">
          <div class="text-muted">Total Collected</div>
          <strong class="text-success">KSh ${fmtKsh(record.amountCollected)}</strong>
        </div>
        <div class="col-md-4">
          <div class="text-muted">Remaining Balance</div>
          <strong class="text-warning">KSh ${fmtKsh(record.remainingBalance)}</strong>
        </div>
        <div class="col-12 border-top pt-2 mt-2">
          <span class="text-muted">Reason:</span> ${escHtml(record.reason || '—')}
          ${record.saleReference ? `<span class="ms-3 text-muted">Linked Sale Ref:</span> <code>${escHtml(record.saleReference)}</code>` : ''}
        </div>
      </div>`;
  }

  try {
    const [cols, logs] = await Promise.all([
      window.API.getCustomerMoneyCollections(recordId),
      window.API.getCustomerMoneyAuditLogs(recordId)
    ]);

    if (colTbody) {
      if (!cols || cols.length === 0) {
        colTbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted small">No collections released yet for this record.</td></tr>';
      } else {
        colTbody.innerHTML = cols.map(c => `
          <tr>
            <td><code class="text-success">${escHtml(c.receiptNumber)}</code></td>
            <td class="small">${formatDateTime(c.collectionDate)}</td>
            <td class="fw-bold text-success">KSh ${fmtKsh(c.amountCollected)}</td>
            <td><span class="badge bg-secondary">${escHtml(c.paymentMethod)}</span></td>
            <td class="small">${escHtml(c.recipientName)}</td>
            <td class="small">${escHtml(c.releasedByName)}</td>
            <td class="small fw-semibold">KSh ${fmtKsh(c.remainingBalance)}</td>
          </tr>`).join('');
      }
    }

    if (auditTbody) {
      if (!logs || logs.length === 0) {
        if (record) {
          auditTbody.innerHTML = `
            <tr>
              <td class="small">${formatDateTime(record.recordedAt)}</td>
              <td><span class="badge bg-primary">RECORDED</span></td>
              <td class="small">${escHtml(record.staffName || 'Staff')}</td>
              <td class="small">Recorded KSh ${fmtKsh(record.amount)} for ${escHtml(record.customerName)}.</td>
              <td class="small fw-semibold">KSh ${fmtKsh(record.amount)}</td>
            </tr>`;
        } else {
          auditTbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">No audit log entries found.</td></tr>';
        }
      } else {
        auditTbody.innerHTML = logs.map(log => `
          <tr>
            <td class="small">${formatDateTime(log.performedAt)}</td>
            <td>${getActionBadge(log.action)}</td>
            <td class="small">${escHtml(log.performedByName || 'System')}</td>
            <td class="small">${escHtml(log.description || '—')}</td>
            <td class="small fw-semibold">${log.newBalance != null ? 'KSh ' + fmtKsh(log.newBalance) : '—'}</td>
          </tr>`).join('');
      }
    }
  } catch (err) {
    if (auditTbody) {
      auditTbody.innerHTML = `<tr><td colspan="5" class="text-center text-danger">Failed to load history: ${escHtml(err.message || 'Error')}</td></tr>`;
    }
  }
}

// ============================================================================
// REPORTS TAB
// ============================================================================

async function runCustomerMoneyReport() {
  const startDate = document.getElementById('rep-start-date')?.value || '';
  const endDate = document.getElementById('rep-end-date')?.value || '';
  const customer = document.getElementById('rep-customer-filter')?.value.trim() || '';
  const staff = document.getElementById('rep-staff-filter')?.value || 'ALL';
  const status = document.getElementById('rep-status-filter')?.value || 'ALL';

  try {
    const report = await window.API.getCustomerMoneyReports({
      startDate, endDate, customer, staff, status
    });

    const records = Array.isArray(report) ? report : (report.records || []);
    lastReportRecords = records;

    safeSet('rep-summary-count', Number(report.recordCount ?? records.length).toLocaleString());
    safeSet('rep-summary-original', 'KSh ' + fmtKsh(report.totalOriginal || 0));
    safeSet('rep-summary-collected', 'KSh ' + fmtKsh(report.totalCollected || 0));
    safeSet('rep-summary-remaining', 'KSh ' + fmtKsh(report.totalRemaining || 0));

    const tbody = document.getElementById('rep-table-tbody');
    if (!tbody) return;

    if (records.length === 0) {
      tbody.innerHTML = '<tr><td colspan="11" class="text-center py-4 text-muted">No matching records for the selected filters.</td></tr>';
      return;
    }

    tbody.innerHTML = records.map(r => `
      <tr>
        <td><code class="text-primary">${escHtml(r.referenceNumber)}</code></td>
        <td class="fw-semibold">${escHtml(r.customerName)}</td>
        <td class="small text-muted">${escHtml(r.customerPhone || '—')}</td>
        <td class="small">${escHtml(r.reason || '—')}</td>
        <td class="small text-muted">${escHtml(r.saleReference || '—')}</td>
        <td class="text-end fw-semibold">KSh ${fmtKsh(r.amount)}</td>
        <td class="text-end text-success">KSh ${fmtKsh(r.amountCollected)}</td>
        <td class="text-end fw-bold text-warning">KSh ${fmtKsh(r.remainingBalance)}</td>
        <td>${statusBadge(r.status)}</td>
        <td class="small text-muted">${formatDateTime(r.recordedAt)}</td>
        <td class="small text-muted">${escHtml(r.staffName || 'Staff')}</td>
      </tr>`).join('');
  } catch (err) {
    console.warn('Report load error:', err);
  }
}

function printReportView() {
  document.body.classList.remove('printing-receipt');
  window.print();
}

function exportReportCSV() {
  exportCsvRows(lastReportRecords.length ? lastReportRecords : allMoneyRecords, 'customer_money_report');
}

function exportCustomerMoneyCSV() {
  exportCsvRows(allMoneyRecords, 'customer_money_ledger');
}

function exportCsvRows(records, filePrefix) {
  if (!records || records.length === 0) {
    notifyMsg('No records to export.', 'warning');
    return;
  }

  const headers = ['Reference Number', 'Customer Name', 'Phone', 'Original Amount (KSh)',
    'Amount Collected (KSh)', 'Remaining Balance (KSh)', 'Status', 'Reason', 'Sale Ref', 'Recorded At', 'Staff'];
  const csvEsc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

  const rows = records.map(r => [
    csvEsc(r.referenceNumber),
    csvEsc(r.customerName),
    csvEsc(r.customerPhone),
    Number(r.amount || 0).toFixed(2),
    Number(r.amountCollected || 0).toFixed(2),
    Number(r.remainingBalance || 0).toFixed(2),
    csvEsc(r.status),
    csvEsc(r.reason),
    csvEsc(r.saleReference),
    csvEsc(r.recordedAt ? new Date(r.recordedAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }) : ''),
    csvEsc(r.staffName || 'Staff')
  ]);

  const csvContent = [headers.map(csvEsc), ...rows].map(row => row.join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filePrefix}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  notifyMsg('CSV exported successfully.', 'success');
}

// ============================================================================
// UTILITY HELPERS
// ============================================================================

function statusBadge(status) {
  const map = {
    'UNCLAIMED': '<span class="badge badge-status-unclaimed px-2 py-1 rounded-pill">⏳ Unclaimed</span>',
    'PARTIALLY_COLLECTED': '<span class="badge badge-status-partially px-2 py-1 rounded-pill">⟳ Partially Collected</span>',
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
    'EDITED': '<span class="badge bg-warning text-dark">EDITED</span>',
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
      timeZone: 'Africa/Nairobi',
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

function escAttr(str) {
  return escHtml(str);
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

function notifyMsg(message, type = 'info') {
  if (typeof window.showToast === 'function' && window.Swal) {
    const iconMap = { success: 'success', danger: 'error', warning: 'warning', info: 'info' };
    window.showToast(message, iconMap[type] || 'info');
    return;
  }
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
