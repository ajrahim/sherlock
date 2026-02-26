// ============================================================
// Sherlock — Content Script
// Element detection, marker placement, modal injection,
// screenshot compositing, and payload submission.
// ============================================================

(() => {
  "use strict";

  // Prevent double-injection
  if (window.__sherlockInjected) return;
  window.__sherlockInjected = true;

  // ---- State ----
  let lastRightClickedElement = null;
  let markerHost = null;
  let modalHost = null;
  let toastHost = null;
  let activeSpeech = null;

  // Reference central config (loaded before content.js by manifest)
  const CFG = globalThis.SHERLOCK_CONFIG;
  const ISSUE_CONFIG = CFG.issueTypes;

  // ---- Extension context validity check ----
  function isContextValid() {
    try {
      return !!chrome.runtime?.id;
    } catch {
      return false;
    }
  }

  function assertContext() {
    if (!isContextValid()) {
      throw new Error(
        "Extension was reloaded. Please refresh the page and try again.",
      );
    }
  }

  // ---- Track right-clicked element ----
  document.addEventListener(
    "contextmenu",
    (e) => {
      lastRightClickedElement = e.target;
    },
    true,
  );

  // ---- Listen for messages from background ----
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.action === "sherlock-open" && message.issueType) {
      openSherlock(message.issueType);
      sendResponse({ ok: true });
    }
    return false;
  });

  // ============================
  // Main Flow
  // ============================
  async function openSherlock(issueType) {
    // Clean up any existing session
    cleanup();

    const targetEl = lastRightClickedElement;
    if (!targetEl) {
      console.warn("[Sherlock] No element captured from right-click.");
      return;
    }

    const config = ISSUE_CONFIG[issueType];

    // 1. Extract element metadata
    const elementData = inspectElement(targetEl);

    // 2. Place visual marker on the element
    placeMarker(targetEl, config);

    // 3. Capture screenshot & composite marker
    let screenshotBase64 = null;
    try {
      const rawScreenshot = await captureScreenshot();
      screenshotBase64 = await compositeMarker(
        rawScreenshot,
        elementData.boundingBox,
      );
    } catch (err) {
      console.error("[Sherlock] Screenshot error:", err);
    }

    // 4. Show the modal
    showModal(issueType, config, elementData, screenshotBase64);
  }

  // ============================
  // Element Inspector (inline)
  // ============================
  function inspectElement(el) {
    return {
      tagName: el.tagName || "",
      id: el.id || "",
      className: typeof el.className === "string" ? el.className : "",
      textContent: (el.textContent || "").trim().slice(0, 200),
      selector: getUniqueSelector(el),
      boundingBox: getBoundingBox(el),
      computedStyles: getComputedStyles(el),
      attributes: getSpecialAttributes(el),
    };
  }

  function getUniqueSelector(el) {
    if (el.id) return `#${CSS.escape(el.id)}`;
    const parts = [];
    let current = el;
    while (current && current !== document.documentElement) {
      let sel = current.tagName.toLowerCase();
      if (current.id) {
        parts.unshift(`#${CSS.escape(current.id)}`);
        break;
      }
      if (current.className && typeof current.className === "string") {
        const classes = current.className
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .map((c) => `.${CSS.escape(c)}`)
          .join("");
        if (classes) sel += classes;
      }
      const parent = current.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter(
          (s) => s.tagName === current.tagName,
        );
        if (siblings.length > 1) {
          const idx = siblings.indexOf(current) + 1;
          sel += `:nth-child(${idx})`;
        }
      }
      parts.unshift(sel);
      current = current.parentElement;
    }
    return parts.join(" > ");
  }

  function getBoundingBox(el) {
    const r = el.getBoundingClientRect();
    return {
      x: Math.round(r.x),
      y: Math.round(r.y),
      width: Math.round(r.width),
      height: Math.round(r.height),
    };
  }

  function getComputedStyles(el) {
    const cs = window.getComputedStyle(el);
    return {
      color: cs.color,
      backgroundColor: cs.backgroundColor,
      fontSize: cs.fontSize,
      display: cs.display,
      position: cs.position,
    };
  }

  function getSpecialAttributes(el) {
    const attrs = {};
    [
      "data-testid",
      "aria-label",
      "role",
      "type",
      "name",
      "href",
      "src",
      "alt",
    ].forEach((n) => {
      const v = el.getAttribute(n);
      if (v != null) attrs[n] = v;
    });
    return attrs;
  }

  // ============================
  // Marker
  // ============================
  function placeMarker(el, config) {
    removeMarker();

    const rect = el.getBoundingClientRect();
    markerHost = document.createElement("div");
    markerHost.className = "sherlock-marker-host";
    markerHost.style.cssText =
      "all:initial;position:fixed;top:0;left:0;width:100vw;height:100vh;z-index:2147483647;pointer-events:none;";

    const shadow = markerHost.attachShadow({ mode: "closed" });

    const style = document.createElement("style");
    style.textContent = `
      :host { all: initial; }
      .marker {
        position: fixed;
        z-index: 2147483647;
        pointer-events: none;
        border: 3px solid #ff4444;
        border-radius: 50%;
        width: 40px;
        height: 40px;
        animation: pulse 1.5s ease-in-out infinite;
        box-shadow: 0 0 0 0 rgba(255,68,68,0.5);
        transform: translate(-50%, -50%);
      }
      .label {
        position: fixed;
        pointer-events: none;
        background: ${config.color};
        color: #fff;
        font: bold 11px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        padding: 3px 8px;
        border-radius: 4px;
        white-space: nowrap;
        box-shadow: 0 2px 8px rgba(0,0,0,0.2);
      }
      @keyframes pulse {
        0% { box-shadow: 0 0 0 0 rgba(255,68,68,0.5); }
        70% { box-shadow: 0 0 0 15px rgba(255,68,68,0); }
        100% { box-shadow: 0 0 0 0 rgba(255,68,68,0); }
      }
    `;

    const marker = document.createElement("div");
    marker.className = "marker";
    marker.style.left = `${rect.x + rect.width / 2}px`;
    marker.style.top = `${rect.y + rect.height / 2}px`;

    const label = document.createElement("div");
    label.className = "label";
    label.textContent = `${config.icon} ${config.label}`;
    label.style.left = `${rect.x + rect.width / 2 + 24}px`;
    label.style.top = `${rect.y + rect.height / 2 - 10}px`;

    shadow.appendChild(style);
    shadow.appendChild(marker);
    shadow.appendChild(label);
    document.documentElement.appendChild(markerHost);
  }

  function removeMarker() {
    if (markerHost) {
      markerHost.remove();
      markerHost = null;
    }
  }

  // ============================
  // Screenshot
  // ============================
  function captureScreenshot() {
    return new Promise((resolve, reject) => {
      assertContext();
      chrome.runtime.sendMessage({ action: "capture-screenshot" }, (res) => {
        if (chrome.runtime.lastError)
          return reject(new Error(chrome.runtime.lastError.message));
        if (res?.success) resolve(res.dataUrl);
        else reject(new Error(res?.error || "Screenshot failed"));
      });
    });
  }

  function compositeMarker(screenshotDataUrl, bbox) {
    const dpr = window.devicePixelRatio || 1;
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0);

          const x = bbox.x * dpr;
          const y = bbox.y * dpr;
          const w = bbox.width * dpr;
          const h = bbox.height * dpr;
          const cx = x + w / 2;
          const cy = y + h / 2;
          const radius = Math.max(w, h) / 2 + 10 * dpr;

          // Glow
          ctx.beginPath();
          ctx.arc(cx, cy, radius + 4 * dpr, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(255,68,68,0.3)";
          ctx.lineWidth = 8 * dpr;
          ctx.stroke();

          // Ring
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.strokeStyle = "#ff4444";
          ctx.lineWidth = 3 * dpr;
          ctx.stroke();

          // Crosshairs
          const cl = 8 * dpr;
          ctx.strokeStyle = "#ff4444";
          ctx.lineWidth = 2 * dpr;
          [
            [cx, cy - radius - cl, cx, cy - radius + cl],
            [cx, cy + radius - cl, cx, cy + radius + cl],
            [cx - radius - cl, cy, cx - radius + cl, cy],
            [cx + radius - cl, cy, cx + radius + cl, cy],
          ].forEach(([x1, y1, x2, y2]) => {
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
          });

          resolve(canvas.toDataURL("image/png"));
        } catch (e) {
          reject(e);
        }
      };
      img.onerror = () => reject(new Error("Failed to load screenshot"));
      img.src = screenshotDataUrl;
    });
  }

  // ============================
  // Modal
  // ============================
  function showModal(issueType, config, elementData, screenshotBase64) {
    removeModal();

    modalHost = document.createElement("div");
    modalHost.className = "sherlock-modal-host";
    modalHost.style.cssText =
      "all:initial;position:fixed;top:0;left:0;width:100vw;height:100vh;z-index:2147483647;pointer-events:auto;";

    const shadow = modalHost.attachShadow({ mode: "closed" });

    // Determine dark mode
    const isDark = window.matchMedia("(prefers-color-scheme: dark)").matches;

    const style = document.createElement("style");
    style.textContent = buildModalCSS(isDark, config.color);

    const backdrop = document.createElement("div");
    backdrop.className = "backdrop";
    backdrop.addEventListener("click", () => cleanup());

    const panel = document.createElement("div");
    panel.className = "panel";
    panel.addEventListener("click", (e) => e.stopPropagation());

    // -- Header Row --
    const header = document.createElement("div");
    header.className = "header";

    const badge = document.createElement("div");
    badge.className = "badge";
    badge.innerHTML = `<span class="badge-icon">${config.icon}</span><span>${config.label}</span>`;

    const micBtn = document.createElement("button");
    micBtn.className = "mic-btn";
    micBtn.setAttribute("aria-label", "Toggle voice input");
    micBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>`;

    header.appendChild(badge);
    header.appendChild(micBtn);

    // -- Textarea --
    const textarea = document.createElement("textarea");
    textarea.className = "description";
    textarea.placeholder = getPlaceholder(issueType);
    textarea.rows = 4;

    // Auto-resize
    textarea.addEventListener("input", () => {
      textarea.style.height = "auto";
      textarea.style.height = textarea.scrollHeight + "px";
    });

    // -- Interim text display --
    const interimDisplay = document.createElement("div");
    interimDisplay.className = "interim";

    // -- Submit button --
    const submitBtn = document.createElement("button");
    submitBtn.className = "submit-btn";
    submitBtn.innerHTML = `<span class="submit-icon">🔥</span> Fix`;

    // -- Error display --
    const errorDisplay = document.createElement("div");
    errorDisplay.className = "error";
    errorDisplay.style.display = "none";

    // -- Logo title --
    const logoTitle = document.createElement("div");
    logoTitle.className = "logo-title";
    logoTitle.innerHTML = `<span class="logo-emoji">🕵️</span><span>Sherlock</span>`;

    // -- Assemble panel --
    panel.appendChild(logoTitle);
    panel.appendChild(header);
    panel.appendChild(textarea);
    panel.appendChild(interimDisplay);
    panel.appendChild(errorDisplay);
    panel.appendChild(submitBtn);

    shadow.appendChild(style);
    shadow.appendChild(backdrop);
    shadow.appendChild(panel);
    document.documentElement.appendChild(modalHost);

    // Focus the textarea
    setTimeout(() => textarea.focus(), 100);

    // ---- Voice Input ----
    setupVoice(micBtn, textarea, interimDisplay);

    // ---- Submit Handler ----
    submitBtn.addEventListener("click", async () => {
      const description = textarea.value.trim();
      if (!description) {
        textarea.classList.add("shake");
        setTimeout(() => textarea.classList.remove("shake"), 500);
        return;
      }

      // Show loading state
      submitBtn.disabled = true;
      submitBtn.innerHTML = `<span class="spinner"></span> Submitting…`;
      errorDisplay.style.display = "none";

      const payload = buildPayload(
        issueType,
        description,
        screenshotBase64,
        elementData,
      );

      try {
        const result = await submitReport(payload);
        cleanup();

        // Show appropriate toast based on response
        if (result.ticketId) {
          showToast(
            `\u2705 ${result.ticketId} created \u2014 fix in progress`,
            "success",
          );
        } else {
          showToast(
            `\u26A0\uFE0F Report submitted \u2014 ticket creation pending`,
            "warning",
          );
        }

        // Tell background to fire system notification & start polling
        if (isContextValid()) {
          chrome.runtime.sendMessage({
            type: "TICKET_CREATED",
            data: {
              reportId: result.reportId,
              ticketId: result.ticketId || null,
              ticketUrl: result.ticketUrl || null,
            },
          });
        }
      } catch (err) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<span class="submit-icon">🔥</span> Fix`;
        errorDisplay.textContent = `Failed to submit: ${err.message}. Tap to retry.`;
        errorDisplay.style.display = "block";
      }
    });

    // ---- ESC to close ----
    const escHandler = (e) => {
      if (e.key === "Escape") {
        cleanup();
        document.removeEventListener("keydown", escHandler);
      }
    };
    document.addEventListener("keydown", escHandler);
  }

  function removeModal() {
    if (activeSpeech) {
      activeSpeech.stop();
      activeSpeech = null;
    }
    if (modalHost) {
      modalHost.remove();
      modalHost = null;
    }
  }

  function getPlaceholder(type) {
    const map = {
      bug: "Describe the bug you found…",
      feature: "Describe the feature you'd like…",
      improvement: "Describe the improvement…",
      design_update: "Describe the design change…",
    };
    return map[type] || "Describe the issue…";
  }

  // ---- Voice ----
  function setupVoice(micBtn, textarea, interimDisplay) {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      micBtn.disabled = true;
      micBtn.title = "Voice input not supported in this browser";
      micBtn.style.opacity = "0.4";
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = CFG.defaults.voiceLanguage;

    // Load language preference
    chrome.storage.sync.get(CFG.storageKeys.voiceLanguage, (result) => {
      if (result[CFG.storageKeys.voiceLanguage])
        recognition.lang = result[CFG.storageKeys.voiceLanguage];
    });

    let isRecording = false;

    recognition.onresult = (event) => {
      let interim = "";
      let final = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const t = event.results[i][0].transcript;
        if (event.results[i].isFinal) final += t;
        else interim += t;
      }
      if (final) {
        textarea.value += (textarea.value ? " " : "") + final;
        textarea.dispatchEvent(new Event("input"));
        interimDisplay.textContent = "";
      }
      if (interim) {
        interimDisplay.textContent = interim;
      }
    };

    recognition.onerror = (e) => {
      console.warn("[Sherlock] Speech error:", e.error);
    };

    recognition.onend = () => {
      if (isRecording) {
        try {
          recognition.start();
        } catch {
          isRecording = false;
          micBtn.classList.remove("recording");
        }
      }
    };

    micBtn.addEventListener("click", () => {
      if (isRecording) {
        isRecording = false;
        recognition.stop();
        micBtn.classList.remove("recording");
        interimDisplay.textContent = "";
      } else {
        isRecording = true;
        recognition.start();
        micBtn.classList.add("recording");
      }
    });

    // Store for cleanup
    activeSpeech = {
      stop() {
        isRecording = false;
        try {
          recognition.stop();
        } catch {}
      },
    };
  }

  // ---- Payload ----
  function buildPayload(issueType, description, screenshot, element) {
    return {
      issueType,
      description,
      screenshot: screenshot || null,
      element,
      page: {
        url: window.location.href,
        title: document.title,
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight,
        },
        devicePixelRatio: window.devicePixelRatio || 1,
        userAgent: navigator.userAgent,
      },
      metadata: {
        timestamp: new Date().toISOString(),
        extensionVersion: isContextValid()
          ? chrome.runtime.getManifest().version
          : CFG.version,
      },
    };
  }

  // ---- API Submit ----
  function submitReport(payload) {
    return new Promise((resolve, reject) => {
      assertContext();
      chrome.runtime.sendMessage(
        { action: "submit-report", payload },
        (response) => {
          if (chrome.runtime.lastError)
            return reject(new Error(chrome.runtime.lastError.message));
          if (response?.success) resolve(response.data);
          else reject(new Error(response?.error || "Submission failed"));
        },
      );
    });
  }

  // ============================
  // Toast Notification
  // ============================
  function showToast(msg, type = "success") {
    if (toastHost) toastHost.remove();
    toastHost = document.createElement("div");
    toastHost.className = "sherlock-toast-host";
    toastHost.style.cssText =
      "all:initial;position:fixed;bottom:24px;right:24px;z-index:2147483647;pointer-events:auto;";

    const shadow = toastHost.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      :host { all: initial; }
      .toast {
        font: 14px/1.4 -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        background: ${type === "success" ? "#059669" : "#DC2626"};
        color: #fff;
        padding: 12px 20px;
        border-radius: 12px;
        box-shadow: 0 8px 32px rgba(0,0,0,0.2);
        animation: slide-in 0.3s ease-out;
        max-width: 360px;
      }
      @keyframes slide-in {
        from { transform: translateY(20px); opacity: 0; }
        to { transform: translateY(0); opacity: 1; }
      }
    `;
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = msg;

    shadow.appendChild(style);
    shadow.appendChild(toast);
    document.documentElement.appendChild(toastHost);

    setTimeout(() => {
      if (toastHost) {
        toastHost.remove();
        toastHost = null;
      }
    }, CFG.ui.toastDurationMs);
  }

  // ============================
  // Cleanup
  // ============================
  function cleanup() {
    removeModal();
    removeMarker();
  }

  // ============================
  // Modal CSS Builder
  // ============================
  function buildModalCSS(isDark, accentColor) {
    const bg = "#ffffff";
    const text = "#18181b";
    const textSoft = "#71717a";
    const border = "#e4e4e7";
    const inputBg = "#fafafa";
    const backdropBg = "rgba(0,0,0,0.25)";

    return `
      :host { all: initial; }

      .backdrop {
        position: fixed;
        inset: 0;        
        animation: fade-in 0.25s ease-out;
      }

      .panel {
        position: fixed;
        bottom: 20px;
        left: 50%;
        transform: translateX(-50%);
        width: min(500px, calc(100vw - 32px));
        background: linear-gradient(165deg, #ffffff 0%, #f8f9fc 100%);
        padding: 28px;
        border-radius: 20px;
        border: 1px solid rgba(0,0,0,0.06);
        box-shadow:
          0 0 0 1px rgba(0,0,0,0.03),
          0 4px 12px rgba(0,0,0,0.04),
          0 16px 40px rgba(0,0,0,0.08);
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        color: ${text};
        animation: slide-up 0.35s cubic-bezier(0.16, 1, 0.3, 1);
        box-sizing: border-box;
      }

      .logo-title {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 18px;
        font: 700 20px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        color: ${text};
        letter-spacing: -0.4px;
      }
      .logo-emoji {
        font-size: 24px;
      }

      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 16px;
      }

      .badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: linear-gradient(135deg, ${accentColor}10, ${accentColor}1a);
        color: ${accentColor};
        font-weight: 600;
        font-size: 13px;
        padding: 6px 14px;
        border-radius: 20px;
        border: 1px solid ${accentColor}20;
      }

      .badge-icon {
        font-size: 15px;
      }

      .mic-btn {
        all: unset;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 38px;
        height: 38px;
        border-radius: 12px;
        background: ${inputBg};
        border: 1px solid ${border};
        color: ${textSoft};
        transition: all 0.2s ease;
      }
      .mic-btn:hover {
        background: ${accentColor}0d;
        border-color: ${accentColor}33;
        color: ${accentColor};
        transform: scale(1.04);
      }
      .mic-btn.recording {
        background: linear-gradient(135deg, #EF4444, #DC2626);
        border-color: transparent;
        color: #fff;
        animation: mic-pulse 1.2s ease-in-out infinite;
      }
      .mic-btn:disabled {
        cursor: not-allowed;
        opacity: 0.4;
      }

      .description {
        display: block;
        width: 100%;
        min-height: 100px;
        padding: 14px 16px;
        border: 1.5px solid ${border};
        border-radius: 14px;
        background: ${inputBg};
        color: ${text};
        font-size: 15px;
        line-height: 1.5;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        resize: none;
        outline: none;
        box-sizing: border-box;
        transition: border-color 0.2s ease, box-shadow 0.2s ease;
      }
      .description::placeholder {
        color: #a1a1aa;
      }
      .description:focus {
        border-color: #4F46E5;
        box-shadow: 0 0 0 3px rgba(79,70,229,0.08);
      }
      .description.shake {
        animation: shake 0.4s ease-in-out;
      }

      .interim {
        font-size: 13px;
        color: #a1a1aa;
        min-height: 18px;
        padding: 6px 4px 2px;
        font-style: italic;
      }

      .error {
        font-size: 13px;
        color: #EF4444;
        padding: 8px 4px;
        font-weight: 500;
      }

      .submit-btn {
        all: unset;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        width: 100%;
        padding: 14px;
        margin-top: 14px;
        background: linear-gradient(135deg, #4F46E5, #6366F1);
        color: #fff;
        font: 600 15px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        border-radius: 14px;
        text-align: center;
        transition: all 0.2s ease;
        box-sizing: border-box;
        box-shadow: 0 2px 8px rgba(79,70,229,0.25);
      }
      .submit-btn:hover:not(:disabled) {
        background: linear-gradient(135deg, #4338CA, #4F46E5);
        box-shadow: 0 4px 16px rgba(79,70,229,0.35);
        transform: translateY(-1px);
      }
      .submit-btn:active:not(:disabled) {
        transform: translateY(0);
        box-shadow: 0 1px 4px rgba(79,70,229,0.2);
      }
      .submit-btn:disabled {
        opacity: 0.7;
        cursor: not-allowed;
      }
      .submit-icon {
        font-size: 16px;
      }

      .spinner {
        display: inline-block;
        width: 16px;
        height: 16px;
        border: 2px solid rgba(255,255,255,0.3);
        border-top-color: #fff;
        border-radius: 50%;
        animation: spin 0.6s linear infinite;
      }

      @keyframes fade-in {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      @keyframes slide-up {
        from { transform: translate(-50%, 100%) scale(0.96); opacity: 0; }
        to { transform: translate(-50%, 0) scale(1); opacity: 1; }
      }
      @keyframes mic-pulse {
        0%, 100% { box-shadow: 0 0 0 0 rgba(239,68,68,0.4); }
        50% { box-shadow: 0 0 0 10px rgba(239,68,68,0); }
      }
      @keyframes shake {
        0%, 100% { transform: translateX(0); }
        20% { transform: translateX(-6px); }
        40% { transform: translateX(6px); }
        60% { transform: translateX(-4px); }
        80% { transform: translateX(4px); }
      }
      @keyframes spin {
        to { transform: rotate(360deg); }
      }
    `;
  }
})();
