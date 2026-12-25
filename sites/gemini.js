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

  /**
   * Verified selectors for gemini.google.com.
   *
   * Intentionally left empty until the live page is inspected via Chrome DevTools
   * so no selectors are guessed. Greeting text must remain outside every group
   * so snow can pass in front of it.
   */
  const SELECTORS = {
    inputBox: [],
    sidebar: [],
    topBar: [],
    buttons: [],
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

  function findInputRect(selectors, viewportWidth, viewportHeight) {
    if (!selectors || selectors.length === 0) {
      return null;
    }
    const nodes = document.querySelectorAll(selectors.join(","));
    for (let i = 0; i < nodes.length; i += 1) {
      const el = nodes[i];
      const rect = el.getBoundingClientRect();
      if (!isElementVisible(el, rect, viewportWidth, viewportHeight)) {
        continue;
      }
      const style = window.getComputedStyle(el);
      const parsedRadius = parseFloat(style.borderTopLeftRadius);
      const radius = Number.isFinite(parsedRadius) && parsedRadius > 0
        ? parsedRadius
        : winterCfg.inputCornerRadiusPx;
      return toMaskRect(
        rect,
        winterCfg.inputMaskPaddingX,
        winterCfg.inputMaskPaddingTop,
        winterCfg.inputMaskPaddingX,
        winterCfg.inputMaskPaddingBottom,
        radius,
        viewportWidth,
        viewportHeight
      );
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

      const landRect = findInputRect(SELECTORS.inputBox, viewportWidth, viewportHeight);
      const excludeRects = landRect ? overlayRects.concat([landRect]) : overlayRects;

      return {
        excludeRects,
        overlayRects,
        landRect,
      };
    },
  };

  root.sites.gemini = geminiSite;
})();
