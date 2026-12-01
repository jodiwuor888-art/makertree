/**
 * APP MAIN UTILITIES (app.js)
 * Global layout, sidebar drawer, currency formatting, toast notifications, date time,
 * Role-Based Access Control (RBAC) UI switching and badge updates.
 */

// Global HTML & Attribute Sanitizers for XSS Prevention
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeAttr(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

window.escapeHtml = escapeHtml;
window.escapeAttr = escapeAttr;

// Format currency as Kenyan Shillings: e.g. KSh 2,000.00 or KSh 200
function formatCurrency(amount, includeDecimals = true) {
  if (amount === undefined || amount === null || isNaN(amount)) return 'KSh 0.00';
  const num = Number(amount);
  return 'KSh ' + num.toLocaleString('en-KE', {
    minimumFractionDigits: includeDecimals ? 2 : 0,
    maximumFractionDigits: 2
  });
}

function formatNumber(num) {
  if (num === undefined || num === null || isNaN(num)) return '0';
  return Number(num).toLocaleString('en-KE');
}

window.KENYA_TIMEZONE = 'Africa/Nairobi';

function getKenyaDateISO(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return d.toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
}
window.getKenyaDateISO = getKenyaDateISO;

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-KE', {
    timeZone: 'Africa/Nairobi',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

// Show SweetAlert2 Toast
function showToast(title, icon = 'success') {
  if (window.Swal) {
    const Toast = Swal.mixin({
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 3000,
      timerProgressBar: true
    });
    Toast.fire({ icon, title });
  }
}

// Global Auth Guard: Enforces Admin Registration on first access, then Login
async function checkAuthGuard() {
  const isLoginPage = window.location.pathname.endsWith('login.html');
  if (isLoginPage) return;

  if (!window.API) return;

  const isRoot = !window.location.pathname.includes('/pages/');
  const loginPath = isRoot ? 'pages/login.html' : 'login.html';

  try {
    const setupInfo = await window.API.checkSetupStatus();
    if (setupInfo && setupInfo.setupRequired) {
      window.location.replace(loginPath);
      return;
    }
  } catch (err) {
    console.warn('Auth guard setup check warning:', err);
  }

  const currentUser = window.API.getCurrentUser();
  if (!currentUser) {
    window.location.replace(loginPath);
    return;
  }
}

// Initialize layout elements
document.addEventListener('DOMContentLoaded', async () => {
  // 0. Verify authentication and first-run setup
  await checkAuthGuard();

  // 1. Mobile Sidebar Drawer Toggle & Responsive Navigation
  const mobileToggle = document.getElementById('mobile-menu-toggle');
  const sidebar = document.getElementById('app-sidebar');
  const overlay = document.getElementById('sidebar-overlay');

  const closeSidebarDrawer = () => {
    sidebar?.classList.remove('show');
    overlay?.classList.remove('show');
  };

  const openSidebarDrawer = () => {
    sidebar?.classList.add('show');
    overlay?.classList.add('show');
  };

  if (mobileToggle && sidebar && overlay) {
    mobileToggle.addEventListener('click', () => {
      if (sidebar.classList.contains('show')) {
        closeSidebarDrawer();
      } else {
        openSidebarDrawer();
      }
    });

    overlay.addEventListener('click', closeSidebarDrawer);

    // Auto-inject accessible mobile close button into sidebar header if not present
    const sidebarHeader = sidebar.querySelector('.sidebar-header');
    if (sidebarHeader && !document.getElementById('sidebar-close-btn')) {
      const closeBtn = document.createElement('button');
      closeBtn.id = 'sidebar-close-btn';
      closeBtn.className = 'sidebar-mobile-close-btn';
      closeBtn.setAttribute('aria-label', 'Close menu');
      closeBtn.innerHTML = '<i class="bi bi-x-lg"></i>';
      closeBtn.addEventListener('click', closeSidebarDrawer);
      sidebarHeader.appendChild(closeBtn);
    }

    // Auto-close mobile menu when clicking any navigation link
    document.querySelectorAll('.sidebar-link').forEach(link => {
      link.addEventListener('click', () => {
        if (window.innerWidth <= 992) {
          closeSidebarDrawer();
        }
      });
    });

    // Close on Escape key press
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && sidebar.classList.contains('show')) {
        closeSidebarDrawer();
      }
    });

    // Touch swipe left to close sidebar on mobile
    let touchStartX = 0;
    sidebar.addEventListener('touchstart', (e) => {
      touchStartX = e.touches[0].clientX;
    }, { passive: true });

    sidebar.addEventListener('touchend', (e) => {
      const touchEndX = e.changedTouches[0].clientX;
      if (touchStartX - touchEndX > 60) {
        closeSidebarDrawer();
      }
    }, { passive: true });
  }

  // 2. Set Current Date in Topbar (Kenyan Time EAT)
  const dateEl = document.getElementById('topbar-current-date');
  if (dateEl) {
    const now = new Date();
    dateEl.innerHTML = `<i class="bi bi-calendar3 text-emerald"></i> ${now.toLocaleDateString('en-KE', {
      timeZone: 'Africa/Nairobi',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    })}`;
  }

  // 3. Highlight active menu item
  const path = window.location.pathname;
  document.querySelectorAll('.sidebar-link').forEach(link => {
    const href = link.getAttribute('href');
    if (href && (path.endsWith(href) || (path.endsWith('/') && href.includes('index.html')))) {
      link.classList.add('active');
    }
  });

  // 4. Role Management: render user profile & apply RBAC rules
  renderUserProfile();
  applyRolePermissions();

  window.addEventListener('shop:role-changed', () => {
    renderUserProfile();
    applyRolePermissions();
    if (typeof loadStockData === 'function') loadStockData();
    if (typeof loadSalesData === 'function') loadSalesData();
  });

  // 5. Update low stock & movement badges in sidebar
  updateSidebarBadges();

  // 6. Initialize resizable sidebar (desktop only)
  initSidebarResizer();

  // 7. Auto-update copyright year & synchronize professional footer
  initDynamicFooter();
});

function initDynamicFooter() {
  const syncYear = () => {
    const currentYear = String(new Date().getFullYear());
    document.querySelectorAll('.footer-year, #footer-year').forEach((el) => {
      if (el.textContent !== currentYear) el.textContent = currentYear;
    });
  };
  syncYear();
  // Check periodically in case tab stays open across New Year's midnight
  setInterval(syncYear, 3600000);
}

function renderUserProfile() {
  if (!window.API) return;
  const user = window.API.getCurrentUser();
  const avatar = document.getElementById('sidebar-user-avatar');
  const nameEl = document.getElementById('sidebar-user-name');
  const nameFooterEl = document.getElementById('sidebar-user-name-footer');
  const roleEl = document.getElementById('sidebar-user-role');
  const roleBadge = document.getElementById('topbar-role-badge');

  if (!user) {
    if (avatar) avatar.innerHTML = '<i class="bi bi-person"></i>';
    if (nameEl) nameEl.textContent = 'No Active User';
    if (nameFooterEl) nameFooterEl.textContent = 'No Active User';
    if (roleEl) {
      roleEl.textContent = 'Not Signed In';
      roleEl.className = 'user-role text-muted';
    }
    if (roleBadge) {
      roleBadge.textContent = 'No Active User';
      roleBadge.className = 'badge bg-secondary-subtle text-secondary border border-secondary-subtle';
    }
    return;
  }

  const displayName = user.name || user.fullName || user.username || 'Staff User';
  if (avatar) avatar.textContent = displayName.charAt(0).toUpperCase();
  if (nameEl) nameEl.textContent = displayName;
  if (nameFooterEl) nameFooterEl.textContent = displayName;
  
  // Format role label cleanly
  let roleLabel = 'Cashier';
  let roleColor = 'user-role text-warning';
  let badgeColor = 'badge bg-warning-subtle text-warning-emphasis border border-warning-subtle';
  let badgeText = 'Cashier Mode';

  if (user.role === 'SUPER_ADMIN') {
    roleLabel = 'Platform Super Admin';
    roleColor = 'user-role text-info';
    badgeColor = 'badge bg-info-subtle text-info border border-info-subtle';
    badgeText = 'Super Admin Portal';
  } else if (user.role === 'ADMIN') {
    roleLabel = 'Shop Owner / Admin';
    roleColor = 'user-role text-emerald';
    badgeColor = 'badge bg-success-subtle text-success border border-success-subtle';
    badgeText = 'Shop Owner';
  } else if (user.role === 'JUNIOR_ADMIN') {
    roleLabel = 'Junior Admin';
    roleColor = 'user-role text-primary';
    badgeColor = 'badge bg-primary-subtle text-primary border border-primary-subtle';
    badgeText = 'Junior Admin';
  }

  if (roleEl) {
    roleEl.textContent = roleLabel;
    roleEl.className = roleColor;
  }
  if (roleBadge) {
    roleBadge.textContent = badgeText;
    roleBadge.className = badgeColor;
  }
}

function switchUserRole(role) {
  if (!window.API) return;
  const user = window.API.setCurrentRole(role);
  showToast(`Switched active user to: ${user.name} (${user.role})`, 'info');
}

function logoutUser() {
  if (window.API && typeof window.API.logout === 'function') {
    window.API.logout();
  } else {
    const isRoot = window.location.pathname.endsWith('index.html') || window.location.pathname.endsWith('/');
    window.location.href = isRoot ? 'pages/login.html' : 'login.html';
  }
}

function applyRolePermissions() {
  if (!window.API) return;
  const isAdmin = window.API.isAdmin();

  // Elements that strictly require Administrator rights
  document.querySelectorAll('[data-role-require="ADMIN"]').forEach((el) => {
    if (isAdmin) {
      el.style.display = '';
      el.removeAttribute('disabled');
    } else {
      // If Cashier, either hide or disable
      if (el.dataset.roleFallback === 'disable') {
        el.setAttribute('disabled', 'true');
        el.title = 'Requires Administrator privileges';
      } else {
        el.style.display = 'none';
      }
    }
  });
}

// ─── Sidebar Resizer ─────────────────────────────────────────────────────────
function initSidebarResizer() {
  const sidebar = document.getElementById('app-sidebar');
  if (!sidebar) return;

  const DEFAULT_WIDTH = 270;
  const MIN_WIDTH = 200;
  const MAX_WIDTH = 500;

  // Restore saved width on load
  const saved = parseInt(localStorage.getItem('smart_shop_sidebar_width'), 10);
  if (saved && saved >= MIN_WIDTH && saved <= MAX_WIDTH) {
    document.documentElement.style.setProperty('--sidebar-width', `${saved}px`);
  }

  // Inject drag handle into sidebar (once)
  let resizer = document.getElementById('sidebar-resizer');
  if (!resizer) {
    resizer = document.createElement('div');
    resizer.id = 'sidebar-resizer';
    resizer.className = 'sidebar-resizer';
    resizer.setAttribute('title', 'Drag to resize menu · Double-click to reset');
    sidebar.appendChild(resizer);
  }

  // Inject toggle button into sidebar header (desktop, once)
  const sidebarHeader = sidebar.querySelector('.sidebar-header');
  if (sidebarHeader && !document.getElementById('sidebar-width-toggle-btn')) {
    const toggleBtn = document.createElement('button');
    toggleBtn.id = 'sidebar-width-toggle-btn';
    toggleBtn.className = 'sidebar-width-toggle-btn d-none d-lg-inline-flex';
    toggleBtn.setAttribute('title', 'Cycle menu width: Narrow → Standard → Wide');
    toggleBtn.innerHTML = '<i class="bi bi-arrows-expand" style="transform:rotate(90deg);font-size:0.9rem;"></i>';
    toggleBtn.addEventListener('click', () => {
      const current = parseInt(
        getComputedStyle(document.documentElement).getPropertyValue('--sidebar-width'), 10
      ) || DEFAULT_WIDTH;
      let next;
      if (current <= 220)       next = DEFAULT_WIDTH; // narrow → standard
      else if (current <= 290)  next = 360;           // standard → wide
      else                      next = 220;           // wide → narrow
      document.documentElement.style.setProperty('--sidebar-width', `${next}px`);
      localStorage.setItem('smart_shop_sidebar_width', next);
    });
    sidebarHeader.appendChild(toggleBtn);
  }

  // ── Drag logic ─────────────────────────────────────────────────────────────
  let isDragging = false;
  let startX = 0;
  let startWidth = DEFAULT_WIDTH;

  const getMaxAllowed = () => Math.min(MAX_WIDTH, Math.floor(window.innerWidth * 0.45));

  const startDrag = (clientX) => {
    if (window.innerWidth <= 992) return; // disabled on mobile drawer
    isDragging = true;
    startX = clientX;
    startWidth = parseInt(
      getComputedStyle(document.documentElement).getPropertyValue('--sidebar-width'), 10
    ) || DEFAULT_WIDTH;
    document.body.classList.add('is-resizing-sidebar');
    resizer.classList.add('is-dragging');
  };

  const doDrag = (clientX) => {
    if (!isDragging) return;
    const delta = clientX - startX;
    const newWidth = Math.max(MIN_WIDTH, Math.min(startWidth + delta, getMaxAllowed()));
    document.documentElement.style.setProperty('--sidebar-width', `${newWidth}px`);
  };

  const endDrag = () => {
    if (!isDragging) return;
    isDragging = false;
    document.body.classList.remove('is-resizing-sidebar');
    resizer.classList.remove('is-dragging');
    const finalWidth = parseInt(
      getComputedStyle(document.documentElement).getPropertyValue('--sidebar-width'), 10
    ) || DEFAULT_WIDTH;
    localStorage.setItem('smart_shop_sidebar_width', finalWidth);
  };

  // Mouse events
  resizer.addEventListener('mousedown', (e) => { e.preventDefault(); startDrag(e.clientX); });
  window.addEventListener('mousemove', (e) => doDrag(e.clientX));
  window.addEventListener('mouseup', endDrag);

  // Touch events
  resizer.addEventListener('touchstart', (e) => {
    if (e.touches?.[0]) startDrag(e.touches[0].clientX);
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (isDragging && e.touches?.[0]) doDrag(e.touches[0].clientX);
  }, { passive: true });
  window.addEventListener('touchend', endDrag, { passive: true });

  // Double-click to reset to default width
  resizer.addEventListener('dblclick', () => {
    document.documentElement.style.setProperty('--sidebar-width', `${DEFAULT_WIDTH}px`);
    localStorage.removeItem('smart_shop_sidebar_width');
  });
}

// ─── Sidebar Badge Updates ────────────────────────────────────────────────────
async function updateSidebarBadges() {
  if (!window.API) return;
  try {
    const metrics = await window.API.getDashboardMetrics();
    
    // Low stock badge
    const stockBadge = document.getElementById('sidebar-stock-badge');
    if (stockBadge) {
      if (metrics.lowStockItems.length > 0) {
        stockBadge.textContent = metrics.lowStockItems.length;
        stockBadge.className = 'sidebar-badge bg-warning text-dark';
        stockBadge.style.display = 'inline-block';
      } else {
        stockBadge.style.display = 'none';
      }
    }

    // Expiry badge
    const expiryBadge = document.getElementById('sidebar-expiry-badge');
    if (expiryBadge) {
      const totalExpAlerts = (metrics.expiredCount || 0) + (metrics.approachingExpiryCount || 0);
      if (totalExpAlerts > 0) {
        expiryBadge.textContent = totalExpAlerts;
        expiryBadge.className = 'sidebar-badge bg-danger text-white';
        expiryBadge.style.display = 'inline-block';
      } else {
        expiryBadge.style.display = 'none';
      }
    }

    // Debt overdue badge
    const debtBadge = document.getElementById('sidebar-debt-badge');
    if (debtBadge) {
      try {
        const debtMetrics = await window.API.getDebtDashboard();
        if (debtMetrics && debtMetrics.overdueDebtsCount > 0) {
          debtBadge.textContent = debtMetrics.overdueDebtsCount;
          debtBadge.className = 'sidebar-badge bg-danger text-white';
          debtBadge.style.display = 'inline-block';
        } else {
          debtBadge.style.display = 'none';
        }
      } catch {
        debtBadge.style.display = 'none';
      }
    }
  } catch (err) {
    console.warn('Failed to update sidebar badges:', err);
  }
}
