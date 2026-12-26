(function () {
  "use strict";

  const root = (window.Chatsonal = window.Chatsonal || {});
  root.sites = root.sites || {};

  const config = root.config;
  if (!config) {
    return;
  }

  const siteCfg = config.sites.gemini;
  const winterCfg = config.winter;
  const themeCfg = config.theme;

  function parseRgbaLuminance(colorStr) {
    if (!colorStr) {
      return null;
    }
    const match = colorStr.match(/rgba?\(([^)]+)\)/);
    if (!match) {
      return null;
    }
    const parts = match[1].split(",").map((part) => parseFloat(part.trim()));
    if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) {
      return null;
    }
    const alpha = parts.length >= 4 && Number.isFinite(parts[3]) ? parts[3] : 1;
    if (alpha < themeCfg.transparentAlphaThreshold) {
      return null;
    }
    return (
      parts[0] * themeCfg.luminanceWeightR +
      parts[1] * themeCfg.luminanceWeightG +
      parts[2] * themeCfg.luminanceWeightB
    );
  }

  function detectDarkMode(sampleElement) {
    const candidates = [sampleElement, document.body, document.documentElement];
    for (let i = 0; i < candidates.length; i += 1) {
      let el = candidates[i];
      while (el) {
        const lum = parseRgbaLuminance(window.getComputedStyle(el).backgroundColor);
        if (lum !== null) {
          return lum < themeCfg.darkLuminanceThreshold;
        }
        el = el.parentElement;
      }
    }
    return window.matchMedia(themeCfg.darkColorSchemeQuery).matches;
  }

  /**
   * Verified selectors from live inspection of gemini.google.com (zero-state view).
   * Greeting text is intentionally omitted so snow can pass in front of it.
   *
   * Note: `messages` is left empty until an active chat conversation is inspected.
   */
  const SELECTORS = {
    inputBox: [
      "input-area-v2",
      "input-area-v2 fieldset",
      "input-area-v2 fieldset > div",
    ],
    sidebar: [
      "bard-sidenav",
      "side-navigation-content",
    ],
    topBar: [
      "top-bar-actions",
      "chat-app-side-nav-menu-button",
    ],
    buttons: [
      "temp-chat-button",
      "desktop-get-app-button",
      "gem-button button",
      "gem-icon-button button",
      "suggestion button.card-button",
      "chat-spark-toggle gem-segmented-button button",
      "#gb a",
      "#gb button",
    ],
    messages: [],
  };

  function isElementVisible(el, rect, viewportWidth, viewportHeight) {
    if (rect.width < siteCfg.minElementSizePx || rect.height < siteCfg.minElementSizePx) {
      return false;
    }
    if (
      rect.right <= 0 ||
      rect.bottom <= 0 ||
      rect.left >= viewportWidth ||
      rect.top >= viewportHeight
    ) {
      return false;
    }
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
      return false;
    }
    return true;
  }

  function toMaskRect(rect, padLeft, padTop, padRight, padBottom, radius, viewportWidth, viewportHeight) {
    const left = Math.max(0, rect.left - padLeft);
    const top = Math.max(0, rect.top - padTop);
    const right = Math.min(viewportWidth, rect.right + padRight);
    const bottom = Math.min(viewportHeight, rect.bottom + padBottom);
    const width = right - left;
    const height = bottom - top;
    if (width <= 0 || height <= 0) {
      return null;
    }
    return { left, top, right, bottom, width, height, radius };
  }

  function collectRects(selectors, pad, radius, viewportWidth, viewportHeight, out) {
    if (!selectors || selectors.length === 0) {
      return;
    }
    const selector = selectors.join(",");
    const nodes = document.querySelectorAll(selector);
    for (let i = 0; i < nodes.length; i += 1) {
      const el = nodes[i];
      const rect = el.getBoundingClientRect();
      if (!isElementVisible(el, rect, viewportWidth, viewportHeight)) {
        continue;
      }
      const maskRect = toMaskRect(rect, pad, pad, pad, pad, radius, viewportWidth, viewportHeight);
      if (maskRect) {
        out.push(maskRect);
      }
    }
  }

  function findInputEntry(selectors, viewportWidth, viewportHeight) {
    if (!selectors || selectors.length === 0) {
      return null;
    }
    // Check selectors in priority order so the inner visible pill wins over outer wrappers.
    for (let s = 0; s < selectors.length; s += 1) {
      const nodes = document.querySelectorAll(selectors[s]);
      for (let i = 0; i < nodes.length; i += 1) {
        const el = nodes[i];
        const rect = el.getBoundingClientRect();
        if (!isElementVisible(el, rect, viewportWidth, viewportHeight)) {
          continue;
        }
        const style = window.getComputedStyle(el);
        const parsedRadius = parseFloat(style.borderTopLeftRadius);
        const rawRadius = Number.isFinite(parsedRadius) && parsedRadius > 0
          ? parsedRadius
          : winterCfg.inputCornerRadiusPx;
        // Clamp pill radii (e.g. 9999px or 40px on a 64px box) to the exact semicircle radius.
        const radius = Math.min(rawRadius, rect.width / 2, rect.height / 2);
        const maskRect = toMaskRect(
          rect,
          winterCfg.inputMaskPaddingX,
          winterCfg.inputMaskPaddingTop,
          winterCfg.inputMaskPaddingX,
          winterCfg.inputMaskPaddingBottom,
          radius,
          viewportWidth,
          viewportHeight
        );
        if (maskRect) {
          return { element: el, rect: maskRect };
        }
      }
    }
    return null;
  }

  const geminiSite = {
    observer: null,
    onChange: null,
    _boundNotify: null,

    matches(hostname) {
      return hostname === siteCfg.hostname;
    },

    attach(onChange) {
      this.detach();
      this.onChange = onChange;
      this._boundNotify = () => {
        if (this.onChange) {
          this.onChange();
        }
      };

      const target = document.body || document.documentElement;
      if (target && typeof MutationObserver === "function") {
        this.observer = new MutationObserver(this._boundNotify);
        this.observer.observe(target, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["class", "style", "aria-expanded", "hidden"],
        });
      }

      window.addEventListener("scroll", this._boundNotify, { capture: true, passive: true });
      window.addEventListener("resize", this._boundNotify, { passive: true });
      document.addEventListener("transitionend", this._boundNotify, { passive: true });
    },

    detach() {
      if (this.observer) {
        this.observer.disconnect();
        this.observer = null;
      }
      if (this._boundNotify) {
        window.removeEventListener("scroll", this._boundNotify, { capture: true });
        window.removeEventListener("resize", this._boundNotify);
        document.removeEventListener("transitionend", this._boundNotify);
        this._boundNotify = null;
      }
      this.onChange = null;
    },

    getInputRect(viewportWidth, viewportHeight) {
      const entry = findInputEntry(SELECTORS.inputBox, viewportWidth, viewportHeight);
      return entry ? entry.rect : null;
    },

    getLayout(viewportWidth, viewportHeight) {
      const overlayRects = [];
      collectRects(
        SELECTORS.sidebar,
        siteCfg.sidebarPaddingPx,
        siteCfg.sidebarCornerRadiusPx,
        viewportWidth,
        viewportHeight,
        overlayRects
      );
      collectRects(
        SELECTORS.topBar,
        siteCfg.topBarPaddingPx,
        siteCfg.topBarCornerRadiusPx,
        viewportWidth,
        viewportHeight,
        overlayRects
      );
      collectRects(
        SELECTORS.messages,
        siteCfg.messagePaddingPx,
        siteCfg.messageCornerRadiusPx,
        viewportWidth,
        viewportHeight,
        overlayRects
      );
      collectRects(
        SELECTORS.buttons,
        siteCfg.buttonPaddingPx,
        siteCfg.buttonCornerRadiusPx,
        viewportWidth,
        viewportHeight,
        overlayRects
      );

      const inputEntry = findInputEntry(SELECTORS.inputBox, viewportWidth, viewportHeight);
      const landRect = inputEntry ? inputEntry.rect : null;
      // Skip buttons sitting inside the input pill so they never slice snow cap or balls.
      const filteredOverlays = landRect
        ? overlayRects.filter(
            (r) =>
              !(
                r.left >= landRect.left &&
                r.right <= landRect.right &&
                r.top >= landRect.top &&
                r.bottom <= landRect.bottom
              )
          )
        : overlayRects;
      const excludeRects = landRect ? filteredOverlays.concat([landRect]) : filteredOverlays;
      const isDarkMode = detectDarkMode(inputEntry ? inputEntry.element : null);

      return {
        excludeRects,
        overlayRects: filteredOverlays,
        landRect,
        isDarkMode,
      };
    },
  };

  root.sites.gemini = geminiSite;
})();
