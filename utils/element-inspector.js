// ============================================================
// Sherlock — Element Inspector Utility
// Extracts metadata from a DOM element for the report payload.
// ============================================================

const ElementInspector = {
  /**
   * Build a full metadata object for the given element.
   * @param {Element} el
   * @returns {object}
   */
  inspect(el) {
    if (!el) return null;

    return {
      tagName: el.tagName || "",
      id: el.id || "",
      className: typeof el.className === "string" ? el.className : "",
      textContent: (el.textContent || "").trim().slice(0, 200),
      selector: this.getUniqueSelector(el),
      boundingBox: this.getBoundingBox(el),
      computedStyles: this.getComputedStyles(el),
      attributes: this.getSpecialAttributes(el),
    };
  },

  /**
   * Build a unique CSS selector path for the element.
   */
  getUniqueSelector(el) {
    if (el.id) return `#${CSS.escape(el.id)}`;

    const parts = [];
    let current = el;

    while (current && current !== document.documentElement) {
      let selector = current.tagName.toLowerCase();

      if (current.id) {
        selector = `#${CSS.escape(current.id)}`;
        parts.unshift(selector);
        break;
      }

      if (current.className && typeof current.className === "string") {
        const classes = current.className
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .map((c) => `.${CSS.escape(c)}`)
          .join("");
        if (classes) selector += classes;
      }

      // Add nth-child for disambiguation
      const parent = current.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter(
          (s) => s.tagName === current.tagName,
        );
        if (siblings.length > 1) {
          const index = siblings.indexOf(current) + 1;
          selector += `:nth-child(${index})`;
        }
      }

      parts.unshift(selector);
      current = current.parentElement;
    }

    return parts.join(" > ");
  },

  /**
   * Get the bounding box relative to the viewport.
   */
  getBoundingBox(el) {
    const rect = el.getBoundingClientRect();
    return {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
  },

  /**
   * Extract a useful subset of computed styles.
   */
  getComputedStyles(el) {
    const computed = window.getComputedStyle(el);
    return {
      color: computed.color,
      backgroundColor: computed.backgroundColor,
      fontSize: computed.fontSize,
      display: computed.display,
      position: computed.position,
    };
  },

  /**
   * Extract data-testid, aria-label, and other useful attributes.
   */
  getSpecialAttributes(el) {
    const attrs = {};
    const interesting = [
      "data-testid",
      "aria-label",
      "role",
      "type",
      "name",
      "href",
      "src",
      "alt",
    ];
    interesting.forEach((name) => {
      const val = el.getAttribute(name);
      if (val != null) attrs[name] = val;
    });
    return attrs;
  },
};

// Export for use in content script (concatenated or imported)
if (typeof window !== "undefined") {
  window.SherlockElementInspector = ElementInspector;
}
