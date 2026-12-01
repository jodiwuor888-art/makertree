/**
 * ADVANCED DASHBOARD CONTROLLER (dashboard.js)
 * Updates 6 summary cards, real-time Chart.js graphs (7-day / 30-day),
 * best-selling products ranking, expiry notifications, and recent sales.
 */

let salesChartInstance = null;
let stockChartInstance = null;
let currentSalesChartDays = 7;
let cachedSales = [];

document.addEventListener('DOMContentLoaded', async () => {
  await loadDashboardData();
  window.addEventListener('shop:role-changed', () => {
    loadDashboardData();
  });
});

async function loadDashboardData() {
  if (!window.API) return;

  try {
    const metrics = await window.API.getDashboardMetrics();
    const products = await window.API.getProducts();
    const sales = await window.API.getSales({ includeReversed: false });
    const settings = await window.API.getSettings();
    cachedSales = sales;

    // 1. Update Shop Title & Profile
    const shopTitle = document.getElementById('topbar-shop-name');
    if (shopTitle) {
      const currentUser = window.API.getCurrentUser();
      const shopDisplayName = (currentUser && currentUser.shopName) ? currentUser.shopName : (settings.shopName || 'Smart Duka');
      const tenantTag = (currentUser && currentUser.tenantCode) ? ` [${currentUser.tenantCode}]` : '';
      shopTitle.textContent = `${shopDisplayName}${tenantTag} • ${settings.location || 'Stock & Valuation'}`;
    }

    // 2. Update Summary Cards
    document.getElementById('metric-total-products').textContent = formatNumber(metrics.totalProducts);
    document.getElementById('metric-remaining-stock').textContent = formatNumber(metrics.totalRemainingStock);
    document.getElementById('metric-stock-value').textContent = formatCurrency(metrics.totalStockValue, true);
    document.getElementById('metric-today-sales').textContent = formatCurrency(metrics.todaySalesAmount, true);
    document.getElementById('metric-today-qty').textContent = `${formatNumber(metrics.todayQuantitySold)} units sold today`;
    document.getElementById('metric-low-stock').textContent = formatNumber(metrics.lowStockItems.length);
    document.getElementById('metric-sold-out').textContent = formatNumber(metrics.soldOutItems.length);

    // Update Outstanding Debt card if element exists
    const debtEl = document.getElementById('metric-outstanding-debt');
    if (debtEl) {
      try {
        const debtMetrics = await window.API.getDebtDashboard();
        if (debtMetrics && debtMetrics.totalOutstandingDebt !== undefined) {
          debtEl.textContent = formatCurrency(debtMetrics.totalOutstandingDebt, true);
        }
      } catch (err) {
        console.warn('Could not load debt metrics for dashboard:', err);
      }
    }

    // 3. Expiry Alert Banner
    const expBanner = document.getElementById('expiry-dashboard-alert');
    if (expBanner) {
      const totalExpAlerts = (metrics.expiredCount || 0) + (metrics.approachingExpiryCount || 0);
      if (totalExpAlerts > 0) {
        expBanner.classList.remove('d-none');
        document.getElementById('expiry-alert-title').textContent = `${totalExpAlerts} Products Need Expiry Attention!`;
        document.getElementById('expiry-alert-subtitle').textContent = `${metrics.expiredCount} expired items, and ${metrics.approachingExpiryCount} items expiring within 30 days.`;
      } else {
        expBanner.classList.add('d-none');
      }
    }

    // 4. Render Chart.js
    renderSalesOverviewChart(sales, currentSalesChartDays);
    renderStockDistributionChart(products);

    // 5. Render Recent Sales Table
    renderRecentSalesTable(sales);

    // 6. Render Best Selling Products
    renderBestSellingList(metrics.bestSelling);

  } catch (err) {
    console.error('Failed to load dashboard data:', err);
  }
}

function toggleSalesChartRange(days) {
  currentSalesChartDays = days;
  document.getElementById('btn-chart-7d')?.classList.toggle('active', days === 7);
  document.getElementById('btn-chart-30d')?.classList.toggle('active', days === 30);
  renderSalesOverviewChart(cachedSales, days);
}

/**
 * Chart.js: Dynamic Sales Overview Chart (7 or 30 Days)
 */
function renderSalesOverviewChart(sales, rangeDays = 7) {
  const ctx = document.getElementById('salesOverviewChart');
  if (!ctx) return;

  const days = [];
  const salesMap = {};
  for (let i = rangeDays - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dateStr = typeof window.getKenyaDateISO === 'function' ? window.getKenyaDateISO(d) : d.toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
    const label = rangeDays === 7 
      ? d.toLocaleDateString('en-KE', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric' })
      : d.toLocaleDateString('en-KE', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short' });
    days.push({ dateStr, label });
    salesMap[dateStr] = 0;
  }

  // Aggregate sales amount by date (only non-reversed sales)
  sales.forEach((s) => {
    if (!s.reversed && salesMap[s.date] !== undefined) {
      salesMap[s.date] += Number(s.saleAmount) || 0;
    }
  });

  const chartLabels = days.map((d) => d.label);
  const chartData = days.map((d) => salesMap[d.dateStr]);

  if (salesChartInstance) {
    salesChartInstance.destroy();
  }

  salesChartInstance = new Chart(ctx, {
    type: rangeDays === 7 ? 'bar' : 'line',
    data: {
      labels: chartLabels,
      datasets: [{
        label: 'Sales Revenue (KSh)',
        data: chartData,
        backgroundColor: rangeDays === 7 ? '#10B981' : 'rgba(16, 185, 129, 0.1)',
        borderColor: '#10B981',
        borderWidth: 2,
        tension: 0.3,
        fill: rangeDays !== 7,
        borderRadius: rangeDays === 7 ? 8 : 0,
        hoverBackgroundColor: '#059669'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (item) => `Revenue: ${formatCurrency(item.raw, true)}`
          }
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: (val) => 'KSh ' + val.toLocaleString()
          },
          grid: { color: '#F1F5F9' }
        },
        x: {
          grid: { display: false }
        }
      }
    }
  });
}

/**
 * Chart.js: Stock Distribution Doughnut Chart
 */
function renderStockDistributionChart(products) {
  const ctx = document.getElementById('stockDistributionChart');
  if (!ctx) return;

  const categoryMap = {};
  products.forEach((p) => {
    const cat = p.category || 'General';
    categoryMap[cat] = (categoryMap[cat] || 0) + (Number(p.remainingQuantity) || 0);
  });

  let labels = Object.keys(categoryMap);
  let data = Object.values(categoryMap);

  if (labels.length === 0) {
    labels = ['No Stock Registered'];
    data = [1];
  }

  if (stockChartInstance) {
    stockChartInstance.destroy();
  }

  stockChartInstance = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: labels,
      datasets: [{
        data: data,
        backgroundColor: [
          '#10B981',
          '#14213D',
          '#F59E0B',
          '#3B82F6',
          '#8B5CF6',
          '#EC4899',
          '#64748B'
        ],
        borderWidth: 2,
        borderColor: '#FFFFFF'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: { boxWidth: 12, font: { size: 11 } }
        }
      },
      cutout: '68%'
    }
  });
}

/**
 * Render Recent Sales Table Rows
 */
function renderRecentSalesTable(sales) {
  const tbody = document.getElementById('recent-sales-tbody');
  if (!tbody) return;

  const recent = sales.slice(0, 5);
  if (recent.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" class="text-center py-4 text-muted">
          <i class="bi bi-inbox fs-3 d-block mb-1 text-secondary"></i>
          No sales recorded yet. Use <strong>Record Sale</strong> to start.
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = recent.map((s) => `
    <tr>
      <td class="ps-4">
        <div class="fw-bold text-navy">${s.productName}</div>
        <small class="text-muted">${s.receiptNo || '#' + s.id.slice(-6).toUpperCase()} • ${s.paymentMethod || 'Cash'}</small>
      </td>
      <td class="text-center">
        <span class="badge bg-light text-dark border px-2 py-1">${s.quantitySold} units</span>
      </td>
      <td class="text-end fw-semibold text-secondary">
        ${formatCurrency(s.unitPrice, true)}
      </td>
      <td class="text-end fw-bold text-success">
        ${formatCurrency(s.saleAmount, true)}
      </td>
      <td class="text-center pe-4 text-muted small">
        ${s.time || formatDate(s.date)}
      </td>
    </tr>
  `).join('');
}

/**
 * Render Best Selling Ranking
 */
function renderBestSellingList(bestSelling) {
  const container = document.getElementById('best-selling-container');
  if (!container) return;

  if (!bestSelling || bestSelling.length === 0) {
    container.innerHTML = `
      <div class="text-center py-4 text-muted small">
        <i class="bi bi-inbox fs-4 d-block mb-1 text-secondary"></i>
        No sales transactions recorded yet.
      </div>`;
    return;
  }

  container.innerHTML = bestSelling.map((item, idx) => `
    <div class="d-flex align-items-center justify-content-between p-2.5 rounded-3 mb-1.5 bg-light border border-light-subtle">
      <div class="d-flex align-items-center gap-2.5">
        <span class="badge bg-navy text-white rounded-circle p-2" style="width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; font-size: 11px;">
          ${idx + 1}
        </span>
        <div>
          <div class="fw-bold text-navy small">${item.name}</div>
          <div class="text-muted" style="font-size: 11px;">Revenue: ${formatCurrency(item.revenue, true)}</div>
        </div>
      </div>
      <div class="text-end">
        <span class="badge bg-success-subtle text-success border border-success-subtle px-2 py-1 fw-bold">
          ${item.unitsSold} units
        </span>
      </div>
    </div>
  `).join('');
}
