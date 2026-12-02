/**
 * ADVANCED API SERVICE LAYER (api.js)
 * Enterprise-grade REST client for Java Spring Boot & MySQL backend
 * Features:
 * - Role-Based Access Control (Admin vs Cashier)
 * - Complete Stock Movement Tracking (Auditable transaction ledger)
 * - Stock Replenishment with quantity increment & audit logs
 * - Controlled Stock Adjustments with mandatory reasons & admin approval
 * - Sales Reversals with automatic stock restoration & permanent audit trail
 * - Expiry & Damaged Condition Stock Tracking
 * - Backend-required: no offline/standalone fallback for authentication
 */

// ─── Production URL Configuration ────────────────────────────────────────────
// When hosted online, set PRODUCTION_BACKEND_URL to your live Railway / Render URL.
// Example: 'https://mama-velma-smart-shop-production.up.railway.app/api'
// Leave as empty string ('') to use localhost during development.
const PRODUCTION_BACKEND_URL = 'https://mama-velma-backend.onrender.com/api';  // <-- LIVE RENDER BACKEND URL

const API_CONFIG = {
  BASE_URL: localStorage.getItem('smart_shop_api_url') ||
            PRODUCTION_BACKEND_URL ||
            'http://localhost:8080/api',
  STORAGE_KEYS: {
    PRODUCTS: 'smart_duka_products_v2',
    SALES: 'smart_duka_sales_v2',
    MOVEMENTS: 'smart_duka_movements_v2',
    REPLENISHMENTS: 'smart_duka_replenishments_v2',
    ADJUSTMENTS: 'smart_duka_adjustments_v2',
    CONDITION_LOGS: 'smart_duka_condition_v2',
    SETTINGS: 'smart_duka_settings_v2',
    CURRENT_USER: 'smart_duka_current_user_v2',
    AUTH_TOKEN: 'smart_duka_auth_token_v2'
  }
};

class ApiService {
  constructor() {
    this.BASE_URL = API_CONFIG.BASE_URL;
    this.isBackendOnline = false;
    this.cleanupLegacyUser();
    this.checkHealth();
  }

  // =========================================================================
  // USER ROLES & PERMISSIONS (RBAC)
  // =========================================================================

  cleanupLegacyUser() {
    // The system strictly starts with NO active user unless authenticated
    const token = this.getAuthToken();
    if (!token) {
      this._setLocal(API_CONFIG.STORAGE_KEYS.CURRENT_USER, null);
    }
  }

  getCurrentUser() {
    const token = this.getAuthToken();
    if (!token) return null;
    return this._getLocal(API_CONFIG.STORAGE_KEYS.CURRENT_USER) || null;
  }

  setCurrentRole(role) {
    const current = this.getCurrentUser();
    if (current) {
      current.role = role;
      this._setLocal(API_CONFIG.STORAGE_KEYS.CURRENT_USER, current);
      window.dispatchEvent(new CustomEvent('shop:role-changed', { detail: current }));
      return current;
    }
    return null;
  }

  isAdmin() {
    const user = this.getCurrentUser();
    return !!(user && (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN'));
  }

  isCashier() {
    const user = this.getCurrentUser();
    return !!(user && user.role === 'CASHIER');
  }

  assertAdmin(actionName = 'perform this action') {
    if (!this.isAdmin()) {
      throw new Error(`Access Denied: Only an Administrator is authorized to ${actionName}.`);
    }
  }

  // =========================================================================
  // AUTHENTICATION & SESSION MANAGEMENT
  // =========================================================================

  getAuthToken() {
    return localStorage.getItem(API_CONFIG.STORAGE_KEYS.AUTH_TOKEN);
  }

  setAuthToken(token) {
    if (token) {
      localStorage.setItem(API_CONFIG.STORAGE_KEYS.AUTH_TOKEN, token);
    } else {
      localStorage.removeItem(API_CONFIG.STORAGE_KEYS.AUTH_TOKEN);
    }
  }

  isAuthenticated() {
    return !!(this.getCurrentUser() && this.getAuthToken());
  }

  async login(username, password) {
    try {
      const res = await fetch(`${API_CONFIG.BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        const err = new Error(errorData.error || 'Authentication failed. Please check credentials.');
        err.status = res.status;
        err.data = errorData;
        throw err;
      }

      this.isBackendOnline = true;
      this.updateStatusBadge();

      const data = await res.json();
      if (data.mfaRequired) {
        return data; // Return MFA challenge payload for 2FA screen
      }

      this.setAuthToken(data.token);

      const user = {
        id: data.user.id,
        username: data.user.username,
        name: data.user.fullName || data.user.username,
        role: data.user.role,
        email: data.user.email,
        redirectTarget: data.user.redirectTarget || 'index.html',
        mfaEnabled: data.user.mfaEnabled || false
      };
      this._setLocal(API_CONFIG.STORAGE_KEYS.CURRENT_USER, user);
      window.dispatchEvent(new CustomEvent('shop:role-changed', { detail: user }));
      return user;
    } catch (err) {
      if (err.name === 'TypeError' || (err.message && err.message.toLowerCase().includes('fetch'))) {
        this.isBackendOnline = false;
        this.updateStatusBadge();
        throw new Error('Cannot connect to Smart Shop server. Please ensure the backend is running on port 8080.');
      }
      throw err;
    }
  }

  async verifyMfa(mfaToken, code, username) {
    const res = await fetch(`${API_CONFIG.BASE_URL}/auth/mfa/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mfaToken, code, username })
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Invalid 2FA authentication code.');
    }
    const data = await res.json();
    this.setAuthToken(data.token);
    const user = {
      id: data.user.id,
      username: data.user.username,
      name: data.user.fullName || data.user.username,
      role: data.user.role,
      email: data.user.email,
      redirectTarget: data.user.redirectTarget || 'index.html',
      mfaEnabled: true
    };
    this._setLocal(API_CONFIG.STORAGE_KEYS.CURRENT_USER, user);
    window.dispatchEvent(new CustomEvent('shop:role-changed', { detail: user }));
    return user;
  }

  async logout() {
    try {
      await this._fetch('/auth/logout', { method: 'POST' }).catch(() => {});
    } finally {
      this.clearAuthToken();
      this._setLocal(API_CONFIG.STORAGE_KEYS.CURRENT_USER, null);
      const isPages = window.location.pathname.includes('/pages/');
      window.location.href = isPages ? 'login.html' : 'pages/login.html';
    }
  }

  async resetPassword(identifier, newPassword) {
    const res = await fetch(`${API_CONFIG.BASE_URL}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, newPassword })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to reset password.');
    }
    return await res.json();
  }

  async setupAdmin(username, password, fullName, email) {
    try {
      const res = await fetch(`${API_CONFIG.BASE_URL}/setup/create-admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, fullName, email })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to initialize administrator account.');
      }
      this.isBackendOnline = true;
      this.updateStatusBadge();
      return await res.json();
    } catch (err) {
      if (err.name === 'TypeError' || (err.message && err.message.toLowerCase().includes('fetch'))) {
        this.isBackendOnline = false;
        this.updateStatusBadge();
        throw new Error('Cannot connect to Smart Shop server. Please ensure the backend is running on port 8080.');
      }
      throw err;
    }
  }

  async checkSetupStatus() {
    try {
      const res = await fetch(`${API_CONFIG.BASE_URL}/setup/status`);
      if (res.ok) {
        return await res.json();
      }
    } catch (err) {
      console.warn('Could not query setup status from backend:', err);
    }
    return { setupRequired: true, adminCount: 0, backendOffline: true };
  }

  logout() {
    this.setAuthToken(null);
    this._setLocal(API_CONFIG.STORAGE_KEYS.CURRENT_USER, null);
    const isRoot = !window.location.pathname.includes('/pages/');
    const loginPath = isRoot ? 'pages/login.html' : 'login.html';
    window.location.href = loginPath;
  }

  _authHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    const token = this.getAuthToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  // =========================================================================
  // HEALTH & CONNECTIVITY
  // =========================================================================

  async checkHealth(isRetry = false) {
    const isCloud = API_CONFIG.BASE_URL.includes('onrender.com') || API_CONFIG.BASE_URL.includes('railway.app');
    const timeoutMs = isCloud ? 25000 : 8000;

    this.backendState = this.isBackendOnline ? 'online' : (isRetry ? 'waking' : 'checking');
    this.updateStatusBadge();

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(`${API_CONFIG.BASE_URL}/setup/status`, {
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const wasOffline = !this.isBackendOnline;
        this.isBackendOnline = true;
        this.backendState = 'online';
        this.updateStatusBadge();
        if (wasOffline) {
          window.dispatchEvent(new CustomEvent('shop:backend-online'));
        }
        return true;
      } else {
        this.isBackendOnline = false;
        this.backendState = 'offline';
      }
    } catch {
      this.isBackendOnline = false;
      this.backendState = 'offline';
    }

    this.updateStatusBadge();

    // Auto-retry checking health every 10 seconds if offline, to catch when cloud server wakes up
    if (!this._healthPolling) {
      this._healthPolling = setInterval(async () => {
        if (!this.isBackendOnline) {
          await this.checkHealth(true);
        } else {
          // If online, transition to a gentle 60s keepalive ping so Render does not sleep during active use
          clearInterval(this._healthPolling);
          this._healthPolling = setInterval(() => this._pingKeepalive(), 60000);
        }
      }, 10000);
    }

    return this.isBackendOnline;
  }

  async _pingKeepalive() {
    try {
      const res = await fetch(`${API_CONFIG.BASE_URL}/setup/status`);
      if (res.ok && !this.isBackendOnline) {
        this.isBackendOnline = true;
        this.backendState = 'online';
        this.updateStatusBadge();
      } else if (!res.ok && this.isBackendOnline) {
        this.isBackendOnline = false;
        this.backendState = 'offline';
        this.updateStatusBadge();
      }
    } catch {
      if (this.isBackendOnline) {
        this.isBackendOnline = false;
        this.backendState = 'offline';
        this.updateStatusBadge();
      }
    }
  }

  updateStatusBadge() {
    const badges = document.querySelectorAll('#backend-status-badge, .backend-status-badge');
    badges.forEach((badge) => {
      const isCloud = API_CONFIG.BASE_URL.includes('onrender.com') || API_CONFIG.BASE_URL.includes('railway.app');
      const serverLabel = isCloud ? 'Cloud Server' : 'Local Server';

      if (this.isBackendOnline) {
        badge.className = 'badge bg-success-subtle text-success border border-success-subtle d-inline-flex align-items-center gap-1';
        badge.innerHTML = `<span class="status-dot bg-success"></span> ${serverLabel} Online`;
        badge.title = `Connected to ${API_CONFIG.BASE_URL}`;
      } else if (this.backendState === 'waking' || this.backendState === 'checking') {
        badge.className = 'badge bg-warning-subtle text-warning-emphasis border border-warning-subtle d-inline-flex align-items-center gap-1';
        badge.innerHTML = `<span class="spinner-grow spinner-grow-sm" style="width: 0.5rem; height: 0.5rem;" role="status"></span> Waking ${serverLabel}...`;
        badge.title = `Waking up ${API_CONFIG.BASE_URL} from sleep (usually takes 20-35s on cloud hosting)...`;
      } else {
        badge.className = 'badge bg-secondary-subtle text-secondary border border-secondary-subtle d-inline-flex align-items-center gap-1';
        badge.innerHTML = `<span class="status-dot bg-secondary"></span> ${serverLabel} Offline (Local Mode)`;
        badge.title = `Could not reach ${API_CONFIG.BASE_URL}. Running in offline local cache mode.`;
      }
    });
  }

  // =========================================================================
  // USER / STAFF MANAGEMENT (Admin only)
  // =========================================================================

  async getUsers() {
    this.assertAdmin('view user accounts');
    const res = await fetch(`${API_CONFIG.BASE_URL}/users`, {
      headers: this._authHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to fetch user accounts.');
    }
    return await res.json();
  }

  async createUser({ username, password, fullName, email, role }) {
    this.assertAdmin('create new staff accounts');
    const res = await fetch(`${API_CONFIG.BASE_URL}/users`, {
      method: 'POST',
      headers: this._authHeaders(),
      body: JSON.stringify({ username, password, fullName, email, role: role || 'CASHIER' })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to create user account.');
    }
    return await res.json();
  }

  async toggleUserStatus(userId) {
    this.assertAdmin('change user account status');
    const res = await fetch(`${API_CONFIG.BASE_URL}/users/${userId}/toggle-status`, {
      method: 'PUT',
      headers: this._authHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to update user status.');
    }
    return await res.json();
  }

  // =========================================================================
  // STOCK MOVEMENTS (Complete Movement Tracking Ledger)
  // =========================================================================

  async getStockMovements(filter = {}) {
    if (this.isBackendOnline) {
      try {
        const queryParams = new URLSearchParams(filter).toString();
        const res = await fetch(`${API_CONFIG.BASE_URL}/stock/movements?${queryParams}`, {
          headers: this._authHeaders()
        });
        if (res.ok) {
          const list = await res.json();
          this._setLocal(API_CONFIG.STORAGE_KEYS.MOVEMENTS, list);
          return list;
        }
      } catch (err) {
        console.warn('API movements error, using fallback:', err);
      }
    }
    let movements = this._getLocal(API_CONFIG.STORAGE_KEYS.MOVEMENTS) || [];

    if (filter.productId) {
      movements = movements.filter((m) => String(m.productId) === String(filter.productId));
    }
    if (filter.movementType && filter.movementType !== 'ALL') {
      movements = movements.filter((m) => m.movementType === filter.movementType);
    }
    if (filter.startDate) {
      movements = movements.filter((m) => m.date >= filter.startDate);
    }
    if (filter.endDate) {
      movements = movements.filter((m) => m.date <= filter.endDate);
    }
    return movements;
  }

  _logStockMovement({ productId, productName, movementType, quantityAffected, previousQuantity, newQuantity, reason, responsibleUser, isFashion, size, color, category }) {
    const now = new Date();
    const user = responsibleUser || this.getCurrentUser().name;
    const localProds = this._getLocal(API_CONFIG.STORAGE_KEYS.PRODUCTS) || [];
    const prod = localProds.find(p => String(p.id) === String(productId));

    const finalIsFashion = isFashion !== undefined ? !!isFashion : (prod ? (prod.isFashion || prod.isFashionProduct || false) : false);
    const finalSize = size !== undefined ? size : (prod?.size || '');
    const finalColor = color !== undefined ? color : (prod?.color || '');
    const finalCat = category || prod?.category || '';

    const movement = {
      id: 'mov_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      productId,
      productName,
      movementType, // 'INITIAL_REGISTRATION' | 'REPLENISHMENT' | 'SALE' | 'SALE_REVERSAL' | 'ADJUSTMENT' | 'DAMAGED' | 'EXPIRED' | 'RETURN'
      quantityAffected: Number(quantityAffected),
      quantityChange: Number(quantityAffected),
      previousQuantity: Number(previousQuantity),
      previousQty: Number(previousQuantity),
      newQuantity: Number(newQuantity),
      newQty: Number(newQuantity),
      reason: reason || '',
      responsibleUser: user,
      performedBy: user,
      isFashion: finalIsFashion,
      isFashionProduct: finalIsFashion,
      size: finalSize,
      color: finalColor,
      category: finalCat,
      date: now.toISOString().split('T')[0],
      time: now.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }),
      timestamp: now.toISOString()
    };

    const movements = this._getLocal(API_CONFIG.STORAGE_KEYS.MOVEMENTS) || [];
    movements.unshift(movement);
    this._setLocal(API_CONFIG.STORAGE_KEYS.MOVEMENTS, movements);
    return movement;
  }

  // =========================================================================
  // PRODUCTS / STOCK API
  // =========================================================================

  formatImageUrl(url) {
    if (!url) return null;
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
      return url;
    }
    const backendOrigin = API_CONFIG.BASE_URL.replace(/\/api\/?$/, '');
    if (url.startsWith('/')) {
      return backendOrigin + url;
    }
    return backendOrigin + '/' + url;
  }

  async getProducts() {
    if (this.isBackendOnline || API_CONFIG.BASE_URL) {
      try {
        const res = await fetch(`${API_CONFIG.BASE_URL}/products`, {
          headers: this._authHeaders()
        });
        if (res.ok) {
          const prods = await res.json();
          this.isBackendOnline = true;
          this.backendState = 'online';
          this.updateStatusBadge();

          prods.forEach(p => {
            if (p.imageUrl && p.imageUrl.startsWith('/')) {
              p.imageUrl = this.formatImageUrl(p.imageUrl);
            }
          });
          this._setLocal(API_CONFIG.STORAGE_KEYS.PRODUCTS, prods);
          return prods;
        }
      } catch (err) {
        console.warn('Backend fetch /products unavailable, using cached products:', err);
      }
    }
    const local = this._getLocal(API_CONFIG.STORAGE_KEYS.PRODUCTS) || [];
    local.forEach(p => {
      if (p.imageUrl && p.imageUrl.startsWith('/')) {
        p.imageUrl = this.formatImageUrl(p.imageUrl);
      }
    });
    return local;
  }

  async getProductById(id) {
    const products = await this.getProducts();
    return products.find((p) => String(p.id) === String(id)) || null;
  }

  async createProduct(productData) {
    this.assertAdmin('register new stock products');

    const numPrice = Number(productData.unitPrice);
    const numQty = Number(productData.initialQuantity);
    const minThreshold = productData.minStockThreshold !== undefined && productData.minStockThreshold !== '' 
      ? Number(productData.minStockThreshold) 
      : 5;

    const baseUnit = productData.baseUnit || 'Piece';
    const isFashion = Boolean(productData.isFashion || productData.isFashionProduct);
    productData.isFashion = isFashion;
    productData.isFashionProduct = isFashion;

    const newProduct = {
      id: 'prod_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      name: productData.name.trim(),
      category: productData.category || 'General',
      subcategory: productData.subcategory || null,
      brand: productData.brand || null,
      packagingType: productData.packagingType || null,
      description: productData.description || null,
      unitPrice: numPrice,
      initialQuantity: numQty,
      remainingQuantity: numQty,
      minStockThreshold: minThreshold,
      expiryDate: productData.expiryDate || null,
      isFashion: isFashion,
      isFashionProduct: isFashion,
      size: productData.size || null,
      color: productData.color || null,
      supplier: productData.supplier || null,
      buyingPrice: Number(productData.buyingPrice) || 0,
      imageUrl: productData.imageUrl || null,
      imageSource: productData.imageSource || null,
      imageType: productData.imageType || null,
      imageSourceUrl: productData.imageSourceUrl || null,
      imageApproved: !!productData.imageApproved,
      baseUnit: baseUnit,
      sellingUnits: productData.sellingUnits || [
        { unitName: `Single ${baseUnit}`, conversionFactor: 1, sellingPrice: numPrice, isBaseUnit: true }
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // If backend is online or URL is configured, save directly to cloud/local database
    if (this.isBackendOnline || API_CONFIG.BASE_URL) {
      try {
        const res = await fetch(`${API_CONFIG.BASE_URL}/products`, {
          method: 'POST',
          headers: this._authHeaders(),
          body: JSON.stringify(productData)
        });

        if (res.ok) {
          const created = await res.json();
          this.isBackendOnline = true;
          this.backendState = 'online';
          this.updateStatusBadge();

          const localProds = this._getLocal(API_CONFIG.STORAGE_KEYS.PRODUCTS) || [];
          const idx = localProds.findIndex(p => String(p.id) === String(created.id));
          if (idx !== -1) {
            localProds[idx] = created;
          } else {
            localProds.unshift(created);
          }
          this._setLocal(API_CONFIG.STORAGE_KEYS.PRODUCTS, localProds);

          // Record initial movement in local audit log
          this._logStockMovement({
            productId: created.id,
            productName: created.name,
            movementType: 'INITIAL_REGISTRATION',
            quantityAffected: numQty,
            previousQuantity: 0,
            newQuantity: numQty,
            reason: 'Initial Product Registration'
          });

          window.dispatchEvent(new CustomEvent('shop:stock-updated', { detail: { newProduct: created } }));
          return created;
        } else if (res.status === 401 || res.status === 403) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || err.message || 'Authorization failed. Please log in as Administrator to save products to database.');
        } else {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || err.message || `Server error (${res.status}): Failed to save product record to database.`);
        }
      } catch (err) {
        if (err.message && (err.message.includes('Authorization') || err.message.includes('Server error') || !err.message.toLowerCase().includes('fetch'))) {
          throw err;
        }
        console.warn('Backend unavailable, saving product to offline cache:', err);
      }
    }

    const products = await this.getProducts();
    products.unshift(newProduct);
    this._setLocal(API_CONFIG.STORAGE_KEYS.PRODUCTS, products);

    // Record initial movement
    this._logStockMovement({
      productId: newProduct.id,
      productName: newProduct.name,
      movementType: 'INITIAL_REGISTRATION',
      quantityAffected: numQty,
      previousQuantity: 0,
      newQuantity: numQty,
      reason: 'Initial Product Registration (Offline Cache)'
    });

    window.dispatchEvent(new CustomEvent('shop:stock-updated', { detail: { newProduct } }));
    return newProduct;
  }

  async updateProduct(id, updates) {
    if (this.isBackendOnline || API_CONFIG.BASE_URL) {
      try {
        const res = await fetch(`${API_CONFIG.BASE_URL}/products/${id}`, {
          method: 'PUT',
          headers: this._authHeaders(),
          body: JSON.stringify(updates)
        });
        if (res.ok) {
          const updated = await res.json();
          this.isBackendOnline = true;
          this.backendState = 'online';
          this.updateStatusBadge();

          const localProds = this._getLocal(API_CONFIG.STORAGE_KEYS.PRODUCTS) || [];
          const idx = localProds.findIndex(p => String(p.id) === String(id));
          if (idx !== -1) {
            localProds[idx] = updated;
            this._setLocal(API_CONFIG.STORAGE_KEYS.PRODUCTS, localProds);
          }
          window.dispatchEvent(new CustomEvent('shop:stock-updated', { detail: { updatedProduct: updated } }));
          return updated;
        }
      } catch (err) {
        console.warn('API update error:', err);
      }
    }

    const products = await this.getProducts();
    const idx = products.findIndex((p) => String(p.id) === String(id));
    if (idx !== -1) {
      products[idx] = {
        ...products[idx],
        ...updates,
        updatedAt: new Date().toISOString()
      };
      this._setLocal(API_CONFIG.STORAGE_KEYS.PRODUCTS, products);
      return products[idx];
    }
    return null;
  }

  async deleteProduct(id) {
    this.assertAdmin('delete products from inventory');

    if (this.isBackendOnline) {
      try {
        const res = await fetch(`${API_CONFIG.BASE_URL}/products/${id}`, {
          method: 'DELETE',
          headers: this._authHeaders()
        });
        if (res.ok) {
          const localProds = this._getLocal(API_CONFIG.STORAGE_KEYS.PRODUCTS) || [];
          const filtered = localProds.filter(p => String(p.id) !== String(id));
          this._setLocal(API_CONFIG.STORAGE_KEYS.PRODUCTS, filtered);
          window.dispatchEvent(new CustomEvent('shop:stock-updated', { detail: { deletedId: id } }));
          return true;
        } else {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || errData.message || 'Failed to delete product from server');
        }
      } catch (err) {
        console.warn('API delete error:', err);
        throw err;
      }
    }

    const products = await this.getProducts();
    const target = products.find((p) => String(p.id) === String(id));
    const filtered = products.filter((p) => String(p.id) !== String(id));
    this._setLocal(API_CONFIG.STORAGE_KEYS.PRODUCTS, filtered);

    if (target) {
      this._logStockMovement({
        productId: target.id,
        productName: target.name,
        movementType: 'ADJUSTMENT',
        quantityAffected: -target.remainingQuantity,
        previousQuantity: target.remainingQuantity,
        newQuantity: 0,
        reason: 'Product deleted from system'
      });
    }
    window.dispatchEvent(new CustomEvent('shop:stock-updated', { detail: { deletedId: id } }));
    return true;
  }

  // =========================================================================
  // STOCK REPLENISHMENT (Restocking Management)
  // =========================================================================

  async replenishStock({ productId, quantityAdded, supplier, invoiceRef, notes }) {
    const qty = Number(quantityAdded);
    if (isNaN(qty) || qty <= 0) {
      throw new Error('Replenishment quantity must be a positive number greater than zero.');
    }

    const product = await this.getProductById(productId);
    if (!product) throw new Error('Product not found.');

    const previousQuantity = Number(product.remainingQuantity);
    const newQuantity = previousQuantity + qty;

    if (this.isBackendOnline) {
      const res = await fetch(`${API_CONFIG.BASE_URL}/stock/${productId}/replenish`, {
        method: 'POST',
        headers: this._authHeaders(),
        body: JSON.stringify({
          quantityAdded: qty,
          notes: notes ? `${notes} (Supplier: ${supplier || 'N/A'}, Ref: ${invoiceRef || 'N/A'})` : `Replenished +${qty} units`
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.message || `Failed to replenish stock on server (${res.status}).`);
      }
      await this.getProducts();
    } else {
      await this.updateProduct(product.id, { remainingQuantity: newQuantity });
    }

    const now = new Date();
    const replenishmentRecord = {
      id: 'rep_' + Date.now(),
      productId: product.id,
      productName: product.name,
      quantityAdded: qty,
      previousQuantity,
      newQuantity,
      unitPrice: product.unitPrice,
      newStockValuation: product.unitPrice * newQuantity,
      supplier: supplier || 'Local Supplier',
      invoiceRef: invoiceRef || '',
      notes: notes || 'Standard Stock Restock',
      responsibleUser: this.getCurrentUser().name,
      date: now.toISOString().split('T')[0],
      time: now.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }),
      timestamp: now.toISOString()
    };

    const history = this._getLocal(API_CONFIG.STORAGE_KEYS.REPLENISHMENTS) || [];
    history.unshift(replenishmentRecord);
    this._setLocal(API_CONFIG.STORAGE_KEYS.REPLENISHMENTS, history);

    // Audit in movement ledger
    this._logStockMovement({
      productId: product.id,
      productName: product.name,
      movementType: 'REPLENISHMENT',
      quantityAffected: qty,
      previousQuantity,
      newQuantity,
      reason: `Replenished: +${qty} units. ${notes || ''}`
    });

    return replenishmentRecord;
  }

  async getReplenishments(productId = null) {
    let list = this._getLocal(API_CONFIG.STORAGE_KEYS.REPLENISHMENTS) || [];
    if (productId) {
      list = list.filter((r) => String(r.productId) === String(productId));
    }
    return list;
  }

  // =========================================================================
  // CONTROLLED STOCK ADJUSTMENTS (Discrepancy Correction)
  // =========================================================================

  async adjustStock({ productId, newQuantity, reason }) {
    this.assertAdmin('perform manual stock adjustments');

    const newQty = Number(newQuantity);
    if (isNaN(newQty) || newQty < 0) {
      throw new Error('New stock quantity cannot be negative.');
    }
    if (!reason || !reason.trim()) {
      throw new Error('A detailed justification reason is mandatory for all stock adjustments.');
    }

    const product = await this.getProductById(productId);
    if (!product) throw new Error('Product not found.');

    const previousQuantity = Number(product.remainingQuantity);
    const difference = newQty - previousQuantity;

    if (difference === 0) {
      throw new Error('The new quantity is identical to current stock. No adjustment needed.');
    }

    if (this.isBackendOnline) {
      const adjustmentType = difference > 0 ? 'INCREASE' : 'DECREASE';
      const qtyAdjusted = Math.abs(difference);
      const res = await fetch(`${API_CONFIG.BASE_URL}/stock/${productId}/adjust`, {
        method: 'POST',
        headers: this._authHeaders(),
        body: JSON.stringify({
          adjustmentType,
          quantityAdjusted: qtyAdjusted,
          reason: reason.trim()
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.message || `Failed to adjust stock on server (${res.status}).`);
      }
      await this.getProducts();
    } else {
      await this.updateProduct(product.id, { remainingQuantity: newQty });
    }

    const now = new Date();
    const adjustmentRecord = {
      id: 'adj_' + Date.now(),
      productId: product.id,
      productName: product.name,
      previousQuantity,
      newQuantity: newQty,
      difference,
      reason: reason.trim(),
      responsibleUser: this.getCurrentUser().name,
      date: now.toISOString().split('T')[0],
      time: now.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }),
      timestamp: now.toISOString()
    };

    const adjustments = this._getLocal(API_CONFIG.STORAGE_KEYS.ADJUSTMENTS) || [];
    adjustments.unshift(adjustmentRecord);
    this._setLocal(API_CONFIG.STORAGE_KEYS.ADJUSTMENTS, adjustments);

    this._logStockMovement({
      productId: product.id,
      productName: product.name,
      movementType: 'ADJUSTMENT',
      quantityAffected: difference,
      previousQuantity,
      newQuantity: newQty,
      reason: `Adjustment: ${reason.trim()}`
    });

    return adjustmentRecord;
  }

  async getAdjustments() {
    return this._getLocal(API_CONFIG.STORAGE_KEYS.ADJUSTMENTS) || [];
  }

  // =========================================================================
  // CUSTOMER RETURNS (+Stock)
  // =========================================================================

  async recordCustomerReturn({ productId, quantity, reason, notes }) {
    const qty = Number(quantity);
    if (isNaN(qty) || qty <= 0) {
      throw new Error('Return quantity must be a positive number greater than zero.');
    }

    const product = await this.getProductById(productId);
    if (!product) throw new Error('Product not found.');

    const previousQuantity = Number(product.remainingQuantity);
    const newQuantity = previousQuantity + qty;

    if (this.isBackendOnline) {
      const res = await fetch(`${API_CONFIG.BASE_URL}/stock/${productId}/customer-return`, {
        method: 'POST',
        headers: this._authHeaders(),
        body: JSON.stringify({ quantity: qty, reason: reason || notes })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.message || `Customer return failed on server (${res.status}).`);
      }
      await this.getProducts();
    } else {
      await this.updateProduct(product.id, { remainingQuantity: newQuantity });
    }

    this._logStockMovement({
      productId: product.id,
      productName: product.name,
      movementType: 'CUSTOMER_RETURN',
      quantityAffected: qty,
      previousQuantity,
      newQuantity,
      reason: `Customer Return: ${reason || notes || 'Item returned by customer'}`
    });

    return { productId: product.id, quantityReturned: qty, previousQuantity, newQuantity };
  }

  // =========================================================================
  // SALES TRANSACTIONS & REVERSALS API
  // =========================================================================

  async getSales(filter = {}) {
    if (this.isBackendOnline) {
      try {
        const res = await fetch(`${API_CONFIG.BASE_URL}/sales`, {
          headers: this._authHeaders()
        });
        if (res.ok) {
          const list = await res.json();
          const mapped = list.map(s => ({
            id: s.id,
            receiptNo: s.receiptNo,
            productId: s.productId,
            productName: s.productName,
            isFashion: s.isFashion || s.isFashionProduct,
            isFashionProduct: s.isFashionProduct || s.isFashion,
            size: s.size,
            color: s.color,
            category: s.category,
            quantitySold: s.quantitySold,
            unitName: s.unitName || 'Piece',
            conversionFactor: Number(s.conversionFactor) || 1.0,
            baseUnitsDeducted: s.baseUnitsDeducted != null ? Number(s.baseUnitsDeducted) : Number(s.quantitySold),
            unitPrice: s.unitPrice,
            saleAmount: s.totalAmount,
            paymentMethod: s.paymentMethod,
            cashier: s.cashier,
            reversed: !!s.isReversed,
            reversalReason: s.reversalReason,
            reversedAt: s.reversedAt,
            notes: s.notes,
            date: s.createdAt ? s.createdAt.split('T')[0] : new Date().toISOString().split('T')[0],
            time: s.createdAt ? new Date(s.createdAt).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }) : '',
            timestamp: s.createdAt
          }));
          this._setLocal(API_CONFIG.STORAGE_KEYS.SALES, mapped);
          let sales = mapped;
          if (filter.paymentMethod && filter.paymentMethod !== 'ALL') {
            sales = sales.filter((s) => s.paymentMethod === filter.paymentMethod);
          }
          if (filter.includeReversed === false) {
            sales = sales.filter((s) => !s.reversed);
          }
          return sales;
        }
      } catch (e) {
        console.warn('API getSales error, using fallback:', e);
      }
    }

    let sales = this._getLocal(API_CONFIG.STORAGE_KEYS.SALES) || [];
    if (filter.paymentMethod && filter.paymentMethod !== 'ALL') {
      sales = sales.filter((s) => s.paymentMethod === filter.paymentMethod);
    }
    if (filter.includeReversed === false) {
      sales = sales.filter((s) => !s.reversed);
    }
    return sales;
  }

  async recordSale(saleData) {
    const products = await this.getProducts();
    const product = products.find((p) => String(p.id) === String(saleData.productId));
    if (!product) throw new Error('Product not found in stock.');

    const qtySold = Number(saleData.quantitySold);
    const conversionFactor = Number(saleData.conversionFactor) || 1.0;
    const baseUnitsDeducted = Math.max(1, Math.round(qtySold * conversionFactor));
    const unitName = saleData.unitName || product.baseUnit || 'Piece';

    if (baseUnitsDeducted > product.remainingQuantity) {
      throw new Error(`Insufficient stock: Selling ${qtySold} ${unitName} requires ${baseUnitsDeducted} ${product.baseUnit || 'units'}, but only ${product.remainingQuantity} available!`);
    }

    const unitPrice = Number(saleData.unitPrice) || Number(product.unitPrice);
    const saleAmount = unitPrice * qtySold;
    const previousQuantity = Number(product.remainingQuantity);
    const remainingQuantity = previousQuantity - baseUnitsDeducted;
    const remainingStockValue = Number(product.unitPrice) * remainingQuantity;

    let backendSale = null;
    if (this.isBackendOnline) {
      const res = await fetch(`${API_CONFIG.BASE_URL}/sales`, {
        method: 'POST',
        headers: this._authHeaders(),
        body: JSON.stringify({
          productId: Number(product.id),
          quantitySold: qtySold,
          unitPrice: unitPrice,
          unitName: unitName,
          conversionFactor: conversionFactor,
          baseUnitsDeducted: baseUnitsDeducted,
          paymentMethod: saleData.paymentMethod || 'CASH',
          notes: saleData.customerNote || ''
        })
      });
      if (res.ok) {
        backendSale = await res.json();
      } else {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.message || `Sale failed on server (${res.status}).`);
      }
    }

    // Always update product stock locally and on backend
    await this.updateProduct(product.id, { remainingQuantity });

    const now = new Date();
    const dateFormatted = now.toISOString().split('T')[0].replace(/-/g, '');
    const uniqueReceiptNo = backendSale?.receiptNo || `REC-${dateFormatted}-${Math.floor(1000 + Math.random() * 9000)}`;

    const isFashion = saleData.isFashion !== undefined 
      ? Boolean(saleData.isFashion)
      : ((product.isFashion === false && product.isFashionProduct === false) 
          ? false 
          : Boolean(product.isFashion || product.isFashionProduct));
    const saleRecord = {
      id: backendSale?.id || ('sale_' + Date.now()),
      receiptNo: uniqueReceiptNo,
      productId: product.id,
      productName: product.name,
      category: product.category,
      baseUnit: product.baseUnit || 'Piece',
      unitName: unitName,
      conversionFactor: conversionFactor,
      baseUnitsDeducted: baseUnitsDeducted,
      isFashion: isFashion,
      isFashionProduct: isFashion,
      size: product.size || '',
      color: product.color || '',
      unitPrice,
      quantitySold: qtySold,
      saleAmount,
      previousQuantity,
      remainingQuantity,
      remainingStockValue,
      paymentMethod: saleData.paymentMethod || 'Cash',
      customerNote: saleData.customerNote || '',
      cashier: this.getCurrentUser()?.fullName || this.getCurrentUser()?.username || 'Cashier',
      reversed: false,
      date: now.toISOString().split('T')[0],
      time: now.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }),
      timestamp: now.toISOString()
    };

    const sales = this._getLocal(API_CONFIG.STORAGE_KEYS.SALES) || [];
    sales.unshift(saleRecord);
    this._setLocal(API_CONFIG.STORAGE_KEYS.SALES, sales);

    // Audit movement ledger
    this._logStockMovement({
      productId: product.id,
      productName: product.name,
      movementType: 'SALE',
      quantityAffected: -baseUnitsDeducted,
      previousQuantity,
      newQuantity: remainingQuantity,
      reason: `Customer Sale #${uniqueReceiptNo}`,
      isFashion: isFashion,
      size: product.size || '',
      color: product.color || '',
      category: product.category
    });

    // Refresh products so all pages immediately see the updated stock
    await this.getProducts();

    return saleRecord;
  }

  /**
   * Complete multi-item or single-item POS Cart Checkout
   * Deducts inventory transactionally and records individual sale line items
   */
  async checkoutCart(cartData) {
    if (!cartData || !Array.isArray(cartData.items) || cartData.items.length === 0) {
      throw new Error('Sale cart is empty. Please add products before checkout.');
    }

    if (this.isBackendOnline) {
      try {
        const res = await fetch(`${API_CONFIG.BASE_URL}/sales/checkout`, {
          method: 'POST',
          headers: this._authHeaders(),
          body: JSON.stringify({
            items: cartData.items.map(it => ({
              productId: Number(it.productId),
              quantitySold: Number(it.quantitySold),
              unitPrice: Number(it.unitPrice),
              unitName: it.unitName,
              conversionFactor: Number(it.conversionFactor) || 1.0
            })),
            paymentMethod: cartData.paymentMethod || 'CASH',
            discount: Number(cartData.discount) || 0,
            notes: cartData.notes || ''
          })
        });

        if (res.ok) {
          const checkoutResult = await res.json();
          // Update cached local products stock
          if (Array.isArray(checkoutResult.sales)) {
            const localProducts = this._getLocal('smart_duka_products_v2') || [];
            checkoutResult.sales.forEach(s => {
              const p = localProducts.find(lp => String(lp.id) === String(s.productId));
              if (p) {
                p.remainingQuantity = Math.max(0, (p.remainingQuantity || 0) - (s.baseUnitsDeducted || s.quantitySold));
              }
            });
            this._setLocal('smart_duka_products_v2', localProducts);
          }
          await this.getProducts();
          return checkoutResult;
        } else {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Checkout failed on backend');
        }
      } catch (e) {
        if (!e.message.includes('fetch')) throw e;
        console.warn('Backend checkout error, falling back locally:', e);
      }
    }

    // Offline / Local storage fallback
    const recordedSales = [];
    let subtotal = 0;
    let totalDeductions = 0;
    const baseReceipt = `REC-${Date.now().toString().slice(-6)}`;

    for (let i = 0; i < cartData.items.length; i++) {
      const it = cartData.items[i];
      const saleRec = await this.recordSale({
        productId: it.productId,
        quantitySold: it.quantitySold,
        unitPrice: it.unitPrice,
        unitName: it.unitName,
        conversionFactor: it.conversionFactor,
        paymentMethod: cartData.paymentMethod,
        customerNote: cartData.notes
      });
      recordedSales.push(saleRec);
      totalDeductions += saleRec.baseUnitsDeducted || it.quantitySold;
      subtotal += saleRec.saleAmount || (it.unitPrice * it.quantitySold);
    }

    const discount = Number(cartData.discount) || 0;
    return {
      receiptNo: baseReceipt,
      cartSubtotal: subtotal,
      discount: discount,
      totalAmount: Math.max(0, subtotal - discount),
      totalPiecesDeducted: totalDeductions,
      paymentMethod: cartData.paymentMethod || 'CASH',
      itemCount: recordedSales.length,
      cashier: this.getCurrentUser()?.fullName || this.getCurrentUser()?.username || 'Cashier',
      createdAt: new Date().toISOString(),
      sales: recordedSales
    };
  }

  /**
   * Reverse / Cancel Sale (Admin Only)
   * Restores correct stock balance & records reversal in audit movement history
   */
  async reverseSale({ saleId, reason }) {
    this.assertAdmin('reverse or cancel sales transactions');

    if (!reason || !reason.trim()) {
      throw new Error('A reason is mandatory to cancel or reverse a completed sale.');
    }

    const sales = await this.getSales();
    const sale = sales.find((s) => String(s.id) === String(saleId));
    if (!sale) throw new Error('Sale transaction record not found.');
    if (sale.reversed) throw new Error('This transaction has already been reversed.');

    const product = await this.getProductById(sale.productId);
    if (!product) throw new Error('Associated product no longer exists in database.');

    const previousQuantity = Number(product.remainingQuantity);
    const unitsToRestore = Number(sale.baseUnitsDeducted) || (Number(sale.quantitySold) * (Number(sale.conversionFactor) || 1));
    const restoredQuantity = previousQuantity + unitsToRestore;

    if (this.isBackendOnline && Number.isInteger(Number(saleId))) {
      const res = await fetch(`${API_CONFIG.BASE_URL}/sales/${saleId}/reverse`, {
        method: 'POST',
        headers: this._authHeaders(),
        body: JSON.stringify({ reason: reason.trim() })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.message || `Failed to reverse sale on server (${res.status}).`);
      }
      await this.getProducts();
    } else {
      await this.updateProduct(product.id, { remainingQuantity: restoredQuantity });
    }

    const now = new Date();
    // Update sale record as reversed (NEVER delete record to preserve financial audit trail)
    sale.reversed = true;
    sale.reversedAt = now.toISOString();
    sale.reversedBy = this.getCurrentUser().name;
    sale.reversalReason = reason.trim();

    this._setLocal(API_CONFIG.STORAGE_KEYS.SALES, sales);

    // Audit in movement ledger
    this._logStockMovement({
      productId: product.id,
      productName: product.name,
      movementType: 'SALE_REVERSAL',
      quantityAffected: unitsToRestore,
      previousQuantity,
      newQuantity: restoredQuantity,
      reason: `Sale Reversal (${sale.receiptNo || sale.id}): ${reason.trim()}`
    });

    await this.getProducts();

    return sale;
  }

  // =========================================================================
  // EXPIRY & PRODUCT CONDITION TRACKING
  // =========================================================================

  async getExpiryAnalytics() {
    const products = await this.getProducts();
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    const expired = [];
    const approaching = []; // within 30 days
    const healthy = [];

    products.forEach((p) => {
      if (!p.expiryDate) return;
      const expDate = new Date(p.expiryDate);
      expDate.setHours(0, 0, 0, 0);
      const diffTime = expDate - now;
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      const itemWithDays = { ...p, daysUntilExpiry: diffDays };

      if (diffDays <= 0) {
        expired.push(itemWithDays);
      } else if (diffDays <= 30) {
        approaching.push(itemWithDays);
      } else {
        healthy.push(itemWithDays);
      }
    });

    return { expired, approaching, healthy };
  }

  /**
   * Remove Damaged or Expired Stock
   */
  async recordConditionRemoval({ productId, quantity, conditionType, reason }) {
    this.assertAdmin('write off expired or damaged stock');

    const qty = Number(quantity);
    if (isNaN(qty) || qty <= 0) {
      throw new Error('Removal quantity must be greater than zero.');
    }
    if (!reason || !reason.trim()) {
      throw new Error('A detailed reason is required to remove damaged or expired stock.');
    }

    const product = await this.getProductById(productId);
    if (!product) throw new Error('Product not found.');
    if (qty > product.remainingQuantity) {
      throw new Error(`Cannot remove ${qty} units. Only ${product.remainingQuantity} in stock!`);
    }

    const previousQuantity = Number(product.remainingQuantity);
    const newQuantity = previousQuantity - qty;

    if (this.isBackendOnline) {
      const res = await fetch(`${API_CONFIG.BASE_URL}/condition/write-off`, {
        method: 'POST',
        headers: this._authHeaders(),
        body: JSON.stringify({
          productId: Number(productId),
          conditionType: conditionType === 'EXPIRED' ? 'EXPIRED' : 'DAMAGED',
          quantity: qty,
          reason: reason.trim()
        })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.message || `Write-off failed on server (${res.status}).`);
      }
      await this.getProducts();
    } else {
      await this.updateProduct(product.id, { remainingQuantity: newQuantity });
    }

    const isFashion = saleData.isFashion !== undefined 
      ? Boolean(saleData.isFashion)
      : ((product.isFashion === false && product.isFashionProduct === false) 
          ? false 
          : Boolean(product.isFashion || product.isFashionProduct));
    const now = new Date();
    const conditionRecord = {
      id: 'cond_' + Date.now(),
      productId: product.id,
      productName: product.name,
      isFashion,
      isFashionProduct: isFashion,
      size: product.size || '',
      color: product.color || '',
      category: product.category || 'General',
      conditionType, // 'DAMAGED' | 'EXPIRED' | 'FABRIC_DEFECT' | 'SAMPLE_WEAR'
      quantityRemoved: qty,
      previousQuantity,
      newQuantity,
      reason: reason.trim(),
      responsibleUser: this.getCurrentUser().name,
      date: now.toISOString().split('T')[0],
      time: now.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }),
      timestamp: now.toISOString()
    };

    const conditionLogs = this._getLocal(API_CONFIG.STORAGE_KEYS.CONDITION_LOGS) || [];
    conditionLogs.unshift(conditionRecord);
    this._setLocal(API_CONFIG.STORAGE_KEYS.CONDITION_LOGS, conditionLogs);

    this._logStockMovement({
      productId: product.id,
      productName: product.name,
      movementType: conditionType === 'EXPIRED' ? 'EXPIRED' : 'DAMAGED', // standard audit enum
      quantityAffected: -qty,
      previousQuantity,
      newQuantity,
      reason: `${conditionType}: ${reason.trim()}`,
      isFashion,
      size: product.size || '',
      color: product.color || '',
      category: product.category
    });

    return conditionRecord;
  }

  async getConditionLogs() {
    if (this.isBackendOnline) {
      try {
        const res = await fetch(`${API_CONFIG.BASE_URL}/condition`, {
          headers: this._authHeaders()
        });
        if (res.ok) {
          const logs = await res.json();
          this._setLocal(API_CONFIG.STORAGE_KEYS.CONDITION_LOGS, logs);
          return logs;
        }
      } catch (err) {
        console.warn('API getConditionLogs error, using fallback:', err);
      }
    }
    return this._getLocal(API_CONFIG.STORAGE_KEYS.CONDITION_LOGS) || [];
  }

  // =========================================================================
  // ADVANCED DASHBOARD METRICS API
  // =========================================================================

  async getDashboardMetrics() {
    const products = await this.getProducts();
    const sales = await this.getSales();
    const settings = await this.getSettings();
    const movements = await this.getStockMovements();
    const expiry = await this.getExpiryAnalytics();

    const globalThreshold = Number(settings.lowStockThreshold) || 5;

    const totalProducts = products.length;
    const totalRemainingStock = products.reduce((sum, p) => sum + (Number(p.remainingQuantity) || 0), 0);
    const totalStockValue = products.reduce((sum, p) => sum + (Number(p.unitPrice) * Number(p.remainingQuantity)), 0);

    // Sales calculations (excluding reversed transactions for financial accuracy)
    const validSales = sales.filter((s) => !s.reversed);

    const todayStr = new Date().toISOString().split('T')[0];
    const todaySales = validSales.filter((s) => s.date === todayStr);
    const todaySalesAmount = todaySales.reduce((sum, s) => sum + (Number(s.saleAmount) || 0), 0);
    const todayQuantitySold = todaySales.reduce((sum, s) => sum + (Number(s.quantitySold) || 0), 0);

    // Product-specific thresholds
    const lowStockItems = products.filter((p) => {
      const threshold = p.minStockThreshold !== undefined ? Number(p.minStockThreshold) : globalThreshold;
      return p.remainingQuantity > 0 && p.remainingQuantity <= threshold;
    });

    const soldOutItems = products.filter((p) => p.remainingQuantity <= 0);

    // Best-selling products ranking
    const salesByProduct = {};
    validSales.forEach((s) => {
      if (!salesByProduct[s.productName]) {
        salesByProduct[s.productName] = { unitsSold: 0, revenue: 0 };
      }
      salesByProduct[s.productName].unitsSold += Number(s.quantitySold);
      salesByProduct[s.productName].revenue += Number(s.saleAmount);
    });

    const bestSelling = Object.entries(salesByProduct)
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.unitsSold - a.unitsSold)
      .slice(0, 5);

    return {
      totalProducts,
      totalRemainingStock,
      totalStockValue,
      todaySalesAmount,
      todayQuantitySold,
      lowStockItems,
      soldOutItems,
      globalThreshold,
      bestSelling,
      expiredCount: expiry.expired.length,
      approachingExpiryCount: expiry.approaching.length,
      recentMovementsCount: movements.length
    };
  }

  // =========================================================================
  // SETTINGS API
  // =========================================================================

  async getSettings() {
    const def = {
      shopName: 'Smart Duka Retail',
      ownerName: 'Shop Administrator',
      currency: 'KSh',
      lowStockThreshold: 5,
      phone: '+254 712 345 678',
      location: 'Biashara Street, Nairobi',
      apiUrl: API_CONFIG.BASE_URL
    };
    return this._getLocal(API_CONFIG.STORAGE_KEYS.SETTINGS) || def;
  }

  async saveSettings(newSettings) {
    this.assertAdmin('modify system configurations');

    if (newSettings.apiUrl) {
      API_CONFIG.BASE_URL = newSettings.apiUrl;
      localStorage.setItem('smart_shop_api_url', newSettings.apiUrl);
    }
    this._setLocal(API_CONFIG.STORAGE_KEYS.SETTINGS, newSettings);
    this.checkHealth();
    return newSettings;
  }

  // =========================================================================
  // PINTEREST OAUTH & AI DISCOVERY
  // =========================================================================

  async getPinterestStatus() {
    try {
      const res = await fetch(`${API_CONFIG.BASE_URL}/pinterest/status`, {
        headers: this._authHeaders()
      });
      if (res.ok) return await res.json();
    } catch (e) {
      console.warn('Could not check Pinterest status:', e);
    }
    return { configured: false, connected: false };
  }

  async connectPinterestStore(storeHandleOrEmail) {
    const headers = this._authHeaders();
    headers['Content-Type'] = 'application/json';

    const res = await fetch(`${API_CONFIG.BASE_URL}/pinterest/connect-store`, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({
        storeHandle: storeHandleOrEmail,
        email: storeHandleOrEmail
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || err.error || 'Failed to connect Pinterest account.');
    }
    const data = await res.json();
    this._setLocal('smart_duka_pinterest_status', data);
    return data;
  }

  async getPinterestAuthorizeUrl() {
    const res = await fetch(`${API_CONFIG.BASE_URL}/pinterest/oauth/authorize-url`, {
      headers: this._authHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to generate Pinterest authorization URL.');
    }
    return await res.json();
  }

  async disconnectPinterest() {
    const res = await fetch(`${API_CONFIG.BASE_URL}/pinterest/disconnect`, {
      method: 'POST',
      headers: this._authHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to disconnect Pinterest account.');
    }
    return await res.json();
  }

  async discoverPinterestImages(productName, brand, category) {
    const res = await fetch(`${API_CONFIG.BASE_URL}/pinterest/discover`, {
      method: 'POST',
      headers: this._authHeaders(),
      body: JSON.stringify({ productName, brand, category })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to discover product images.');
    }
    return await res.json();
  }

  async approveProductImage(productId, approved, license, attribution) {
    const res = await fetch(`${API_CONFIG.BASE_URL}/products/${productId}/approve-image`, {
      method: 'POST',
      headers: this._authHeaders(),
      body: JSON.stringify({ approved, license, attribution })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to approve product image.');
    }
    return await res.json();
  }

  async getPinterestAuditTrail() {
    const res = await fetch(`${API_CONFIG.BASE_URL}/pinterest/audit-trail`, {
      headers: this._authHeaders()
    });
    if (res.ok) return await res.json();
    return [];
  }

  // =========================================================================
  // GENERAL DEBT MANAGEMENT & MONEY LENDING MODULE
  // =========================================================================

  async getDebtDashboard() {
    if (this.isBackendOnline) {
      try {
        const res = await fetch(`${API_CONFIG.BASE_URL}/debts/dashboard`, {
          headers: this._authHeaders()
        });
        if (res.ok) {
          const data = await res.json();
          this._setLocal('smart_duka_debts_dash_v2', data);
          return data;
        }
      } catch (err) {
        console.warn('API getDebtDashboard error, using local fallback:', err);
      }
    }
    const localDebts = this._getLocal('smart_duka_debts_v2') || [];
    const totalMoneyOwed = localDebts.reduce((sum, d) => sum + (Number(d.remainingBalance) || 0), 0);
    const overdue = localDebts.filter(d => d.status === 'OVERDUE');
    return {
      totalMoneyOwed,
      todayPayments: 0,
      activeDebtorsCount: new Set(localDebts.map(d => d.debtorId)).size,
      overdueDebtsCount: overdue.length,
      unpaidDebtsCount: localDebts.filter(d => d.status === 'UNPAID').length,
      partiallyPaidDebtsCount: localDebts.filter(d => d.status === 'PARTIALLY_PAID').length,
      clearedDebtsCount: localDebts.filter(d => d.status === 'PAID').length,
      overdueDebts: overdue,
      upcomingDebts: [],
      recentPayments: []
    };
  }

  async getDebtors(search = '') {
    if (this.isBackendOnline) {
      try {
        const url = search ? `${API_CONFIG.BASE_URL}/debts/debtors?search=${encodeURIComponent(search)}` : `${API_CONFIG.BASE_URL}/debts/debtors`;
        const res = await fetch(url, {
          headers: this._authHeaders()
        });
        if (res.ok) {
          const list = await res.json();
          this._setLocal('smart_duka_debtors_v2', list);
          return list;
        }
      } catch (err) {
        console.warn('API getDebtors error, using local fallback:', err);
      }
    }
    const local = this._getLocal('smart_duka_debtors_v2') || [];
    if (search) {
      const q = search.toLowerCase();
      return local.filter(d => (d.fullName || '').toLowerCase().includes(q) || (d.phone || '').includes(q));
    }
    return local;
  }

  async getDebtor(id) {
    if (this.isBackendOnline) {
      try {
        const res = await fetch(`${API_CONFIG.BASE_URL}/debts/debtors/${id}`, {
          headers: this._authHeaders()
        });
        if (res.ok) {
          return await res.json();
        }
      } catch (err) {
        console.warn('API getDebtor error, using local fallback:', err);
      }
    }
    const debtors = this._getLocal('smart_duka_debtors_v2') || [];
    return debtors.find(d => String(d.id) === String(id)) || null;
  }

  async createDebtor(data) {
    if (this.isBackendOnline) {
      const res = await fetch(`${API_CONFIG.BASE_URL}/debts/debtors`, {
        method: 'POST',
        headers: this._authHeaders(),
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const createdDebtor = await res.json();
        const debtors = this._getLocal('smart_duka_debtors_v2') || [];
        debtors.unshift(createdDebtor);
        this._setLocal('smart_duka_debtors_v2', debtors);
        return createdDebtor;
      } else {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.message || `Failed to register debtor (${res.status}).`);
      }
    }

    const createdDebtor = {
      id: Date.now(),
      fullName: data.fullName,
      phone: data.phone,
      email: data.email || '',
      idNumber: data.idNumber || '',
      address: data.address || '',
      notes: data.notes || '',
      isActive: true,
      createdAt: new Date().toISOString()
    };

    const debtors = this._getLocal('smart_duka_debtors_v2') || [];
    debtors.unshift(createdDebtor);
    this._setLocal('smart_duka_debtors_v2', debtors);
    return createdDebtor;
  }

  async updateDebtor(id, data) {
    if (this.isBackendOnline) {
      const res = await fetch(`${API_CONFIG.BASE_URL}/debts/debtors/${id}`, {
        method: 'PUT',
        headers: this._authHeaders(),
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const updated = await res.json();
        const debtors = this._getLocal('smart_duka_debtors_v2') || [];
        const idx = debtors.findIndex(d => String(d.id) === String(id));
        if (idx !== -1) {
          debtors[idx] = updated;
          this._setLocal('smart_duka_debtors_v2', debtors);
        }
        return updated;
      } else {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.message || `Failed to update debtor (${res.status}).`);
      }
    }
    const debtors = this._getLocal('smart_duka_debtors_v2') || [];
    const idx = debtors.findIndex(d => String(d.id) === String(id));
    if (idx !== -1) {
      debtors[idx] = { ...debtors[idx], ...data };
      this._setLocal('smart_duka_debtors_v2', debtors);
      return debtors[idx];
    }
    return data;
  }

  async getDebtorStatement(id) {
    if (this.isBackendOnline) {
      try {
        const res = await fetch(`${API_CONFIG.BASE_URL}/debts/debtors/${id}/statement`, {
          headers: this._authHeaders()
        });
        if (res.ok) {
          return await res.json();
        }
      } catch (err) {
        console.warn('API getDebtorStatement error, using fallback:', err);
      }
    }
    const debtor = await this.getDebtor(id);
    const debts = await this.getDebts({ debtorId: id });
    const payments = await this.getDebtPayments({ debtorId: id });
    const totalOwed = debts.reduce((s, d) => s + (Number(d.originalAmount) || 0), 0);
    const totalPaid = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    return {
      debtor: debtor || { id, fullName: 'Unknown', phone: '' },
      totalOwed,
      totalPaid,
      currentBalance: Math.max(0, totalOwed - totalPaid),
      activeDebtsCount: debts.filter(d => d.status !== 'PAID').length,
      clearedDebtsCount: debts.filter(d => d.status === 'PAID').length,
      debts,
      payments
    };
  }

  async getDebts({ debtorId, status, debtType, search } = {}) {
    if (this.isBackendOnline) {
      try {
        const params = new URLSearchParams();
        if (debtorId) params.append('debtorId', debtorId);
        if (status && status !== 'ALL') params.append('status', status);
        if (debtType && debtType !== 'ALL') params.append('debtType', debtType);
        if (search) params.append('search', search);

        const query = params.toString();
        const url = query ? `${API_CONFIG.BASE_URL}/debts?${query}` : `${API_CONFIG.BASE_URL}/debts`;
        const res = await fetch(url, {
          headers: this._authHeaders()
        });
        if (res.ok) {
          const debts = await res.json();
          this._setLocal('smart_duka_debts_v2', debts);
          return debts;
        }
      } catch (err) {
        console.warn('API getDebts error, using local fallback:', err);
      }
    }
    const local = this._getLocal('smart_duka_debts_v2') || [];
    let filtered = local;
    if (debtorId) filtered = filtered.filter(d => String(d.debtorId) === String(debtorId));
    if (status && status !== 'ALL') filtered = filtered.filter(d => d.status === status);
    if (debtType && debtType !== 'ALL') filtered = filtered.filter(d => d.debtType === debtType);
    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter(d => (d.debtorName || '').toLowerCase().includes(q) || (d.debtReference || '').toLowerCase().includes(q));
    }
    return filtered;
  }

  async getDebt(id) {
    if (this.isBackendOnline) {
      try {
        const res = await fetch(`${API_CONFIG.BASE_URL}/debts/${id}`, {
          headers: this._authHeaders()
        });
        if (res.ok) {
          return await res.json();
        }
      } catch (err) {
        console.warn('API getDebt error, using local fallback:', err);
      }
    }
    const debts = this._getLocal('smart_duka_debts_v2') || [];
    const found = debts.find(d => String(d.id) === String(id));
    if (found) return found;
    return { id, debtorName: 'Unknown', remainingBalance: 0, status: 'UNPAID' };
  }

  async recordDebt(data) {
    if (this.isBackendOnline) {
      const res = await fetch(`${API_CONFIG.BASE_URL}/debts`, {
        method: 'POST',
        headers: this._authHeaders(),
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const saved = await res.json();
        const local = this._getLocal('smart_duka_debts_v2') || [];
        local.unshift(saved);
        this._setLocal('smart_duka_debts_v2', local);
        return saved;
      } else {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.message || `Failed to record debt (${res.status}).`);
      }
    }
    const local = this._getLocal('smart_duka_debts_v2') || [];
    const newDebt = {
      id: Date.now(),
      debtReference: 'DBT-' + Math.floor(100000 + Math.random() * 900000),
      debtorId: data.debtorId,
      debtorName: data.newDebtorName || 'Debtor',
      debtorPhone: data.newDebtorPhone || '',
      debtType: data.debtType || 'PRODUCT_CREDIT',
      reason: data.reason || 'Store purchase on credit',
      originalAmount: Number(data.originalAmount) || 0,
      amountPaid: Number(data.initialPayment) || 0,
      remainingBalance: Math.max(0, (Number(data.originalAmount) || 0) - (Number(data.initialPayment) || 0)),
      status: (Number(data.initialPayment) || 0) >= (Number(data.originalAmount) || 0) ? 'PAID' : (Number(data.initialPayment) > 0 ? 'PARTIALLY_PAID' : 'UNPAID'),
      debtDate: data.debtDate || new Date().toISOString().split('T')[0],
      dueDate: data.dueDate || null,
      notes: data.notes || '',
      createdAt: new Date().toISOString()
    };
    local.unshift(newDebt);
    this._setLocal('smart_duka_debts_v2', local);
    return newDebt;
  }

  async recordDebtPayment(data) {
    if (this.isBackendOnline) {
      const res = await fetch(`${API_CONFIG.BASE_URL}/debts/payments`, {
        method: 'POST',
        headers: this._authHeaders(),
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const saved = await res.json();
        const payments = this._getLocal('smart_duka_debt_payments_v2') || [];
        payments.unshift(saved);
        this._setLocal('smart_duka_debt_payments_v2', payments);
        return saved;
      } else {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.message || `Failed to record payment (${res.status}).`);
      }
    }
    const payments = this._getLocal('smart_duka_debt_payments_v2') || [];
    const debts = this._getLocal('smart_duka_debts_v2') || [];
    const debt = debts.find(d => String(d.id) === String(data.debtId));
    const prevBalance = debt ? (Number(debt.remainingBalance) || 0) : 0;

    return this._recordLocalDebtPayment(data, debt, prevBalance, payments);
  }

  async previewDebtAllocation(debtorId, amount) {
    if (!this.isBackendOnline) throw new Error('Backend connection required for allocation preview.');
    const res = await fetch(`${API_CONFIG.BASE_URL}/debts/debtors/${encodeURIComponent(debtorId)}/allocation-preview?amount=${encodeURIComponent(amount)}`, {
      headers: this._authHeaders()
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Could not calculate allocation preview');
    return out;
  }

  async recordCustomerSettlement(data) {
    if (!this.isBackendOnline) throw new Error('Backend connection required for automatic customer debt settlement.');
    const res = await fetch(`${API_CONFIG.BASE_URL}/debts/customer-payments`, {
      method: 'POST',
      headers: this._authHeaders(),
      body: JSON.stringify(data)
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Failed to process customer debt settlement');
    return out;
  }

  async getDebtSettlementReports(filters = {}) {
    if (!this.isBackendOnline) return { settlements: [], totalPaymentsReceived: 0, totalAppliedToDebts: 0, totalOverpaymentsTransferred: 0, totalCustomerBalancesHeld: 0 };
    const qs = new URLSearchParams();
    if (filters.debtorId) qs.append('debtorId', filters.debtorId);
    if (filters.startDate) qs.append('startDate', filters.startDate);
    if (filters.endDate) qs.append('endDate', filters.endDate);
    if (filters.paymentMethod && filters.paymentMethod !== 'ALL') qs.append('paymentMethod', filters.paymentMethod);
    if (filters.status && filters.status !== 'ALL') qs.append('status', filters.status);
    const res = await fetch(`${API_CONFIG.BASE_URL}/debts/settlements${qs.toString() ? '?' + qs.toString() : ''}`, {
      headers: this._authHeaders()
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Failed to load settlement reports');
    return out;
  }

  async getDebtSettlementReceipt(id) {
    const res = await fetch(`${API_CONFIG.BASE_URL}/debts/settlements/${encodeURIComponent(id)}`, {
      headers: this._authHeaders()
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Failed to load settlement receipt');
    return out;
  }

  async reverseDebtSettlement(id, reason) {
    const res = await fetch(`${API_CONFIG.BASE_URL}/debts/settlements/${encodeURIComponent(id)}/reverse`, {
      method: 'POST',
      headers: this._authHeaders(),
      body: JSON.stringify({ reason })
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Failed to reverse settlement');
    return out;
  }

  _recordLocalDebtPayment(data, debt, prevBalance, payments) {
    const payAmt = Number(data.amount) || 0;
    const newBal = Math.max(0, prevBalance - payAmt);

    const payment = {
      id: Date.now(),
      receiptNo: 'DPR-' + Math.floor(100000 + Math.random() * 900000),
      debtId: data.debtId,
      debtReference: debt ? debt.debtReference : 'DBT-GEN',
      debtorId: debt ? debt.debtorId : null,
      debtorName: debt ? debt.debtorName : 'Customer',
      amount: payAmt,
      paymentMethod: data.paymentMethod || 'CASH',
      paymentReference: data.paymentReference || '',
      paymentDate: data.paymentDate || new Date().toISOString().split('T')[0],
      previousBalance: prevBalance,
      newBalance: newBal,
      notes: data.notes || '',
      receivedBy: 'Current User',
      createdAt: new Date().toISOString()
    };
    payments.unshift(payment);
    this._setLocal('smart_duka_debt_payments_v2', payments);

    if (debt) {
      debt.amountPaid = (Number(debt.amountPaid) || 0) + payAmt;
      debt.remainingBalance = newBal;
      debt.status = newBal === 0 ? 'PAID' : 'PARTIALLY_PAID';
      this._setLocal('smart_duka_debts_v2', debts);
    }

    return payment;
  }

  async getDebtPayments({ debtId, debtorId } = {}) {
    if (this.isBackendOnline) {
      try {
        const params = new URLSearchParams();
        if (debtId) params.append('debtId', debtId);
        if (debtorId) params.append('debtorId', debtorId);

        const query = params.toString();
        const url = query ? `${API_CONFIG.BASE_URL}/debts/payments?${query}` : `${API_CONFIG.BASE_URL}/debts/payments`;
        const res = await fetch(url, {
          headers: this._authHeaders()
        });
        if (res.ok) {
          const list = await res.json();
          this._setLocal('smart_duka_debt_payments_v2', list);
          return list;
        }
      } catch (err) {
        console.warn('API getDebtPayments error, using local fallback:', err);
      }
    }
    const local = this._getLocal('smart_duka_debt_payments_v2') || [];
    let filtered = local;
    if (debtId) filtered = filtered.filter(p => String(p.debtId) === String(debtId));
    if (debtorId) filtered = filtered.filter(p => String(p.debtorId) === String(debtorId));
    return filtered;
  }

  async getDebtPaymentReceipt(id) {
    if (this.isBackendOnline) {
      try {
        const res = await fetch(`${API_CONFIG.BASE_URL}/debts/payments/${id}`, {
          headers: this._authHeaders()
        });
        if (res.ok) {
          return await res.json();
        }
      } catch (err) {
        console.warn('API getDebtPaymentReceipt error, using local fallback:', err);
      }
    }
    const payments = this._getLocal('smart_duka_debt_payments_v2') || [];
    return payments.find(p => String(p.id) === String(id)) || null;
  }

  async getDebtReminders() {
    if (this.isBackendOnline) {
      try {
        const res = await fetch(`${API_CONFIG.BASE_URL}/debts/reminders`, {
          headers: this._authHeaders()
        });
        if (res.ok) {
          const data = await res.json();
          this._setLocal('smart_duka_debt_reminders_v2', data);
          return data;
        }
      } catch (err) {
        console.warn('API getDebtReminders error, using local fallback:', err);
      }
    }
    const cached = this._getLocal('smart_duka_debt_reminders_v2');
    if (cached) return cached;
    const debts = this._getLocal('smart_duka_debts_v2') || [];
    const today = new Date().toISOString().split('T')[0];
    const overdue = debts.filter(d => d.dueDate && d.dueDate < today && d.remainingBalance > 0);
    const upcoming = debts.filter(d => d.dueDate && d.dueDate >= today && d.remainingBalance > 0);
    return {
      today,
      overdueCount: overdue.length,
      upcomingCount: upcoming.length,
      overdue,
      upcoming
    };
  }

  // =========================================================================
  // AI BUSINESS ASSISTANT (ADMIN ADVISORY)
  // =========================================================================

  async askBusinessAssistant(question) {
    this.assertAdmin('consult AI Business Assistant');

    if (this.isBackendOnline) {
      try {
        const res = await fetch(`${API_CONFIG.BASE_URL}/ai/ask-assistant`, {
          method: 'POST',
          headers: this._authHeaders(),
          body: JSON.stringify({ question })
        });
        if (res.ok) {
          return await res.json();
        }
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.message || 'AI assistant request failed');
      } catch (err) {
        console.warn('Backend AI assistant offline or failed, calculating local intelligence:', err);
      }
    }

    // Local intelligence fallback using offline local database
    const products = await this.getProducts();
    const sales = await this.getSales({ includeReversed: false });
    let debts = [];
    try {
      debts = (await this.getDebts?.()) || [];
    } catch (e) {
      debts = this._getLocal('smart_duka_debts_v2') || [];
    }
    const qLower = question.toLowerCase();

    const lowStock = products.filter(p => p.remainingQuantity > 0 && p.remainingQuantity <= (p.minStockThreshold || 5));
    const soldOut = products.filter(p => !p.remainingQuantity || p.remainingQuantity === 0);
    const totalStockVal = products.reduce((acc, p) => acc + (p.unitPrice * (p.remainingQuantity || 0)), 0);

    // Fashion metrics - strictly differentiate from general grocery/provisions
    const isFashion = (p) => {
      if (p.isFashion === true || p.isFashionProduct === true) return true;
      if (p.isFashion === false && p.isFashionProduct === false) return false;
      return ['cloth','shoe','wear','jacket','sandal','fashion','trouser','shirt','dress','sneaker','handbag','backpack','belt','apparel','boot','heel','skirt'].some(k => (p.category||'').toLowerCase().includes(k));
    };
    const fashionProducts = products.filter(isFashion);
    const fashionUnits = fashionProducts.reduce((sum, p) => sum + (Number(p.remainingQuantity) || 0), 0);
    const fashionValuation = fashionProducts.reduce((sum, p) => sum + ((Number(p.unitPrice) || 0) * (Number(p.remainingQuantity) || 0)), 0);
    const lowStockFashion = fashionProducts.filter(p => (Number(p.remainingQuantity) || 0) <= (p.minStockThreshold !== undefined ? Number(p.minStockThreshold) : 5));

    const todayStr = new Date().toISOString().slice(0, 10);
    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterdayStr = yesterdayDate.toISOString().slice(0, 10);

    const todaySales = sales.filter(s => (s.createdAt || s.date || '').startsWith(todayStr));
    const yesterdaySales = sales.filter(s => (s.createdAt || s.date || '').startsWith(yesterdayStr));
    const todayTotal = todaySales.reduce((acc, s) => acc + (Number(s.saleAmount || s.totalAmount) || 0), 0);
    const yesterdayTotal = yesterdaySales.reduce((acc, s) => acc + (Number(s.saleAmount || s.totalAmount) || 0), 0);

    let answer = `Here is your shop data overview:\n- Today Sales: KSh ${todayTotal.toLocaleString()}\n- Yesterday Sales: KSh ${yesterdayTotal.toLocaleString()}\n- General Stock Value: KSh ${totalStockVal.toLocaleString()}\n- Fashion Stock Value: KSh ${fashionValuation.toLocaleString()} (${fashionUnits} garments/pairs)`;

    if (qLower.includes('customer money') || qLower.includes('left behind') || qLower.includes('unclaimed') || qLower.includes('held') || qLower.includes('collection') || qLower.includes('chenji')) {
      const cmDash = await this.getCustomerMoneyDashboard();
      answer = `### 💰 Customer Money Held in Trust:\n\n` +
        `- **Total Money Currently Held**: **KSh ${(Number(cmDash.totalMoneyHeld) || 0).toLocaleString()}**\n` +
        `- **Unclaimed Records**: ${cmDash.unclaimedCount || 0}\n` +
        `- **Partially Collected Records**: ${cmDash.partiallyCollectedCount || 0}\n` +
        `- **Released to Customers Today**: **KSh ${(Number(cmDash.totalCollectedToday) || 0).toLocaleString()}**\n\n` +
        `Note: Customer money held is recorded strictly as a liability and does not alter stock or POS sales revenue.`;
    } else if (qLower.includes('reorder') || qLower.includes('restock')) {
      const critical = [...soldOut, ...lowStock].slice(0, 6);
      answer = critical.length === 0
        ? '✅ All inventory items are healthy above thresholds. No immediate restocking needed.'
        : '### 📦 Smart Restock Recommendations:\n\n' + critical.map(p => {
            const min = p.minStockThreshold || 5;
            const cur = p.remainingQuantity || 0;
            const rec = Math.max(min, min * 2 - cur);
            return `- **${p.name}**: Current **${cur}** ${p.baseUnit || 'pcs'} → Suggest ordering **+${rec} ${p.baseUnit || 'pcs'}**`;
          }).join('\n');
    } else if (qLower.includes('profit') || qLower.includes('margin') || qLower.includes('mpesa') || qLower.includes('payment')) {
      const costVal = products.reduce((acc, p) => acc + ((Number(p.buyingPrice) || 0) * (Number(p.remainingQuantity) || 0)), 0);
      const estMargin = Math.max(0, totalStockVal - costVal);
      const pmMap = {};
      sales.forEach(s => {
        const m = s.paymentMethod || 'Cash';
        pmMap[m] = (pmMap[m] || 0) + (Number(s.saleAmount || s.totalAmount) || 0);
      });
      answer = `### 📊 Inventory Margin & Payment Breakdown:\n\n` +
        `- **Retail Stock Value**: KSh ${totalStockVal.toLocaleString()} (Cost: KSh ${costVal.toLocaleString()} | Est. Margin: **KSh ${estMargin.toLocaleString()}**)\n` +
        Object.entries(pmMap).map(([m, amt]) => `- **${m}**: KSh ${amt.toLocaleString()}`).join('\n');
    } else if (qLower.includes('fashion') || qLower.includes('cloth') || qLower.includes('shoe') || qLower.includes('dress') || qLower.includes('shirt') || qLower.includes('trouser') || qLower.includes('wear') || qLower.includes('apparel') || qLower.includes('nguo') || qLower.includes('viatu')) {
      if (fashionProducts.length === 0) {
        answer = 'No clothing or fashion items are currently registered in your catalogue. Add them under **Clothing & Fashion**.';
      } else {
        answer = `### 👗 Clothing & Fashion Intelligence:\n\n` +
          `- **Total Fashion Designs**: ${fashionProducts.length} registered\n` +
          `- **Total Garments / Pairs in Stock**: ${fashionUnits.toLocaleString()} units\n` +
          `- **Fashion Inventory Valuation**: **KSh ${fashionValuation.toLocaleString()}**\n` +
          `- **Low Stock Alerts**: ${lowStockFashion.length} apparel item(s) below reorder threshold\n\n` +
          (lowStockFashion.length ? `⚠️ *Reorder Priority*: ${lowStockFashion.slice(0, 3).map(p => p.name + ' (' + p.remainingQuantity + ' left)').join(', ')}` : '✅ All fashion stock levels are healthy.');
      }
    } else if (qLower.includes('yesterday')) {
      answer = `Total verified sales recorded yesterday were **KSh ${yesterdayTotal.toLocaleString()}** (${yesterdaySales.length} receipt transactions).`;
    } else if (qLower.includes('debt') || qLower.includes('owe') || qLower.includes('credit') || qLower.includes('madeni') || qLower.includes('deni')) {
      const totalDebt = debts.reduce((acc, d) => acc + (Number(d.remainingBalance) || 0), 0);
      const overdue = debts.filter(d => d.status === 'OVERDUE');
      answer = `Total outstanding debt is **KSh ${totalDebt.toLocaleString()}** across ${debts.length} active credit record(s).\n\n` +
        `- Overdue: **${overdue.length} debt(s)**\n` +
        `- View full details on the **Debt Management** page.`;
    } else if (qLower.includes('low') || qLower.includes('run out')) {
      if (lowStock.length === 0 && soldOut.length === 0) {
        answer = 'All inventory items are currently well-stocked above minimum thresholds.';
      } else {
        answer = `You have **${lowStock.length} items running low** and **${soldOut.length} items sold out**:\n` +
          lowStock.map(p => `- **${p.name}**: ${p.remainingQuantity} remaining (Min: ${p.minStockThreshold})`).join('\n');
      }
    } else if (qLower.includes('sold most') || qLower.includes('best sell') || qLower.includes('popular')) {
      const countMap = {};
      sales.forEach(s => {
        countMap[s.productName] = (countMap[s.productName] || 0) + (Number(s.quantitySold) || 1);
      });
      const top = Object.entries(countMap).sort((a,b) => b[1] - a[1]).slice(0, 5);
      answer = top.length ? 'Top products sold:\n' + top.map((t, i) => `${i+1}. **${t[0]}**: ${t[1]} units`).join('\n') : 'No sales recorded yet.';
    }

    const actions = [];
    if (qLower.includes('customer money') || qLower.includes('left behind') || qLower.includes('unclaimed') || qLower.includes('held') || qLower.includes('collection')) {
      actions.push({ label: 'Open Customer Money Ledger', url: 'customer-money.html', icon: 'bi-safe2-fill', variant: 'warning' });
    }
    if (qLower.includes('low') || qLower.includes('run out') || qLower.includes('stock') || qLower.includes('reorder') || qLower.includes('restock') || qLower.includes('deplet') || qLower.includes('zimeisha') || qLower.includes('chache')) {
      actions.push({ label: 'Restock in General Stock', url: 'stock.html', icon: 'bi-box-seam', variant: 'primary' });
      actions.push({ label: 'Add New Product', url: 'add-item.html', icon: 'bi-plus-circle', variant: 'outline' });
    }
    if (qLower.includes('fashion') || qLower.includes('cloth') || qLower.includes('shoe') || qLower.includes('dress') || qLower.includes('shirt') || qLower.includes('apparel') || qLower.includes('nguo') || qLower.includes('viatu')) {
      actions.push({ label: 'Open Clothing & Fashion', url: 'fashion.html', icon: 'bi-tag-fill', variant: 'info' });
      actions.push({ label: 'Add Fashion Item', url: 'add-fashion.html', icon: 'bi-plus-circle-fill', variant: 'outline' });
    }
    if (qLower.includes('debt') || qLower.includes('owe') || qLower.includes('credit') || qLower.includes('madeni') || qLower.includes('deni')) {
      actions.push({ label: 'Manage Customer Debts', url: 'debts.html', icon: 'bi-wallet2', variant: 'danger' });
    }
    if (qLower.includes('sold') || qLower.includes('sale') || qLower.includes('best') || qLower.includes('popular') || qLower.includes('revenue') || qLower.includes('today') || qLower.includes('yesterday') || qLower.includes('mauzo')) {
      actions.push({ label: 'Record New Sale', url: 'record-sale.html', icon: 'bi-cart-check-fill', variant: 'success' });
      actions.push({ label: 'View Sales History', url: 'sales-history.html', icon: 'bi-receipt', variant: 'outline' });
      actions.push({ label: 'Generate Stock Report', url: 'reports.html', icon: 'bi-file-earmark-bar-graph', variant: 'outline' });
    }
    if (actions.length === 0) {
      actions.push({ label: 'Check General Stock', url: 'stock.html', icon: 'bi-box-seam', variant: 'primary' });
      actions.push({ label: 'Record Sale', url: 'record-sale.html', icon: 'bi-cart-check-fill', variant: 'success' });
      actions.push({ label: 'Financial Reports', url: 'reports.html', icon: 'bi-file-earmark-bar-graph', variant: 'outline' });
    }

    const followUpPrompts = [];
    if (qLower.includes('low') || qLower.includes('stock')) {
      followUpPrompts.push('Which products sold most this week?', 'What is my clothing & fashion stock status?', 'How much debt is still outstanding?');
    } else if (qLower.includes('debt') || qLower.includes('credit')) {
      followUpPrompts.push('What were my total sales yesterday?', 'Which items are running low?', 'Which products have not sold recently?');
    } else if (qLower.includes('fashion') || qLower.includes('cloth')) {
      followUpPrompts.push('Which items are running low?', 'What were my total sales yesterday?', 'Which products sold most this week?');
    } else {
      followUpPrompts.push('Which items are running low?', 'How much debt is still outstanding?', 'What is my clothing & fashion stock status?');
    }

    return {
      question,
      answer,
      dataGrounded: true,
      actions,
      followUpPrompts,
      quickMetrics: {
        todaySalesKSh: todayTotal,
        yesterdaySalesKSh: yesterdayTotal,
        totalOutstandingDebtKSh: debts.reduce((acc, d) => acc + (Number(d.remainingBalance) || 0), 0),
        lowStockCount: lowStock.length,
        totalStockValueKSh: totalStockVal
      },
      generatedAt: new Date().toLocaleTimeString()
    };
  }

  // =========================================================================
  // MULTILINGUAL (SWAHILI & ENGLISH) PRODUCT INTELLIGENCE
  // =========================================================================

  async normalizeProductName(name) {
    if (this._isOnline()) {
      try {
        const res = await this._fetch('/ai/normalize', {
          method: 'POST',
          body: JSON.stringify({ name: name.trim() })
        });
        if (res && res.ok) return await res.json();
      } catch (err) {
        console.warn('Backend normalize error, using fallback:', err);
      }
    }
    return {
      originalName: name,
      normalizedName: name,
      detectedLanguage: 'ENGLISH',
      languageLabel: 'English',
      swahiliName: '',
      swahiliConfidence: 0.0
    };
  }

  async suggestProductSearch(query) {
    if (this._isOnline()) {
      try {
        const res = await this._fetch(`/ai/suggest-search?q=${encodeURIComponent(query.trim())}`);
        if (res && res.ok) return await res.json();
      } catch (err) {
        console.warn('Backend search suggestions error:', err);
      }
    }
    return { query, keywords: [query] };
  }

  // =========================================================================
  // SUPER ADMIN & SUBSCRIPTION MANAGEMENT API (PARTS 4, 5, 6, 7)
  // =========================================================================

  async _fetch(endpoint, options = {}) {
    const url = endpoint.startsWith('http') ? endpoint : `${API_CONFIG.BASE_URL}${endpoint}`;
    const headers = {
      ...this._authHeaders(),
      ...(options.headers || {})
    };
    if (options.body && typeof options.body === 'string' && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    return await fetch(url, {
      ...options,
      headers
    });
  }

  async getSuperAdminOverview() {
    try {
      const res = await this._fetch('/super-admin/overview');
      if (res && res.ok) {
        const data = await res.json();
        this._setLocal('smart_duka_super_overview_v2', data);
        return data;
      }
    } catch (err) {
      console.warn('Super Admin overview error, using fallback:', err);
    }
    const cached = this._getLocal('smart_duka_super_overview_v2');
    if (cached) return cached;
    const shops = this._getLocal('smart_duka_shops_v2') || [];
    return {
      totalRevenueCollected: 0,
      activeSubscribersCount: 0,
      pendingRenewalsCount: 0,
      totalJuniorAdminsCount: 0,
      totalShopsCount: shops.length,
      activeShopsCount: shops.length,
      totalProductsPlatform: (this._getLocal(API_CONFIG.STORAGE_KEYS.PRODUCTS) || []).length,
      totalSalesPlatform: (this._getLocal(API_CONFIG.STORAGE_KEYS.SALES) || []).length
    };
  }

  async getJuniorAdmins() {
    try {
      const res = await this._fetch('/super-admin/junior-admins');
      if (res && res.ok) {
        const data = await res.json();
        this._setLocal('smart_duka_junior_admins_v2', data);
        return data;
      }
    } catch (err) {
      console.warn('Super Admin junior admins error, using fallback:', err);
    }
    return this._getLocal('smart_duka_junior_admins_v2') || [];
  }

  async createJuniorAdmin(data) {
    const res = await this._fetch('/super-admin/junior-admins', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to create Junior Admin.');
    }
    return await res.json();
  }

  async updateJuniorAdminFee(adminId, monthlyFee) {
    const res = await this._fetch(`/super-admin/junior-admins/${adminId}/fee?monthlyFee=${encodeURIComponent(monthlyFee)}`, {
      method: 'PUT'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to update subscription fee.');
    }
    return await res.json();
  }

  async toggleJuniorAdminStatus(adminId) {
    const res = await this._fetch(`/super-admin/junior-admins/${adminId}/toggle-status`, {
      method: 'PUT'
    });
    if (!res.ok) throw new Error('Failed to toggle Junior Admin status.');
    return await res.json();
  }

  async deleteJuniorAdmin(adminId) {
    const res = await this._fetch(`/super-admin/junior-admins/${adminId}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to delete Junior Admin.');
    }
    return await res.json();
  }

  async confirmSubscriptionPayment(subscriptionId, data) {
    const res = await this._fetch(`/super-admin/subscriptions/${subscriptionId}/confirm-payment`, {
      method: 'POST',
      body: JSON.stringify(data)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to confirm payment.');
    }
    return await res.json();
  }

  async extendSubscription(subscriptionId, days = 30) {
    const res = await this._fetch(`/super-admin/subscriptions/${subscriptionId}/extend?days=${days}`, {
      method: 'POST'
    });
    if (!res.ok) throw new Error('Failed to extend subscription.');
    return await res.json();
  }

  async getSubscriptionPayments() {
    try {
      const res = await this._fetch('/super-admin/payments');
      if (res && res.ok) {
        const data = await res.json();
        this._setLocal('smart_duka_sub_payments_v2', data);
        return data;
      }
    } catch (err) {
      console.warn('Super Admin subscription payments error, using fallback:', err);
    }
    return this._getLocal('smart_duka_sub_payments_v2') || [];
  }

  async getMySubscription() {
    const res = await this._fetch('/junior-admin/subscription');
    if (!res.ok) throw new Error('Failed to fetch subscription profile.');
    return await res.json();
  }

  // =========================================================================
  // WEBAUTHN / PASSKEY HARDWARE DEVICES API (PART 3)
  // =========================================================================

  async getRegisteredPasskeys() {
    const res = await this._fetch('/auth/passkey/devices');
    if (!res.ok) throw new Error('Failed to load registered passkeys.');
    return await res.json();
  }

  async deleteRegisteredPasskey(credentialDbId) {
    const res = await this._fetch(`/auth/passkey/devices/${credentialDbId}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error('Failed to delete passkey.');
    return await res.json();
  }

  // =========================================================================
  // MULTI-TENANT & SAAS SUBSCRIPTION APIS
  // =========================================================================

  async registerShop(shopData) {
    this.assertAdmin('register or add stores');
    const res = await this._fetch('/auth/register-shop', {
      method: 'POST',
      headers: this._authHeaders(),
      body: JSON.stringify(shopData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to register shop. Only administrators can add stores.');
    }
    const data = await res.json();
    if (data.token) {
      this.setAuthToken(data.token);
      this._setLocal(API_CONFIG.STORAGE_KEYS.CURRENT_USER, data.user);
    }
    return data;
  }

  async getPublicPlans() {
    const res = await this._fetch('/auth/plans');
    if (!res.ok) throw new Error('Failed to load subscription plans.');
    return await res.json();
  }

  async getSeatUsage() {
    const res = await this._fetch('/users/seat-usage');
    if (!res.ok) throw new Error('Failed to load seat usage.');
    return await res.json();
  }

  async getPermissionsList() {
    const res = await this._fetch('/users/permissions-list');
    if (!res.ok) throw new Error('Failed to load permissions list.');
    return await res.json();
  }

  async updateUserPermissions(userId, permissions) {
    const res = await this._fetch(`/users/${userId}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ permissions })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to update user permissions.');
    }
    return await res.json();
  }

  async toggleUserSuspend(userId) {
    const res = await this._fetch(`/users/${userId}/toggle-suspend`, {
      method: 'PUT'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to toggle user suspension.');
    }
    return await res.json();
  }

  async getSuperAdminShops() {
    try {
      const res = await this._fetch('/super-admin/shops');
      if (res && res.ok) {
        const data = await res.json();
        this._setLocal('smart_duka_shops_v2', data);
        return data;
      }
    } catch (err) {
      console.warn('Super Admin shops error, using fallback:', err);
    }
    return this._getLocal('smart_duka_shops_v2') || [];
  }

  async updateShopStatus(shopId, status) {
    const res = await this._fetch(`/super-admin/shops/${shopId}/status?status=${encodeURIComponent(status)}`, {
      method: 'PUT',
      body: JSON.stringify({ status })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to update shop status.');
    }
    return await res.json();
  }

  async deleteShop(shopId) {
    const res = await this._fetch(`/super-admin/shops/${shopId}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to delete shop.');
    }
    return await res.json();
  }

  async clearAllShops() {
    this.assertAdmin('delete all stores');
    const res = await this._fetch('/super-admin/shops', {
      method: 'DELETE'
    });
    this._setLocal('smart_duka_shops_v2', []);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to remove stores.');
    }
    return await res.json();
  }

  async createShop(shopData) {
    const res = await this._fetch('/super-admin/shops', {
      method: 'POST',
      body: JSON.stringify(shopData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to create shop.');
    }
    return await res.json();
  }

  async getSuperAdminPlans() {
    try {
      const res = await this._fetch('/super-admin/plans');
      if (res && res.ok) {
        const data = await res.json();
        this._setLocal('smart_duka_plans_v2', data);
        return data;
      }
    } catch (err) {
      console.warn('Super Admin plans error, using fallback:', err);
    }
    return this._getLocal('smart_duka_plans_v2') || [];
  }

  async createSuperAdminPlan(planData) {
    const res = await this._fetch('/super-admin/plans', {
      method: 'POST',
      body: JSON.stringify(planData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to save subscription plan.');
    }
    return await res.json();
  }

  async updateSuperAdminPlan(planId, planData) {
    const res = await this._fetch(`/super-admin/plans/${planId}`, {
      method: 'PUT',
      body: JSON.stringify(planData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to update plan.');
    }
    return await res.json();
  }

  async getSuperAdminAuditLogs() {
    try {
      const res = await this._fetch('/super-admin/audit-logs');
      if (res && res.ok) {
        const data = await res.json();
        this._setLocal('smart_duka_audit_logs_v2', data);
        return data;
      }
    } catch (err) {
      console.warn('Super Admin audit logs error, using fallback:', err);
    }
    return this._getLocal('smart_duka_audit_logs_v2') || [];
  }

  async getSuperAdminLoginActivity() {
    try {
      const res = await this._fetch('/super-admin/login-activity');
      if (res && res.ok) {
        return await res.json();
      }
    } catch (err) {
      console.warn('Super Admin login activity error:', err);
    }
    return [];
  }

  async getSuperAdminSecurityAlerts() {
    try {
      const res = await this._fetch('/super-admin/security/alerts');
      if (res && res.ok) {
        return await res.json();
      }
    } catch (err) {
      console.warn('Super Admin security alerts error:', err);
    }
    return [];
  }

  async resolveSecurityAlert(alertId) {
    const res = await this._fetch(`/super-admin/security/alerts/${alertId}/resolve`, {
      method: 'PUT'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to resolve alert.');
    }
    return await res.json();
  }

  async triggerEmergencyLockdown(username, reason) {
    const res = await this._fetch('/super-admin/security/emergency-lockdown', {
      method: 'POST',
      body: JSON.stringify({ username, reason })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to trigger emergency lockdown.');
    }
    return await res.json();
  }

  async unsuspendUser(userId) {
    const res = await this._fetch(`/super-admin/users/${userId}/unsuspend`, {
      method: 'PUT'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to unsuspend user.');
    }
    return await res.json();
  }

  async setupMfa() {
    const res = await this._fetch('/auth/mfa/setup', {
      method: 'POST'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to initialize MFA setup.');
    }
    return await res.json();
  }

  async verifyMfaSetup(code) {
    const res = await this._fetch('/auth/mfa/verify-setup', {
      method: 'POST',
      body: JSON.stringify({ code })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to verify MFA setup.');
    }
    return await res.json();
  }

  async disableMfa(code) {
    const res = await this._fetch('/auth/mfa/disable', {
      method: 'POST',
      body: JSON.stringify({ code })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to disable MFA.');
    }
    return await res.json();
  }

  async getSuperAdminSystemHealth() {
    try {
      const res = await this._fetch('/super-admin/system-health');
      if (res && res.ok) {
        const data = await res.json();
        this._setLocal('smart_duka_sys_health_v2', data);
        return data;
      }
    } catch (err) {
      console.warn('Super Admin system health error, using fallback:', err);
    }
    const cached = this._getLocal('smart_duka_sys_health_v2');
    if (cached) return cached;
    const shops = this._getLocal('smart_duka_shops_v2') || [];
    return {
      status: 'HEALTHY',
      platform: 'Mama Velma Smart Shop',
      totalShops: shops.length,
      totalUsers: (this._getLocal('smart_duka_junior_admins_v2') || []).length,
      activeSubscriptions: 0,
      totalMemoryMb: 512,
      usedMemoryMb: 180,
      freeMemoryMb: 332,
      timestamp: new Date().toISOString()
    };
  }

  // =========================================================================
  // CUSTOMER MONEY LEFT BEHIND & COLLECTION MANAGEMENT MODULE
  // =========================================================================

  async getCustomerMoneyDashboard() {
    if (this.isBackendOnline) {
      try {
        const res = await this._fetch('/customer-money/dashboard');
        if (res && res.ok) {
          const data = await res.json();
          this._setLocal('smart_duka_cm_dash_v1', data);
          return data;
        }
      } catch (err) {
        console.warn('API getCustomerMoneyDashboard error, using local fallback:', err);
      }
    }
    const localRecords = this._getLocal('smart_duka_customer_money_v1') || [];
    const heldRecords = localRecords.filter(r => r.status === 'UNCLAIMED' || r.status === 'PARTIALLY_COLLECTED');
    const totalHeld = heldRecords.reduce((sum, r) => sum + (Number(r.remainingBalance) || 0), 0);
    const unclaimedCount = localRecords.filter(r => r.status === 'UNCLAIMED').length;
    const partiallyCollectedCount = localRecords.filter(r => r.status === 'PARTIALLY_COLLECTED').length;
    const collectedCount = localRecords.filter(r => r.status === 'COLLECTED').length;

    const collections = this._getLocal('smart_duka_cm_collections_v1') || [];
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayCollections = collections.filter(c => (c.collectionDate || '').startsWith(todayStr));
    const todayCollected = todayCollections.reduce((sum, c) => sum + (Number(c.amountCollected) || 0), 0);

    return {
      totalMoneyHeld: totalHeld,
      unclaimedCount,
      partiallyCollectedCount,
      collectedCount,
      totalCollectedToday: todayCollected,
      totalAwaitingCollection: totalHeld
    };
  }

  async getCustomerMoneyRecords(search = '', status = '') {
    if (this.isBackendOnline) {
      try {
        let url = '/customer-money';
        const params = new URLSearchParams();
        if (search) params.append('search', search);
        if (status) params.append('status', status);
        if (params.toString()) url += `?${params.toString()}`;

        const res = await this._fetch(url);
        if (res && res.ok) {
          const list = await res.json();
          this._setLocal('smart_duka_customer_money_v1', list);
          return list;
        }
      } catch (err) {
        console.warn('API getCustomerMoneyRecords error, using local fallback:', err);
      }
    }
    let local = this._getLocal('smart_duka_customer_money_v1') || [];
    if (search) {
      const q = search.toLowerCase();
      local = local.filter(r =>
        (r.customerName || '').toLowerCase().includes(q) ||
        (r.referenceNumber || '').toLowerCase().includes(q) ||
        (r.customerPhone || '').includes(q)
      );
    }
    if (status && status !== 'ALL') {
      local = local.filter(r => r.status === status);
    }
    return local;
  }

  async getCustomerMoneyRecord(id) {
    if (this.isBackendOnline) {
      try {
        const res = await this._fetch(`/customer-money/${id}`);
        if (res && res.ok) return await res.json();
      } catch (err) {
        console.warn('API getCustomerMoneyRecord error, using local fallback:', err);
      }
    }
    const list = this._getLocal('smart_duka_customer_money_v1') || [];
    return list.find(r => String(r.id) === String(id)) || null;
  }

  async recordCustomerMoney(data) {
    if (this.isBackendOnline) {
      const res = await this._fetch('/customer-money', {
        method: 'POST',
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const record = await res.json();
        const local = this._getLocal('smart_duka_customer_money_v1') || [];
        local.unshift(record);
        this._setLocal('smart_duka_customer_money_v1', local);
        return record;
      }
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to record customer money.');
    }

    // Local fallback
    const local = this._getLocal('smart_duka_customer_money_v1') || [];
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randPart = Math.floor(1000 + Math.random() * 9000);
    const amount = Number(data.amount) || 0;
    const currentUser = this.getCurrentUser() || {};

    const newRecord = {
      id: Date.now(),
      referenceNumber: `CML-${datePart}-${randPart}`,
      customerName: data.customerName.trim(),
      customerPhone: data.customerPhone ? data.customerPhone.trim() : null,
      amount: amount,
      amountCollected: 0,
      remainingBalance: amount,
      status: 'UNCLAIMED',
      reason: data.reason.trim(),
      saleReference: data.saleReference ? data.saleReference.trim() : null,
      recordedAt: new Date().toISOString(),
      staffName: currentUser.fullName || currentUser.name || 'Current User',
      cancellationReason: null,
      cancelledBy: null,
      cancelledAt: null,
      updatedAt: new Date().toISOString()
    };
    local.unshift(newRecord);
    this._setLocal('smart_duka_customer_money_v1', local);
    return newRecord;
  }

  async editCustomerMoney(id, data) {
    if (this.isBackendOnline) {
      const res = await this._fetch(`/customer-money/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const updated = await res.json();
        const local = this._getLocal('smart_duka_customer_money_v1') || [];
        const idx = local.findIndex(r => String(r.id) === String(id));
        if (idx !== -1) {
          local[idx] = updated;
          this._setLocal('smart_duka_customer_money_v1', local);
        }
        return updated;
      }
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to update customer money record.');
    }

    const local = this._getLocal('smart_duka_customer_money_v1') || [];
    const idx = local.findIndex(r => String(r.id) === String(id));
    if (idx === -1) throw new Error('Customer money record not found.');
    const rec = local[idx];
    if (rec.status === 'CANCELLED') throw new Error('Cannot edit a cancelled record.');

    if (data.customerName) rec.customerName = data.customerName.trim();
    rec.customerPhone = data.customerPhone ? data.customerPhone.trim() : null;
    if (data.reason) rec.reason = data.reason.trim();
    rec.saleReference = data.saleReference ? data.saleReference.trim() : null;
    if (data.amount !== undefined && data.amount !== null && Number(data.amount) !== Number(rec.amount)) {
      if (rec.status !== 'UNCLAIMED' || Number(rec.amountCollected) > 0) {
        throw new Error('Cannot change original amount after collection has started.');
      }
      const amt = Number(data.amount);
      if (amt <= 0) throw new Error('Amount must be greater than zero.');
      rec.amount = amt;
      rec.remainingBalance = amt;
    }
    rec.updatedAt = new Date().toISOString();
    local[idx] = rec;
    this._setLocal('smart_duka_customer_money_v1', local);
    return rec;
  }

  async collectCustomerMoney(id, data) {
    if (this.isBackendOnline) {
      const res = await this._fetch(`/customer-money/${id}/collect`, {
        method: 'POST',
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const collection = await res.json();
        const local = this._getLocal('smart_duka_customer_money_v1') || [];
        const idx = local.findIndex(r => String(r.id) === String(id));
        if (idx !== -1) {
          local[idx].remainingBalance = collection.remainingBalance;
          local[idx].amountCollected = (Number(local[idx].amountCollected) || 0) + Number(collection.amountCollected);
          local[idx].status = collection.remainingBalance <= 0 ? 'COLLECTED' : 'PARTIALLY_COLLECTED';
          local[idx].updatedAt = new Date().toISOString();
          this._setLocal('smart_duka_customer_money_v1', local);
        }
        const collections = this._getLocal('smart_duka_cm_collections_v1') || [];
        collections.unshift(collection);
        this._setLocal('smart_duka_cm_collections_v1', collections);
        return collection;
      }
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to process money collection.');
    }

    // Local fallback
    const local = this._getLocal('smart_duka_customer_money_v1') || [];
    const idx = local.findIndex(r => String(r.id) === String(id));
    if (idx === -1) throw new Error('Customer money record not found.');

    const record = local[idx];
    const collectAmt = Number(data.amount) || 0;
    if (collectAmt <= 0) throw new Error('Collection amount must be greater than zero.');
    if (collectAmt > record.remainingBalance) throw new Error(`Collection amount exceeds remaining balance of KSh ${record.remainingBalance}.`);

    const prevBal = record.remainingBalance;
    const newRemaining = prevBal - collectAmt;
    const newCollected = (Number(record.amountCollected) || 0) + collectAmt;

    record.remainingBalance = newRemaining;
    record.amountCollected = newCollected;
    record.status = newRemaining <= 0 ? 'COLLECTED' : 'PARTIALLY_COLLECTED';
    record.updatedAt = new Date().toISOString();
    local[idx] = record;
    this._setLocal('smart_duka_customer_money_v1', local);

    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randPart = Math.floor(1000 + Math.random() * 9000);
    const currentUser = this.getCurrentUser() || {};

    const collection = {
      id: Date.now(),
      receiptNumber: `CMC-${datePart}-${randPart}`,
      moneyId: record.id,
      moneyReference: record.referenceNumber,
      customerName: record.customerName,
      amountCollected: collectAmt,
      previousBalance: prevBal,
      remainingBalance: newRemaining,
      collectionDate: new Date().toISOString(),
      paymentMethod: data.paymentMethod || 'CASH',
      recipientName: data.recipientName || record.customerName,
      recipientPhone: data.recipientPhone || record.customerPhone,
      releasedByName: currentUser.fullName || currentUser.name || 'Staff Member',
      notes: data.notes || ''
    };

    const collections = this._getLocal('smart_duka_cm_collections_v1') || [];
    collections.unshift(collection);
    this._setLocal('smart_duka_cm_collections_v1', collections);
    return collection;
  }

  async cancelCustomerMoney(id, reason) {
    if (this.isBackendOnline) {
      const res = await this._fetch(`/customer-money/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason })
      });
      if (res.ok) {
        const cancelled = await res.json();
        const local = this._getLocal('smart_duka_customer_money_v1') || [];
        const idx = local.findIndex(r => String(r.id) === String(id));
        if (idx !== -1) {
          local[idx] = cancelled;
          this._setLocal('smart_duka_customer_money_v1', local);
        }
        return cancelled;
      }
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to cancel record.');
    }

    const local = this._getLocal('smart_duka_customer_money_v1') || [];
    const idx = local.findIndex(r => String(r.id) === String(id));
    if (idx === -1) throw new Error('Record not found.');
    if (local[idx].amountCollected > 0) throw new Error('Cannot cancel record where money was already collected.');

    const currentUser = this.getCurrentUser() || {};
    local[idx].status = 'CANCELLED';
    local[idx].cancellationReason = reason;
    local[idx].cancelledBy = currentUser.fullName || currentUser.name || 'Admin';
    local[idx].cancelledAt = new Date().toISOString();
    local[idx].remainingBalance = 0;
    local[idx].updatedAt = new Date().toISOString();
    this._setLocal('smart_duka_customer_money_v1', local);
    return local[idx];
  }

  async getAllCustomerMoneyCollections(params = {}) {
    if (this.isBackendOnline) {
      try {
        const clean = {};
        Object.entries(params).forEach(([k, v]) => {
          if (v !== undefined && v !== null && String(v).trim() !== '' && v !== 'ALL') clean[k] = v;
        });
        const qs = new URLSearchParams(clean).toString();
        const res = await this._fetch(`/customer-money/collections${qs ? '?' + qs : ''}`);
        if (res && res.ok) {
          const list = await res.json();
          this._setLocal('smart_duka_cm_collections_v1', list);
          return list;
        }
      } catch (err) {
        console.warn('API getAllCustomerMoneyCollections error:', err);
      }
    }
    let collections = this._getLocal('smart_duka_cm_collections_v1') || [];
    if (params.customer) {
      const q = params.customer.toLowerCase();
      collections = collections.filter(c =>
        (c.customerName || '').toLowerCase().includes(q) ||
        (c.recipientName || '').toLowerCase().includes(q) ||
        (c.moneyReference || '').toLowerCase().includes(q) ||
        (c.receiptNumber || '').toLowerCase().includes(q)
      );
    }
    if (params.staff && params.staff !== 'ALL') {
      const s = params.staff.toLowerCase();
      collections = collections.filter(c => (c.releasedByName || '').toLowerCase().includes(s));
    }
    return collections;
  }

  async getCustomerMoneyCollections(id) {
    if (this.isBackendOnline) {
      try {
        const res = await this._fetch(`/customer-money/${id}/collections`);
        if (res && res.ok) return await res.json();
      } catch (err) {
        console.warn('API getCustomerMoneyCollections error:', err);
      }
    }
    const collections = this._getLocal('smart_duka_cm_collections_v1') || [];
    return collections.filter(c => String(c.moneyId) === String(id));
  }

  async getCustomerMoneyAuditLogs(id) {
    if (this.isBackendOnline) {
      try {
        const res = await this._fetch(`/customer-money/${id}/audit-logs`);
        if (res && res.ok) return await res.json();
      } catch (err) {
        console.warn('API getCustomerMoneyAuditLogs error:', err);
      }
    }
    return [];
  }

  async getCustomerMoneyReports(params = {}) {
    if (this.isBackendOnline) {
      try {
        const clean = {};
        Object.entries(params).forEach(([k, v]) => {
          if (v !== undefined && v !== null && String(v).trim() !== '' && v !== 'ALL') clean[k] = v;
        });
        const qs = new URLSearchParams(clean).toString();
        const res = await this._fetch(`/customer-money/reports${qs ? '?' + qs : ''}`);
        if (res && res.ok) return await res.json();
      } catch (err) {
        console.warn('API getCustomerMoneyReports error:', err);
      }
    }
    let records = await this.getCustomerMoneyRecords('', params.status || '');
    if (params.startDate) {
      records = records.filter(r => (r.recordedAt || '').slice(0, 10) >= params.startDate);
    }
    if (params.endDate) {
      records = records.filter(r => (r.recordedAt || '').slice(0, 10) <= params.endDate);
    }
    if (params.customer) {
      const q = params.customer.toLowerCase();
      records = records.filter(r =>
        (r.customerName || '').toLowerCase().includes(q) ||
        (r.customerPhone || '').toLowerCase().includes(q) ||
        (r.referenceNumber || '').toLowerCase().includes(q)
      );
    }
    if (params.staff && params.staff !== 'ALL') {
      const s = params.staff.toLowerCase();
      records = records.filter(r => (r.staffName || '').toLowerCase().includes(s));
    }
    const active = records.filter(r => r.status !== 'CANCELLED');
    return {
      records,
      recordCount: records.length,
      totalOriginal: active.reduce((acc, r) => acc + (Number(r.amount) || 0), 0),
      totalCollected: active.reduce((acc, r) => acc + (Number(r.amountCollected) || 0), 0),
      totalRemaining: active.reduce((acc, r) => acc + (Number(r.remainingBalance) || 0), 0)
    };
  }

  // =========================================================================
  // INTERNAL STORAGE HELPERS
  // =========================================================================

  _getLocal(key) {
    try {
      const data = localStorage.getItem(key);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  }

  _setLocal(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (err) {
      console.error('Storage save error:', err);
    }
  }
}

// Global API instance
window.API = new ApiService();
