/**
 * DEBT MANAGEMENT & MONEY LENDING MODULE (debts.js)
 * Enterprise-grade client controller for tracking debtors, debts, repayments,
 * statements, overdue alerts, and receipts.
 */

let allDebts = [];
let allDebtors = [];
let allPayments = [];
let debtModalInstance = null;
let debtorModalInstance = null;
let paymentModalInstance = null;
let statementModalInstance = null;
let receiptModalInstance = null;

document.addEventListener('DOMContentLoaded', async () => {
  // Initialize Bootstrap modals
  const debtModalEl = document.getElementById('modalRecordDebt');
  if (debtModalEl) debtModalInstance = new bootstrap.Modal(debtModalEl);

  const debtorModalEl = document.getElementById('modalRegisterDebtor');
  if (debtorModalEl) debtorModalInstance = new bootstrap.Modal(debtorModalEl);

  const payModalEl = document.getElementById('modalRecordPayment');
  if (payModalEl) paymentModalInstance = new bootstrap.Modal(payModalEl);

  const stmtModalEl = document.getElementById('modalDebtorStatement');
  if (stmtModalEl) statementModalInstance = new bootstrap.Modal(stmtModalEl);

  const rcptModalEl = document.getElementById('modalPaymentReceipt');
  if (rcptModalEl) receiptModalInstance = new bootstrap.Modal(rcptModalEl);

  // Setup search & filter listeners
  setupEventListeners();

  window.addEventListener('shop:backend-online', async () => {
    await loadAllDebtData();
  });

  // Load initial data
  await loadAllDebtData();
});

function setupEventListeners() {
  const searchInput = document.getElementById('debt-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', () => filterAndRenderDebts());
  }

  const typeFilter = document.getElementById('debt-type-filter');
  if (typeFilter) {
    typeFilter.addEventListener('change', () => filterAndRenderDebts());
  }

  const statusFilter = document.getElementById('debt-status-filter');
  if (statusFilter) {
    statusFilter.addEventListener('change', () => filterAndRenderDebts());
  }

  const debtorSearch = document.getElementById('debtor-search-input');
  if (debtorSearch) {
    debtorSearch.addEventListener('input', (e) => filterAndRenderDebtors(e.target.value));
  }
}

async function loadAllDebtData() {
  try {
    await Promise.all([
      loadDashboardMetrics(),
      loadDebts(),
      loadDebtors(),
      loadPayments(),
      loadReminders()
    ]);
  } catch (err) {
    console.error('Error loading debt management data:', err);
  }
}

// =========================================================================
// 1. DASHBOARD ANALYTICS
// =========================================================================

async function loadDashboardMetrics() {
  if (!window.API) return;
  try {
    const data = await window.API.getDebtDashboard();
    
    const owedEl = document.getElementById('metric-total-owed');
    if (owedEl) owedEl.textContent = formatCurrency(data.totalMoneyOwed, true);

    const todayEl = document.getElementById('metric-today-payments');
    if (todayEl) todayEl.textContent = formatCurrency(data.todayPayments, true);

    const debtorsEl = document.getElementById('metric-active-debtors');
    if (debtorsEl) debtorsEl.textContent = `${formatNumber(data.activeDebtorsCount)} persons`;

    const overdueCountEl = document.getElementById('metric-overdue-count');
    if (overdueCountEl) overdueCountEl.textContent = `${data.overdueDebtsCount} debts`;

    const overdueAmtEl = document.getElementById('metric-overdue-amount');
    if (overdueAmtEl) overdueAmtEl.textContent = `${formatCurrency(data.overdueTotalAmount, true)} overdue`;

    // Sidebar badge
    const badge = document.getElementById('sidebar-debt-badge');
    if (badge) {
      if (data.overdueDebtsCount > 0) {
        badge.textContent = data.overdueDebtsCount;
        badge.style.display = 'inline-block';
      } else {
        badge.style.display = 'none';
      }
    }
  } catch (err) {
    console.warn('Dashboard load error:', err);
  }
}

// =========================================================================
// 2. ALL DEBTS LEDGER
// =========================================================================

async function loadDebts() {
  if (!window.API) return;
  try {
    allDebts = await window.API.getDebts();
    filterAndRenderDebts();
  } catch (err) {
    console.error('Failed to load debts:', err);
    const tbody = document.getElementById('debts-table-tbody');
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="10" class="text-center py-4 text-danger"><i class="bi bi-exclamation-triangle me-1"></i> ${err.message || 'Error loading debts'}</td></tr>`;
    }
  }
}

function filterAndRenderDebts() {
  const searchTerm = (document.getElementById('debt-search-input')?.value || '').toLowerCase().trim();
  const selectedType = document.getElementById('debt-type-filter')?.value || 'ALL';
  const selectedStatus = document.getElementById('debt-status-filter')?.value || 'ALL';

  const filtered = allDebts.filter((d) => {
    if (selectedType !== 'ALL' && d.debtType !== selectedType) return false;
    if (selectedStatus !== 'ALL' && d.status !== selectedStatus) return false;

    if (searchTerm) {
      const matchName = (d.debtorName || '').toLowerCase().includes(searchTerm);
      const matchPhone = (d.debtorPhone || '').toLowerCase().includes(searchTerm);
      const matchRef = (d.debtReference || '').toLowerCase().includes(searchTerm);
      const matchReason = (d.reason || '').toLowerCase().includes(searchTerm);
      if (!matchName && !matchPhone && !matchRef && !matchReason) return false;
    }
    return true;
  });

  const tbody = document.getElementById('debts-table-tbody');
  if (!tbody) return;

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="text-center py-5">
          <i class="bi bi-wallet fs-1 text-muted d-block mb-2"></i>
          <h6 class="fw-bold text-navy">No matching debts found</h6>
          <p class="text-muted small mb-3">Record money lent, customer credit, or service debts to see them here.</p>
          <button class="btn btn-sm btn-primary" onclick="openNewDebtModal()" style="background-color: var(--emerald-green); border-color: var(--emerald-green);">
            <i class="bi bi-plus-lg me-1"></i> Record New Debt
          </button>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map((d, idx) => {
    const escDebtor = escapeHtml(d.debtorName);
    const escPhone = escapeHtml(d.debtorPhone);
    const escReason = escapeHtml(d.reason);
    const escRef = escapeHtml(d.debtReference);

    let statusBadge = '';
    if (d.status === 'PAID') {
      statusBadge = '<span class="badge-debt-paid"><i class="bi bi-check-circle-fill me-1"></i> Paid / Cleared</span>';
    } else if (d.status === 'PARTIALLY_PAID') {
      statusBadge = '<span class="badge-debt-partial"><i class="bi bi-hourglass-split me-1"></i> Partially Paid</span>';
    } else if (d.status === 'OVERDUE') {
      statusBadge = '<span class="badge-debt-overdue"><i class="bi bi-exclamation-octagon-fill me-1"></i> Overdue</span>';
    } else {
      statusBadge = '<span class="badge-debt-unpaid"><i class="bi bi-x-circle-fill me-1"></i> Unpaid</span>';
    }

    const typeLabel = formatDebtType(d.debtType);
    const isCleared = Number(d.remainingBalance) <= 0;

    return `
      <tr>
        <td class="text-muted small">${idx + 1}</td>
        <td>
          <span class="badge bg-light text-navy border font-monospace" style="font-size: 11px;">${escRef}</span>
          <div class="text-muted" style="font-size: 10px;">${formatDate(d.debtDate)}</div>
        </td>
        <td>
          <div class="fw-bold text-navy">${escDebtor}</div>
          <div class="text-muted small"><i class="bi bi-telephone me-1"></i>${escPhone}</div>
        </td>
        <td>
          <div class="d-flex align-items-center gap-1 mb-0.5">
            <span class="badge-debt-type">${typeLabel}</span>
          </div>
          <div class="text-muted small" title="${escReason}">${escReason}</div>
        </td>
        <td class="align-number fw-semibold text-secondary">
          ${formatCurrency(d.originalAmount, true)}
        </td>
        <td class="align-number text-success fw-semibold">
          ${formatCurrency(d.amountPaid, true)}
        </td>
        <td class="align-number fw-bold ${isCleared ? 'text-muted' : 'text-danger'} fs-6">
          ${formatCurrency(d.remainingBalance, true)}
        </td>
        <td>
          ${d.dueDate ? `
            <div class="${d.status === 'OVERDUE' ? 'text-danger fw-bold' : 'text-secondary small'}">
              <i class="bi bi-calendar-event me-1"></i>${formatDate(d.dueDate)}
            </div>
          ` : '<span class="text-muted small">None</span>'}
        </td>
        <td class="text-center">
          ${statusBadge}
        </td>
        <td class="text-center">
          <div class="action-btn-group">
            ${!isCleared ? `
              <button class="btn-table-action bg-success-subtle text-success border-success-subtle" onclick="openPaymentModal('${d.id}', '${d.debtorId}')" title="Record Payment">
                <i class="bi bi-cash-coin"></i> Pay
              </button>
            ` : ''}
            <button class="btn-table-action" onclick="viewDebtorStatement('${d.debtorId}')" title="Debtor Statement">
              <i class="bi bi-file-earmark-text"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// =========================================================================
// 3. DEBTORS DIRECTORY
// =========================================================================

async function loadDebtors() {
  if (!window.API) return;
  try {
    allDebtors = await window.API.getDebtors();
    filterAndRenderDebtors();
    populateDebtorDropdowns();
  } catch (err) {
    console.error('Failed to load debtors:', err);
  }
}

function filterAndRenderDebtors(searchQuery = '') {
  const query = searchQuery.toLowerCase().trim();
  const filtered = allDebtors.filter((d) => {
    if (!query) return true;
    return (d.fullName || '').toLowerCase().includes(query) ||
           (d.phone || '').toLowerCase().includes(query) ||
           (d.idNumber || '').toLowerCase().includes(query);
  });

  const tbody = document.getElementById('debtors-table-tbody');
  if (!tbody) return;

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" class="text-center py-5">
          <i class="bi bi-person-x fs-1 text-muted d-block mb-2"></i>
          <h6 class="fw-bold text-navy">No debtors found</h6>
          <p class="text-muted small">Register debtors who borrow money or take goods on credit.</p>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map((d, idx) => {
    const escName = escapeHtml(d.fullName);
    const escPhone = escapeHtml(d.phone);
    const escId = escapeHtml(d.idNumber || '—');
    const escAddress = escapeHtml(d.address || '—');
    const balance = Number(d.currentBalance || 0);
    const heldBalance = Number(d.currentCustomerHeldBalance || 0);
    const escRef = escapeHtml(d.customerReference || ('CUST-' + String(d.id).padStart(4, '0')));

    return `
      <tr>
        <td class="text-muted small">${idx + 1}</td>
        <td>
          <div class="fw-bold text-navy">${escName}</div>
          <div class="text-muted" style="font-size: 11px;"><span class="font-monospace">${escRef}</span> • Added: ${formatDate(d.createdAt)}</div>
        </td>
        <td>
          <a href="tel:${escPhone}" class="text-decoration-none text-navy fw-semibold">
            <i class="bi bi-telephone me-1 text-muted"></i>${escPhone}
          </a>
        </td>
        <td class="text-secondary small font-monospace">${escId}</td>
        <td class="text-muted small">${escAddress}</td>
        <td class="align-number text-secondary fw-semibold">
          ${formatCurrency(d.totalOwed, true)}
        </td>
        <td class="align-number text-success fw-semibold">
          ${formatCurrency(d.totalPaid, true)}
        </td>
        <td class="align-number fw-bold ${balance > 0 ? 'text-danger' : 'text-success'} fs-6">
          ${formatCurrency(balance, true)}
        </td>
        <td class="align-number fw-bold ${heldBalance > 0 ? 'text-primary' : 'text-muted'}">
          ${formatCurrency(heldBalance, true)}
        </td>
        <td class="text-center">
          <div class="action-btn-group">
            <button class="btn-table-action" onclick="viewDebtorStatement('${d.id}')" title="Unified Customer Account Statement">
              <i class="bi bi-file-earmark-text"></i> Statement
            </button>
            <button class="btn-table-action bg-success-subtle text-success border-success-subtle" onclick="openPaymentModal(null, '${d.id}')" title="Record Customer Payment">
              <i class="bi bi-cash-coin"></i>
            </button>
            <button class="btn-table-action bg-primary-subtle text-primary border-primary-subtle" onclick="openNewDebtModal('${d.id}')" title="New Debt for this Person">
              <i class="bi bi-plus-lg"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function populateDebtorDropdowns() {
  const selectCreate = document.getElementById('debt-modal-debtor-select');
  if (selectCreate) {
    const currentVal = selectCreate.value;
    selectCreate.innerHTML = `
      <option value="">-- Choose Existing Debtor --</option>
      <option value="__NEW__">+ Register a New Person</option>
      ${allDebtors.map(d => `<option value="${d.id}">${escapeHtml(d.fullName)} (${escapeHtml(d.phone)}) - Bal: ${formatCurrency(d.currentBalance, true)}</option>`).join('')}
    `;
    if (currentVal) selectCreate.value = currentVal;
  }

  const selectPay = document.getElementById('pay-modal-debtor-select');
  if (selectPay) {
    selectPay.innerHTML = `
      <option value="">-- Choose Customer --</option>
      ${allDebtors.map(d => `<option value="${d.id}">${escapeHtml(d.fullName)} (${escapeHtml(d.phone)}) - Debt: ${formatCurrency(d.currentBalance, true)}${Number(d.currentCustomerHeldBalance) > 0 ? ` | Held: ${formatCurrency(d.currentCustomerHeldBalance, true)}` : ''}</option>`).join('')}
    `;
  }

  const selectRep = document.getElementById('rep-settle-debtor');
  if (selectRep) {
    const cur = selectRep.value;
    selectRep.innerHTML = `
      <option value="">All Customers</option>
      ${allDebtors.map(d => `<option value="${d.id}">${escapeHtml(d.fullName)} (${escapeHtml(d.phone)})</option>`).join('')}
    `;
    if (cur) selectRep.value = cur;
  }
}

// =========================================================================
// 4. PAYMENTS HISTORY
// =========================================================================

async function loadPayments() {
  if (!window.API) return;
  try {
    allPayments = await window.API.getDebtPayments();
    renderPayments();
  } catch (err) {
    console.error('Failed to load payments:', err);
  }
}

function renderPayments() {
  const tbody = document.getElementById('payments-table-tbody');
  if (!tbody) return;

  if (allPayments.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="11" class="text-center py-5 text-muted">
          <i class="bi bi-receipt-cutoff fs-1 d-block mb-2"></i>
          No repayments recorded yet.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = allPayments.map((p, idx) => {
    return `
      <tr>
        <td class="text-muted small">${idx + 1}</td>
        <td>
          <span class="badge bg-success-subtle text-success border border-success-subtle font-monospace">${escapeHtml(p.receiptNo)}</span>
        </td>
        <td>${formatDate(p.paymentDate)}</td>
        <td class="fw-bold text-navy">${escapeHtml(p.debtorName)}</td>
        <td>
          <span class="badge bg-light text-navy border font-monospace" style="font-size: 10px;">${escapeHtml(p.debtReference)}</span>
          <div class="text-muted small text-truncate" style="max-width: 150px;">${escapeHtml(p.debtReason || '')}</div>
        </td>
        <td class="align-number fw-bold text-success">
          ${formatCurrency(p.amount, true)}
        </td>
        <td><span class="badge bg-light text-secondary border">${escapeHtml(p.paymentMethod)}</span></td>
        <td class="small font-monospace">${escapeHtml(p.paymentReference || '—')}</td>
        <td class="align-number text-secondary fw-semibold">
          ${formatCurrency(p.newBalance, true)}
        </td>
        <td class="small text-muted">${escapeHtml(p.receivedBy || 'Staff')}</td>
        <td class="text-center">
          <button class="btn btn-sm btn-outline-secondary py-0.5 px-2" onclick="viewPaymentReceipt('${p.id}')">
            <i class="bi bi-printer"></i>
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

// =========================================================================
// 5. REMINDERS & OVERDUE
// =========================================================================

async function loadReminders() {
  if (!window.API) return;
  try {
    const data = await window.API.getDebtReminders();

    // Overdue list
    const overdueBadge = document.getElementById('reminders-overdue-badge');
    if (overdueBadge) overdueBadge.textContent = `${data.overdueCount} Overdue`;

    const overdueTbody = document.getElementById('reminders-overdue-tbody');
    if (overdueTbody) {
      if (data.overdueDebts.length === 0) {
        overdueTbody.innerHTML = `<tr><td colspan="4" class="text-center py-4 text-muted"><i class="bi bi-shield-check text-success me-1"></i> No overdue debts! All repayments are up to date.</td></tr>`;
      } else {
        overdueTbody.innerHTML = data.overdueDebts.map(d => `
          <tr>
            <td>
              <div class="fw-bold text-navy">${escapeHtml(d.debtorName)}</div>
              <div class="text-muted small">${escapeHtml(d.debtorPhone)} • Ref: ${escapeHtml(d.debtReference)}</div>
            </td>
            <td class="text-danger fw-bold">
              ${formatDate(d.dueDate)}
            </td>
            <td class="text-end fw-bold text-danger">
              ${formatCurrency(d.remainingBalance, true)}
            </td>
            <td class="text-center">
              <button class="btn btn-sm btn-outline-danger py-0.5 px-2" onclick="openPaymentModal('${d.id}', '${d.debtorId}')">
                Collect
              </button>
            </td>
          </tr>
        `).join('');
      }
    }

    // Upcoming list
    const upcomingBadge = document.getElementById('reminders-upcoming-badge');
    if (upcomingBadge) upcomingBadge.textContent = `${data.upcomingCount} Due`;

    const upcomingTbody = document.getElementById('reminders-upcoming-tbody');
    if (upcomingTbody) {
      if (data.upcomingDebts.length === 0) {
        upcomingTbody.innerHTML = `<tr><td colspan="4" class="text-center py-4 text-muted">No debts maturing within the next 7 days.</td></tr>`;
      } else {
        upcomingTbody.innerHTML = data.upcomingDebts.map(d => `
          <tr>
            <td>
              <div class="fw-bold text-navy">${escapeHtml(d.debtorName)}</div>
              <div class="text-muted small">${escapeHtml(d.debtorPhone)} • Ref: ${escapeHtml(d.debtReference)}</div>
            </td>
            <td class="text-primary fw-semibold">
              ${formatDate(d.dueDate)}
            </td>
            <td class="text-end fw-bold text-navy">
              ${formatCurrency(d.remainingBalance, true)}
            </td>
            <td class="text-center">
              <button class="btn btn-sm btn-outline-success py-0.5 px-2" onclick="openPaymentModal('${d.id}', '${d.debtorId}')">
                Collect
              </button>
            </td>
          </tr>
        `).join('');
      }
    }
  } catch (err) {
    console.warn('Reminders load error:', err);
  }
}

// =========================================================================
// 6. RECORD NEW DEBT MODAL & ACTIONS
// =========================================================================

function openNewDebtModal(preselectedDebtorId = null) {
  const form = document.getElementById('form-record-debt');
  if (form) form.reset();

  const dateInput = document.getElementById('debt-modal-date');
  if (dateInput) dateInput.value = new Date().toISOString().split('T')[0];

  const select = document.getElementById('debt-modal-debtor-select');
  if (select) {
    if (preselectedDebtorId) {
      select.value = preselectedDebtorId;
      toggleNewDebtorFields(preselectedDebtorId);
    } else {
      select.value = '';
      toggleNewDebtorFields('');
    }
  }

  calculateDebtPreview();

  if (debtModalInstance) debtModalInstance.show();
}

function toggleNewDebtorFields(val) {
  const container = document.getElementById('new-debtor-inline-fields');
  const nameInput = document.getElementById('debt-new-debtor-name');
  const phoneInput = document.getElementById('debt-new-debtor-phone');

  if (val === '__NEW__') {
    if (container) container.style.display = 'block';
    if (nameInput) nameInput.required = true;
    if (phoneInput) phoneInput.required = true;
  } else {
    if (container) container.style.display = 'none';
    if (nameInput) {
      nameInput.required = false;
      nameInput.value = '';
    }
    if (phoneInput) {
      phoneInput.required = false;
      phoneInput.value = '';
    }
  }
}

function calculateDebtPreview() {
  const amount = Number(document.getElementById('debt-modal-amount')?.value) || 0;
  const initial = Number(document.getElementById('debt-modal-initial-payment')?.value) || 0;
  const balance = Math.max(0, amount - initial);

  const preview = document.getElementById('debt-modal-balance-preview');
  if (preview) {
    preview.textContent = formatCurrency(balance, true);
    preview.className = balance > 0 ? 'fs-5 fw-bold text-danger currency-ksh' : 'fs-5 fw-bold text-success currency-ksh';
  }

  // Toggle initial payment method and ref rows
  const methodRow = document.getElementById('initial-payment-method-row');
  const refRow = document.getElementById('initial-payment-ref-row');
  if (methodRow && refRow) {
    if (initial > 0) {
      methodRow.style.display = 'block';
      refRow.style.display = 'block';
    } else {
      methodRow.style.display = 'none';
      refRow.style.display = 'none';
    }
  }
}

async function handleCreateDebtSubmit(e) {
  e.preventDefault();

  const submitBtn = document.getElementById('btn-submit-debt');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Recording...';
  }

  try {
    const debtorSelectVal = document.getElementById('debt-modal-debtor-select')?.value;
    let debtorId = null;
    let newDebtorName = null;
    let newDebtorPhone = null;

    if (debtorSelectVal === '__NEW__') {
      newDebtorName = document.getElementById('debt-new-debtor-name')?.value.trim();
      newDebtorPhone = document.getElementById('debt-new-debtor-phone')?.value.trim();
      if (!newDebtorName || !newDebtorPhone) {
        throw new Error('New debtor name and phone number are required.');
      }
    } else if (debtorSelectVal) {
      debtorId = Number(debtorSelectVal);
    } else {
      throw new Error('Please select an existing debtor or choose "+ Register a New Person".');
    }

    const originalAmount = Number(document.getElementById('debt-modal-amount')?.value);
    if (!originalAmount || originalAmount <= 0) {
      throw new Error('Original debt amount must be greater than zero.');
    }

    const initialPayment = Number(document.getElementById('debt-modal-initial-payment')?.value) || 0;
    if (initialPayment > originalAmount) {
      throw new Error('Initial payment cannot be greater than the original debt amount.');
    }

    const payload = {
      debtorId,
      newDebtorName,
      newDebtorPhone,
      debtType: document.getElementById('debt-modal-type')?.value,
      reason: document.getElementById('debt-modal-reason')?.value.trim(),
      originalAmount,
      initialPayment,
      paymentMethod: document.getElementById('debt-modal-pay-method')?.value,
      paymentReference: document.getElementById('debt-modal-pay-ref')?.value.trim(),
      debtDate: document.getElementById('debt-modal-date')?.value,
      dueDate: document.getElementById('debt-modal-due-date')?.value || null,
      notes: document.getElementById('debt-modal-notes')?.value.trim() || null
    };

    const savedDebt = await window.API.recordDebt(payload);

    if (debtModalInstance) debtModalInstance.hide();
    showToast(`Debt record ${savedDebt.debtReference} created successfully!`, 'success');

    await loadAllDebtData();
  } catch (err) {
    Swal.fire({
      icon: 'error',
      title: 'Failed to Record Debt',
      text: err.message || 'Please check your inputs.'
    });
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="bi bi-check2-circle me-1"></i> Save Debt Record';
    }
  }
}

// =========================================================================
// 7. REGISTER DEBTOR MODAL
// =========================================================================

function openNewDebtorModal() {
  const form = document.getElementById('form-register-debtor');
  if (form) form.reset();
  if (debtorModalInstance) debtorModalInstance.show();
}

async function handleCreateDebtorSubmit(e) {
  e.preventDefault();

  try {
    const payload = {
      fullName: document.getElementById('reg-debtor-name')?.value.trim(),
      phone: document.getElementById('reg-debtor-phone')?.value.trim(),
      idNumber: document.getElementById('reg-debtor-idnumber')?.value.trim() || null,
      email: document.getElementById('reg-debtor-email')?.value.trim() || null,
      address: document.getElementById('reg-debtor-address')?.value.trim() || null,
      notes: document.getElementById('reg-debtor-notes')?.value.trim() || null
    };

    const saved = await window.API.createDebtor(payload);
    if (debtorModalInstance) debtorModalInstance.hide();
    showToast(`Debtor ${saved.fullName} registered successfully!`, 'success');

    await loadDebtors();
  } catch (err) {
    Swal.fire({
      icon: 'error',
      title: 'Registration Error',
      text: err.message || 'Could not register debtor.'
    });
  }
}

// =========================================================================
// 8. RECORD PAYMENT MODAL & SUBMISSION
// =========================================================================

let currentPaymentMode = 'AUTO';
let currentSettlementIdempotencyKey = null;
let allocationPreviewTimer = null;

function openPaymentModal(debtId = null, debtorId = null) {
  const form = document.getElementById('form-record-payment');
  if (form) form.reset();

  currentSettlementIdempotencyKey = 'DSET-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);

  const dateInput = document.getElementById('pay-modal-date');
  if (dateInput) dateInput.value = typeof window.getKenyaDateISO === 'function' ? window.getKenyaDateISO() : new Date().toISOString().split('T')[0];

  const modeToUse = debtId ? 'SINGLE' : 'AUTO';
  const autoRadio = document.getElementById('pay-mode-auto');
  const singleRadio = document.getElementById('pay-mode-single');
  if (autoRadio) autoRadio.checked = (modeToUse === 'AUTO');
  if (singleRadio) singleRadio.checked = (modeToUse === 'SINGLE');
  togglePaymentMode(modeToUse);

  document.getElementById('pay-allocation-preview-box')?.classList.add('d-none');
  document.getElementById('pay-customer-summary-bar')?.classList.add('d-none');

  const debtorSelect = document.getElementById('pay-modal-debtor-select');
  if (debtorSelect && debtorId) {
    debtorSelect.value = debtorId;
    onPaymentDebtorChanged(debtorId, debtId);
  } else if (debtId) {
    const debt = allDebts.find(d => String(d.id) === String(debtId));
    if (debt && debtorSelect) {
      debtorSelect.value = debt.debtorId;
      onPaymentDebtorChanged(debt.debtorId, debtId);
    }
  }

  if (paymentModalInstance) paymentModalInstance.show();
}

window.togglePaymentMode = function(mode) {
  currentPaymentMode = mode === 'SINGLE' ? 'SINGLE' : 'AUTO';
  const singleWrap = document.getElementById('pay-single-debt-wrapper');
  const debtSelect = document.getElementById('pay-modal-debt-select');
  const infoAlert = document.getElementById('pay-debt-info-alert');
  const amountInput = document.getElementById('pay-modal-amount');

  if (currentPaymentMode === 'SINGLE') {
    singleWrap?.classList.remove('d-none');
    if (debtSelect) debtSelect.required = true;
    document.getElementById('pay-allocation-preview-box')?.classList.add('d-none');
  } else {
    singleWrap?.classList.add('d-none');
    if (debtSelect) debtSelect.required = false;
    if (infoAlert) infoAlert.style.display = 'none';
    if (amountInput) {
      amountInput.removeAttribute('max');
      amountInput.placeholder = 'Enter full, partial, or overpayment amount';
    }
    scheduleAllocationPreview();
  }
};

window.onPaymentDebtorChanged = function(debtorId, preselectedDebtId = null) {
  const summaryBar = document.getElementById('pay-customer-summary-bar');
  if (!debtorId) {
    summaryBar?.classList.add('d-none');
    document.getElementById('pay-allocation-preview-box')?.classList.add('d-none');
    populateDebtorDebtsForPayment(null);
    return;
  }

  const debtor = allDebtors.find(d => String(d.id) === String(debtorId));
  if (summaryBar && debtor) {
    summaryBar.classList.remove('d-none');
    document.getElementById('pay-cust-total-debt').textContent = formatCurrency(debtor.currentBalance || 0, true);
    document.getElementById('pay-cust-held-balance').textContent = formatCurrency(debtor.currentCustomerHeldBalance || 0, true);
  }

  populateDebtorDebtsForPayment(debtorId, preselectedDebtId);
  scheduleAllocationPreview();
};

window.scheduleAllocationPreview = function() {
  if (currentPaymentMode !== 'AUTO') return;
  clearTimeout(allocationPreviewTimer);
  allocationPreviewTimer = setTimeout(updateLiveAllocationPreview, 180);
};

async function updateLiveAllocationPreview() {
  const box = document.getElementById('pay-allocation-preview-box');
  const debtorId = document.getElementById('pay-modal-debtor-select')?.value;
  const amount = Number(document.getElementById('pay-modal-amount')?.value);

  if (!box || !debtorId || !amount || amount <= 0 || currentPaymentMode !== 'AUTO') {
    box?.classList.add('d-none');
    return;
  }

  let preview = null;
  try {
    if (window.API && window.API.isBackendOnline) {
      preview = await window.API.previewDebtAllocation(debtorId, amount);
    }
  } catch {
    preview = null;
  }

  if (!preview) {
    // Client-side oldest-first fallback preview
    const unpaid = allDebts
      .filter(d => String(d.debtorId) === String(debtorId) && Number(d.remainingBalance) > 0)
      .sort((a, b) => new Date(a.debtDate || a.createdAt) - new Date(b.debtDate || b.createdAt));
    const totalDebt = unpaid.reduce((s, d) => s + Number(d.remainingBalance), 0);
    let rem = amount;
    let applied = 0;
    const allocations = unpaid.map(d => {
      const bal = Number(d.remainingBalance);
      const alloc = Math.min(rem, bal);
      rem = Math.max(0, rem - alloc);
      applied += alloc;
      const newBal = Math.max(0, bal - alloc);
      return {
        debtReference: d.debtReference,
        debtDate: d.debtDate,
        currentBalance: bal,
        allocatedAmount: alloc,
        newBalance: newBal,
        settlementAction: alloc === 0 ? 'UNCHANGED' : (newBal === 0 ? 'CLEARED' : 'PARTIAL')
      };
    });
    preview = {
      paymentAmount: amount,
      totalOutstandingDebt: totalDebt,
      amountAppliedToDebt: applied,
      overpaymentAmount: rem,
      allocations
    };
  }

  box.classList.remove('d-none');
  document.getElementById('prev-alloc-received').textContent = formatCurrency(preview.paymentAmount, true);
  document.getElementById('prev-alloc-total-debt').textContent = formatCurrency(preview.totalOutstandingDebt, true);
  document.getElementById('prev-alloc-applied').textContent = formatCurrency(preview.amountAppliedToDebt, true);
  document.getElementById('prev-alloc-overpay').textContent = formatCurrency(preview.overpaymentAmount, true);

  const overpayAmt = Number(preview.overpaymentAmount || 0);
  const banner = document.getElementById('prev-overpayment-banner');
  if (banner) {
    banner.classList.toggle('d-none', overpayAmt <= 0);
    if (overpayAmt > 0) {
      document.getElementById('prev-overpay-banner-amount').textContent = formatCurrency(overpayAmt, true);
    }
  }

  const badge = document.getElementById('pay-preview-status-badge');
  if (badge) {
    if (overpayAmt > 0) {
      badge.className = 'badge bg-primary';
      badge.textContent = 'Full Clearance + Overpayment Credit';
    } else if (Number(preview.amountAppliedToDebt) >= Number(preview.totalOutstandingDebt) && Number(preview.totalOutstandingDebt) > 0) {
      badge.className = 'badge bg-success';
      badge.textContent = 'Full Debt Clearance';
    } else {
      badge.className = 'badge bg-warning text-dark';
      badge.textContent = 'Partial Settlement';
    }
  }

  const tbody = document.getElementById('pay-allocation-rows');
  if (tbody) {
    const rows = preview.allocations || [];
    tbody.innerHTML = rows.length === 0
      ? '<tr><td colspan="6" class="text-center text-muted py-2">No unpaid debts — entire payment will be credited to Customer Balance.</td></tr>'
      : rows.map(r => `
        <tr>
          <td class="font-monospace fw-semibold">${escapeHtml(r.debtReference)}</td>
          <td>${formatDate(r.debtDate)}</td>
          <td class="text-end">${formatCurrency(r.currentBalance, true)}</td>
          <td class="text-end fw-bold text-success">${formatCurrency(r.allocatedAmount, true)}</td>
          <td class="text-end fw-bold ${Number(r.newBalance) > 0 ? 'text-danger' : 'text-muted'}">${formatCurrency(r.newBalance, true)}</td>
          <td class="text-center">
            <span class="badge ${r.settlementAction === 'CLEARED' ? 'bg-success' : (r.settlementAction === 'PARTIAL' ? 'bg-warning text-dark' : 'bg-light text-muted border')}">${r.settlementAction}</span>
          </td>
        </tr>
      `).join('');
  }
}

function populateDebtorDebtsForPayment(debtorId, preselectedDebtId = null) {
  const debtSelect = document.getElementById('pay-modal-debt-select');
  if (!debtSelect) return;

  if (!debtorId) {
    debtSelect.innerHTML = '<option value="">-- Choose Debtor First --</option>';
    document.getElementById('pay-debt-info-alert').style.display = 'none';
    return;
  }

  // Filter debts for this debtor with remaining balance > 0
  const debtorDebts = allDebts.filter(d => String(d.debtorId) === String(debtorId) && Number(d.remainingBalance) > 0);

  if (debtorDebts.length === 0) {
    debtSelect.innerHTML = '<option value="">No outstanding debts for this person (All Cleared!)</option>';
    document.getElementById('pay-debt-info-alert').style.display = 'none';
    return;
  }

  debtSelect.innerHTML = `
    <option value="">-- Select Debt to Pay --</option>
    ${debtorDebts.map(d => `
      <option value="${d.id}" data-balance="${d.remainingBalance}" data-original="${d.originalAmount}" data-paid="${d.amountPaid}">
        ${escapeHtml(d.debtReference)} — ${escapeHtml(d.reason)} (Bal: ${formatCurrency(d.remainingBalance, true)})
      </option>
    `).join('')}
  `;

  if (preselectedDebtId) {
    debtSelect.value = preselectedDebtId;
    handleDebtSelectionForPayment(preselectedDebtId);
  }
}

function handleDebtSelectionForPayment(debtId) {
  const alertBox = document.getElementById('pay-debt-info-alert');
  const amountInput = document.getElementById('pay-modal-amount');

  if (!debtId) {
    if (alertBox) alertBox.style.display = 'none';
    if (amountInput) amountInput.removeAttribute('max');
    return;
  }

  const debt = allDebts.find(d => String(d.id) === String(debtId));
  if (!debt) return;

  if (alertBox) {
    document.getElementById('pay-info-original').textContent = formatCurrency(debt.originalAmount, true);
    document.getElementById('pay-info-paid').textContent = formatCurrency(debt.amountPaid, true);
    document.getElementById('pay-info-balance').textContent = formatCurrency(debt.remainingBalance, true);
    alertBox.style.display = 'block';
  }

  if (amountInput) {
    amountInput.max = debt.remainingBalance;
    amountInput.placeholder = `Up to ${debt.remainingBalance}`;
  }
}

async function handleRecordPaymentSubmit(e) {
  e.preventDefault();

  const submitBtn = document.getElementById('btn-submit-payment');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Processing...';
  }

  try {
    const debtorId = document.getElementById('pay-modal-debtor-select')?.value;
    if (!debtorId) {
      throw new Error('Please select a customer first.');
    }

    const amount = Number(document.getElementById('pay-modal-amount')?.value);
    if (!amount || amount <= 0) {
      throw new Error('Payment amount must be greater than zero.');
    }

    if (currentPaymentMode === 'AUTO') {
      const payload = {
        debtorId: Number(debtorId),
        amount,
        paymentMethod: document.getElementById('pay-modal-method')?.value,
        paymentReference: document.getElementById('pay-modal-ref')?.value.trim() || null,
        paymentDate: document.getElementById('pay-modal-date')?.value,
        notes: document.getElementById('pay-modal-notes')?.value.trim() || null,
        idempotencyKey: currentSettlementIdempotencyKey
      };
      const receipt = await window.API.recordCustomerSettlement(payload);
      if (paymentModalInstance) paymentModalInstance.hide();
      showToast(
        Number(receipt.overpaymentAmount) > 0
          ? `Settled debts & transferred ${formatCurrency(receipt.overpaymentAmount, true)} overpayment to Customer Balance!`
          : `Payment of ${formatCurrency(receipt.totalPaymentAmount, true)} allocated successfully!`,
        'success'
      );
      renderSettlementReceiptModal(receipt);
      await loadAllDebtData();
      if (document.getElementById('tab-settlements')?.classList.contains('active')) {
        loadSettlementReports();
      }
      return;
    }

    const debtId = document.getElementById('pay-modal-debt-select')?.value;
    if (!debtId) {
      throw new Error('Please select the specific debt you are recording payment for.');
    }

    const payload = {
      debtId: Number(debtId),
      amount,
      paymentMethod: document.getElementById('pay-modal-method')?.value,
      paymentReference: document.getElementById('pay-modal-ref')?.value.trim() || null,
      paymentDate: document.getElementById('pay-modal-date')?.value,
      notes: document.getElementById('pay-modal-notes')?.value.trim() || null
    };

    const savedPayment = await window.API.recordDebtPayment(payload);

    if (paymentModalInstance) paymentModalInstance.hide();
    showToast(`Payment of ${formatCurrency(savedPayment.amount, true)} recorded successfully!`, 'success');

    // Show receipt
    viewPaymentReceipt(savedPayment.id);

    await loadAllDebtData();
  } catch (err) {
    Swal.fire({
      icon: 'error',
      title: 'Payment Error',
      text: err.message || 'Could not record payment.'
    });
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<i class="bi bi-check2-circle me-1"></i> Confirm & Generate Receipt';
    }
  }
}

// =========================================================================
// 9. DEBTOR ACCOUNT STATEMENT (Printable)
// =========================================================================

async function viewDebtorStatement(debtorId) {
  try {
    const statement = await window.API.getDebtorStatement(debtorId);
    const d = statement.debtor;
    const balance = Number(statement.currentBalance || 0);

    const container = document.getElementById('statement-content-container');
    if (!container) return;

    container.innerHTML = `
      <!-- Printable Statement Header -->
      <div class="border-bottom pb-3 mb-4">
        <div class="d-flex justify-content-between align-items-start flex-wrap gap-2">
          <div>
            <h4 class="fw-bold text-navy mb-0">SMART SHOP MANAGEMENT SYSTEM</h4>
            <div class="text-muted small">Retail POS & Credit Management Ledger • Kenya Edition</div>
          </div>
          <div class="text-end">
            <span class="badge bg-navy text-white px-3 py-1 fs-6 font-monospace" style="background: var(--primary-navy);">
              ACCOUNT STATEMENT
            </span>
            <div class="text-muted small mt-1">Generated: ${new Date().toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })}</div>
          </div>
        </div>
      </div>

      <!-- Debtor Details & Summary Cards -->
      <div class="row g-3 mb-4">
        <div class="col-md-6">
          <div class="p-3 rounded bg-light border h-100">
            <div class="text-uppercase small fw-bold text-muted mb-2">Debtor Profile</div>
            <div class="fs-5 fw-bold text-navy mb-1">${escapeHtml(d.fullName)}</div>
            <div class="small text-secondary mb-1"><i class="bi bi-telephone me-1"></i> Phone: <strong>${escapeHtml(d.phone)}</strong></div>
            ${d.idNumber ? `<div class="small text-secondary mb-1"><i class="bi bi-card-text me-1"></i> ID/Ref: ${escapeHtml(d.idNumber)}</div>` : ''}
            ${d.address ? `<div class="small text-secondary mb-1"><i class="bi bi-geo-alt me-1"></i> Location: ${escapeHtml(d.address)}</div>` : ''}
            ${d.email ? `<div class="small text-secondary mb-1"><i class="bi bi-envelope me-1"></i> Email: ${escapeHtml(d.email)}</div>` : ''}
          </div>
        </div>

        <div class="col-md-6">
          <div class="p-3 rounded bg-light border h-100 d-flex flex-column justify-content-between">
            <div class="text-uppercase small fw-bold text-muted mb-2">Financial Balance Summary</div>
            <div class="d-flex justify-content-between py-1 border-bottom small">
              <span>Total Obligations Incurred:</span>
              <strong class="text-navy">${formatCurrency(statement.totalOwed, true)}</strong>
            </div>
            <div class="d-flex justify-content-between py-1 border-bottom small">
              <span>Total Payments Received:</span>
              <strong class="text-success">${formatCurrency(statement.totalPaid, true)}</strong>
            </div>
            <div class="d-flex justify-content-between py-1 border-bottom small">
              <span>Total Overpayments Transferred:</span>
              <strong class="text-primary">${formatCurrency(statement.totalOverpaymentsTransferred || 0, true)}</strong>
            </div>
            <div class="d-flex justify-content-between py-1 border-bottom small">
              <span>Current Customer-Held Balance:</span>
              <strong class="text-warning-emphasis">${formatCurrency(statement.currentCustomerHeldBalance || 0, true)}</strong>
            </div>
            <div class="d-flex justify-content-between py-2 mt-1">
              <span class="fw-bold">Current Net Debt Balance:</span>
              <span class="fs-4 fw-bold ${balance > 0 ? 'text-danger' : 'text-success'} currency-ksh">
                ${formatCurrency(balance, true)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- Itemized Debts Ledger -->
      <div class="mb-4">
        <h6 class="fw-bold text-navy mb-2"><i class="bi bi-journal-text me-1"></i> Record of Obligations & Debts</h6>
        <div class="table-responsive">
          <table class="table table-bordered table-sm align-middle" style="font-size: 0.84rem;">
            <thead class="table-light">
              <tr>
                <th>Date</th>
                <th>Debt Ref</th>
                <th>Type</th>
                <th>Reason</th>
                <th>Due Date</th>
                <th class="text-end">Original</th>
                <th class="text-end">Paid</th>
                <th class="text-end">Remaining</th>
                <th class="text-center">Status</th>
              </tr>
            </thead>
            <tbody>
              ${statement.debts.map(item => `
                <tr>
                  <td>${formatDate(item.debtDate)}</td>
                  <td class="font-monospace fw-semibold">${escapeHtml(item.debtReference)}</td>
                  <td><span class="badge bg-light text-secondary border">${formatDebtType(item.debtType)}</span></td>
                  <td>${escapeHtml(item.reason)}</td>
                  <td>${item.dueDate ? formatDate(item.dueDate) : '—'}</td>
                  <td class="text-end">${formatCurrency(item.originalAmount, true)}</td>
                  <td class="text-end text-success">${formatCurrency(item.amountPaid, true)}</td>
                  <td class="text-end fw-bold ${Number(item.remainingBalance) > 0 ? 'text-danger' : 'text-muted'}">${formatCurrency(item.remainingBalance, true)}</td>
                  <td class="text-center"><span class="badge ${item.status === 'PAID' ? 'bg-success' : (item.status === 'OVERDUE' ? 'bg-danger' : 'bg-warning text-dark')}">${item.status}</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Payment History Ledger -->
      <div>
        <h6 class="fw-bold text-navy mb-2"><i class="bi bi-clock-history me-1"></i> Payment Transaction History</h6>
        ${statement.payments.length === 0 ? `
          <div class="alert alert-light text-muted small border mb-0">No repayments recorded for this debtor yet.</div>
        ` : `
          <div class="table-responsive">
            <table class="table table-bordered table-sm align-middle" style="font-size: 0.84rem;">
              <thead class="table-light">
                <tr>
                  <th>Date</th>
                  <th>Receipt No</th>
                  <th>Debt Reference</th>
                  <th class="text-end">Amount Paid</th>
                  <th>Method</th>
                  <th>Reference</th>
                  <th class="text-end">Balance After</th>
                  <th>Received By</th>
                </tr>
              </thead>
              <tbody>
                ${statement.payments.map(p => `
                  <tr>
                    <td>${formatDate(p.paymentDate)}</td>
                    <td class="font-monospace text-success fw-bold">${escapeHtml(p.receiptNo)}</td>
                    <td class="font-monospace">${escapeHtml(p.debtReference)}</td>
                    <td class="text-end text-success fw-bold">${formatCurrency(p.amount, true)}</td>
                    <td>${escapeHtml(p.paymentMethod)}</td>
                    <td class="font-monospace small">${escapeHtml(p.paymentReference || '—')}</td>
                    <td class="text-end fw-semibold">${formatCurrency(p.newBalance, true)}</td>
                    <td class="small text-muted">${escapeHtml(p.receivedBy || 'Staff')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>

      <div class="mt-4 pt-3 border-top text-center text-muted small">
        This account statement is generated directly from authorized system ledger records.
      </div>
    `;

    if (statementModalInstance) statementModalInstance.show();
  } catch (err) {
    Swal.fire('Error', err.message || 'Failed to load debtor statement', 'error');
  }
}

function printStatement() {
  window.print();
}

// =========================================================================
// 10. PAYMENT RECEIPT MODAL
// =========================================================================

async function viewPaymentReceipt(paymentId) {
  try {
    const p = await window.API.getDebtPaymentReceipt(paymentId);
    const container = document.getElementById('receipt-printable-container');
    if (!container) return;

    container.innerHTML = `
      <div class="border p-4 rounded bg-white shadow-sm font-monospace text-navy" style="font-size: 0.9rem;">
        <div class="text-center pb-3 border-bottom mb-3">
          <div class="fw-bold fs-5">SMART SHOP MANAGEMENT</div>
          <div class="small text-muted">Kenya Retail POS & Credit Module</div>
          <div class="mt-2 text-uppercase fw-bold text-success border border-success p-1 rounded d-inline-block">
            DEBT REPAYMENT RECEIPT
          </div>
        </div>

        <div class="d-flex justify-content-between mb-1">
          <span class="text-muted">Receipt No:</span>
          <strong>${escapeHtml(p.receiptNo)}</strong>
        </div>
        <div class="d-flex justify-content-between mb-1">
          <span class="text-muted">Payment Date:</span>
          <span>${formatDate(p.paymentDate)}</span>
        </div>
        <div class="d-flex justify-content-between mb-2">
          <span class="text-muted">Received From:</span>
          <strong>${escapeHtml(p.debtorName)}</strong>
        </div>

        <div class="p-2.5 bg-light rounded border my-3">
          <div class="d-flex justify-content-between small text-muted mb-1">
            <span>Debt Reference:</span>
            <span class="font-monospace">${escapeHtml(p.debtReference)}</span>
          </div>
          <div class="d-flex justify-content-between small text-muted mb-2">
            <span>Debt Reason:</span>
            <span>${escapeHtml(p.debtReason || '')}</span>
          </div>
          <div class="d-flex justify-content-between fs-5 fw-bold text-success border-top pt-2">
            <span>AMOUNT PAID:</span>
            <span>${formatCurrency(p.amount, true)}</span>
          </div>
        </div>

        <div class="d-flex justify-content-between mb-1 small">
          <span class="text-muted">Payment Method:</span>
          <span>${escapeHtml(p.paymentMethod)}</span>
        </div>
        ${p.paymentReference ? `
          <div class="d-flex justify-content-between mb-1 small">
            <span class="text-muted">Transaction Code:</span>
            <span>${escapeHtml(p.paymentReference)}</span>
          </div>
        ` : ''}
        <div class="d-flex justify-content-between mb-1 small">
          <span class="text-muted">Previous Balance:</span>
          <span>${formatCurrency(p.previousBalance, true)}</span>
        </div>
        <div class="d-flex justify-content-between fw-bold mb-3 border-top pt-1 text-danger">
          <span>Remaining Balance:</span>
          <span>${formatCurrency(p.newBalance, true)}</span>
        </div>

        <div class="text-muted small pt-2 border-top text-center">
          Received by: <strong>${escapeHtml(p.receivedBy || 'Staff')}</strong><br>
          Thank you for your repayment!
        </div>
      </div>
    `;

    if (receiptModalInstance) receiptModalInstance.show();
  } catch (err) {
    Swal.fire('Error', err.message || 'Could not load receipt.', 'error');
  }
}

function printReceipt() {
  window.print();
}

// =========================================================================
// 11. EXPORT TO CSV
// =========================================================================

function exportDebtsToCSV() {
  if (allDebts.length === 0) {
    showToast('No debts to export!', 'info');
    return;
  }

  const headers = ['Debt Reference', 'Debtor Name', 'Phone', 'Debt Type', 'Reason', 'Original Amount', 'Amount Paid', 'Remaining Balance', 'Status', 'Debt Date', 'Due Date'];
  const rows = allDebts.map(d => [
    `"${d.debtReference}"`,
    `"${d.debtorName.replace(/"/g, '""')}"`,
    `"${d.debtorPhone}"`,
    `"${d.debtType}"`,
    `"${(d.reason || '').replace(/"/g, '""')}"`,
    d.originalAmount,
    d.amountPaid,
    d.remainingBalance,
    d.status,
    d.debtDate,
    d.dueDate || ''
  ]);

  const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `smart_duka_debts_export_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// =========================================================================
// 12. UTILITY FORMATTERS
// =========================================================================

function formatDebtType(type) {
  switch (type) {
    case 'MONEY_LENT': return 'Money Lent';
    case 'PRODUCT_CREDIT': return 'Product Credit';
    case 'SERVICE_DEBT': return 'Service Debt';
    case 'BUSINESS_DEBT': return 'Business Debt';
    default: return 'Other Obligation';
  }
}

// =========================================================================
// 13. AUTOMATIC SETTLEMENT RECEIPT, REPORTS & CONTROLLED REVERSAL
// =========================================================================

let lastLoadedSettlements = [];

function renderSettlementReceiptModal(r) {
  const container = document.getElementById('receipt-printable-container');
  if (!container || !r) return;

  const allocs = r.allocations || [];
  const hasOverpay = Number(r.overpaymentAmount || 0) > 0;
  const isReversed = Boolean(r.isReversed);

  container.innerHTML = `
    <div class="p-3 border rounded bg-white">
      <div class="text-center border-bottom pb-2 mb-3">
        <div class="fw-bold fs-5 text-navy">SMART SHOP MANAGEMENT</div>
        <div class="text-muted small">Customer Debt Settlement Receipt</div>
        <div class="fw-bold font-monospace text-success mt-1">${escapeHtml(r.paymentReference)}</div>
        ${isReversed ? '<div class="badge bg-danger mt-1">REVERSED</div>' : ''}
      </div>

      <div class="small mb-3">
        <div class="d-flex justify-content-between py-1 border-bottom">
          <span class="text-muted">Customer:</span>
          <strong>${escapeHtml(r.debtorName)} (${escapeHtml(r.customerReference || '')})</strong>
        </div>
        <div class="d-flex justify-content-between py-1 border-bottom">
          <span class="text-muted">Date &amp; Method:</span>
          <span>${formatDate(r.paymentDate)} • ${escapeHtml(r.paymentMethod)}</span>
        </div>
        <div class="d-flex justify-content-between py-1 border-bottom">
          <span class="text-muted">Payment Received:</span>
          <strong class="fs-6 text-navy">${formatCurrency(r.totalPaymentAmount, true)}</strong>
        </div>
        <div class="d-flex justify-content-between py-1 border-bottom">
          <span class="text-muted">Applied to Debts:</span>
          <strong class="text-success">${formatCurrency(r.amountAppliedToDebt, true)}</strong>
        </div>
        <div class="d-flex justify-content-between py-1 border-bottom">
          <span class="text-muted">Overpayment to Customer Balance:</span>
          <strong class="${hasOverpay ? 'text-primary' : 'text-muted'}">${formatCurrency(r.overpaymentAmount, true)}</strong>
        </div>
        ${r.customerMoneyReference ? `
          <div class="d-flex justify-content-between py-1 border-bottom">
            <span class="text-muted">Customer Balance Ref:</span>
            <span class="badge bg-primary-subtle text-primary font-monospace">${escapeHtml(r.customerMoneyReference)}</span>
          </div>
        ` : ''}
        <div class="d-flex justify-content-between py-1">
          <span class="text-muted">Remaining Total Debt:</span>
          <strong class="${Number(r.remainingTotalDebt) > 0 ? 'text-danger' : 'text-success'}">${formatCurrency(r.remainingTotalDebt, true)}</strong>
        </div>
      </div>

      ${allocs.length > 0 ? `
        <div class="small fw-bold text-navy mb-1">Debt Allocation Breakdown (Oldest First):</div>
        <table class="table table-sm table-bordered mb-2" style="font-size:0.78rem;">
          <thead class="table-light">
            <tr>
              <th>Debt Ref</th>
              <th class="text-end">Allocated</th>
              <th class="text-end">Bal After</th>
            </tr>
          </thead>
          <tbody>
            ${allocs.map(a => `
              <tr>
                <td class="font-monospace">${escapeHtml(a.debtReference)}</td>
                <td class="text-end text-success fw-bold">${formatCurrency(a.amount, true)}</td>
                <td class="text-end">${formatCurrency(a.newBalance, true)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : ''}

      ${isReversed && r.reversalReason ? `<div class="alert alert-danger py-2 px-2 small mb-0"><strong>Reversal Reason:</strong> ${escapeHtml(r.reversalReason)}</div>` : ''}
      <div class="text-center text-muted small mt-2 pt-2 border-top">Received by: ${escapeHtml(r.receivedBy || 'Staff')}</div>
    </div>
  `;

  if (receiptModalInstance) receiptModalInstance.show();
}

window.loadSettlementReports = async function() {
  const tbody = document.getElementById('settlements-report-tbody');
  if (!tbody || !window.API) return;
  try {
    const filters = {
      debtorId: document.getElementById('rep-settle-debtor')?.value || '',
      startDate: document.getElementById('rep-settle-start')?.value || '',
      endDate: document.getElementById('rep-settle-end')?.value || '',
      paymentMethod: document.getElementById('rep-settle-method')?.value || 'ALL',
      status: document.getElementById('rep-settle-status')?.value || 'ALL'
    };
    const rep = await window.API.getDebtSettlementReports(filters);
    const list = rep.settlements || [];
    lastLoadedSettlements = list;

    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = formatCurrency(val || 0, true); };
    setVal('rep-settle-received', rep.totalPaymentsReceived);
    setVal('rep-settle-applied', rep.totalAppliedToDebts);
    setVal('rep-settle-overpay', rep.totalOverpaymentsTransferred);
    setVal('rep-settle-held', rep.totalCustomerBalancesHeld);

    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="10" class="text-center py-4 text-muted">No settlement receipts match your filters.</td></tr>';
      return;
    }

    const isAdmin = window.API.isAdmin ? window.API.isAdmin() : false;
    tbody.innerHTML = list.map(r => {
      const overpay = Number(r.overpaymentAmount || 0);
      const remDebt = Number(r.remainingTotalDebt || 0);
      let badge = '<span class="badge bg-warning text-dark">PARTIAL</span>';
      if (r.isReversed) badge = '<span class="badge bg-danger">REVERSED</span>';
      else if (overpay > 0) badge = '<span class="badge bg-primary">CLEARED + CREDIT</span>';
      else if (remDebt <= 0) badge = '<span class="badge bg-success">CLEARED</span>';

      return `
        <tr>
          <td>${formatDate(r.paymentDate)}</td>
          <td class="font-monospace fw-semibold text-navy">${escapeHtml(r.paymentReference)}</td>
          <td>
            <div class="fw-semibold">${escapeHtml(r.debtorName)}</div>
            <div class="text-muted" style="font-size:11px;">${escapeHtml(r.customerReference || '')}</div>
          </td>
          <td class="align-number fw-bold">${formatCurrency(r.totalPaymentAmount, true)}</td>
          <td class="align-number text-success fw-semibold">${formatCurrency(r.amountAppliedToDebt, true)}</td>
          <td class="align-number ${overpay > 0 ? 'text-primary fw-bold' : 'text-muted'}">
            ${formatCurrency(overpay, true)}
            ${r.customerMoneyReference ? `<div class="font-monospace" style="font-size:10px;">${escapeHtml(r.customerMoneyReference)}</div>` : ''}
          </td>
          <td class="align-number ${remDebt > 0 ? 'text-danger fw-semibold' : 'text-muted'}">${formatCurrency(remDebt, true)}</td>
          <td><span class="badge bg-light text-dark border">${escapeHtml(r.paymentMethod)}</span></td>
          <td>${badge}</td>
          <td class="text-center">
            <div class="action-btn-group">
              <button class="btn-table-action" onclick="viewSettlementReceipt(${r.id})" title="View Receipt"><i class="bi bi-receipt"></i></button>
              ${isAdmin && !r.isReversed ? `<button class="btn-table-action text-danger" onclick="reverseSettlementPrompt(${r.id})" title="Reverse Settlement"><i class="bi bi-arrow-counterclockwise"></i></button>` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="10" class="text-center py-4 text-danger">${escapeHtml(err.message)}</td></tr>`;
  }
};

window.viewSettlementReceipt = async function(id) {
  try {
    const r = await window.API.getDebtSettlementReceipt(id);
    renderSettlementReceiptModal(r);
  } catch (err) {
    Swal.fire('Error', err.message || 'Could not load receipt.', 'error');
  }
};

window.reverseSettlementPrompt = async function(id) {
  const { value: reason, isConfirmed } = await Swal.fire({
    title: 'Reverse Debt Settlement?',
    input: 'text',
    inputLabel: 'Mandatory reversal reason (restores debt balances and cancels uncollected overpayment credit)',
    inputPlaceholder: 'e.g. Wrong customer selected / M-Pesa reversed',
    showCancelButton: true,
    confirmButtonColor: '#EF4444',
    confirmButtonText: 'Reverse Settlement',
    inputValidator: (v) => (!v || !v.trim()) ? 'Reversal reason is required!' : null
  });
  if (!isConfirmed) return;

  try {
    await window.API.reverseDebtSettlement(id, reason.trim());
    showToast('Settlement reversed and balances restored.', 'success');
    await loadAllDebtData();
    await loadSettlementReports();
  } catch (err) {
    Swal.fire('Reversal Blocked', err.message || 'Could not reverse settlement.', 'error');
  }
};

window.exportSettlementsToCSV = function() {
  if (!lastLoadedSettlements || lastLoadedSettlements.length === 0) {
    showToast('No settlements to export.', 'info');
    return;
  }
  const headers = ['Date', 'Payment Reference', 'Customer', 'Customer Ref', 'Received', 'Applied to Debt', 'Overpayment Credit', 'Customer Balance Ref', 'Remaining Debt', 'Method', 'Reversed'];
  const rows = lastLoadedSettlements.map(r => [
    r.paymentDate || '',
    r.paymentReference || '',
    `"${(r.debtorName || '').replace(/"/g, '""')}"`,
    r.customerReference || '',
    r.totalPaymentAmount || 0,
    r.amountAppliedToDebt || 0,
    r.overpaymentAmount || 0,
    r.customerMoneyReference || '',
    r.remainingTotalDebt || 0,
    r.paymentMethod || '',
    r.isReversed ? 'YES' : 'NO'
  ]);
  const csv = [headers.join(','), ...rows.map(row => row.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `debt_settlements_${typeof window.getKenyaDateISO === 'function' ? window.getKenyaDateISO() : new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};
