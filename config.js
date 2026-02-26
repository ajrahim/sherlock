// ============================================================
// Sherlock — Configuration
// Central place for all constants, routes, keys & defaults.
// ============================================================

const SHERLOCK_CONFIG = {
  // ---- Extension metadata ----
  version: "1.0.0",
  name: "Sherlock",

  // ---- API routes (appended to the Middleware URL) ----
  routes: {
    submitReport: "/api/v1/report",
    reportStatus: "/api/v1/report", // + /:reportId/status
    activeReports: "/api/v1/reports/active",
    health: "/health",
  },

  // ---- chrome.storage key names ----
  storageKeys: {
    middlewareUrl: "middlewareUrl",
    apiKey: "apiKey",
    notificationSounds: "notificationSounds",
    voiceLanguage: "voiceLanguage",
    activeReports: "activeReports",
  },

  // ---- Default values for settings ----
  defaults: {
    middlewareUrl:
      "url for your middleware goes here, e.g. https://sherlock-middleware.example.com",
    apiKey: "enter your api key here...",
    notificationSounds: true,
    voiceLanguage: "en-US",
  },

  // ---- Network ----
  network: {
    requestTimeoutMs: 30000,
    maxRetries: 3,
    retryBaseMs: 1000, // exponential backoff base
  },

  // ---- Polling ----
  polling: {
    intervalMs: 30000,
  },

  // ---- Issue types ----
  issueTypes: {
    bug: { icon: "🐛", label: "Bug", color: "#EF4444" },
    feature: { icon: "✨", label: "Feature", color: "#8B5CF6" },
    improvement: { icon: "🔧", label: "Improvement", color: "#F59E0B" },
    design_update: { icon: "🎨", label: "Design Update", color: "#3B82F6" },
  },

  // ---- Context menu IDs → issue types ----
  menuItems: [
    { id: "sherlock-bug", title: "🐛 Create Bug", issueType: "bug" },
    {
      id: "sherlock-feature",
      title: "✨ Create Feature",
      issueType: "feature",
    },
    {
      id: "sherlock-improvement",
      title: "🔧 Create Improvement",
      issueType: "improvement",
    },
    {
      id: "sherlock-design",
      title: "🎨 Design Update",
      issueType: "design_update",
    },
  ],

  // ---- UI ----
  ui: {
    primaryColor: "#4F46E5",
    primaryHover: "#4338CA",
    toastDurationMs: 5000,
    markerSize: 40,
    modalMaxWidth: 480,
    fontStack: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },
};

// Make available everywhere — works in service workers, content scripts, and pages
if (typeof globalThis !== "undefined") {
  globalThis.SHERLOCK_CONFIG = SHERLOCK_CONFIG;
}
