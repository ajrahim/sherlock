# Sherlock — Chrome Extension

> Right-click any element to report bugs, features, improvements, and design updates — powered by AI.

## What It Does

Sherlock lets anyone on your team — QA, product, design, engineering, stakeholders — report issues directly from the browser. A single right-click opens a sleek panel with voice or typed input. The extension captures a screenshot with a visual marker, element metadata, and page context, then sends everything to a middleware server. The middleware forwards the report to an **Agent Builder** agent for triage, creates a **JIRA ticket**, indexes it in **Elasticsearch**, and can dispatch an auto-fix — all without the user leaving the page.

## How It Works

```
 Browser                    Middleware                     Services
┌──────────────┐           ┌──────────────┐           ┌─────────────────┐
│ 1. Right-click│  POST    │              │           │  Agent Builder   │
│    element    │─────────▶│  /api/v1/     │──────────▶│  (sherlock-agent)│
│ 2. Place      │          │   report     │           │  Triages issue   │
│    marker    │           │              │           └─────────────────┘
│ 3. Capture    │          │  Orchestrates│           ┌─────────────────┐
│    screenshot │          │  all services│──────────▶│  JIRA            │
│ 4. Describe   │          │              │           │  (lightedit)     │
│    issue     │           │              │           │  Creates ticket  │
│ 5. Submit     │◀─────────│  Returns     │           └─────────────────┘
│              │  201/207  │  reportId +  │           ┌─────────────────┐
│ 6. Poll for   │          │  ticketId    │──────────▶│  Elasticsearch   │
│    status    │──────────▶│  /report/    │           │  Indexes report  │
│              │◀─────────│  :id/status  │           └─────────────────┘
│ 7. Notify     │          │              │
│    user      │           └──────────────┘
└──────────────┘
```

### Step-by-step

1. **Right-click** any element on a web page and choose an issue type from the **Sherlock** context menu.
2. The extension **highlights the element** with a pulsing red marker and **captures a screenshot**.
3. A bottom-sheet modal slides up — type a description or use the **🎙️ mic** for voice input.
4. Click **🔥 Fix** to submit. The extension builds a payload with the description, screenshot, element metadata (selector, bounding box, computed styles, attributes), page info (URL, title, viewport, user agent), and sends it to the middleware.
5. The **middleware** forwards the report to **Agent Builder** for AI triage, creates a **JIRA ticket**, and indexes everything in **Elasticsearch**.
6. The extension receives a `reportId` (and optionally a `ticketId`) and begins **polling** the middleware for status updates.
7. When the agent finishes (fix applied or failed), a **Chrome notification** appears. Clicking it opens the JIRA ticket.

## Installation

1. Open **chrome://extensions** in Chrome.
2. Enable **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked** and select the project folder.
4. The Sherlock icon will appear in your toolbar.

## Configuration

1. Right-click the Sherlock icon → **Options** (or go to the extension details page and click "Extension options").
2. Fill in:
   - **Middleware URL** — the middleware server URL (defaults to the production endpoint)
   - **API Key** _(optional)_ — Bearer token for authentication (a default is built in)
3. Toggle **Notification Sounds** and choose a **Voice Language** as needed.
4. Click **Test Connection** to verify the middleware is reachable.
5. Save.

## Usage

1. Navigate to any web page.
2. **Right-click** the element you want to report.
3. Select **Sherlock** → choose an issue type:
   - 🐛 **Create Bug**
   - ✨ **Create Feature**
   - 🔧 **Create Improvement**
   - 🎨 **Design Update**
4. A panel slides up from the bottom. Describe the issue by typing or using the 🎙️ voice button.
5. Click **🔥 Fix** to submit.
6. A toast confirms submission. A Chrome notification fires when the agent completes triage.

## File Structure

```
Sherlock/
├── manifest.json          # Manifest V3 configuration
├── config.js              # Central configuration (routes, keys, defaults)
├── background.js          # Service worker: menus, screenshots, submit, polling
├── content.js             # Content script: element detection, marker, modal, voice
├── content.css            # Host page styles for injected containers
├── modal.html/.css/.js    # Modal UI (web-accessible resource)
├── options.html/.js       # Settings page with Test Connection
├── utils/
│   ├── api.js             # Middleware API client (submit, status, health)
│   ├── screenshot.js      # Screenshot capture & marker compositing
│   ├── element-inspector.js  # Element metadata extraction
│   └── speech.js          # Web Speech API wrapper
├── icons/
│   ├── sherlock-16.png
│   ├── sherlock-48.png
│   └── sherlock-128.png
└── README.md
```

## Architecture

| Layer              | Role                                                                                                                                                                             |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Content Script** | Detects right-clicked element, places a pulsing marker, captures & composites a screenshot, opens a Shadow DOM modal with voice input, builds the report payload                 |
| **Service Worker** | Registers context menus, relays screenshot capture, submits reports with exponential backoff (retry on 5xx), stores active reports, polls for status, fires Chrome notifications |
| **Config**         | Single `config.js` loaded via `importScripts` — all routes, storage keys, defaults, network settings, issue types, and UI constants in one place                                 |
| **Middleware**     | External server that orchestrates Agent Builder, JIRA, and Elasticsearch behind `/api/v1/report`                                                                                 |

## Tech Stack

- **Manifest V3** — service worker, no background pages
- **Shadow DOM** — all injected UI is style-isolated (closed mode)
- **Web Speech API** — real-time voice transcription with interim results
- **Vanilla JS** — no frameworks, no build step
- **Chrome APIs** — contextMenus, tabs, scripting, notifications, storage

## License

Private — internal use only.
