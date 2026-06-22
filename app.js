/* ============================================
   CyberDesk — Cyber Cafe Management System
   Application Logic (Vanilla JS)
   ============================================ */

(() => {
  'use strict';

  // ---- Constants ----
  const LS_KEYS = {
    devices: 'cyberdesk_devices',
    revenue: 'cyberdesk_revenue',
    theme: 'cyberdesk_theme',
    initialized: 'cyberdesk_initialized',
    revenueDate: 'cyberdesk_revenue_date',
  };

  // ---- State ----
  let devices = [];
  let timers = {};       // deviceId -> intervalId
  let todayRevenue = 0;

  // ---- DOM References ----
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const setupOverlay = $('#setupOverlay');
  const setupBtn = $('#setupBtn');
  const deviceCountInput = $('#deviceCount');
  const appContainer = $('#app');
  const devicesGrid = $('#devicesGrid');
  const searchInput = $('#searchInput');
  const themeToggle = $('#themeToggle');
  const themeIconMoon = $('#themeIconMoon');
  const themeIconSun = $('#themeIconSun');
  const exportBtn = $('#exportBtn');
  const addDeviceBtn = $('#addDeviceBtn');

  const sessionModal = $('#sessionModal');
  const modalBody = $('#modalBody');
  const modalCloseBtn = $('#modalCloseBtn');

  const renameModal = $('#renameModal');
  const renameInput = $('#renameInput');
  const renameCancelBtn = $('#renameCancelBtn');
  const renameConfirmBtn = $('#renameConfirmBtn');

  const statRevenue = $('#statRevenue');
  const statActive = $('#statActive');
  const statTotal = $('#statTotal');
  const statAvailable = $('#statAvailable');

  // ---- Utilities ----

  /**
   * Format seconds into HH:MM:SS
   */
  function formatTime(totalSeconds) {
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    return [h, m, s].map(v => String(v).padStart(2, '0')).join(':');
  }

  /**
   * Format number as currency
   */
  function formatCurrency(amount) {
    return '$' + amount.toFixed(2);
  }

  /**
   * Get today's date key for revenue tracking
   */
  function getTodayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /**
   * Generate unique ID
   */
  function generateId() {
    return 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  // ---- LocalStorage ----

  function saveDevices() {
    localStorage.setItem(LS_KEYS.devices, JSON.stringify(devices));
  }

  function loadDevices() {
    try {
      const data = localStorage.getItem(LS_KEYS.devices);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  }

  function saveRevenue() {
    localStorage.setItem(LS_KEYS.revenue, JSON.stringify(todayRevenue));
    localStorage.setItem(LS_KEYS.revenueDate, getTodayKey());
  }

  function loadRevenue() {
    const storedDate = localStorage.getItem(LS_KEYS.revenueDate);
    if (storedDate === getTodayKey()) {
      try {
        const val = JSON.parse(localStorage.getItem(LS_KEYS.revenue));
        return typeof val === 'number' ? val : 0;
      } catch {
        return 0;
      }
    }
    // New day — reset revenue
    return 0;
  }

  function saveTheme(theme) {
    localStorage.setItem(LS_KEYS.theme, theme);
  }

  function loadTheme() {
    return localStorage.getItem(LS_KEYS.theme) || 'dark';
  }

  // ---- Theme ----

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    if (theme === 'dark') {
      themeIconMoon.classList.remove('hidden');
      themeIconSun.classList.add('hidden');
    } else {
      themeIconMoon.classList.add('hidden');
      themeIconSun.classList.remove('hidden');
    }
    saveTheme(theme);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }

  // ---- Device Management ----

  /**
   * Create a new device object
   */
  function createDevice(index) {
    return {
      id: generateId(),
      name: `PC ${index}`,
      rate: 5.00,
      status: 'available',       // 'available' | 'running'
      elapsedSeconds: 0,
      startTimestamp: null,      // unix ms when started (for persistence)
      currentCost: 0,
    };
  }

  /**
   * Initialize devices array from count
   */
  function initDevices(count) {
    devices = [];
    for (let i = 1; i <= count; i++) {
      devices.push(createDevice(i));
    }
    saveDevices();
    localStorage.setItem(LS_KEYS.initialized, 'true');
  }

  /**
   * Add a single new device
   */
  function addDevice() {
    const nextIndex = devices.length + 1;
    const device = createDevice(nextIndex);
    devices.push(device);
    saveDevices();
    renderDevice(device);
    updateStats();
  }

  // ---- Rendering ----

  /**
   * Create HTML for a single device card
   */
  function createDeviceCardHTML(device) {
    const isRunning = device.status === 'running';
    const statusClass = isRunning ? 'running' : 'available';
    const statusLabel = isRunning ? 'Running' : 'Available';
    const avatarText = device.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase();

    return `
      <div class="device-card ${statusClass}" data-id="${device.id}" id="card-${device.id}">
        <div class="card-status-bar"></div>
        <div class="card-header">
          <div class="card-device-info">
            <div class="card-avatar">${avatarText}</div>
            <span class="card-name" data-action="rename" data-id="${device.id}" title="Click to rename">${device.name}</span>
          </div>
          <span class="card-status-badge">
            <span class="status-dot"></span>
            ${statusLabel}
          </span>
        </div>
        <div class="card-body">
          <div class="rate-row">
            <span class="rate-label">Rate</span>
            <div class="rate-input-wrap">
              <span class="currency-sign">$</span>
              <input type="number" class="rate-input" id="rate-${device.id}" value="${device.rate}" min="0" step="0.5" ${isRunning ? 'disabled' : ''}>
            </div>
            <span class="rate-suffix">/hr</span>
          </div>
          <div class="timer-display">
            <div class="timer-time" id="timer-${device.id}">${formatTime(device.elapsedSeconds)}</div>
            <div class="timer-cost" id="cost-${device.id}">${formatCurrency(device.currentCost)}</div>
          </div>
          <div class="card-actions">
            <button class="btn-start" data-action="start" data-id="${device.id}" ${isRunning ? 'disabled' : ''}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>
              Start
            </button>
            <button class="btn-stop" data-action="stop" data-id="${device.id}" ${!isRunning ? 'disabled' : ''}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
              Stop
            </button>
            <button class="btn-reset" data-action="reset" data-id="${device.id}" title="Reset Device">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  /**
   * Render a single device and append to grid
   */
  function renderDevice(device) {
    devicesGrid.insertAdjacentHTML('beforeend', createDeviceCardHTML(device));
  }

  /**
   * Render all device cards
   */
  function renderAllDevices() {
    devicesGrid.innerHTML = '';
    devices.forEach(device => renderDevice(device));
  }

  /**
   * Update a specific card's DOM to reflect current state
   */
  function updateCardDOM(device) {
    const card = $(`#card-${device.id}`);
    if (!card) return;

    const isRunning = device.status === 'running';

    // Update classes
    card.className = `device-card ${isRunning ? 'running' : 'available'}`;

    // Update status badge
    const badge = card.querySelector('.card-status-badge');
    badge.innerHTML = `<span class="status-dot"></span>${isRunning ? 'Running' : 'Available'}`;

    // Update avatar colors via class change (handled by parent class)
    const avatar = card.querySelector('.card-avatar');
    avatar.textContent = device.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase();

    // Update name
    const nameEl = card.querySelector('.card-name');
    nameEl.textContent = device.name;

    // Update rate input
    const rateInput = card.querySelector('.rate-input');
    rateInput.value = device.rate;
    rateInput.disabled = isRunning;

    // Update timer
    const timerEl = $(`#timer-${device.id}`);
    if (timerEl) timerEl.textContent = formatTime(device.elapsedSeconds);

    // Update cost
    const costEl = $(`#cost-${device.id}`);
    if (costEl) costEl.textContent = formatCurrency(device.currentCost);

    // Update buttons
    const startBtn = card.querySelector('.btn-start');
    const stopBtn = card.querySelector('.btn-stop');
    startBtn.disabled = isRunning;
    stopBtn.disabled = !isRunning;
  }

  // ---- Timer Logic ----

  /**
   * Start a session timer for a device
   */
  function startSession(deviceId) {
    const device = devices.find(d => d.id === deviceId);
    if (!device || device.status === 'running') return;

    // Read rate from input
    const rateInput = $(`#rate-${deviceId}`);
    const rate = parseFloat(rateInput.value);

    if (isNaN(rate) || rate <= 0) {
      // Shake the input to indicate error
      rateInput.style.borderColor = 'var(--red)';
      rateInput.style.animation = 'none';
      rateInput.offsetHeight; // trigger reflow
      rateInput.style.animation = '';
      rateInput.focus();
      setTimeout(() => { rateInput.style.borderColor = ''; }, 1500);
      return;
    }

    device.rate = rate;
    device.status = 'running';
    device.elapsedSeconds = 0;
    device.currentCost = 0;
    device.startTimestamp = Date.now();

    saveDevices();
    updateCardDOM(device);
    startTimer(device);
    updateStats();
  }

  /**
   * Start interval timer for a device
   */
  function startTimer(device) {
    // Clear any existing timer
    if (timers[device.id]) {
      clearInterval(timers[device.id]);
    }

    timers[device.id] = setInterval(() => {
      // Calculate elapsed time from start timestamp (handles page refresh)
      if (device.startTimestamp) {
        device.elapsedSeconds = Math.floor((Date.now() - device.startTimestamp) / 1000);
      } else {
        device.elapsedSeconds++;
      }

      // Calculate cost: (seconds / 3600) * rate
      device.currentCost = (device.elapsedSeconds / 3600) * device.rate;

      // Update DOM
      const timerEl = $(`#timer-${device.id}`);
      const costEl = $(`#cost-${device.id}`);
      if (timerEl) timerEl.textContent = formatTime(device.elapsedSeconds);
      if (costEl) costEl.textContent = formatCurrency(device.currentCost);

      // Save periodically (every 5 seconds)
      if (device.elapsedSeconds % 5 === 0) {
        saveDevices();
      }
    }, 1000);
  }

  /**
   * Stop a session and show receipt modal
   */
  function stopSession(deviceId) {
    const device = devices.find(d => d.id === deviceId);
    if (!device || device.status !== 'running') return;

    // Stop timer
    if (timers[deviceId]) {
      clearInterval(timers[deviceId]);
      delete timers[deviceId];
    }

    // Final cost calculation
    const finalCost = (device.elapsedSeconds / 3600) * device.rate;
    const sessionTime = formatTime(device.elapsedSeconds);

    // Add to today's revenue
    todayRevenue += finalCost;
    saveRevenue();

    // Show receipt modal
    showSessionModal(device.name, sessionTime, device.rate, finalCost);

    // Reset device state
    device.status = 'available';
    device.currentCost = 0;
    device.elapsedSeconds = 0;
    device.startTimestamp = null;

    saveDevices();
    updateCardDOM(device);
    updateStats();
  }

  /**
   * Reset a device (cancels session without adding revenue)
   */
  function resetDevice(deviceId) {
    const device = devices.find(d => d.id === deviceId);
    if (!device) return;

    // Stop timer if running
    if (timers[deviceId]) {
      clearInterval(timers[deviceId]);
      delete timers[deviceId];
    }

    device.status = 'available';
    device.elapsedSeconds = 0;
    device.currentCost = 0;
    device.startTimestamp = null;

    saveDevices();
    updateCardDOM(device);
    updateStats();
  }

  // ---- Modal ----

  function showSessionModal(name, sessionTime, rate, cost) {
    modalBody.innerHTML = `
      <div class="modal-detail">
        <span class="modal-detail-label">Device</span>
        <span class="modal-detail-value">${name}</span>
      </div>
      <div class="modal-detail">
        <span class="modal-detail-label">Session Duration</span>
        <span class="modal-detail-value">${sessionTime}</span>
      </div>
      <div class="modal-detail">
        <span class="modal-detail-label">Hourly Rate</span>
        <span class="modal-detail-value">${formatCurrency(rate)}</span>
      </div>
      <div class="modal-detail">
        <span class="modal-detail-label">Total Cost</span>
        <span class="modal-detail-value total-cost">${formatCurrency(cost)}</span>
      </div>
    `;
    sessionModal.classList.remove('hidden');
  }

  function closeSessionModal() {
    sessionModal.classList.add('hidden');
  }

  // ---- Rename ----
  let renameTargetId = null;

  function openRenameModal(deviceId) {
    const device = devices.find(d => d.id === deviceId);
    if (!device) return;
    renameTargetId = deviceId;
    renameInput.value = device.name;
    renameModal.classList.remove('hidden');
    setTimeout(() => renameInput.focus(), 100);
  }

  function closeRenameModal() {
    renameModal.classList.add('hidden');
    renameTargetId = null;
  }

  function confirmRename() {
    if (!renameTargetId) return;
    const device = devices.find(d => d.id === renameTargetId);
    if (!device) return;

    const newName = renameInput.value.trim();
    if (newName.length > 0 && newName.length <= 30) {
      device.name = newName;
      saveDevices();
      updateCardDOM(device);
    }
    closeRenameModal();
  }

  // ---- Stats ----

  function updateStats() {
    const activeCount = devices.filter(d => d.status === 'running').length;
    const totalCount = devices.length;
    const availableCount = totalCount - activeCount;

    statRevenue.textContent = formatCurrency(todayRevenue);
    statActive.textContent = activeCount;
    statTotal.textContent = totalCount;
    statAvailable.textContent = availableCount;
  }

  // ---- Search ----

  function filterDevices(query) {
    const q = query.toLowerCase().trim();
    const cards = $$('.device-card');
    let visibleCount = 0;

    cards.forEach(card => {
      const deviceId = card.dataset.id;
      const device = devices.find(d => d.id === deviceId);
      if (!device) return;

      const matches = device.name.toLowerCase().includes(q) || q === '';
      card.style.display = matches ? '' : 'none';
      if (matches) visibleCount++;
    });

    // Show/remove no-results message
    const existing = devicesGrid.querySelector('.no-results');
    if (visibleCount === 0 && q.length > 0) {
      if (!existing) {
        devicesGrid.insertAdjacentHTML('beforeend', `
          <div class="no-results">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <p>No devices found matching "${q}"</p>
          </div>
        `);
      }
    } else if (existing) {
      existing.remove();
    }
  }

  // ---- PDF Export ----

  function exportRevenuePDF() {
    // Build a simple printable HTML document for the revenue report
    const date = new Date();
    const dateStr = date.toLocaleDateString('en-US', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });
    const timeStr = date.toLocaleTimeString('en-US');

    const activeDevices = devices.filter(d => d.status === 'running');
    const availableDevices = devices.filter(d => d.status === 'available');

    let deviceRows = devices.map((d, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${d.name}</td>
        <td>$${d.rate.toFixed(2)}</td>
        <td style="color: ${d.status === 'running' ? '#ef4444' : '#10b981'}; font-weight: 600;">
          ${d.status === 'running' ? 'Running' : 'Available'}
        </td>
        <td>${d.status === 'running' ? formatTime(d.elapsedSeconds) : '—'}</td>
        <td>${d.status === 'running' ? '$' + d.currentCost.toFixed(2) : '—'}</td>
      </tr>
    `).join('');

    const reportHTML = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>CyberDesk Revenue Report — ${dateStr}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: 'Segoe UI', Arial, sans-serif; color: #1a1a2e; padding: 40px; }
          .header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid #6366f1; padding-bottom: 20px; }
          .header h1 { font-size: 24px; color: #6366f1; margin-bottom: 4px; }
          .header p { font-size: 13px; color: #666; }
          .stats { display: flex; gap: 20px; margin-bottom: 30px; justify-content: center; }
          .stat-box { padding: 16px 24px; background: #f8f9fa; border-radius: 10px; text-align: center; min-width: 140px; }
          .stat-box .label { font-size: 11px; color: #888; text-transform: uppercase; letter-spacing: 0.05em; }
          .stat-box .value { font-size: 22px; font-weight: 700; margin-top: 4px; }
          .stat-box .value.green { color: #10b981; }
          .stat-box .value.blue { color: #6366f1; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; }
          th, td { padding: 10px 14px; text-align: left; border-bottom: 1px solid #e5e7eb; font-size: 13px; }
          th { background: #f1f5f9; font-weight: 600; color: #475569; text-transform: uppercase; font-size: 11px; letter-spacing: 0.04em; }
          tr:last-child td { border-bottom: none; }
          .footer { text-align: center; margin-top: 40px; font-size: 12px; color: #999; }
          @media print { body { padding: 20px; } .stats { flex-wrap: wrap; } }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>CyberDesk — Daily Revenue Report</h1>
          <p>${dateStr} &bull; Generated at ${timeStr}</p>
        </div>
        <div class="stats">
          <div class="stat-box">
            <div class="label">Today's Revenue</div>
            <div class="value green">${formatCurrency(todayRevenue)}</div>
          </div>
          <div class="stat-box">
            <div class="label">Total Devices</div>
            <div class="value blue">${devices.length}</div>
          </div>
          <div class="stat-box">
            <div class="label">Active Sessions</div>
            <div class="value" style="color: #ef4444;">${activeDevices.length}</div>
          </div>
          <div class="stat-box">
            <div class="label">Available</div>
            <div class="value green">${availableDevices.length}</div>
          </div>
        </div>
        <h3 style="margin-bottom: 10px; font-size: 15px;">Device Status</h3>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Device Name</th>
              <th>Hourly Rate</th>
              <th>Status</th>
              <th>Session Time</th>
              <th>Current Cost</th>
            </tr>
          </thead>
          <tbody>
            ${deviceRows}
          </tbody>
        </table>
        <div class="footer">
          <p>CyberDesk Management System &copy; 2026</p>
        </div>
      </body>
      </html>
    `;

    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(reportHTML);
      printWindow.document.close();
      // Allow content to load, then trigger print
      setTimeout(() => {
        printWindow.print();
      }, 400);
    }
  }

  // ---- Rate Change Handler ----

  function handleRateChange(deviceId, value) {
    const device = devices.find(d => d.id === deviceId);
    if (!device || device.status === 'running') return;

    const rate = parseFloat(value);
    if (!isNaN(rate) && rate >= 0) {
      device.rate = rate;
      saveDevices();
    }
  }

  // ---- Resume Running Timers ----

  function resumeRunningTimers() {
    devices.forEach(device => {
      if (device.status === 'running' && device.startTimestamp) {
        // Recalculate elapsed time since page load
        device.elapsedSeconds = Math.floor((Date.now() - device.startTimestamp) / 1000);
        device.currentCost = (device.elapsedSeconds / 3600) * device.rate;
        startTimer(device);
      }
    });
  }

  // ---- Event Delegation ----

  function setupEventListeners() {
    // Setup overlay
    setupBtn.addEventListener('click', () => {
      const count = parseInt(deviceCountInput.value, 10);
      if (isNaN(count) || count < 1) {
        deviceCountInput.focus();
        return;
      }
      if (count > 100) {
        deviceCountInput.value = 100;
        deviceCountInput.focus();
        return;
      }
      initDevices(count);
      todayRevenue = 0;
      saveRevenue();
      launchApp();
    });

    // Enter key on setup input
    deviceCountInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') setupBtn.click();
    });

    // Device grid — delegated events
    devicesGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;

      const action = btn.dataset.action;
      const id = btn.dataset.id;

      switch (action) {
        case 'start':
          startSession(id);
          break;
        case 'stop':
          stopSession(id);
          break;
        case 'reset':
          resetDevice(id);
          break;
        case 'rename':
          openRenameModal(id);
          break;
      }
    });

    // Rate input changes
    devicesGrid.addEventListener('change', (e) => {
      if (e.target.classList.contains('rate-input')) {
        const id = e.target.id.replace('rate-', '');
        handleRateChange(id, e.target.value);
      }
    });

    // Session modal close
    modalCloseBtn.addEventListener('click', closeSessionModal);
    sessionModal.addEventListener('click', (e) => {
      if (e.target === sessionModal) closeSessionModal();
    });

    // Rename modal
    renameCancelBtn.addEventListener('click', closeRenameModal);
    renameConfirmBtn.addEventListener('click', confirmRename);
    renameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') confirmRename();
      if (e.key === 'Escape') closeRenameModal();
    });
    renameModal.addEventListener('click', (e) => {
      if (e.target === renameModal) closeRenameModal();
    });

    // Search
    searchInput.addEventListener('input', () => {
      filterDevices(searchInput.value);
    });

    // Theme toggle
    themeToggle.addEventListener('click', toggleTheme);

    // Export PDF
    exportBtn.addEventListener('click', exportRevenuePDF);

    // Add device
    addDeviceBtn.addEventListener('click', addDevice);

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      // Escape closes modals
      if (e.key === 'Escape') {
        if (!sessionModal.classList.contains('hidden')) closeSessionModal();
        if (!renameModal.classList.contains('hidden')) closeRenameModal();
      }
      // Ctrl+F focuses search
      if ((e.ctrlKey || e.metaKey) && e.key === 'f' && !setupOverlay.classList.contains('hidden') === false) {
        // Only when app is visible
        if (!appContainer.classList.contains('hidden')) {
          e.preventDefault();
          searchInput.focus();
        }
      }
    });
  }

  // ---- App Launch ----

  function launchApp() {
    setupOverlay.classList.add('hidden');
    appContainer.classList.remove('hidden');
    renderAllDevices();
    resumeRunningTimers();
    updateStats();
  }

  // ---- Initialization ----

  function init() {
    // Apply saved theme
    applyTheme(loadTheme());

    // Setup events
    setupEventListeners();

    // Check if we have saved data
    const savedDevices = loadDevices();
    if (savedDevices && savedDevices.length > 0) {
      devices = savedDevices;
      todayRevenue = loadRevenue();
      launchApp();
    }
    // Otherwise, show setup overlay (already visible by default)
  }

  // Boot
  init();
})();
