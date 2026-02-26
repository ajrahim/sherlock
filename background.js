// ============================================================
// Sherlock — Background Service Worker (Manifest V3)
// ============================================================

importScripts("config.js");

const CFG = globalThis.SHERLOCK_CONFIG;
const KEYS = CFG.storageKeys;

// ------ Context Menu Registration ------
chrome.runtime.onInstalled.addListener(() => {
  // Parent menu
  chrome.contextMenus.create({
    id: "sherlock-parent",
    title: CFG.name,
    contexts: ["all"],
  });

  // Child items from config
  CFG.menuItems.forEach((item) => {
    chrome.contextMenus.create({
      id: item.id,
      parentId: "sherlock-parent",
      title: item.title,
      contexts: ["all"],
    });
  });
});

// Map menu-item IDs → issue types (built from config)
const MENU_ID_TO_TYPE = Object.fromEntries(
  CFG.menuItems.map((m) => [m.id, m.issueType]),
);

// ------ Context Menu Click Handler ------
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const issueType = MENU_ID_TO_TYPE[info.menuItemId];
  if (!issueType || !tab?.id) return;

  try {
    // Tell the content script which issue type was chosen
    await chrome.tabs.sendMessage(tab.id, {
      action: "sherlock-open",
      issueType,
    });
  } catch (err) {
    console.error("[Sherlock] Failed to message content script:", err);
  }
});

// ------ Message Listener (from content script) ------
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "capture-screenshot") {
    handleScreenshotCapture(sender.tab)
      .then((dataUrl) => sendResponse({ success: true, dataUrl }))
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true; // keep channel open for async response
  }

  if (message.action === "submit-report") {
    handleSubmitReport(message.payload)
      .then((result) => sendResponse({ success: true, data: result }))
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true;
  }

  // Content script tells us a ticket was created — store & poll
  if (message.type === "TICKET_CREATED" && message.data) {
    const { reportId, ticketId, ticketUrl } = message.data;

    chrome.notifications.create(`sherlock-created-${reportId}`, {
      type: "basic",
      iconUrl: "icons/sherlock-128.png",
      title: `🔍 ${ticketId || "Report"} Created`,
      message: ticketId
        ? `${ticketId} submitted. Auto-fix in progress.`
        : `Report submitted. Waiting for triage.`,
      priority: 2,
    });

    storeActiveReport(reportId, ticketId, ticketUrl);
    return false;
  }
});

// ------ Screenshot Capture ------
async function handleScreenshotCapture(tab) {
  if (!tab?.windowId) throw new Error("No active tab to capture");
  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
    format: "png",
  });
  return dataUrl;
}

// ------ Submit Report to Middleware ------
async function handleSubmitReport(payload) {
  const settings = await chrome.storage.sync.get([
    KEYS.middlewareUrl,
    KEYS.apiKey,
  ]);

  const base = (
    settings[KEYS.middlewareUrl] || CFG.defaults.middlewareUrl
  ).replace(/\/+$/, "");
  const apiKey = settings[KEYS.apiKey] || CFG.defaults.apiKey || "";

  const url = `${base}${CFG.routes.submitReport}`;

  // Build headers — omit Authorization if no key
  const headers = { "Content-Type": "application/json" };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

  // Exponential backoff — max retries on 5xx
  let lastError;
  for (let attempt = 0; attempt < CFG.network.maxRetries; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        CFG.network.requestTimeoutMs,
      );

      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      // 201 = success, 207 = partial success (triage ok, JIRA failed)
      if (response.ok || response.status === 207) {
        const data = await response.json();
        return data;
      }

      if (response.status >= 500) {
        lastError = new Error(`Server error: ${response.status}`);
        await sleep(Math.pow(2, attempt) * CFG.network.retryBaseMs);
        continue;
      }

      // 4xx — don't retry
      const errData = await response.json().catch(() => null);
      throw new Error(
        (errData && (errData.error || errData.message)) ||
          `Request failed (${response.status})`,
      );
    } catch (err) {
      if (err.name === "AbortError") {
        lastError = new Error(
          `Request timed out (${CFG.network.requestTimeoutMs / 1000}s)`,
        );
      } else {
        lastError = err;
      }
      if (attempt < CFG.network.maxRetries - 1)
        await sleep(Math.pow(2, attempt) * CFG.network.retryBaseMs);
    }
  }
  throw lastError;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ============================
// Active Report Tracking & Polling
// Uses an object keyed by reportId (not an array).
// ============================

async function storeActiveReport(reportId, ticketId, ticketUrl) {
  if (!reportId) return;
  const { [KEYS.activeReports]: activeReports = {} } =
    await chrome.storage.local.get(KEYS.activeReports);
  activeReports[reportId] = {
    ticketId: ticketId || null,
    ticketUrl: ticketUrl || null,
    lastStatus: "pending_fix",
  };
  await chrome.storage.local.set({ [KEYS.activeReports]: activeReports });
  startPolling();
}

async function removeActiveReport(reportId) {
  const { [KEYS.activeReports]: activeReports = {} } =
    await chrome.storage.local.get(KEYS.activeReports);
  delete activeReports[reportId];
  await chrome.storage.local.set({ [KEYS.activeReports]: activeReports });
  if (Object.keys(activeReports).length === 0) stopPolling();
}

// ---- Polling loop ----
let pollTimer = null;

function startPolling() {
  if (pollTimer) return;
  pollTimer = setInterval(pollActiveReports, CFG.polling.intervalMs);
  pollActiveReports(); // immediate first check
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

async function pollActiveReports() {
  const settings = await chrome.storage.sync.get([
    KEYS.middlewareUrl,
    KEYS.apiKey,
  ]);
  const base = (
    settings[KEYS.middlewareUrl] || CFG.defaults.middlewareUrl
  ).replace(/\/+$/, "");
  const apiKey = settings[KEYS.apiKey] || CFG.defaults.apiKey || "";

  const { [KEYS.activeReports]: activeReports = {} } =
    await chrome.storage.local.get(KEYS.activeReports);
  const reportIds = Object.keys(activeReports);
  if (reportIds.length === 0) return stopPolling();

  const headers = {};
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

  for (const reportId of reportIds) {
    try {
      const url = `${base}${CFG.routes.reportStatus}/${reportId}/status`;
      const res = await fetch(url, { headers });

      if (res.status === 404) {
        // Report no longer exists on server — stop tracking
        await removeActiveReport(reportId);
        continue;
      }

      if (!res.ok) continue; // middleware down — skip this cycle

      const data = await res.json();
      const prev = activeReports[reportId].lastStatus;

      if (data.status !== prev) {
        activeReports[reportId].lastStatus = data.status;

        if (data.status === "fixed") {
          fireNotification(data, "fixed");
          await removeActiveReport(reportId);
        } else if (data.status === "failed") {
          fireNotification(data, "failed");
          await removeActiveReport(reportId);
        }
        // "in_progress" / "pending_fix" — keep polling
      }
    } catch {
      // Network error — skip this cycle silently
    }
  }

  // Persist any lastStatus updates
  await chrome.storage.local.set({ [KEYS.activeReports]: activeReports });
}

// ---- Notifications ----
function fireNotification(report, type) {
  const id = report.reportId || report.ticketId || "unknown";

  if (type === "fixed") {
    chrome.notifications.create(`sherlock-fixed-${id}`, {
      type: "basic",
      iconUrl: "icons/sherlock-128.png",
      title: `✅ ${report.ticketId || id} Fixed`,
      message: report.prUrl
        ? "Auto-fixed by Claude Code. PR ready for review."
        : "Issue has been resolved.",
      priority: 2,
    });
  } else if (type === "failed") {
    chrome.notifications.create(`sherlock-failed-${id}`, {
      type: "basic",
      iconUrl: "icons/sherlock-128.png",
      title: `❌ ${report.ticketId || id} Fix Failed`,
      message: "Auto-fix was unsuccessful. Manual intervention needed.",
      priority: 1,
    });
  }
}

// ---- Notification click → open JIRA ticket or PR ----
chrome.notifications.onClicked.addListener(async (notificationId) => {
  const reportId = notificationId
    .replace("sherlock-fixed-", "")
    .replace("sherlock-failed-", "")
    .replace("sherlock-created-", "");

  const { [KEYS.activeReports]: activeReports = {} } =
    await chrome.storage.local.get(KEYS.activeReports);
  const report = activeReports[reportId];

  if (report?.ticketUrl) {
    chrome.tabs.create({ url: report.ticketUrl });
  }
});

// ---- Restore polling on extension startup / service worker restart ----
chrome.runtime.onStartup.addListener(async () => {
  const { [KEYS.activeReports]: activeReports = {} } =
    await chrome.storage.local.get(KEYS.activeReports);
  if (Object.keys(activeReports).length > 0) startPolling();
});

// Also restore immediately when service worker loads (covers install + restart)
chrome.storage.local.get(KEYS.activeReports, (result) => {
  const reports = result[KEYS.activeReports];
  if (reports && Object.keys(reports).length > 0) startPolling();
});
