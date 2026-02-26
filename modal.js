// ============================================================
// Sherlock — Modal Logic
// Voice input, textarea handling, and submit flow.
// Used when modal.html is loaded as a standalone web-accessible
// resource (alternative to the Shadow DOM injection in content.js).
// ============================================================

(() => {
  "use strict";

  const modal = document.getElementById("sherlock-modal");
  const badgeIcon = document.getElementById("badge-icon");
  const badgeLabel = document.getElementById("badge-label");
  const micBtn = document.getElementById("mic-btn");
  const textarea = document.getElementById("description");
  const interimDisplay = document.getElementById("interim");
  const errorDisplay = document.getElementById("error");
  const submitBtn = document.getElementById("submit-btn");

  const ISSUE_CONFIG = {
    bug: { icon: "🐛", label: "Bug", color: "#EF4444" },
    feature: { icon: "✨", label: "Feature", color: "#8B5CF6" },
    improvement: { icon: "🔧", label: "Improvement", color: "#F59E0B" },
    design_update: { icon: "🎨", label: "Design Update", color: "#3B82F6" },
  };

  // ---- Receive config from parent (content script) ----
  window.addEventListener("message", (e) => {
    if (e.data?.type === "sherlock-init") {
      const { issueType } = e.data;
      const cfg = ISSUE_CONFIG[issueType];
      if (cfg) {
        badgeIcon.textContent = cfg.icon;
        badgeLabel.textContent = cfg.label;
        document.querySelector(".badge").style.color = cfg.color;
        document.querySelector(".badge").style.background = cfg.color + "18";
        textarea.placeholder = `Describe your ${cfg.label.toLowerCase()} here…`;
      }
    }
  });

  // ---- Auto-resize textarea ----
  textarea.addEventListener("input", () => {
    textarea.style.height = "auto";
    textarea.style.height = textarea.scrollHeight + "px";
  });

  // ---- Voice Input ----
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    micBtn.disabled = true;
    micBtn.title = "Voice input not supported in this browser";
  } else {
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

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
      console.warn("[Sherlock Modal] Speech error:", e.error);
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
  }

  // ---- Submit ----
  submitBtn.addEventListener("click", () => {
    const description = textarea.value.trim();
    if (!description) {
      textarea.classList.add("shake");
      setTimeout(() => textarea.classList.remove("shake"), 500);
      return;
    }

    submitBtn.disabled = true;
    submitBtn.innerHTML = `<span class="spinner"></span> Submitting…`;
    errorDisplay.style.display = "none";

    // Notify parent content script
    window.parent.postMessage({ type: "sherlock-submit", description }, "*");
  });

  // ---- Receive result from parent ----
  window.addEventListener("message", (e) => {
    if (e.data?.type === "sherlock-submit-result") {
      if (e.data.success) {
        // Parent will handle cleanup & toast
      } else {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<span class="submit-icon">🔥</span> Fix`;
        errorDisplay.textContent = `Failed: ${e.data.error}. Tap to retry.`;
        errorDisplay.style.display = "block";
      }
    }
  });
})();
