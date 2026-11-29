/**
 * SUPER ADMIN MANAGEMENT CONTROLLER (super-admin.js)
 * Manages:
 * - Junior Admin account lifecycle (Create, Edit monthly fee, Suspend, Delete)
 * - Subscription status tracking (Active, Grace period, Expired, Suspended)
 * - Monthly payment confirmations (Receipt generation, M-Pesa STK push readiness)
 * - 30-day courtesy extensions
 * - Audited revenue metrics
 */

let juniorAdminsList = [];

document.addEventListener('DOMContentLoaded', async () => {
  // Check if active user has Admin/Super Admin privileges
  const currentUser = window.API?.getCurrentUser();
  if (!currentUser || (currentUser.role !== 'ADMIN' && currentUser.role !== 'SUPER_ADMIN')) {
    Swal.fire({
      title: 'Restricted Access',
      text: 'Only the Master Super Admin is authorized to access the Subscription Management portal.',
      icon: 'error',
      confirmButtonColor: '#2563EB'
    }).then(() => {
      window.location.replace('../index.html');
    });
    return;
  }

  await loadOverview();
  await loadShops();
  await loadPlans();
  await loadJuniorAdmins();
  await loadPaymentHistory();
  await loadAuditLogs();
  await loadSystemHealth();
});

async function loadOverview() {
  try {
    const overview = await window.API.getSuperAdminOverview();
    const revEl = document.getElementById('stat-revenue-value');
    const adminsEl = document.getElementById('stat-junior-admins-value');
    const activeEl = document.getElementById('stat-active-subs-value');
    const expEl = document.getElementById('stat-expired-subs-value');

    if (revEl) revEl.textContent = formatCurrency(overview.totalMonthlyRevenueKsh || 0);
    if (adminsEl) adminsEl.textContent = overview.totalJuniorAdmins || 0;
    if (activeEl) activeEl.textContent = overview.activeSubscriptions || 0;
    if (expEl) expEl.textContent = (overview.expiredSubscriptions || 0) + (overview.pendingSubscriptions || 0);
  } catch (err) {
    console.warn('Overview metrics load error:', err);
  }
}

async function loadJuniorAdmins() {
  const tbody = document.getElementById('junior-admins-table-body');
  if (!tbody) return;

  try {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-muted"><div class="spinner-border spinner-border-sm me-2"></div> Loading Junior Admins...</td></tr>`;
    juniorAdminsList = await window.API.getJuniorAdmins();

    if (!juniorAdminsList || juniorAdminsList.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7" class="text-center py-5 text-muted">
            <i class="bi bi-people fs-2 d-block mb-2 text-secondary"></i>
            No Junior Admin accounts found. Click <strong>"Add Junior Admin"</strong> to onboard a new store administrator.
          </td>
        </tr>`;
      return;
    }

    tbody.innerHTML = juniorAdminsList.map(admin => {
      const sub = admin.subscription;
      let statusBadge = `<span class="badge-status-expired">NO LICENSE</span>`;
      let daysLeft = '0';
      let expiryText = 'Not activated';

      if (sub) {
        if (sub.status === 'ACTIVE') {
          statusBadge = `<span class="badge-status-active"><i class="bi bi-check-circle-fill me-1"></i> ACTIVE</span>`;
        } else if (sub.status === 'GRACE_PERIOD') {
          statusBadge = `<span class="badge-status-grace"><i class="bi bi-clock-history me-1"></i> GRACE PERIOD</span>`;
        } else if (sub.status === 'SUSPENDED') {
          statusBadge = `<span class="badge-status-suspended"><i class="bi bi-pause-circle-fill me-1"></i> SUSPENDED</span>`;
        } else {
          statusBadge = `<span class="badge-status-expired"><i class="bi bi-x-circle-fill me-1"></i> EXPIRED</span>`;
        }

        daysLeft = sub.daysRemaining !== undefined ? `${sub.daysRemaining} days` : '0';
        expiryText = sub.expiryDate ? new Date(sub.expiryDate).toLocaleDateString('en-GB') : 'Pending Payment';
      }

      return `
        <tr>
          <td class="ps-4">
            <div class="fw-bold text-white">${escapeHtml(admin.fullName || admin.username)}</div>
            <div class="small text-muted">@${escapeHtml(admin.username)}</div>
          </td>
          <td>
            <div class="small text-white"><i class="bi bi-envelope me-1 text-muted"></i> ${escapeHtml(admin.email || 'N/A')}</div>
            <div class="small text-muted"><i class="bi bi-telephone me-1 text-muted"></i> ${escapeHtml(admin.phoneNumber || 'N/A')}</div>
          </td>
          <td>
            <div class="fw-bold text-info">${formatCurrency(sub?.monthlyFeeKsh || 1000)} / mo</div>
            <button class="btn btn-link btn-sm p-0 text-decoration-none text-muted" onclick="openEditFeeModal(${admin.id}, ${sub?.monthlyFeeKsh || 1000})">
              <i class="bi bi-pencil-square me-1"></i> Change Fee
            </button>
          </td>
          <td>${statusBadge}</td>
          <td>${expiryText}</td>
          <td><span class="badge bg-dark border border-secondary">${daysLeft}</span></td>
          <td class="text-end pe-4">
            <div class="dropdown">
              <button class="btn btn-sm btn-outline-secondary dropdown-toggle" type="button" data-bs-toggle="dropdown">
                Manage
              </button>
              <ul class="dropdown-menu dropdown-menu-dark dropdown-menu-end shadow">
                <li>
                  <a class="dropdown-item text-success" href="javascript:void(0)" onclick="openConfirmPaymentModal(${sub?.id || admin.id}, '${escapeHtml(admin.username)}', ${sub?.monthlyFeeKsh || 1000})">
                    <i class="bi bi-cash-coin me-2"></i> Confirm Payment (+30 Days)
                  </a>
                </li>
                <li>
                  <a class="dropdown-item text-info" href="javascript:void(0)" onclick="extendSubscriptionCourtesy(${sub?.id || admin.id})">
                    <i class="bi bi-clock-history me-2"></i> Grant 30-Day Courtesy Extension
                  </a>
                </li>
                <li><hr class="dropdown-divider"></li>
                <li>
                  <a class="dropdown-item text-warning" href="javascript:void(0)" onclick="toggleAdminStatus(${admin.id})">
                    <i class="bi bi-pause-circle me-2"></i> Toggle Active / Suspend
                  </a>
                </li>
                <li>
                  <a class="dropdown-item text-danger" href="javascript:void(0)" onclick="deleteAdminAccount(${admin.id}, '${escapeHtml(admin.username)}')">
                    <i class="bi bi-trash3 me-2"></i> Delete Account
                  </a>
                </li>
              </ul>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-danger"><i class="bi bi-exclamation-triangle me-2"></i> Error: ${err.message}</td></tr>`;
  }
}

async function loadPaymentHistory() {
  const tbody = document.getElementById('payments-table-body');
  if (!tbody) return;

  try {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center py-3 text-muted">Loading payments...</td></tr>`;
    const payments = await window.API.getSubscriptionPayments();

    if (!payments || payments.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-center py-4 text-muted">No subscription payments recorded yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = payments.map(p => {
      return `
        <tr>
          <td class="ps-4"><span class="receipt-code">${escapeHtml(p.receiptNumber || 'RCPT-N/A')}</span></td>
          <td class="fw-bold">${escapeHtml(p.subscription?.user?.username || 'Client Admin')}</td>
          <td class="text-success fw-bold">${formatCurrency(p.amountKsh || 0)}</td>
          <td><span class="badge bg-primary bg-opacity-25 text-info">${escapeHtml(p.paymentMethod || 'MANUAL')}</span></td>
          <td><code>${escapeHtml(p.transactionReference || 'N/A')}</code></td>
          <td><small class="text-muted">${escapeHtml(p.confirmedBy || 'Super Admin')}</small></td>
          <td><small class="text-muted">${p.paymentDate ? new Date(p.paymentDate).toLocaleString('en-GB') : 'N/A'}</small></td>
          <td><span class="badge-status-active">${escapeHtml(p.status || 'COMPLETED')}</span></td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center py-3 text-muted">No payments recorded.</td></tr>`;
  }
}

// -------------------------------------------------------------
// Action Modals
// -------------------------------------------------------------

window.openCreateJuniorAdminModal = async function() {
  const { value: formValues } = await Swal.fire({
    title: 'Create Junior Admin Account',
    background: '#0F172A',
    color: '#F8FAFC',
    html: `
      <div class="text-start p-2">
        <p class="small text-muted mb-3">Create an administrative account for an independent store owner. Configure their individual monthly fee.</p>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Full Name</label>
          <input id="swal-ja-name" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="e.g. Samuel Odhiambo" required>
        </div>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Username</label>
          <input id="swal-ja-user" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="e.g. samuel_admin" required>
        </div>
        <div class="row g-2 mb-2">
          <div class="col-6">
            <label class="form-label small fw-bold text-white">Email Address</label>
            <input id="swal-ja-email" type="email" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="admin@store.ke">
          </div>
          <div class="col-6">
            <label class="form-label small fw-bold text-white">Phone (M-Pesa)</label>
            <input id="swal-ja-phone" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="e.g. 0712345678">
          </div>
        </div>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Assigned Monthly Fee (KSh)</label>
          <select id="swal-ja-fee" class="form-select" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;">
            <option value="500">Tier A: KSh 500 / month (Starter)</option>
            <option value="1000" selected>Tier B: KSh 1,000 / month (Standard)</option>
            <option value="1500">Tier C: KSh 1,500 / month (Premium)</option>
            <option value="2000">Tier D: KSh 2,000 / month (Enterprise)</option>
          </select>
        </div>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Temporary Password (min. 8 chars)</label>
          <input id="swal-ja-pwd" type="password" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="Temporary Password" required>
        </div>
      </div>
    `,
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonText: 'Create Junior Admin',
    confirmButtonColor: '#2563EB',
    cancelButtonColor: '#64748B',
    preConfirm: () => {
      const name = document.getElementById('swal-ja-name').value.trim();
      const username = document.getElementById('swal-ja-user').value.trim();
      const email = document.getElementById('swal-ja-email').value.trim();
      const phone = document.getElementById('swal-ja-phone').value.trim();
      const fee = document.getElementById('swal-ja-fee').value;
      const pwd = document.getElementById('swal-ja-pwd').value;

      if (!name || !username || !pwd || pwd.length < 8) {
        Swal.showValidationMessage('Please provide name, username, and a password of at least 8 characters.');
        return false;
      }
      return {
        fullName: name,
        username: username,
        email: email,
        phoneNumber: phone,
        monthlyFeeKsh: parseFloat(fee),
        password: pwd
      };
    }
  });

  if (formValues) {
    try {
      await window.API.createJuniorAdmin(formValues);
      Swal.fire({
        title: 'Account Created!',
        text: `Junior Admin @${formValues.username} onboarded with monthly tariff of ${formatCurrency(formValues.monthlyFeeKsh)}.`,
        icon: 'success',
        confirmButtonColor: '#2563EB'
      });
      await loadOverview();
      await loadJuniorAdmins();
    } catch (err) {
      Swal.fire('Error', err.message || 'Failed to create account.', 'error');
    }
  }
};

window.openConfirmPaymentModal = async function(subscriptionId, username, defaultFee) {
  const { value: formValues } = await Swal.fire({
    title: `Confirm Payment for @${username}`,
    background: '#0F172A',
    color: '#F8FAFC',
    html: `
      <div class="text-start p-2">
        <p class="small text-muted mb-3">Recording this payment will generate an official receipt and renew this Junior Admin's operational license for 30 days.</p>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Amount (KSh)</label>
          <input id="swal-pay-amt" type="number" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" value="${defaultFee}" required>
        </div>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">Payment Method</label>
          <select id="swal-pay-method" class="form-select" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;">
            <option value="MANUAL_ADMIN" selected>Cash / Direct Bank Deposit</option>
            <option value="MPESA_STK">M-Pesa STK Push / Paybill</option>
            <option value="AIRTEL_MONEY">Airtel Money</option>
          </select>
        </div>
        <div class="mb-2">
          <label class="form-label small fw-bold text-white">M-Pesa / Bank Reference</label>
          <input id="swal-pay-ref" class="form-control" style="background:#17223B; color:#fff; border:1px solid #2B3A5E;" placeholder="e.g. QBC7891234 or Cash">
        </div>
      </div>
    `,
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonText: 'Confirm & Activate (+30 Days)',
    confirmButtonColor: '#10B981',
    cancelButtonColor: '#64748B',
    preConfirm: () => {
      const amt = document.getElementById('swal-pay-amt').value;
      const method = document.getElementById('swal-pay-method').value;
      const ref = document.getElementById('swal-pay-ref').value.trim();
      return {
        amountKsh: parseFloat(amt) || defaultFee,
        paymentMethod: method,
        transactionReference: ref || 'MANUAL-REF-' + Date.now(),
        notes: 'Monthly admin subscription renewal'
      };
    }
  });

  if (formValues) {
    try {
      const paymentRecord = await window.API.confirmSubscriptionPayment(subscriptionId, formValues);
      Swal.fire({
        title: 'Payment Confirmed!',
        html: `
          <p class="mb-2">Account renewed for 30 days.</p>
          <div class="p-2 rounded bg-dark border border-secondary text-center">
            <span class="small text-muted d-block">Generated Receipt:</span>
            <strong class="receipt-code text-info">${paymentRecord.receiptNumber}</strong>
          </div>
        `,
        icon: 'success',
        confirmButtonColor: '#2563EB'
      });
      await loadOverview();
      await loadJuniorAdmins();
      await loadPaymentHistory();
    } catch (err) {
      Swal.fire('Payment Failed', err.message || 'Could not verify payment.', 'error');
    }
  }
};

window.openEditFeeModal = async function(adminId, currentFee) {
  const { value: newFee } = await Swal.fire({
    title: 'Edit Subscription Tariff',
    background: '#0F172A',
    color: '#F8FAFC',
    input: 'number',
    inputLabel: 'Monthly Subscription Amount (KSh)',
    inputValue: currentFee,
    showCancelButton: true,
    confirmButtonColor: '#2563EB',
    confirmButtonText: 'Update Fee',
    inputValidator: (value) => {
      if (!value || parseFloat(value) <= 0) {
        return 'Please enter a valid monthly subscription amount!';
      }
    }
  });

  if (newFee) {
    try {
      await window.API.updateJuniorAdminFee(adminId, parseFloat(newFee));
      Swal.fire({
        toast: true,
        position: 'top',
        icon: 'success',
        title: `Monthly fee updated to ${formatCurrency(newFee)}`,
        timer: 2000
      });
      await loadOverview();
      await loadJuniorAdmins();
    } catch (err) {
      Swal.fire('Error', err.message, 'error');
    }
  }
};

window.extendSubscriptionCourtesy = async function(subscriptionId) {
  const result = await Swal.fire({
    title: 'Grant 30-Day Extension?',
    text: 'This will add 30 days of active access to this Junior Admin without immediate payment.',
    icon: 'question',
    background: '#0F172A',
    color: '#F8FAFC',
    showCancelButton: true,
    confirmButtonText: 'Yes, Extend Access',
    confirmButtonColor: '#2563EB'
  });

  if (result.isConfirmed) {
    try {
      await window.API.extendSubscription(subscriptionId, 30);
      Swal.fire({
        toast: true,
        position: 'top',
        icon: 'success',
        title: '30-day extension applied!',
        timer: 2500
      });
      await loadOverview();
      await loadJuniorAdmins();
    } catch (err) {
      Swal.fire('Error', err.message, 'error');
    }
  }
};

window.toggleAdminStatus = async function(adminId) {
  try {
    await window.API.toggleJuniorAdminStatus(adminId);
    Swal.fire({
      toast: true,
      position: 'top',
      icon: 'success',
      title: 'Admin status updated!',
      timer: 2000
    });
    await loadOverview();
    await loadJuniorAdmins();
  } catch (err) {
    Swal.fire('Error', err.message, 'error');
  }
};

window.deleteAdminAccount = async function(adminId, username) {
  const result = await Swal.fire({
    title: `Delete @${username}?`,
    text: 'This will revoke all access and permanently delete this Junior Admin account. This action is irreversible.',
    icon: 'warning',
    background: '#0F172A',
    color: '#F8FAFC',
    showCancelButton: true,
    confirmButtonColor: '#EF4444',
    confirmButtonText: 'Yes, Delete Account'
  });

  if (result.isConfirmed) {
    try {
      await window.API.deleteJuniorAdmin(adminId);
      Swal.fire({
        toast: true,
        position: 'top',
        icon: 'success',
        title: `Junior Admin @${username} deleted.`,
        timer: 2500
      });
      await loadOverview();
      await loadJuniorAdmins();
    } catch (err) {
      Swal.fire('Error', err.message, 'error');
    }
  }
};

// =========================================================================
// TENANT SHOPS / MULTI-TENANT SAAS SHOPS MANAGEMENT
// =========================================================================

let shopsList = [];

async function loadShops() {
  const tbody = document.getElementById('shops-table-body');
  if (!tbody) return;

  try {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center py-4 text-muted"><div class="spinner-border spinner-border-sm me-2"></div> Loading shops...</td></tr>`;
    shopsList = await window.API.getSuperAdminShops();

    if (!shopsList || shopsList.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-center py-5 text-muted">No shops registered yet. Click <strong>"Add New Shop"</strong> to create one.</td></tr>`;
      return;
    }

    tbody.innerHTML = shopsList.map(shop => {
      let badgeClass = 'badge-status-active';
      if (shop.status === 'SUSPENDED') badgeClass = 'badge-status-suspended';
      else if (shop.status === 'PENDING') badgeClass = 'badge-status-grace';

      return `
        <tr>
          <td class="ps-4">
            <div class="fw-bold text-white">${escapeHtml(shop.name)}</div>
            <div class="small"><span class="badge bg-secondary font-monospace">${escapeHtml(shop.tenantCode)}</span></div>
          </td>
          <td>
            <div class="small text-white">${escapeHtml(shop.ownerName || 'N/A')}</div>
            <div class="small text-muted">${escapeHtml(shop.ownerEmail || '')} ${shop.ownerPhone ? '• ' + escapeHtml(shop.ownerPhone) : ''}</div>
          </td>
          <td>
            <span class="badge bg-dark border text-light">${escapeHtml(shop.businessType || 'General Retail')}</span>
          </td>
          <td>
            <span class="${badgeClass}">${escapeHtml(shop.status)}</span>
          </td>
          <td>
            <span class="badge bg-primary bg-opacity-25 text-primary fw-semibold">${shop.productsCount || 0}</span>
          </td>
          <td>
            <span class="badge bg-success bg-opacity-25 text-success fw-semibold">${shop.salesCount || 0}</span>
          </td>
          <td class="small text-muted">
            ${shop.createdAt ? new Date(shop.createdAt).toLocaleDateString('en-GB') : 'N/A'}
          </td>
          <td class="text-end pe-4">
            <div class="btn-group btn-group-sm">
              ${shop.status === 'ACTIVE' 
                ? `<button class="btn btn-outline-warning btn-sm" onclick="toggleShopStatus(${shop.id}, 'SUSPENDED')" title="Suspend Shop"><i class="bi bi-pause-circle"></i> Suspend</button>`
                : `<button class="btn btn-outline-success btn-sm" onclick="toggleShopStatus(${shop.id}, 'ACTIVE')" title="Activate Shop"><i class="bi bi-check-circle"></i> Activate</button>`
              }
              <button class="btn btn-outline-danger btn-sm" onclick="deleteShopRecord(${shop.id}, '${escapeHtml(shop.name)}')" title="Delete Shop"><i class="bi bi-trash"></i> Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error('Failed to load shops:', err);
    tbody.innerHTML = `<tr><td colspan="8" class="text-center py-4 text-danger"><i class="bi bi-exclamation-triangle me-2"></i> Failed to load shops: ${escapeHtml(err.message)}</td></tr>`;
  }
}

window.toggleShopStatus = async function(shopId, newStatus) {
  try {
    await window.API.updateShopStatus(shopId, newStatus);
    Swal.fire({
      toast: true,
      position: 'top',
      icon: 'success',
      title: `Shop status updated to ${newStatus}`,
      timer: 2000
    });
    await loadShops();
  } catch (err) {
    Swal.fire('Error', err.message, 'error');
  }
};

window.deleteShopRecord = async function(shopId, shopName) {
  const result = await Swal.fire({
    title: `Delete Shop: ${shopName}?`,
    text: "This will permanently delete this shop account, its associated users, and inventory data. This action cannot be undone!",
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#EF4444',
    cancelButtonColor: '#64748B',
    confirmButtonText: 'Yes, delete shop permanently',
    cancelButtonText: 'Cancel'
  });

  if (result.isConfirmed) {
    try {
      await window.API.deleteShop(shopId);
      Swal.fire({
        icon: 'success',
        title: 'Shop Deleted',
        text: `Shop "${shopName}" was permanently removed.`,
        timer: 2000,
        showConfirmButton: false
      });
      await loadShops();
    } catch (err) {
      Swal.fire('Delete Failed', err.message, 'error');
    }
  }
};

window.openCreateShopModal = async function() {
  const { value: formValues } = await Swal.fire({
    title: 'Register New Shop / Tenant',
    background: '#0F172A',
    color: '#F8FAFC',
    html: `
      <div class="text-start">
        <label class="form-label text-light small fw-bold">Shop / Business Name *</label>
        <input id="swal-shop-name" class="form-control mb-2" placeholder="e.g. Mama Velma Supermarket">

        <label class="form-label text-light small fw-bold">Business Type</label>
        <input id="swal-shop-type" class="form-control mb-2" placeholder="e.g. Retail Store, Boutique, Chemist" value="Retail Store">

        <label class="form-label text-light small fw-bold">Owner Full Name *</label>
        <input id="swal-owner-name" class="form-control mb-2" placeholder="e.g. Jane Doe">

        <label class="form-label text-light small fw-bold">Owner Email *</label>
        <input id="swal-owner-email" type="email" class="form-control mb-2" placeholder="e.g. jane@example.com">

        <label class="form-label text-light small fw-bold">Owner Phone Number *</label>
        <input id="swal-owner-phone" class="form-control mb-2" placeholder="e.g. 0712345678">

        <label class="form-label text-light small fw-bold">Admin Username *</label>
        <input id="swal-admin-user" class="form-control mb-2" placeholder="e.g. janedoe">

        <label class="form-label text-light small fw-bold">Admin Password *</label>
        <input id="swal-admin-pwd" type="password" class="form-control mb-2" placeholder="Temporary password">
      </div>
    `,
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonText: 'Create Shop Account',
    confirmButtonColor: '#2563EB',
    preConfirm: () => {
      const name = document.getElementById('swal-shop-name').value.trim();
      const ownerName = document.getElementById('swal-owner-name').value.trim();
      const ownerEmail = document.getElementById('swal-owner-email').value.trim();
      const ownerPhone = document.getElementById('swal-owner-phone').value.trim();
      const username = document.getElementById('swal-admin-user').value.trim();
      const password = document.getElementById('swal-admin-pwd').value;
      const businessType = document.getElementById('swal-shop-type').value.trim();

      if (!name || !ownerName || !ownerEmail || !ownerPhone || !username || !password) {
        Swal.showValidationMessage('Please fill in all required fields.');
        return false;
      }
      return { name, ownerName, ownerEmail, ownerPhone, username, password, businessType };
    }
  });

  if (formValues) {
    try {
      await window.API.createShop(formValues);
      Swal.fire('Success', 'Shop and Owner account successfully created!', 'success');
      await loadShops();
      await loadJuniorAdmins();
    } catch (err) {
      Swal.fire('Error', err.message, 'error');
    }
  }
};

// =========================================================================
// SUBSCRIPTION PLANS & PRICING
// =========================================================================

let plansList = [];

async function loadPlans() {
  const container = document.getElementById('plans-container');
  if (!container) return;

  try {
    plansList = await window.API.getSuperAdminPlans();
    if (!plansList || plansList.length === 0) {
      container.innerHTML = `<div class="col-12 text-center text-muted py-4">No subscription plans found. Click <strong>"Add Plan"</strong> to configure your pricing tiers.</div>`;
      return;
    }

    container.innerHTML = plansList.map(p => `
      <div class="col-12 col-md-6 col-lg-3">
        <div class="card h-100 border border-secondary border-opacity-25" style="background: rgba(15, 23, 42, 0.6); border-radius: 16px;">
          <div class="card-body p-4 d-flex flex-column">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <span class="badge ${p.isActive ? 'bg-success' : 'bg-secondary'}">${p.isActive ? 'ACTIVE' : 'INACTIVE'}</span>
              <span class="badge bg-dark border text-light font-monospace">${escapeHtml(p.planCode)}</span>
            </div>
            <h4 class="text-white fw-bold mb-1">${escapeHtml(p.name)}</h4>
            <div class="my-3">
              <h2 class="text-warning fw-bolder mb-0">KSh ${(p.priceKes || 0).toLocaleString()}</h2>
              <small class="text-muted">per month / ${p.durationDays || 30} days</small>
            </div>
            <ul class="list-unstyled text-white small my-3 flex-grow-1">
              <li class="mb-2"><i class="bi bi-check2-circle text-success me-2"></i><strong>${p.maxAdminSeats || 1}</strong> Admin Seat(s) Included</li>
              <li class="mb-2"><i class="bi bi-check2-circle text-success me-2"></i>Extra Seats: <strong>KSh ${(p.extraSeatPriceKes || 300).toLocaleString()}/seat</strong></li>
              <li class="mb-2"><i class="bi bi-check2-circle ${p.hasAnalytics ? 'text-success' : 'text-muted'} me-2"></i>Advanced Analytics</li>
              <li class="mb-2"><i class="bi bi-check2-circle ${p.hasCustomReceipts ? 'text-success' : 'text-muted'} me-2"></i>Custom Receipts &amp; Branding</li>
            </ul>
            <button class="btn btn-outline-warning btn-sm w-100" onclick="openEditPlanModal(${p.id})">
              <i class="bi bi-pencil-square me-1"></i> Edit Plan
            </button>
          </div>
        </div>
      </div>
    `).join('');
  } catch (err) {
    console.error('Failed to load plans:', err);
    container.innerHTML = `<div class="col-12 text-center text-danger py-4">Failed to load plans: ${escapeHtml(err.message)}</div>`;
  }
}

window.openCreatePlanModal = async function() {
  const { value: planData } = await Swal.fire({
    title: 'Create Subscription Plan',
    background: '#0F172A',
    color: '#F8FAFC',
    html: `
      <div class="text-start">
        <label class="form-label text-light small fw-bold">Plan Name *</label>
        <input id="swal-plan-name" class="form-control mb-2" placeholder="e.g. Standard Business">

        <label class="form-label text-light small fw-bold">Plan Code (UPPERCASE) *</label>
        <input id="swal-plan-code" class="form-control mb-2" placeholder="e.g. STANDARD">

        <label class="form-label text-light small fw-bold">Monthly Price (KSh) *</label>
        <input id="swal-plan-price" type="number" class="form-control mb-2" placeholder="1000" value="1000">

        <label class="form-label text-light small fw-bold">Included Admin Seats *</label>
        <input id="swal-plan-seats" type="number" class="form-control mb-2" placeholder="2" value="2">

        <label class="form-label text-light small fw-bold">Extra Admin Seat Price (KSh/month) *</label>
        <input id="swal-plan-seat-price" type="number" class="form-control mb-2" placeholder="300" value="300">

        <label class="form-label text-light small fw-bold">Description</label>
        <textarea id="swal-plan-desc" class="form-control mb-2" rows="2" placeholder="Plan details"></textarea>
      </div>
    `,
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonText: 'Save Plan',
    confirmButtonColor: '#2563EB',
    preConfirm: () => {
      const name = document.getElementById('swal-plan-name').value.trim();
      const planCode = document.getElementById('swal-plan-code').value.trim().toUpperCase();
      const priceKes = parseFloat(document.getElementById('swal-plan-price').value);
      const maxAdminSeats = parseInt(document.getElementById('swal-plan-seats').value, 10);
      const extraSeatPriceKes = parseFloat(document.getElementById('swal-plan-seat-price').value);
      const description = document.getElementById('swal-plan-desc').value.trim();

      if (!name || !planCode || isNaN(priceKes)) {
        Swal.showValidationMessage('Please fill in Plan Name, Plan Code and valid Price.');
        return false;
      }
      return { name, planCode, priceKes, maxAdminSeats, extraSeatPriceKes, description, isActive: true };
    }
  });

  if (planData) {
    try {
      await window.API.createSuperAdminPlan(planData);
      Swal.fire('Success', 'Plan created successfully!', 'success');
      await loadPlans();
    } catch (err) {
      Swal.fire('Error', err.message, 'error');
    }
  }
};

window.openEditPlanModal = async function(planId) {
  const plan = plansList.find(p => p.id === planId);
  if (!plan) return;

  const { value: planData } = await Swal.fire({
    title: `Edit Plan: ${plan.name}`,
    background: '#0F172A',
    color: '#F8FAFC',
    html: `
      <div class="text-start">
        <label class="form-label text-light small fw-bold">Plan Name *</label>
        <input id="swal-edit-plan-name" class="form-control mb-2" value="${escapeHtml(plan.name)}">

        <label class="form-label text-light small fw-bold">Monthly Price (KSh) *</label>
        <input id="swal-edit-plan-price" type="number" class="form-control mb-2" value="${plan.priceKes}">

        <label class="form-label text-light small fw-bold">Included Admin Seats *</label>
        <input id="swal-edit-plan-seats" type="number" class="form-control mb-2" value="${plan.maxAdminSeats || 1}">

        <label class="form-label text-light small fw-bold">Extra Admin Seat Price (KSh/month) *</label>
        <input id="swal-edit-plan-seat-price" type="number" class="form-control mb-2" value="${plan.extraSeatPriceKes || 300}">

        <label class="form-label text-light small fw-bold">Description</label>
        <textarea id="swal-edit-plan-desc" class="form-control mb-2" rows="2">${escapeHtml(plan.description || '')}</textarea>
      </div>
    `,
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonText: 'Update Plan',
    confirmButtonColor: '#2563EB',
    preConfirm: () => {
      const name = document.getElementById('swal-edit-plan-name').value.trim();
      const priceKes = parseFloat(document.getElementById('swal-edit-plan-price').value);
      const maxAdminSeats = parseInt(document.getElementById('swal-edit-plan-seats').value, 10);
      const extraSeatPriceKes = parseFloat(document.getElementById('swal-edit-plan-seat-price').value);
      const description = document.getElementById('swal-edit-plan-desc').value.trim();

      if (!name || isNaN(priceKes)) {
        Swal.showValidationMessage('Please fill in all required fields.');
        return false;
      }
      return { ...plan, name, priceKes, maxAdminSeats, extraSeatPriceKes, description };
    }
  });

  if (planData) {
    try {
      await window.API.updateSuperAdminPlan(planId, planData);
      Swal.fire('Updated', 'Subscription plan updated!', 'success');
      await loadPlans();
    } catch (err) {
      Swal.fire('Error', err.message, 'error');
    }
  }
};

// =========================================================================
// AUDIT LOGS & SYSTEM HEALTH
// =========================================================================

async function loadAuditLogs() {
  const tbody = document.getElementById('audit-logs-table-body');
  if (!tbody) return;

  try {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-muted"><div class="spinner-border spinner-border-sm me-2"></div> Loading audit logs...</td></tr>`;
    const logs = await window.API.getSuperAdminAuditLogs();

    if (!logs || logs.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-muted">No audit logs recorded yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = logs.map(l => `
      <tr>
        <td class="ps-4 small text-muted">${l.timestamp ? new Date(l.timestamp).toLocaleString('en-GB') : 'N/A'}</td>
        <td class="text-white fw-semibold">${escapeHtml(l.username || 'System')}</td>
        <td><span class="badge bg-primary bg-opacity-25 text-primary">${escapeHtml(l.action || '')}</span></td>
        <td class="small text-light">${escapeHtml(l.entityName || '')}</td>
        <td class="small text-muted">${escapeHtml(l.details || '')}</td>
        <td class="small font-monospace text-secondary">${escapeHtml(l.ipAddress || '127.0.0.1')}</td>
      </tr>
    `).join('');
  } catch (err) {
    console.error('Failed to load audit logs:', err);
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-danger">Failed to load audit logs: ${escapeHtml(err.message)}</td></tr>`;
  }
}

async function loadSystemHealth() {
  const container = document.getElementById('health-cards-container');
  if (!container) return;

  try {
    const health = await window.API.getSuperAdminSystemHealth();
    container.innerHTML = `
      <div class="col-12 col-md-4">
        <div class="card p-4 border-0 text-white" style="background: var(--navy-surface, #14213D); border-radius: 16px;">
          <h6 class="text-muted text-uppercase mb-3"><i class="bi bi-server text-success me-2"></i> Server Status</h6>
          <h3 class="fw-bold text-success mb-2">${escapeHtml(health.status || 'UP')}</h3>
          <p class="small text-muted mb-0">Platform: ${escapeHtml(health.platform || 'Mama Velma Smart Shop')}</p>
          <p class="small text-muted mb-0">Timestamp: ${health.timestamp ? new Date(health.timestamp).toLocaleTimeString() : 'Live'}</p>
        </div>
      </div>
      <div class="col-12 col-md-4">
        <div class="card p-4 border-0 text-white" style="background: var(--navy-surface, #14213D); border-radius: 16px;">
          <h6 class="text-muted text-uppercase mb-3"><i class="bi bi-database text-info me-2"></i> Database Metrics</h6>
          <h4 class="fw-bold text-white mb-2">${health.totalShops || 0} Registered Shops</h4>
          <p class="small text-muted mb-1">Total Users: <strong>${health.totalUsers || 0}</strong></p>
          <p class="small text-muted mb-0">Active Subscriptions: <strong>${health.activeSubscriptions || 0}</strong></p>
        </div>
      </div>
      <div class="col-12 col-md-4">
        <div class="card p-4 border-0 text-white" style="background: var(--navy-surface, #14213D); border-radius: 16px;">
          <h6 class="text-muted text-uppercase mb-3"><i class="bi bi-shield-lock text-warning me-2"></i> Security &amp; Isolation</h6>
          <h4 class="fw-bold text-warning mb-2">Tenant Isolated</h4>
          <p class="small text-muted mb-1">RBAC: <strong>Role + Granular Permissions</strong></p>
          <p class="small text-muted mb-0">Multi-Tenant: <strong>Spring Security Enforced</strong></p>
        </div>
      </div>
    `;
  } catch (err) {
    console.error('Failed to load system health:', err);
    container.innerHTML = `<div class="col-12 text-center text-danger py-4">Failed to load system health.</div>`;
  }
}
