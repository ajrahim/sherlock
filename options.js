// ============================================================
// Sherlock — Options Page Logic
// ============================================================

(() => {
  "use strict";

  const KEYS = globalThis.SHERLOCK_CONFIG.storageKeys;
  const DEFAULTS = globalThis.SHERLOCK_CONFIG.defaults;
  const CFG = globalThis.SHERLOCK_CONFIG;

  const endpointInput = document.getElementById("endpoint");
  const apiKeyInput = document.getElementById("apiKey");
  const notifSoundsInput = document.getElementById("notifSounds");
  const voiceLangSelect = document.getElementById("voiceLang");
  const saveBtn = document.getElementById("save-btn");
  const statusEl = document.getElementById("status");
  const testBtn = document.getElementById("test-btn");
  const connStatus = document.getElementById("conn-status");

  // ---- Load saved settings ----
  chrome.storage.sync.get(
    [
      KEYS.middlewareUrl,
      KEYS.apiKey,
      KEYS.notificationSounds,
      KEYS.voiceLanguage,
    ],
    (settings) => {
      endpointInput.value =
        settings[KEYS.middlewareUrl] || DEFAULTS.middlewareUrl;
      apiKeyInput.value = settings[KEYS.apiKey] || DEFAULTS.apiKey;
      notifSoundsInput.checked =
        settings[KEYS.notificationSounds] !== undefined
          ? settings[KEYS.notificationSounds]
          : DEFAULTS.notificationSounds;
      voiceLangSelect.value =
        settings[KEYS.voiceLanguage] || DEFAULTS.voiceLanguage;
    },
  );

  // ---- Save ----
  saveBtn.addEventListener("click", () => {
    const data = {
      [KEYS.middlewareUrl]:
        endpointInput.value.trim() || DEFAULTS.middlewareUrl,
      [KEYS.apiKey]: apiKeyInput.value.trim(),
      [KEYS.notificationSounds]: notifSoundsInput.checked,
      [KEYS.voiceLanguage]: voiceLangSelect.value,
    };

    chrome.storage.sync.set(data, () => {
      statusEl.classList.add("visible");
      setTimeout(() => statusEl.classList.remove("visible"), 2500);
    });
  });

  // ---- Test Connection ----
  testBtn.addEventListener("click", async () => {
    testBtn.disabled = true;
    testBtn.textContent = "Testing…";
    connStatus.className = "conn-status";
    connStatus.textContent = "";

    const base = (endpointInput.value.trim() || DEFAULTS.middlewareUrl).replace(
      /\/+$/,
      "",
    );
    const apiKey = apiKeyInput.value.trim();

    const headers = { "Content-Type": "application/json" };
    if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        CFG.network.requestTimeoutMs,
      );

      const res = await fetch(`${base}${CFG.routes.health}`, {
        headers,
        signal: controller.signal,
      });
      clearTimeout(timeout);

      const data = await res.json();

      if (res.ok && data.status === "ok") {
        connStatus.textContent = "✅ Connected to Sherlock middleware";
        connStatus.className = "conn-status visible ok";
      } else {
        connStatus.textContent = `⚠️ Server responded but status: ${data.status || res.status}`;
        connStatus.className = "conn-status visible err";
      }
    } catch (err) {
      const msg =
        err.name === "AbortError"
          ? "Connection timed out"
          : err.message || "Cannot reach middleware";
      connStatus.textContent = `❌ ${msg}`;
      connStatus.className = "conn-status visible err";
    } finally {
      testBtn.disabled = false;
      testBtn.textContent = "Test Connection";
    }
  });
})();
