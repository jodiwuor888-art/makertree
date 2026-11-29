/**
 * AI BUSINESS ASSISTANT (ai-assistant.js)
 * Interactive floating assistant widget for Administrators to query live system data:
 * - "Which products sold most this week?"
 * - "Which items are running low?"
 * - "How much debt is still outstanding?"
 * - "Which products have not sold recently?"
 * - "What were my total sales yesterday?"
 */

(function () {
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
            <div class="fw-bold text-white small d-flex align-items-center gap-1">
              AI Business Assistant
              <span class="badge bg-emerald text-white" style="font-size: 9px;">LIVE DATA</span>
            </div>
            <div class="text-secondary" style="font-size: 11px;">Real-time Sales, Stock & Debt Intelligence</div>
          </div>
        </div>
        <button class="btn btn-sm text-secondary p-0" id="btn-close-ai-assistant" title="Close">
          <i class="bi bi-x-lg fs-6"></i>
        </button>
      </div>

      <!-- Quick Question Prompt Pills -->
      <div class="ai-prompt-pills-bar">
        <button class="ai-prompt-pill" data-q="What is my clothing & fashion stock status?">
          <i class="bi bi-tag-fill text-info me-1"></i> Fashion &amp; Apparel
        </button>
        <button class="ai-prompt-pill" data-q="Which products sold most this week?">
          <i class="bi bi-graph-up-arrow me-1"></i> Top Sellers
        </button>
        <button class="ai-prompt-pill" data-q="Which items are running low?">
          <i class="bi bi-exclamation-triangle me-1"></i> Low Stock
        </button>
        <button class="ai-prompt-pill" data-q="How much debt is still outstanding?">
          <i class="bi bi-wallet2 me-1"></i> Total Debt
        </button>
        <button class="ai-prompt-pill" data-q="What were my total sales yesterday?">
          <i class="bi bi-calendar-check me-1"></i> Yesterday Sales
        </button>
        <button class="ai-prompt-pill" data-q="Which products have not sold recently?">
          <i class="bi bi-hourglass-split me-1"></i> Slow Moving
        </button>
      </div>

      <!-- Messages Body -->
      <div class="ai-chat-body" id="ai-chat-messages">
        <div class="ai-msg ai-msg-bot">
          <div class="ai-msg-bubble">
            Hello Administrator! 👋 I am your <strong>AI Business Assistant</strong>.<br><br>
            I analyze actual system records from your live inventory, sales, customer debts, and clothing &amp; fashion ledgers. Ask me anything about your shop's performance, or tap one of the quick questions above.
          </div>
          <div class="ai-msg-time">Just now</div>
        </div>
      </div>

      <!-- Footer Input Form -->
      <div class="ai-chat-footer">
        <form id="ai-chat-form" class="d-flex gap-2 align-items-center">
          <input type="text" id="ai-chat-input" class="form-control form-control-sm ai-input-dark"
            placeholder="Ask about sales, stock, debts, fashion, or inventory..." autocomplete="off">
          <button type="submit" class="btn btn-emerald btn-sm px-3 d-flex align-items-center justify-content-center" id="btn-ai-send">
            <i class="bi bi-send-fill"></i>
          </button>
        </form>
      </div>
    </div>
  `;

  // Inject Styles for the AI Assistant Widget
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
      width: 410px;
      max-width: calc(100vw - 32px);
      height: 560px;
      max-height: calc(100vh - 120px);
      background: #0f172a;
      border: 1px solid #334155;
      border-radius: 18px;
      box-shadow: 0 20px 40px rgba(0,0,0,0.45);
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
      padding: 14px 16px;
      background: #1e293b;
      border-bottom: 1px solid #334155;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .ai-avatar {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      background: rgba(16, 185, 129, 0.15);
      border: 1px solid rgba(16, 185, 129, 0.3);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .ai-prompt-pills-bar {
      padding: 8px 12px;
      background: #131d31;
      border-bottom: 1px solid #1e293b;
      display: flex;
      gap: 6px;
      overflow-x: auto;
      white-space: nowrap;
      scrollbar-width: thin;
    }
    .ai-prompt-pill {
      background: rgba(255,255,255,0.06);
      border: 1px solid rgba(255,255,255,0.12);
      color: #94a3b8;
      font-size: 11px;
      padding: 4px 10px;
      border-radius: 20px;
      cursor: pointer;
      transition: all 0.2s;
    }
    .ai-prompt-pill:hover {
      background: rgba(16, 185, 129, 0.2);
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
      background: #0f172a;
    }
    .ai-msg {
      display: flex;
      flex-direction: column;
      max-width: 86%;
    }
    .ai-msg-user {
      align-self: flex-end;
    }
    .ai-msg-bot {
      align-self: flex-start;
    }
    .ai-msg-user .ai-msg-bubble {
      background: #10B981;
      color: #ffffff;
      border-radius: 14px 14px 2px 14px;
      padding: 10px 14px;
      font-size: 13px;
      line-height: 1.45;
    }
    .ai-msg-bot .ai-msg-bubble {
      background: #1e293b;
      color: #e2e8f0;
      border: 1px solid #334155;
      border-radius: 14px 14px 14px 2px;
      padding: 12px 14px;
      font-size: 13px;
      line-height: 1.5;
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
    .ai-chat-footer {
      padding: 12px 14px;
      background: #1e293b;
      border-top: 1px solid #334155;
    }
    .ai-input-dark {
      background: #0f172a;
      border: 1px solid #334155;
      color: #f8fafc;
      border-radius: 10px;
      padding: 8px 12px;
      font-size: 13px;
    }
    .ai-input-dark:focus {
      background: #0f172a;
      border-color: #10B981;
      color: #ffffff;
      box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.25);
    }
    .btn-emerald {
      background: #10B981;
      color: white;
      border: none;
      border-radius: 10px;
    }
    .btn-emerald:hover { background: #059669; color: white; }
  `;

  function initAssistant() {
    // Only available to Administrators or once API is loaded
    const styleEl = document.createElement('style');
    styleEl.innerHTML = ASSISTANT_CSS;
    document.head.appendChild(styleEl);

    const wrapper = document.createElement('div');
    wrapper.innerHTML = ASSISTANT_HTML;
    document.body.appendChild(wrapper);

    const launcher = document.getElementById('btn-toggle-ai-assistant');
    const modal = document.getElementById('ai-assistant-modal');
    const closeBtn = document.getElementById('btn-close-ai-assistant');
    const form = document.getElementById('ai-chat-form');
    const input = document.getElementById('ai-chat-input');
    const messages = document.getElementById('ai-chat-messages');
    const pills = document.querySelectorAll('.ai-prompt-pill');

    function toggleChat() {
      if (modal.classList.contains('d-none')) {
        modal.classList.remove('d-none');
        input.focus();
      } else {
        modal.classList.add('d-none');
      }
    }

    launcher?.addEventListener('click', toggleChat);
    closeBtn?.addEventListener('click', () => modal.classList.add('d-none'));

    pills.forEach(pill => {
      pill.addEventListener('click', () => {
        const q = pill.getAttribute('data-q');
        if (q) {
          sendQuestion(q);
        }
      });
    });

    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      sendQuestion(text);
    });

    async function sendQuestion(questionText) {
      // Append user bubble
      appendMessage(questionText, 'user');

      // Append thinking bubble
      const thinkingId = 'thinking-' + Date.now();
      appendThinking(thinkingId);

      try {
        if (!window.API) throw new Error('API service unavailable');
        const res = await window.API.askBusinessAssistant(questionText);
        removeThinking(thinkingId);
        appendMessage(res.answer || 'No response generated.', 'bot');
      } catch (err) {
        removeThinking(thinkingId);
        appendMessage(`⚠️ Error: ${err.message || 'Could not consult AI Assistant. Ensure you are signed in as Administrator.'}`, 'bot');
      }
    }

    function appendMessage(text, sender) {
      const msgDiv = document.createElement('div');
      msgDiv.className = `ai-msg ai-msg-${sender}`;

      const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      // Format simple markdown into HTML
      const formatted = escapeAndFormat(text);

      msgDiv.innerHTML = `
        <div class="ai-msg-bubble">${formatted}</div>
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
          <span class="text-secondary small">Querying live sales & inventory ledgers...</span>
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
      escaped = escaped.replace(/\n- (.*?)/g, '<br>• $1');
      // Numbered lists 1. text
      escaped = escaped.replace(/\n(\d+)\. (.*?)/g, '<br><strong>$1.</strong> $2');
      // Line breaks
      escaped = escaped.replace(/\n/g, '<br>');
      return escaped;
    }
  }

  // Initialize on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAssistant);
  } else {
    initAssistant();
  }
})();
