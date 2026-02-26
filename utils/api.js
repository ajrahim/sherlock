// ============================================================
// Sherlock — API Client Utility
// Single reusable client for all extension ↔ middleware comms.
// ============================================================

const SherlockAPI = (() => {
  const CFG = globalThis.SHERLOCK_CONFIG;
  const KEYS = CFG.storageKeys;

  /**
   * Build request headers. Omits Authorization if no API key is set.
   */
  function getHeaders(apiKey) {
    const headers = { "Content-Type": "application/json" };
    if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
    return headers;
  }

  /**
   * Core fetch wrapper — reads middleware URL + API key from storage,
   * applies timeout, parses JSON, and throws on non-ok responses.
   */
  async function request(method, path, body = null) {
    const settings = await chrome.storage.sync.get([
      KEYS.middlewareUrl,
      KEYS.apiKey,
    ]);
    const base = (
      settings[KEYS.middlewareUrl] || CFG.defaults.middlewareUrl
    ).replace(/\/+$/, "");
    const apiKey = settings[KEYS.apiKey] || CFG.defaults.apiKey || "";

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      CFG.network.requestTimeoutMs,
    );

    try {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: getHeaders(apiKey),
        signal: controller.signal,
        ...(body ? { body: JSON.stringify(body) } : {}),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        throw new Error(
          (data && (data.error || data.message)) || `HTTP ${res.status}`,
        );
      }

      return data;
    } finally {
      clearTimeout(timeout);
    }
  }

  // --- Public convenience wrappers ---
  return {
    request,
    submitReport: (report) => request("POST", CFG.routes.submitReport, report),
    getStatus: (reportId) =>
      request("GET", `${CFG.routes.reportStatus}/${reportId}/status`),
    getActive: () => request("GET", CFG.routes.activeReports),
    health: () => request("GET", CFG.routes.health),
  };
})();

if (typeof globalThis !== "undefined") {
  globalThis.SherlockAPI = SherlockAPI;
}
