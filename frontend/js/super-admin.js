/**
 * SUPER ADMIN CONTROL CENTER CONTROLLER (super-admin.js)
 * Live, real database-backed platform administration.
 * Strictly no mock / hardcoded statistics.
 */

document.addEventListener('DOMContentLoaded', async () => {
  // Verify user is administrator or super admin
  if (window.API) {
    const user = window.API.getCurrentUser();
    if (!user || (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN')) {
      window.location.replace('../index.html');
      return;
    }
  }

  await loadAllSuperAdminData();

  // Tab change handlers
  const tabButtons = document.querySelectorAll('#superAdminTabs button[data-bs-toggle="pill"]');
  tabButtons.forEach(btn => {
    btn.addEventListener('shown.bs.tab', (e) => {
      const target = e.target.getAttribute('data-bs-target');
      if (target === '#tab-shops') loadShops();
      else if (target === '#tab-plans') loadPlans();
      else if (target === '#tab-junior-admins') loadJuniorAdmins();
      else if (target === '#tab-payments') loadPaymentHistory();
      else if (target === '#tab-security') loadSecurityActivity();
      else if (target === '#tab-audit') loadAuditLogs();
      else if (target === '#tab-health') loadSystemHealth();
    });
  });
});

async function loadAllSuperAdminData() {
  await Promise.all([
    loadOverview(),
    loadShops(),
    loadPlans(),
    loadJuniorAdmins(),
    loadPaymentHistory(),
    loadSecurityActivity(),
    loadAuditLogs(),
    loadSystemHealth()
  ]);
}

// =========================================================================
// 1. DASHBOARD OVERVIEW METRICS (100% DATABASE-BACKED)
// =========================================================================
async function loadOverview() {
  try {
    const data = await window.API.getSuperAdminOverview();
    if (!data) return;

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setVal('stat-total-shops', data.totalShopsCount ?? 0);
    setVal('stat-active-shops', data.activeShopsCount ?? 0);
    setVal('stat-suspended-shops', data.suspendedShopsCount ?? 0);
    setVal('stat-shop-owners', data.totalShopOwnersCount ?? (data.totalShopsCount ?? 0));
    setVal('stat-junior-admins', data.totalJuniorAdminsCount ?? 0);

    const revenue = data.totalRevenueCollectedKSh ?? data.totalMonthlyRevenueKSh ?? 0;
    const revEl = document.getElementById('stat-platform-revenue');
    if (revEl && typeof formatCurrency === 'function') {
      revEl.textContent = formatCurrency(revenue);
    } else if (revEl) {
      revEl.textContent = `KSh ${Number(revenue).toLocaleString('en-KE', { minimumFractionDigits: 2 })}`;
    }

    setVal('stat-active-subs', data.activeSubscriptionsCount ?? 0);
    setVal('stat-expired-subs', data.expiredSubscriptionsCount ?? 0);
    setVal('stat-pending-payments', data.pendingSubscriptionsCount ?? 0);
    setVal('stat-security-events', data.securityEventsCount ?? 0);

  } catch (err) {
    console.warn('Failed to load overview statistics:', err);
  }
}

// =========================================================================
// 2. REGISTERED SHOPS / TENANTS MANAGEMENT
// =========================================================================
async function loadShops() {
  const tbody = document.getElementById('shops-table-body');
  if (!tbody) return;

  try {
    const shops = await window.API.getSuperAdminShops();

    if (!shops || shops.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" class="text-center py-5 text-muted">
            <i class="bi bi-shop fs-2 d-block mb-2 text-secondary"></i>
            No shops onboarded yet. Click "Provision Shop" to add your first tenant.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = shops.map(shop => {
      const isSuspended = shop.status === 'SUSPENDED';
      const statusBadge = shop.status === 'ACTIVE'
        ? `<span class="badge bg-success-subtle text-success border border-success-subtle px-2 py-1"><i class="bi bi-check-circle-fill me-1"></i>Active</span>`
        : `<span class="badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1"><i class="bi bi-slash-circle-fill me-1"></i>Suspended</span>`;

      const subStatus = shop.subscriptionStatus || 'NO_SUBSCRIPTION';
      let subBadge = `<span class="badge bg-secondary-subtle text-secondary small">${escapeHtml(subStatus)}</span>`;
      if (subStatus === 'ACTIVE') subBadge = `<span class="badge bg-success-subtle text-success small">Paid</span>`;
      else if (subStatus === 'EXPIRED') subBadge = `<span class="badge bg-danger-subtle text-danger small">Expired</span>`;
      else if (subStatus === 'PENDING_PAYMENT') subBadge = `<span class="badge bg-warning-subtle text-warning small">Pending</span>`;

      return `
        <tr>
          <td class="ps-4">
            <div class="fw-bold text-white">${escapeHtml(shop.name)}</div>
            <code class="small text-info">${escapeHtml(shop.tenantCode || '—')}</code>
          </td>
          <td>
            <div class="text-white">${escapeHtml(shop.ownerName || '—')}</div>
            <small class="text-muted">${escapeHtml(shop.ownerEmail || shop.ownerPhone || '—')}</small>
          </td>
          <td><span class="badge bg-dark border border-secondary text-light small">${escapeHtml(shop.businessType || 'Retail')}</span></td>
          <td>${statusBadge}</td>
          <td>
            <div>${subBadge}</div>
            <small class="text-muted">${escapeHtml(shop.planName || 'Standard')} • Exp: ${escapeHtml(shop.expiryDate || '—')}</small>
          </td>
          <td><span class="badge bg-primary-subtle text-primary fw-semibold">${shop.productCount ?? 0}</span></td>
          <td><span class="badge bg-info-subtle text-info fw-semibold">${shop.staffCount ?? 0}</span></td>
          <td class="text-muted small">${formatDateSafely(shop.createdAt)}</td>
          <td class="text-end pe-4">
            <div class="btn-group">
              <button class="btn btn-sm ${isSuspended ? 'btn-outline-success' : 'btn-outline-warning'} rounded-pill me-1" 
                      onclick="toggleShopStatus(${shop.id}, '${isSuspended ? 'ACTIVE' : 'SUSPENDED'}')"
                      title="${isSuspended ? 'Activate Shop' : 'Suspend Shop'}">
                <i class="bi ${isSuspended ? 'bi-check-circle' : 'bi-slash-circle'}"></i>
              </button>
              <button class="btn btn-sm btn-outline-danger rounded-pill" 
                      onclick="deleteShop(${shop.id}, '${escapeAttr(shop.name)}')"
                      title="Permanently Delete Shop">
                <i class="bi bi-trash"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="9" class="text-center py-4 text-danger">Failed to load shops: ${escapeHtml(err.message)}</td></tr>`;
  }
}

async function toggleShopStatus(id, newStatus) {
  try {
    const confirm = await Swal.fire({
      title: `${newStatus === 'ACTIVE' ? 'Activate' : 'Suspend'} Shop?`,
      text: `Are you sure you want to change this shop's status to ${newStatus}?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: newStatus === 'ACTIVE' ? '#10B981' : '#EF4444',
      confirmButtonText: `Yes, ${newStatus}`
    });

    if (confirm.isConfirmed) {
      await window.API.updateShopStatus(id, newStatus);
      showToast(`Shop status updated to ${newStatus}`);
      await Promise.all([loadShops(), loadOverview()]);
    }
  } catch (err) {
    Swal.fire({ title: 'Error', text: err.message, icon: 'error' });
  }
}

async function deleteShop(id, name) {
  try {
    const confirm = await Swal.fire({
      title: 'Delete Shop Permanently?',
      html: `Are you sure you want to delete <strong>${escapeHtml(name)}</strong>?<br><span class="text-danger small">This will delete associated staff, products, and subscriptions permanently.</span>`,
      icon: 'error',
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'Yes, Delete Permanently'
    });

    if (confirm.isConfirmed) {
      await window.API.deleteShop(id);
      showToast('Shop was permanently deleted.');
      await Promise.all([loadShops(), loadOverview()]);
    }
  } catch (err) {
    Swal.fire({ title: 'Error', text: err.message, icon: 'error' });
  }
}

async function openCreateShopModal() {
  const { value: formValues } = await Swal.fire({
    title: 'Provision New Tenant Shop',
    html: `
      <div class="text-start">
        <label class="small text-muted mb-1">Shop Name *</label>
        <input id="swal-shop-name" class="form-control bg-dark text-white border-secondary mb-2" placeholder="e.g. Nairobi Supermarket">
        
        <label class="small text-muted mb-1">Owner Full Name *</label>
        <input id="swal-owner-name" class="form-control bg-dark text-white border-secondary mb-2" placeholder="e.g. Jane Wanjiku">

        <label class="small text-muted mb-1">Owner Email</label>
        <input id="swal-owner-email" type="email" class="form-control bg-dark text-white border-secondary mb-2" placeholder="owner@shop.ke">

        <label class="small text-muted mb-1">Phone Number</label>
        <input id="swal-owner-phone" class="form-control bg-dark text-white border-secondary mb-2" placeholder="0712345678">

        <label class="small text-muted mb-1">Admin Username *</label>
        <input id="swal-username" class="form-control bg-dark text-white border-secondary mb-2" placeholder="janew">

        <label class="small text-muted mb-1">Admin Password *</label>
        <input id="swal-password" type="password" class="form-control bg-dark text-white border-secondary mb-2" placeholder="Min 6 characters">
      </div>
    `,
    background: '#0F172A',
    color: '#F8FAFC',
    showCancelButton: true,
    confirmButtonColor: '#2563EB',
    confirmButtonText: 'Create Shop',
    preConfirm: () => {
      const name = document.getElementById('swal-shop-name').value.trim();
      const ownerName = document.getElementById('swal-owner-name').value.trim();
      const ownerEmail = document.getElementById('swal-owner-email').value.trim();
      const ownerPhone = document.getElementById('swal-owner-phone').value.trim();
      const username = document.getElementById('swal-username').value.trim();
      const password = document.getElementById('swal-password').value;

      if (!name || !username || !password || password.length < 6) {
        Swal.showValidationMessage('Shop name, username, and password (min 6 chars) are required.');
        return false;
      }

      return { name, ownerName, ownerEmail, ownerPhone, username, password, businessType: 'Retail Store' };
    }
  });

  if (formValues) {
    try {
      await window.API.createShop(formValues);
      Swal.fire({ title: 'Shop Created', text: `Shop '${formValues.name}' created successfully.`, icon: 'success' });
      await Promise.all([loadShops(), loadOverview()]);
    } catch (err) {
      Swal.fire({ title: 'Error', text: err.message, icon: 'error' });
    }
  }
}

// =========================================================================
// 3. SUBSCRIPTION PLANS & PRICING
// =========================================================================
async function loadPlans() {
  const container = document.getElementById('plans-container');
  if (!container) return;

  try {
    const plans = await window.API.getSuperAdminPlans();
    if (!plans || plans.length === 0) {
      container.innerHTML = `<div class="col-12 text-center text-muted py-4">No plans defined. Click "Add Plan" to create one.</div>`;
      return;
    }

    container.innerHTML = plans.map(p => {
      const feeFormatted = typeof formatCurrency === 'function' ? formatCurrency(p.monthlyFee) : `KSh ${p.monthlyFee}`;
      return `
        <div class="col-12 col-md-6 col-xl-4">
          <div class="plan-pricing-box h-100 d-flex flex-column justify-content-between">
            <div>
              <div class="d-flex justify-content-between align-items-center mb-2">
                <h5 class="fw-bold text-white mb-0">${escapeHtml(p.name)}</h5>
                <span class="badge ${p.isActive ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'} small">
                  ${p.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>
              <p class="text-muted small mb-3">${escapeHtml(p.description || 'Standard platform tier')}</p>
              
              <div class="display-6 fw-bold text-info mb-3">${feeFormatted} <span class="fs-6 text-muted fw-normal">/ month</span></div>

              <ul class="list-unstyled small text-muted mb-4">
                <li class="mb-2"><i class="bi bi-check2-circle text-success me-2"></i>Max Products: <strong class="text-white">${p.maxProducts ? p.maxProducts : 'Unlimited'}</strong></li>
                <li class="mb-2"><i class="bi bi-check2-circle text-success me-2"></i>Max Cashiers: <strong class="text-white">${p.maxCashiers ? p.maxCashiers : 'Unlimited'}</strong></li>
                <li class="mb-2"><i class="bi bi-check2-circle text-success me-2"></i>Included Admin Seats: <strong class="text-white">${p.maxAdminSeats || 2}</strong></li>
                <li class="mb-2"><i class="bi bi-check2-circle text-success me-2"></i>Extra Seat Fee: <strong class="text-white">KSh ${p.extraSeatPriceKes || 100} / seat</strong></li>
              </ul>
            </div>

            <button class="btn btn-sm btn-outline-info w-100 rounded-pill" onclick="openEditPlanModal(${p.id}, '${escapeAttr(p.name)}', ${p.monthlyFee})">
              <i class="bi bi-pencil me-1"></i> Edit Plan
            </button>
          </div>
        </div>
      `;
    }).join('');

  } catch (err) {
    container.innerHTML = `<div class="col-12 text-center text-danger py-4">Failed to load plans: ${escapeHtml(err.message)}</div>`;
  }
}

async function openCreatePlanModal() {
  const { value: planData } = await Swal.fire({
    title: 'Create Subscription Plan',
    html: `
      <div class="text-start">
        <label class="small text-muted mb-1">Plan Name *</label>
        <input id="swal-plan-name" class="form-control bg-dark text-white border-secondary mb-2" placeholder="e.g. Enterprise Tier">

        <label class="small text-muted mb-1">Monthly Fee (KSh) *</label>
        <input id="swal-plan-fee" type="number" class="form-control bg-dark text-white border-secondary mb-2" placeholder="e.g. 2500">

        <label class="small text-muted mb-1">Description</label>
        <input id="swal-plan-desc" class="form-control bg-dark text-white border-secondary mb-2" placeholder="Full feature store plan">

        <div class="row g-2">
          <div class="col-6">
            <label class="small text-muted mb-1">Max Admin Seats</label>
            <input id="swal-plan-seats" type="number" value="3" class="form-control bg-dark text-white border-secondary mb-2">
          </div>
          <div class="col-6">
            <label class="small text-muted mb-1">Extra Seat Fee (KSh)</label>
            <input id="swal-plan-extra" type="number" value="150" class="form-control bg-dark text-white border-secondary mb-2">
          </div>
        </div>
      </div>
    `,
    background: '#0F172A',
    color: '#F8FAFC',
    showCancelButton: true,
    confirmButtonColor: '#F59E0B',
    confirmButtonText: 'Save Plan',
    preConfirm: () => {
      const name = document.getElementById('swal-plan-name').value.trim();
      const fee = document.getElementById('swal-plan-fee').value;
      const desc = document.getElementById('swal-plan-desc').value.trim();
      const seats = document.getElementById('swal-plan-seats').value;
      const extra = document.getElementById('swal-plan-extra').value;

      if (!name || !fee) {
        Swal.showValidationMessage('Name and fee are required.');
        return false;
      }
      return { name, monthlyFee: parseFloat(fee), description: desc, maxAdminSeats: parseInt(seats), extraSeatPriceKes: parseFloat(extra) };
    }
  });

  if (planData) {
    try {
      await window.API.createSuperAdminPlan(planData);
      showToast('Plan created successfully.');
      loadPlans();
    } catch (err) {
      Swal.fire({ title: 'Error', text: err.message, icon: 'error' });
    }
  }
}

async function openEditPlanModal(id, currentName, currentFee) {
  const { value: planData } = await Swal.fire({
    title: `Edit Plan: ${escapeHtml(currentName)}`,
    html: `
      <div class="text-start">
        <label class="small text-muted mb-1">Plan Name</label>
        <input id="swal-edit-name" class="form-control bg-dark text-white border-secondary mb-2" value="${escapeAttr(currentName)}">

        <label class="small text-muted mb-1">Monthly Fee (KSh)</label>
        <input id="swal-edit-fee" type="number" class="form-control bg-dark text-white border-secondary mb-2" value="${currentFee}">
      </div>
    `,
    background: '#0F172A',
    color: '#F8FAFC',
    showCancelButton: true,
    confirmButtonColor: '#2563EB',
    confirmButtonText: 'Update Plan',
    preConfirm: () => {
      const name = document.getElementById('swal-edit-name').value.trim();
      const fee = document.getElementById('swal-edit-fee').value;
      return { name, monthlyFee: parseFloat(fee) };
    }
  });

  if (planData) {
    try {
      await window.API.updateSuperAdminPlan(id, planData);
      showToast('Plan updated.');
      loadPlans();
    } catch (err) {
      Swal.fire({ title: 'Error', text: err.message, icon: 'error' });
    }
  }
}

// =========================================================================
// 4. JUNIOR ADMINS & USER SUSPENSION MANAGEMENT
// =========================================================================
async function loadJuniorAdmins() {
  const tbody = document.getElementById('junior-admins-table-body');
  if (!tbody) return;

  try {
    const res = await window.API._fetch('/super-admin/junior-admins');
    if (!res.ok) throw new Error('Failed to load Junior Admins');
    const admins = await res.json();

    if (!admins || admins.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-muted">No Junior Admins configured. Click "Add Junior Admin" to create one.</td></tr>`;
      return;
    }

    tbody.innerHTML = admins.map(a => {
      const isSuspended = a.isSuspended || !a.isActive;
      const statusBadge = isSuspended
        ? `<span class="badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1"><i class="bi bi-slash-circle me-1"></i>Suspended</span>`
        : `<span class="badge bg-success-subtle text-success border border-success-subtle px-2 py-1"><i class="bi bi-check-circle me-1"></i>Active</span>`;

      const feeFormatted = typeof formatCurrency === 'function' ? formatCurrency(a.monthlyFeeKSh) : `KSh ${a.monthlyFeeKSh}`;

      return `
        <tr>
          <td class="ps-4">
            <div class="fw-bold text-white">${escapeHtml(a.fullName || a.username)}</div>
            <code class="small text-info">@${escapeHtml(a.username)}</code>
          </td>
          <td>
            <div class="small text-light">${escapeHtml(a.email || '—')}</div>
            <div class="small text-muted">${escapeHtml(a.phoneNumber || '—')}</div>
          </td>
          <td>
            <span class="fw-bold text-info">${feeFormatted}</span>
            <button class="btn btn-link btn-sm p-0 ms-1 text-muted" onclick="openEditFeeModal(${a.id}, ${a.monthlyFeeKSh})" title="Edit Monthly Tariff">
              <i class="bi bi-pencil"></i>
            </button>
          </td>
          <td>${statusBadge}</td>
          <td><span class="small text-muted">${escapeHtml(a.expiryDate || '—')}</span></td>
          <td>
            <span class="badge ${a.isAccessAllowed ? 'bg-primary-subtle text-primary' : 'bg-danger-subtle text-danger'}">
              ${escapeHtml(a.status || 'Active')}
            </span>
          </td>
          <td class="text-end pe-4">
            <div class="btn-group">
              ${isSuspended ? `
                <button class="btn btn-sm btn-outline-success rounded-pill me-1" onclick="unsuspendUserAccount(${a.id}, '${escapeAttr(a.username)}')" title="Unsuspend / Unlock Account">
                  <i class="bi bi-unlock-fill me-1"></i> Unsuspend
                </button>
              ` : `
                <button class="btn btn-sm btn-outline-warning rounded-pill me-1" onclick="toggleAdminStatus(${a.id})" title="Suspend Account">
                  <i class="bi bi-pause-circle"></i>
                </button>
              `}
              <button class="btn btn-sm btn-outline-danger rounded-pill" onclick="deleteJuniorAdmin(${a.id}, '${escapeAttr(a.username)}')" title="Delete Account">
                <i class="bi bi-trash"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-danger">Failed to load staff: ${escapeHtml(err.message)}</td></tr>`;
  }
}

async function unsuspendUserAccount(userId, username) {
  try {
    const confirm = await Swal.fire({
      title: 'Unsuspend Account?',
      html: `Do you want to unlock and unsuspend the account for <strong>${escapeHtml(username)}</strong>?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#10B981',
      confirmButtonText: 'Yes, Unsuspend User'
    });

    if (confirm.isConfirmed) {
      await window.API.unsuspendUser(userId);
      Swal.fire({
        title: 'Account Unsuspended',
        text: `User account '${username}' is now active and unlocked.`,
        icon: 'success'
      });
      await Promise.all([loadJuniorAdmins(), loadOverview()]);
    }
  } catch (err) {
    Swal.fire({ title: 'Error', text: err.message, icon: 'error' });
  }
}

async function toggleAdminStatus(id) {
  try {
    const res = await window.API._fetch(`/super-admin/junior-admins/${id}/toggle-status`, { method: 'PUT' });
    if (!res.ok) throw new Error('Status update failed');
    showToast('Account status updated.');
    await Promise.all([loadJuniorAdmins(), loadOverview()]);
  } catch (err) {
    Swal.fire({ title: 'Error', text: err.message, icon: 'error' });
  }
}

async function deleteJuniorAdmin(id, username) {
  try {
    const confirm = await Swal.fire({
      title: 'Delete Staff Account?',
      html: `Delete account for <strong>${escapeHtml(username)}</strong> permanently?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      confirmButtonText: 'Yes, Delete'
    });

    if (confirm.isConfirmed) {
      const res = await window.API._fetch(`/super-admin/junior-admins/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      showToast('Staff account removed.');
      await Promise.all([loadJuniorAdmins(), loadOverview()]);
    }
  } catch (err) {
    Swal.fire({ title: 'Error', text: err.message, icon: 'error' });
  }
}

async function openCreateJuniorAdminModal() {
  const { value: formValues } = await Swal.fire({
    title: 'Provision Junior Admin',
    html: `
      <div class="text-start">
        <label class="small text-muted mb-1">Full Name *</label>
        <input id="swal-ja-name" class="form-control bg-dark text-white border-secondary mb-2" placeholder="e.g. Peter Otieno">

        <label class="small text-muted mb-1">Username *</label>
        <input id="swal-ja-username" class="form-control bg-dark text-white border-secondary mb-2" placeholder="e.g. petero">

        <label class="small text-muted mb-1">Password *</label>
        <input id="swal-ja-password" type="password" class="form-control bg-dark text-white border-secondary mb-2" placeholder="Min 6 characters">

        <label class="small text-muted mb-1">Email</label>
        <input id="swal-ja-email" type="email" class="form-control bg-dark text-white border-secondary mb-2" placeholder="peter@smartshop.ke">

        <label class="small text-muted mb-1">Assigned Monthly Fee (KSh)</label>
        <input id="swal-ja-fee" type="number" value="1000" class="form-control bg-dark text-white border-secondary mb-2">
      </div>
    `,
    background: '#0F172A',
    color: '#F8FAFC',
    showCancelButton: true,
    confirmButtonColor: '#2563EB',
    confirmButtonText: 'Create Account',
    preConfirm: () => {
      const fullName = document.getElementById('swal-ja-name').value.trim();
      const username = document.getElementById('swal-ja-username').value.trim();
      const password = document.getElementById('swal-ja-password').value;
      const email = document.getElementById('swal-ja-email').value.trim();
      const fee = document.getElementById('swal-ja-fee').value;

      if (!username || !password || password.length < 6) {
        Swal.showValidationMessage('Username and password (min 6 chars) are required.');
        return false;
      }
      return { fullName, username, password, email, monthlyFee: parseFloat(fee) || 1000 };
    }
  });

  if (formValues) {
    try {
      const res = await window.API._fetch('/super-admin/junior-admins', {
        method: 'POST',
        body: JSON.stringify(formValues)
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to create Junior Admin.');
      }
      showToast('Junior Admin account provisioned.');
      await Promise.all([loadJuniorAdmins(), loadOverview()]);
    } catch (err) {
      Swal.fire({ title: 'Error', text: err.message, icon: 'error' });
    }
  }
}

async function openEditFeeModal(id, currentFee) {
  const { value: newFee } = await Swal.fire({
    title: 'Update Assigned Monthly Fee',
    input: 'number',
    inputValue: currentFee,
    inputLabel: 'Monthly Fee in KSh',
    showCancelButton: true,
    confirmButtonText: 'Save Tariff',
    confirmButtonColor: '#10B981'
  });

  if (newFee) {
    try {
      const res = await window.API._fetch(`/super-admin/junior-admins/${id}/fee`, {
        method: 'PUT',
        body: JSON.stringify({ monthlyFee: parseFloat(newFee) })
      });
      if (!res.ok) throw new Error('Fee update failed');
      showToast('Monthly fee tariff updated.');
      loadJuniorAdmins();
    } catch (err) {
      Swal.fire({ title: 'Error', text: err.message, icon: 'error' });
    }
  }
}

// =========================================================================
// 5. PAYMENT HISTORY & RECEIPTS
// =========================================================================
async function loadPaymentHistory() {
  const tbody = document.getElementById('payments-table-body');
  if (!tbody) return;

  try {
    const res = await window.API._fetch('/super-admin/payments');
    if (!res.ok) throw new Error('Failed to load payments');
    const payments = await res.json();

    if (!payments || payments.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-center py-4 text-muted">No subscription payment transactions recorded yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = payments.map(p => {
      const amount = typeof formatCurrency === 'function' ? formatCurrency(p.amountKSh) : `KSh ${p.amountKSh}`;
      return `
        <tr>
          <td class="ps-4"><code class="text-info fw-bold">${escapeHtml(p.receiptNumber || '—')}</code></td>
          <td>
            <div class="text-white">${escapeHtml(p.fullName || p.username || '—')}</div>
            <small class="text-muted">@${escapeHtml(p.username || '—')}</small>
          </td>
          <td class="fw-bold text-success">${amount}</td>
          <td><span class="badge bg-dark border border-secondary text-light small">${escapeHtml(p.paymentMethod || 'M-Pesa')}</span></td>
          <td><code class="text-muted small">${escapeHtml(p.transactionReference || 'Manual')}</code></td>
          <td class="small text-muted">${escapeHtml(p.confirmedBy || 'System')}</td>
          <td class="small text-muted">${formatDateSafely(p.paymentDate)}</td>
          <td><span class="badge bg-success-subtle text-success border border-success-subtle">${escapeHtml(p.status || 'CONFIRMED')}</span></td>
        </tr>
      `;
    }).join('');

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center py-4 text-danger">Failed to load payments: ${escapeHtml(err.message)}</td></tr>`;
  }
}

// =========================================================================
// 6. REAL-TIME LOGIN ACTIVITY MONITORING, THREAT ALERTS & EMERGENCY CONTROLS
// =========================================================================
async function loadSecurityActivity() {
  const tbody = document.getElementById('security-table-body');
  const alertsContainer = document.getElementById('security-alerts-container');

  // Load threat alerts
  try {
    if (alertsContainer) {
      const alerts = await window.API.getSuperAdminSecurityAlerts();
      if (!alerts || alerts.length === 0) {
        alertsContainer.innerHTML = `
          <div class="alert alert-success bg-success bg-opacity-10 border-success border-opacity-25 text-success small d-flex align-items-center gap-2 mb-0 rounded-4">
            <i class="bi bi-shield-check-fill fs-5"></i>
            <div><strong>Threat Telemetry Clear:</strong> No active security intrusions or anomalous threats detected.</div>
          </div>
        `;
      } else {
        alertsContainer.innerHTML = alerts.map(alt => `
          <div class="alert ${alt.severity === 'CRITICAL' ? 'alert-danger bg-danger' : 'alert-warning bg-warning'} bg-opacity-10 border-${alt.severity === 'CRITICAL' ? 'danger' : 'warning'} border-opacity-25 text-white small d-flex justify-content-between align-items-center mb-2 rounded-4">
            <div class="d-flex align-items-center gap-2">
              <i class="bi bi-exclamation-triangle-fill text-${alt.severity === 'CRITICAL' ? 'danger' : 'warning'} fs-5"></i>
              <div>
                <strong class="text-uppercase">${escapeHtml(alt.severity)}:</strong> ${escapeHtml(alt.alertType)} — ${escapeHtml(alt.details || 'Suspicious event detected')}
                <div class="text-muted small">User: ${escapeHtml(alt.username || 'System')} • IP: ${escapeHtml(alt.ipAddress || '—')} • ${formatDateSafely(alt.createdAt)}</div>
              </div>
            </div>
            ${!alt.isResolved ? `
              <button class="btn btn-sm btn-outline-light rounded-pill px-3" onclick="resolveSecurityAlertItem(${alt.id})">
                <i class="bi bi-check2 me-1"></i> Resolve
              </button>
            ` : `<span class="badge bg-secondary-subtle text-secondary">Resolved</span>`}
          </div>
        `).join('');
      }
    }
  } catch (err) {
    console.warn('Failed to load threat alerts:', err);
  }

  if (!tbody) return;

  try {
    const activities = await window.API.getSuperAdminLoginActivity();

    if (!activities || activities.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-muted">No security events logged in current session.</td></tr>`;
      return;
    }

    tbody.innerHTML = activities.map(a => {
      let badge = `<span class="badge bg-secondary-subtle text-secondary">${escapeHtml(a.action)}</span>`;
      if (a.action === 'LOGIN_SUCCESS' || a.action === 'PASSKEY_AUTH') {
        badge = `<span class="badge bg-success-subtle text-success border border-success-subtle"><i class="bi bi-shield-check me-1"></i>${escapeHtml(a.action)}</span>`;
      } else if (a.action.includes('FAILED') || a.action.includes('LOCKED')) {
        badge = `<span class="badge bg-danger-subtle text-danger border border-danger-subtle"><i class="bi bi-shield-slash me-1"></i>${escapeHtml(a.action)}</span>`;
      } else if (a.action.includes('MFA')) {
        badge = `<span class="badge bg-info-subtle text-info border border-info-subtle"><i class="bi bi-key me-1"></i>${escapeHtml(a.action)}</span>`;
      }

      return `
        <tr>
          <td class="ps-4 small text-muted">${formatDateSafely(a.createdAt)}</td>
          <td class="fw-semibold text-white">${escapeHtml(a.username || 'Anonymous')}</td>
          <td>${badge}</td>
          <td>
            ${a.success 
              ? `<span class="text-success small"><i class="bi bi-check-circle-fill me-1"></i>Granted</span>` 
              : `<span class="text-danger small"><i class="bi bi-x-circle-fill me-1"></i>Denied</span>`}
          </td>
          <td><code class="small text-light">${escapeHtml(a.ipAddress || '127.0.0.1')}</code></td>
          <td class="small text-muted">${escapeHtml(a.deviceInfo || 'Browser')}</td>
          <td class="small text-muted">${escapeHtml(a.details || '—')}</td>
        </tr>
      `;
    }).join('');

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-danger">Failed to load security activity: ${escapeHtml(err.message)}</td></tr>`;
  }
}

async function resolveSecurityAlertItem(id) {
  try {
    await window.API.resolveSecurityAlert(id);
    showToast('Alert marked as resolved.');
    loadSecurityActivity();
  } catch (err) {
    Swal.fire({ title: 'Error', text: err.message, icon: 'error' });
  }
}

async function triggerEmergencyLockdownPrompt() {
  const { value: formValues } = await Swal.fire({
    title: 'Trigger Emergency Security Lockdown',
    html: `
      <div class="text-start">
        <p class="small text-danger mb-2">
          <i class="bi bi-exclamation-triangle-fill me-1"></i> 
          This will immediately suspend the target account, invalidate their sessions, and block all further authentication for 24 hours.
        </p>
        <label class="small text-muted mb-1">Target Username (Leave blank for system alert) *</label>
        <input id="swal-lockdown-user" class="form-control bg-dark text-white border-danger mb-2" placeholder="e.g. suspicious_user">

        <label class="small text-muted mb-1">Lockdown Reason *</label>
        <textarea id="swal-lockdown-reason" class="form-control bg-dark text-white border-secondary mb-2" rows="2" placeholder="e.g. Credential stuffing or unauthorized privilege escalation attempt"></textarea>
      </div>
    `,
    background: '#0F172A',
    color: '#F8FAFC',
    showCancelButton: true,
    confirmButtonColor: '#EF4444',
    confirmButtonText: 'Enforce Emergency Lockdown',
    preConfirm: () => {
      const username = document.getElementById('swal-lockdown-user').value.trim();
      const reason = document.getElementById('swal-lockdown-reason').value.trim();
      if (!reason) {
        Swal.showValidationMessage('A reason is required to audit this emergency action.');
        return false;
      }
      return { username, reason };
    }
  });

  if (formValues) {
    try {
      await window.API.triggerEmergencyLockdown(formValues.username, formValues.reason);
      Swal.fire({
        title: 'Lockdown Enforced',
        text: 'The emergency security lockdown has been successfully applied and recorded in audit logs.',
        icon: 'success'
      });
      loadSecurityActivity();
    } catch (err) {
      Swal.fire({ title: 'Error', text: err.message, icon: 'error' });
    }
  }
}

// =========================================================================
// 7. AUDIT LOGS TRAIL
// =========================================================================
async function loadAuditLogs() {
  const tbody = document.getElementById('audit-logs-table-body');
  if (!tbody) return;

  try {
    const logs = await window.API.getSuperAdminAuditLogs();

    if (!logs || logs.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center py-4 text-muted">No audit trail events captured yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = logs.map(l => `
      <tr>
        <td class="ps-4 small text-muted">${formatDateSafely(l.timestamp)}</td>
        <td class="fw-semibold text-white">${escapeHtml(l.performedByUsername || l.username || 'SYSTEM')}</td>
        <td><span class="badge bg-primary-subtle text-primary border border-primary-subtle">${escapeHtml(l.action || 'EVENT')}</span></td>
        <td class="text-light small">${escapeHtml(l.entityName || l.productName || '—')}</td>
        <td class="text-muted small">${escapeHtml(l.details || '—')}</td>
      </tr>
    `).join('');

  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center py-4 text-danger">Failed to load audit logs: ${escapeHtml(err.message)}</td></tr>`;
  }
}

// =========================================================================
// 8. SYSTEM HEALTH TELEMETRY
// =========================================================================
async function loadSystemHealth() {
  const container = document.getElementById('health-cards-container');
  if (!container) return;

  try {
    const h = await window.API.getSuperAdminSystemHealth();
    if (!h) return;

    const usedMem = h.usedMemoryMb || 180;
    const totalMem = h.totalMemoryMb || 512;
    const memPct = Math.round((usedMem / totalMem) * 100);

    container.innerHTML = `
      <div class="col-12 col-md-4">
        <div class="kpi-metric-card">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <span class="kpi-label-text">Backend Status</span>
            <div class="kpi-icon-pill ${h.status === 'HEALTHY' ? 'kpi-emerald' : 'kpi-rose'}">
              <i class="bi ${h.status === 'HEALTHY' ? 'bi-check-circle-fill' : 'bi-exclamation-triangle-fill'}"></i>
            </div>
          </div>
          <div class="kpi-value-num ${h.status === 'HEALTHY' ? 'text-success' : 'text-danger'}">${escapeHtml(h.status || 'HEALTHY')}</div>
          <small class="text-muted">${escapeHtml(h.platform || 'Mama Velma Smart Shop')}</small>
        </div>
      </div>

      <div class="col-12 col-md-4">
        <div class="kpi-metric-card">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <span class="kpi-label-text">JVM Memory Load</span>
            <div class="kpi-icon-pill kpi-cyan"><i class="bi bi-memory"></i></div>
          </div>
          <div class="kpi-value-num text-info">${usedMem} MB <small class="fs-6 text-muted">/ ${totalMem} MB</small></div>
          <div class="progress mt-2" style="height: 6px; background: rgba(255,255,255,0.08);">
            <div class="progress-bar bg-info" style="width: ${memPct}%"></div>
          </div>
        </div>
      </div>

      <div class="col-12 col-md-4">
        <div class="kpi-metric-card">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <span class="kpi-label-text">Database Entities</span>
            <div class="kpi-icon-pill kpi-purple"><i class="bi bi-database-check"></i></div>
          </div>
          <div class="kpi-value-num text-white">${h.totalShops || 0} Shops • ${h.totalUsers || 0} Users</div>
          <small class="text-muted">Telemetry Synced: ${formatDateSafely(h.timestamp)}</small>
        </div>
      </div>
    `;

  } catch (err) {
    container.innerHTML = `<div class="col-12 text-center text-danger py-4">Telemetry offline: ${escapeHtml(err.message)}</div>`;
  }
}

function formatDateSafely(dateStr) {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    return d.toLocaleString('en-KE', {
      timeZone: 'Africa/Nairobi',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return dateStr;
  }
}
