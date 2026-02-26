// ============================================================
// Sherlock — Web Speech API Wrapper
// Provides voice-to-text via SpeechRecognition.
// ============================================================

class SherlockSpeech {
  constructor() {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    this.supported = !!SpeechRecognition;
    this.recognition = this.supported ? new SpeechRecognition() : null;
    this.isRecording = false;
    this.onInterim = null; // callback(interimText)
    this.onFinal = null; // callback(finalText)
    this.onStateChange = null; // callback(isRecording)

    if (this.recognition) {
      this.recognition.continuous = true;
      this.recognition.interimResults = true;
      this.recognition.lang = "en-US";

      this.recognition.onresult = (event) => {
        let interimTranscript = "";
        let finalTranscript = "";

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += transcript;
          } else {
            interimTranscript += transcript;
          }
        }

        if (finalTranscript && this.onFinal) {
          this.onFinal(finalTranscript);
        }
        if (interimTranscript && this.onInterim) {
          this.onInterim(interimTranscript);
        }
      };

      this.recognition.onerror = (event) => {
        console.warn("[Sherlock Speech] Error:", event.error);
        if (
          event.error === "not-allowed" ||
          event.error === "service-not-allowed"
        ) {
          this.stop();
        }
      };

      this.recognition.onend = () => {
        // If still supposed to be recording, restart (browser may auto-stop)
        if (this.isRecording) {
          try {
            this.recognition.start();
          } catch {
            this.isRecording = false;
            if (this.onStateChange) this.onStateChange(false);
          }
        }
      };
    }
  }

  /**
   * Set the recognition language.
   * @param {string} lang e.g. "en-US"
   */
  setLanguage(lang) {
    if (this.recognition) {
      this.recognition.lang = lang;
    }
  }

  /**
   * Toggle recording on/off.
   * @returns {boolean} new recording state
   */
  toggle() {
    if (!this.supported) return false;
    if (this.isRecording) {
      this.stop();
    } else {
      this.start();
    }
    return this.isRecording;
  }

  start() {
    if (!this.supported || this.isRecording) return;
    try {
      this.recognition.start();
      this.isRecording = true;
      if (this.onStateChange) this.onStateChange(true);
    } catch (err) {
      console.error("[Sherlock Speech] Could not start:", err);
    }
  }

  stop() {
    if (!this.supported) return;
    this.isRecording = false;
    try {
      this.recognition.stop();
    } catch {
      // ignore
    }
    if (this.onStateChange) this.onStateChange(false);
  }
}

if (typeof window !== "undefined") {
  window.SherlockSpeech = SherlockSpeech;
}
