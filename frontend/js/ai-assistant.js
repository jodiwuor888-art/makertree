/**
 * AI BUSINESS ASSISTANT (ai-assistant.js)
 * -------------------------------------------------------------------------
 * Upgraded Interactive Business Intelligence Assistant with Responsive Actions:
 * - Real-time Database Grounding: Sales, inventory velocity, customer debts, clothing & fashion
 * - Responsive Direct Action Cards: One-click navigation to restock, POS, debts, reports
 * - Executive KPI Strip: Live summary of today's sales, inventory value, and debt balances
 * - Context-Aware Responsive Follow-Up Pills: Suggests smart next steps after each answer
 * - Hands-Free Voice Recognition (Speech-to-Text): Bilingual English & Swahili voice queries
 * - Voice Synthesis (Text-to-Speech): Audio readout for hands-busy retail staff
 * - Quick Action Utilities: 1-click clipboard export, conversation reset, and live reload
 * -------------------------------------------------------------------------
 */

(function () {
  'use strict';

  const ASSISTANT_HTML = `
    <!-- Floating AI Assistant Launcher Button -->
    <div id="ai-assistant-launcher" class="ai-assistant-btn-wrapper" title="Ask AI Business Assistant">
      <button class="ai-launcher-btn" id="btn-toggle-ai-assistant">
        <i class="bi bi-robot fs-4"></i>
        <span class="ai-badge-pulse"></span>
      </button>
    </div>

    <!-- AI Assistant Modal/Chat Window -->
    <div id="ai-assistant-modal" class="ai-chat-window d-none">
      <div class="ai-chat-header">
        <div class="d-flex align-items-center gap-2">
          <div class="ai-avatar">
            <i class="bi bi-robot text-emerald"></i>
          </div>
          <div>
            <div class="fw-bold text-white small d-flex align-items-center gap-1.5">
              <span>AI Business Assistant</span>
              <span class="badge bg-emerald text-white font-monospace" style="font-size: 8.5px;">LIVE DATA</span>
            </div>
            <div class="text-secondary" style="font-size: 11px;">Real-time Sales, Stock &amp; Debt Intelligence</div>
          </div>
        </div>
        <div class="d-flex align-items-center gap-1">
          <button class="btn btn-sm btn-icon-dark" id="btn-refresh-ai-assistant" title="Refresh Live Data">
            <i class="bi bi-arrow-clockwise"></i>
          </button>
          <button class="btn btn-sm btn-icon-dark" id="btn-clear-ai-assistant" title="Clear Conversation">
            <i class="bi bi-trash3"></i>
          </button>
          <button class="btn btn-sm text-secondary p-1 ms-1" id="btn-close-ai-assistant" title="Close Assistant">
            <i class="bi bi-x-lg fs-6"></i>
          </button>
        </div>
      </div>

      <!-- Quick Question Prompt Pills -->
      <div class="ai-prompt-pills-bar" id="ai-top-prompt-pills">
        <button class="ai-prompt-pill" data-q="What should I reorder today?">
          <i class="bi bi-box-seam-fill text-warning me-1"></i> Reorder Forecast
        </button>
        <button class="ai-prompt-pill" data-q="How much customer money is held in trust?">
          <i class="bi bi-safe2-fill text-warning me-1"></i> Customer Money
        </button>
        <button class="ai-prompt-pill" data-q="What is my profit margin & payment breakdown?">
          <i class="bi bi-cash-coin text-emerald me-1"></i> Profit &amp; M-Pesa
        </button>
        <button class="ai-prompt-pill" data-q="What is my clothing & fashion stock status?">
          <i class="bi bi-tag-fill text-info me-1"></i> Fashion &amp; Apparel
        </button>
        <button class="ai-prompt-pill" data-q="Which items are running low?">
          <i class="bi bi-exclamation-triangle-fill text-warning me-1"></i> Low Stock
        </button>
        <button class="ai-prompt-pill" data-q="Which products sold most this week?">
          <i class="bi bi-graph-up-arrow text-emerald me-1"></i> Top Sellers
        </button>
        <button class="ai-prompt-pill" data-q="How much debt is still outstanding?">
          <i class="bi bi-wallet2 text-danger me-1"></i> Total Debt
        </button>
        <button class="ai-prompt-pill" data-q="What were my total sales yesterday?">
          <i class="bi bi-calendar-check text-primary me-1"></i> Yesterday Sales
        </button>
        <button class="ai-prompt-pill" data-q="Which products have not sold recently?">
          <i class="bi bi-hourglass-split text-secondary me-1"></i> Slow Moving
        </button>
      </div>

      <!-- Messages Body -->
      <div class="ai-chat-body" id="ai-chat-messages">
        <div class="ai-msg ai-msg-bot">
          <div class="ai-msg-bubble">
            Hello Administrator! 👋 I am your <strong>AI Business Assistant</strong>.<br><br>
            I monitor actual real-time records from your live inventory, POS sales, customer debts, and clothing &amp; fashion ledgers.
            <div class="mt-2 text-secondary small">
              <i class="bi bi-lightning-charge text-emerald me-1"></i> Ask me anything, speak using the mic, or tap a quick question above to trigger responsive business actions.
            </div>
          </div>
          <div class="ai-msg-time">System Ready</div>
        </div>
      </div>

      <!-- Voice Listening Status Bar (Visible only when recording) -->
      <div class="ai-voice-status d-none" id="ai-voice-status-bar">
        <span class="spinner-grow spinner-grow-sm text-danger me-1.5" role="status"></span>
        <span class="small text-white" id="ai-voice-status-text">Listening... Speak in English or Swahili</span>
      </div>

      <!-- Footer Input Form -->
      <div class="ai-chat-footer">
        <form id="ai-chat-form" class="d-flex gap-2 align-items-center">
          <button type="button" class="btn btn-outline-secondary btn-sm ai-voice-btn" id="btn-ai-voice" title="Speak question hands-free">
            <i class="bi bi-mic-fill"></i>
          </button>
          <input type="text" id="ai-chat-input" class="form-control form-control-sm ai-input-dark"
            placeholder="Ask about sales, stock, debts, fashion, slow-moving items..." autocomplete="off">
          <button type="submit" class="btn btn-emerald btn-sm px-3 d-flex align-items-center justify-content-center" id="btn-ai-send" title="Send Query">
            <i class="bi bi-send-fill"></i>
          </button>
        </form>
      </div>
    </div>
  `;

  // Inject Upgraded Styles
  const ASSISTANT_CSS = `
    .ai-assistant-btn-wrapper {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 1050;
    }
    .ai-launcher-btn {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      background: linear-gradient(135deg, #10B981 0%, #059669 100%);
      color: #ffffff;
      border: 2px solid rgba(255,255,255,0.25);
      box-shadow: 0 8px 24px rgba(16, 185, 129, 0.4);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      position: relative;
      transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    }
    .ai-launcher-btn:hover {
      transform: scale(1.08) translateY(-2px);
      box-shadow: 0 12px 30px rgba(16, 185, 129, 0.6);
    }
    .ai-badge-pulse {
      position: absolute;
      top: 2px;
      right: 2px;
      width: 12px;
      height: 12px;
      background: #38bdf8;
      border-radius: 50%;
      border: 2px solid #ffffff;
      animation: pulse-ring 2s infinite;
    }
    @keyframes pulse-ring {
      0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(56, 189, 248, 0.7); }
      70% { transform: scale(1); box-shadow: 0 0 0 8px rgba(56, 189, 248, 0); }
      100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(56, 189, 248, 0); }
    }

    /* Chat Window */
    .ai-chat-window {
      position: fixed;
      bottom: 90px;
      right: 24px;
      width: 440px;
      max-width: calc(100vw - 32px);
      height: 600px;
      max-height: calc(100vh - 110px);
      background: #0b1329;
      border: 1px solid #1e293b;
      border-radius: 18px;
      box-shadow: 0 20px 45px rgba(0,0,0,0.55);
      z-index: 1055;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      animation: ai-slide-up 0.25s ease-out;
    }
    @keyframes ai-slide-up {
      from { opacity: 0; transform: translateY(16px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .ai-chat-header {
      padding: 12px 16px;
      background: #111e38;
      border-bottom: 1px solid #1e293b;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .ai-avatar {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: rgba(16, 185, 129, 0.15);
      border: 1px solid rgba(16, 185, 129, 0.3);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .btn-icon-dark {
      background: transparent;
      border: 1px solid rgba(255,255,255,0.1);
      color: #94a3b8;
      border-radius: 8px;
      width: 30px;
      height: 30px;
      padding: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: all 0.2s;
    }
    .btn-icon-dark:hover {
      background: rgba(255,255,255,0.08);
      color: #ffffff;
      border-color: rgba(255,255,255,0.25);
    }

    .ai-prompt-pills-bar {
      padding: 8px 12px;
      background: #0f172a;
      border-bottom: 1px solid #1e293b;
      display: flex;
      gap: 6px;
      overflow-x: auto;
      white-space: nowrap;
      scrollbar-width: thin;
    }
    .ai-prompt-pill {
      background: rgba(255,255,255,0.05);
      border: 1px solid rgba(255,255,255,0.12);
      color: #94a3b8;
      font-size: 11px;
      padding: 4px 10px;
      border-radius: 20px;
      cursor: pointer;
      transition: all 0.2s;
      flex-shrink: 0;
    }
    .ai-prompt-pill:hover {
      background: rgba(16, 185, 129, 0.15);
      border-color: #10B981;
      color: #10B981;
    }

    .ai-chat-body {
      flex: 1;
      padding: 16px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
      background: #0b1329;
    }
    .ai-msg {
      display: flex;
      flex-direction: column;
      max-width: 90%;
    }
    .ai-msg-user {
      align-self: flex-end;
    }
    .ai-msg-bot {
      align-self: flex-start;
      width: 100%;
      max-width: 96%;
    }
    .ai-msg-user .ai-msg-bubble {
      background: #10B981;
      color: #ffffff;
      border-radius: 14px 14px 2px 14px;
      padding: 10px 14px;
      font-size: 13px;
      line-height: 1.45;
      box-shadow: 0 4px 12px rgba(16, 185, 129, 0.2);
    }
    .ai-msg-bot .ai-msg-bubble {
      background: #131f37;
      color: #e2e8f0;
      border: 1px solid #1e293b;
      border-radius: 14px 14px 14px 2px;
      padding: 12px 14px;
      font-size: 13px;
      line-height: 1.5;
      box-shadow: 0 4px 12px rgba(0,0,0,0.25);
    }
    .ai-msg-bot .ai-msg-bubble strong {
      color: #38bdf8;
    }
    .ai-msg-time {
      font-size: 10px;
      color: #64748b;
      margin-top: 3px;
      padding: 0 4px;
    }
    .ai-msg-user .ai-msg-time { text-align: right; }

    /* Executive KPI Strip */
    .ai-kpi-strip {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 6px;
      margin-top: 8px;
      padding-top: 8px;
      border-top: 1px solid rgba(255,255,255,0.08);
    }
    .ai-kpi-chip {
      background: rgba(255,255,255,0.04);
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 8px;
      padding: 6px 8px;
    }
    .ai-kpi-label {
      font-size: 9.5px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #94a3b8;
    }
    .ai-kpi-val {
      font-size: 12px;
      font-weight: 700;
      color: #ffffff;
      margin-top: 1px;
    }

    /* Action Cards Bar */
    .ai-actions-container {
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1px solid rgba(255,255,255,0.08);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .ai-actions-title {
      font-size: 10.5px;
      font-weight: 600;
      color: #38bdf8;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .ai-action-btn-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .ai-action-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11.5px;
      font-weight: 600;
      padding: 6px 12px;
      border-radius: 8px;
      text-decoration: none;
      transition: all 0.2s;
      cursor: pointer;
      border: 1px solid transparent;
    }
    .ai-action-btn.primary {
      background: #10B981;
      color: #ffffff;
    }
    .ai-action-btn.primary:hover {
      background: #059669;
      color: #ffffff;
      transform: translateY(-1px);
    }
    .ai-action-btn.success {
      background: #0284c7;
      color: #ffffff;
    }
    .ai-action-btn.success:hover {
      background: #0369a1;
      color: #ffffff;
      transform: translateY(-1px);
    }
    .ai-action-btn.danger {
      background: rgba(239, 68, 68, 0.2);
      border-color: rgba(239, 68, 68, 0.4);
      color: #fca5a5;
    }
    .ai-action-btn.danger:hover {
      background: #ef4444;
      color: #ffffff;
      transform: translateY(-1px);
    }
    .ai-action-btn.info {
      background: rgba(56, 189, 248, 0.2);
      border-color: rgba(56, 189, 248, 0.4);
      color: #38bdf8;
    }
    .ai-action-btn.info:hover {
      background: #0ea5e9;
      color: #ffffff;
      transform: translateY(-1px);
    }
    .ai-action-btn.outline {
      background: rgba(255,255,255,0.06);
      border-color: rgba(255,255,255,0.15);
      color: #e2e8f0;
    }
    .ai-action-btn.outline:hover {
      background: rgba(255,255,255,0.15);
      color: #ffffff;
    }
    .ai-action-btn.warning {
      background: rgba(245, 158, 11, 0.2);
      border-color: rgba(245, 158, 11, 0.4);
      color: #fcd34d;
    }
    .ai-action-btn.warning:hover {
      background: #f59e0b;
      color: #ffffff;
    }

    /* Response Utilities (Copy, Speech) */
    .ai-utility-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 6px;
      font-size: 11px;
    }
    .ai-util-btn {
      background: transparent;
      border: none;
      color: #64748b;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 2px 4px;
      border-radius: 4px;
      transition: color 0.15s;
    }
    .ai-util-btn:hover {
      color: #38bdf8;
    }

    /* Follow Up Chips */
    .ai-followup-container {
      margin-top: 8px;
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }
    .ai-followup-pill {
      background: rgba(56, 189, 248, 0.08);
      border: 1px solid rgba(56, 189, 248, 0.2);
      color: #7dd3fc;
      font-size: 10.5px;
      padding: 3px 8px;
      border-radius: 12px;
      cursor: pointer;
      transition: all 0.15s;
    }
    .ai-followup-pill:hover {
      background: rgba(56, 189, 248, 0.2);
      color: #ffffff;
    }

    /* Voice Status Bar */
    .ai-voice-status {
      padding: 6px 12px;
      background: #7f1d1d;
      border-top: 1px solid #991b1b;
      display: flex;
      align-items: center;
      justify-content: center;
      animation: pulse-voice 1.5s infinite;
    }
    @keyframes pulse-voice {
      0% { background: #7f1d1d; }
      50% { background: #991b1b; }
      100% { background: #7f1d1d; }
    }

    /* Chat Footer */
    .ai-chat-footer {
      padding: 12px 14px;
      background: #111e38;
      border-top: 1px solid #1e293b;
    }
    .ai-input-dark {
      background: #0b1329;
      border: 1px solid #1e293b;
      color: #f8fafc;
      border-radius: 10px;
      padding: 8px 12px;
      font-size: 13px;
    }
    .ai-input-dark:focus {
      background: #0b1329;
      border-color: #10B981;
      color: #ffffff;
      box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.25);
    }
    .ai-voice-btn {
      border-radius: 10px;
      background: rgba(255,255,255,0.06);
      border-color: rgba(255,255,255,0.15);
      color: #94a3b8;
      height: 38px;
      width: 38px;
      padding: 0;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .ai-voice-btn:hover {
      color: #38bdf8;
      background: rgba(255,255,255,0.12);
    }
    .ai-voice-btn.recording {
      background: #ef4444 !important;
      color: #ffffff !important;
      border-color: #dc2626 !important;
      box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.4);
    }
    .btn-emerald {
      background: #10B981;
      color: white;
      border: none;
      border-radius: 10px;
      height: 38px;
    }
    .btn-emerald:hover { background: #059669; color: white; }
  `;

  let speechRecognition = null;
  let isListening = false;
  let synthUtterance = null;

  function initAssistant() {
    const styleEl = document.createElement('style');
    styleEl.innerHTML = ASSISTANT_CSS;
    document.head.appendChild(styleEl);

    const wrapper = document.createElement('div');
    wrapper.innerHTML = ASSISTANT_HTML;
    document.body.appendChild(wrapper);

    const launcher = document.getElementById('btn-toggle-ai-assistant');
    const modal = document.getElementById('ai-assistant-modal');
    const closeBtn = document.getElementById('btn-close-ai-assistant');
    const clearBtn = document.getElementById('btn-clear-ai-assistant');
    const refreshBtn = document.getElementById('btn-refresh-ai-assistant');
    const form = document.getElementById('ai-chat-form');
    const input = document.getElementById('ai-chat-input');
    const messages = document.getElementById('ai-chat-messages');
    const voiceBtn = document.getElementById('btn-ai-voice');
    const voiceStatusBar = document.getElementById('ai-voice-status-bar');
    const voiceStatusText = document.getElementById('ai-voice-status-text');

    function toggleChat() {
      if (modal.classList.contains('d-none')) {
        modal.classList.remove('d-none');
        input.focus();
      } else {
        modal.classList.add('d-none');
        stopVoiceListening();
      }
    }

    launcher?.addEventListener('click', toggleChat);
    closeBtn?.addEventListener('click', () => {
      modal.classList.add('d-none');
      stopVoiceListening();
    });

    // Clear conversation
    clearBtn?.addEventListener('click', () => {
      messages.innerHTML = `
        <div class="ai-msg ai-msg-bot">
          <div class="ai-msg-bubble">
            Conversation reset. Ask any question about your stock, POS sales, customer debts, or clothing &amp; fashion!
          </div>
          <div class="ai-msg-time">Just now</div>
        </div>
      `;
    });

    // Refresh live metrics
    refreshBtn?.addEventListener('click', () => {
      sendQuestion("Provide current shop business summary");
    });

    // Delegate prompt pill clicks
    document.addEventListener('click', (e) => {
      const pill = e.target.closest('.ai-prompt-pill, .ai-followup-pill');
      if (pill) {
        const q = pill.getAttribute('data-q') || pill.textContent.trim();
        if (q) sendQuestion(q);
      }
    });

    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      sendQuestion(text);
    });

    // Speech Recognition Setup (Web Speech API)
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      speechRecognition = new SpeechRecognition();
      speechRecognition.continuous = false;
      speechRecognition.interimResults = false;
      speechRecognition.lang = 'en-KE'; // Kenyan English / Swahili phonetics

      speechRecognition.onstart = () => {
        isListening = true;
        voiceBtn?.classList.add('recording');
        voiceStatusBar?.classList.remove('d-none');
        if (voiceStatusText) voiceStatusText.textContent = 'Listening... Speak in English or Swahili';
      };

      speechRecognition.onresult = (evt) => {
        const transcript = evt.results[0][0].transcript;
        if (transcript) {
          input.value = transcript;
          stopVoiceListening();
          sendQuestion(transcript);
        }
      };

      speechRecognition.onerror = (err) => {
        console.warn('Speech recognition error:', err);
        stopVoiceListening();
      };

      speechRecognition.onend = () => {
        stopVoiceListening();
      };

      voiceBtn?.addEventListener('click', () => {
        if (isListening) {
          stopVoiceListening();
        } else {
          try {
            speechRecognition.start();
          } catch (e) {
            speechRecognition.stop();
          }
        }
      });
    } else {
      if (voiceBtn) {
        voiceBtn.title = 'Speech recognition not supported in this browser';
        voiceBtn.disabled = true;
        voiceBtn.style.opacity = '0.5';
      }
    }

    function stopVoiceListening() {
      isListening = false;
      voiceBtn?.classList.remove('recording');
      voiceStatusBar?.classList.add('d-none');
      if (speechRecognition) {
        try { speechRecognition.stop(); } catch {}
      }
    }

    async function sendQuestion(questionText) {
      // Append user bubble
      appendUserMessage(questionText);

      // Append thinking bubble
      const thinkingId = 'thinking-' + Date.now();
      appendThinking(thinkingId);

      try {
        if (!window.API) throw new Error('API service unavailable');
        const res = await window.API.askBusinessAssistant(questionText);
        removeThinking(thinkingId);
        appendBotResponse(res, questionText);
      } catch (err) {
        removeThinking(thinkingId);
        appendErrorMessage(err.message || 'Could not consult AI Assistant.');
      }
    }

    function appendUserMessage(text) {
      const msgDiv = document.createElement('div');
      msgDiv.className = 'ai-msg ai-msg-user';
      const now = new Date().toLocaleTimeString('en-KE', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit' });

      msgDiv.innerHTML = `
        <div class="ai-msg-bubble">${escapeHtml(text)}</div>
        <div class="ai-msg-time">${now}</div>
      `;
      messages.appendChild(msgDiv);
      messages.scrollTop = messages.scrollHeight;
    }

    function appendBotResponse(res, originalQuery) {
      const msgDiv = document.createElement('div');
      msgDiv.className = 'ai-msg ai-msg-bot';
      const now = new Date().toLocaleTimeString('en-KE', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit' });

      const text = res.answer || 'No analysis available.';
      const formatted = escapeAndFormat(text);

      // Executive KPI Strip if metrics available
      let kpiHtml = '';
      if (res.quickMetrics) {
        const m = res.quickMetrics;
        kpiHtml = `
          <div class="ai-kpi-strip">
            <div class="ai-kpi-chip">
              <div class="ai-kpi-label"><i class="bi bi-cart-check text-emerald me-1"></i> Today Sales</div>
              <div class="ai-kpi-val text-emerald">KSh ${Number(m.todaySalesKSh || 0).toLocaleString()}</div>
            </div>
            <div class="ai-kpi-chip">
              <div class="ai-kpi-label"><i class="bi bi-box-seam text-info me-1"></i> Stock Valuation</div>
              <div class="ai-kpi-val text-info">KSh ${Number(m.totalStockValueKSh || 0).toLocaleString()}</div>
            </div>
            <div class="ai-kpi-chip">
              <div class="ai-kpi-label"><i class="bi bi-wallet2 text-danger me-1"></i> Active Debts</div>
              <div class="ai-kpi-val text-danger">KSh ${Number(m.totalOutstandingDebtKSh || 0).toLocaleString()}</div>
            </div>
            <div class="ai-kpi-chip">
              <div class="ai-kpi-label"><i class="bi bi-exclamation-triangle text-warning me-1"></i> Low Stock Items</div>
              <div class="ai-kpi-val text-warning">${m.lowStockCount || 0} Alert(s)</div>
            </div>
          </div>
        `;
      }

      // Responsive Actions Row
      let actionsHtml = '';
      const actions = Array.isArray(res.actions) ? res.actions : [];
      if (actions.length > 0) {
        const isPagesDir = window.location.pathname.includes('/pages/');
        const actionButtons = actions.map(act => {
          const targetUrl = isPagesDir ? act.url : `pages/${act.url}`;
          return `
            <a href="${targetUrl}" class="ai-action-btn ${act.variant || 'primary'}">
              <i class="bi ${act.icon || 'bi-arrow-right-circle'}"></i>
              <span>${escapeHtml(act.label)}</span>
            </a>
          `;
        }).join('');

        actionsHtml = `
          <div class="ai-actions-container">
            <div class="ai-actions-title">
              <i class="bi bi-lightning-charge-fill text-warning"></i> Recommended Actions
            </div>
            <div class="ai-action-btn-row">
              ${actionButtons}
            </div>
          </div>
        `;
      }

      // Context-aware Follow Up Chips
      let followUpHtml = '';
      const followUps = Array.isArray(res.followUpPrompts) ? res.followUpPrompts : [];
      if (followUps.length > 0) {
        followUpHtml = `
          <div class="ai-followup-container">
            ${followUps.map(fu => `
              <button type="button" class="ai-followup-pill" data-q="${escapeHtml(fu)}">
                <i class="bi bi-chat-left-dots me-1"></i>${escapeHtml(fu)}
              </button>
            `).join('')}
          </div>
        `;
      }

      // Utilities: Copy & Read Aloud
      const msgId = 'bot-msg-' + Date.now();
      const utilityHtml = `
        <div class="ai-utility-actions">
          <button type="button" class="ai-util-btn" onclick="window.aiCopyText('${msgId}')" title="Copy answer">
            <i class="bi bi-clipboard"></i> Copy
          </button>
          <button type="button" class="ai-util-btn" onclick="window.aiSpeakText('${msgId}')" title="Read aloud">
            <i class="bi bi-volume-up"></i> Listen
          </button>
        </div>
      `;

      msgDiv.innerHTML = `
        <div class="ai-msg-bubble">
          <div id="${msgId}">${formatted}</div>
          ${kpiHtml}
          ${actionsHtml}
          ${followUpHtml}
          ${utilityHtml}
        </div>
        <div class="ai-msg-time d-flex align-items-center gap-1.5">
          <i class="bi bi-check-all text-emerald"></i> ${now} &bull; Grounded in Live Records
        </div>
      `;

      messages.appendChild(msgDiv);
      messages.scrollTop = messages.scrollHeight;
    }

    function appendErrorMessage(errorMsg) {
      const msgDiv = document.createElement('div');
      msgDiv.className = 'ai-msg ai-msg-bot';
      const now = new Date().toLocaleTimeString('en-KE', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit' });

      msgDiv.innerHTML = `
        <div class="ai-msg-bubble border-danger text-danger-emphasis" style="background:#1f1315;">
          <div class="d-flex align-items-center gap-2 mb-1 fw-bold text-danger">
            <i class="bi bi-exclamation-octagon-fill"></i> Assistant Notice
          </div>
          <div class="small">${escapeHtml(errorMsg)}</div>
          <div class="mt-2 pt-2 border-top border-white-10">
            <a href="login.html" class="ai-action-btn outline btn-sm text-white">
              <i class="bi bi-person-badge me-1"></i> Sign in as Administrator
            </a>
          </div>
        </div>
        <div class="ai-msg-time">${now}</div>
      `;
      messages.appendChild(msgDiv);
      messages.scrollTop = messages.scrollHeight;
    }

    function appendThinking(id) {
      const msgDiv = document.createElement('div');
      msgDiv.className = 'ai-msg ai-msg-bot';
      msgDiv.id = id;
      msgDiv.innerHTML = `
        <div class="ai-msg-bubble d-flex align-items-center gap-2">
          <span class="spinner-border spinner-border-sm text-emerald" style="width: 14px; height: 14px;"></span>
          <span class="text-secondary small">Querying live sales, inventory &amp; debt ledgers...</span>
        </div>
      `;
      messages.appendChild(msgDiv);
      messages.scrollTop = messages.scrollHeight;
    }

    function removeThinking(id) {
      const el = document.getElementById(id);
      if (el) el.remove();
    }

    function escapeAndFormat(str) {
      if (!str) return '';
      let escaped = str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

      // Headings ### text
      escaped = escaped.replace(/###\s*(.*?)(?:\n|$)/g, '<div class="fw-bold text-info fs-6 mt-1 mb-1">$1</div>');
      // Bold **text**
      escaped = escaped.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
      // Italics *text*
      escaped = escaped.replace(/\*(.*?)\*/g, '<em>$1</em>');
      // Bullet points - text
      escaped = escaped.replace(/\n- (.*?)/g, '<br>&bull; $1');
      // Numbered lists 1. text
      escaped = escaped.replace(/\n(\d+)\. (.*?)/g, '<br><strong>$1.</strong> $2');
      // Line breaks
      escaped = escaped.replace(/\n/g, '<br>');
      return escaped;
    }
  }

  // Global utilities for copy and text-to-speech
  window.aiCopyText = function (elemId) {
    const el = document.getElementById(elemId);
    if (!el) return;
    const text = el.innerText || el.textContent;
    navigator.clipboard.writeText(text).then(() => {
      if (window.Swal) {
        const Toast = Swal.mixin({
          toast: true,
          position: 'top-end',
          showConfirmButton: false,
          timer: 2000,
          timerProgressBar: false
        });
        Toast.fire({ icon: 'success', title: 'Summary copied to clipboard' });
      }
    });
  };

  window.aiSpeakText = function (elemId) {
    if (!window.speechSynthesis) return;
    if (window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel();
      return;
    }
    const el = document.getElementById(elemId);
    if (!el) return;
    const text = el.innerText || el.textContent;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  };

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Initialize on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAssistant);
  } else {
    initAssistant();
  }
})();
