// ============================================================
// Sherlock — Screenshot Utility
// Captures visible tab and composites a marker onto the image.
// ============================================================

const ScreenshotUtil = {
  /**
   * Request a screenshot from the background service worker.
   * @returns {Promise<string>} base64 PNG data URL
   */
  capture() {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(
        { action: "capture-screenshot" },
        (response) => {
          if (chrome.runtime.lastError) {
            return reject(new Error(chrome.runtime.lastError.message));
          }
          if (response?.success) {
            resolve(response.dataUrl);
          } else {
            reject(new Error(response?.error || "Screenshot capture failed"));
          }
        },
      );
    });
  },

  /**
   * Composite the marker indicator onto the screenshot.
   * @param {string} screenshotDataUrl - base64 data URL of the screenshot
   * @param {object} boundingBox - { x, y, width, height } of the target element
   * @param {number} dpr - device pixel ratio
   * @returns {Promise<string>} base64 PNG with the marker drawn
   */
  async compositeMarker(screenshotDataUrl, boundingBox, dpr = 1) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = img.width;
          canvas.height = img.height;

          const ctx = canvas.getContext("2d");
          // Draw original screenshot
          ctx.drawImage(img, 0, 0);

          // Scale bounding box by DPR
          const x = boundingBox.x * dpr;
          const y = boundingBox.y * dpr;
          const w = boundingBox.width * dpr;
          const h = boundingBox.height * dpr;

          // Draw a red marker ring around the element
          const centerX = x + w / 2;
          const centerY = y + h / 2;
          const radius = Math.max(w, h) / 2 + 10 * dpr;

          // Outer glow
          ctx.beginPath();
          ctx.arc(centerX, centerY, radius + 4 * dpr, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(255, 68, 68, 0.3)";
          ctx.lineWidth = 8 * dpr;
          ctx.stroke();

          // Main ring
          ctx.beginPath();
          ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
          ctx.strokeStyle = "#ff4444";
          ctx.lineWidth = 3 * dpr;
          ctx.stroke();

          // Crosshair lines
          const crossLen = 8 * dpr;
          ctx.strokeStyle = "#ff4444";
          ctx.lineWidth = 2 * dpr;

          // Top
          ctx.beginPath();
          ctx.moveTo(centerX, centerY - radius - crossLen);
          ctx.lineTo(centerX, centerY - radius + crossLen);
          ctx.stroke();
          // Bottom
          ctx.beginPath();
          ctx.moveTo(centerX, centerY + radius - crossLen);
          ctx.lineTo(centerX, centerY + radius + crossLen);
          ctx.stroke();
          // Left
          ctx.beginPath();
          ctx.moveTo(centerX - radius - crossLen, centerY);
          ctx.lineTo(centerX - radius + crossLen, centerY);
          ctx.stroke();
          // Right
          ctx.beginPath();
          ctx.moveTo(centerX + radius - crossLen, centerY);
          ctx.lineTo(centerX + radius + crossLen, centerY);
          ctx.stroke();

          resolve(canvas.toDataURL("image/png"));
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error("Failed to load screenshot image"));
      img.src = screenshotDataUrl;
    });
  },
};

if (typeof window !== "undefined") {
  window.SherlockScreenshot = ScreenshotUtil;
}
