(function () {
  "use strict";

  const root = (window.Chatsonal = window.Chatsonal || {});

  /**
   * Manages the fixed full-viewport overlay canvas, DPR scaling,
   * requestAnimationFrame loop with clamped delta time, and pointer wind input.
   */
  class Engine {
    constructor(config) {
      this.config = config;
      this.canvasConfig = config.canvas;
      this.canvas = null;
      this.ctx = null;
      this.season = null;
      this.site = null;
      this.amount = config.amount.defaultCount;
      this.overrides = {};

      this.rafId = null;
      this.running = false;
      this.lastTimestamp = 0;

      this.width = this.canvasConfig.minViewportSizePx;
      this.height = this.canvasConfig.minViewportSizePx;
      this.dpr = 1;

      this.pointer = {
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        lastX: 0,
        lastY: 0,
        lastTime: 0,
        hasPrevious: false,
      };

      this.activePointerId = null;
      this.dragStartX = 0;
      this.dragStartY = 0;
      this.dragMoved = false;
      this.swallowClickUntil = 0;

      this.layout = {
        excludeRects: [],
        overlayRects: [],
        landRect: null,
        isDarkMode: true,
      };
      this.lastLayoutTime = 0;
      this.layoutDirty = true;

      this._onResize = this._handleResize.bind(this);
      this._onPointerDown = this._handlePointerDown.bind(this);
      this._onPointerMove = this._handlePointerMove.bind(this);
      this._onPointerUp = this._handlePointerUp.bind(this);
      this._onPointerLeave = this._handlePointerLeave.bind(this);
      this._onClickCapture = this._handleClickCapture.bind(this);
      this._onVisibilityChange = this._handleVisibilityChange.bind(this);
      this._onFrame = this._frame.bind(this);
    }

    setSite(site) {
      if (this.site && typeof this.site.detach === "function") {
        this.site.detach();
      }
      this.site = site || null;
      if (this.site && this.running && typeof this.site.attach === "function") {
        this.site.attach(() => {
          this.layoutDirty = true;
        });
      }
      this.layoutDirty = true;
    }

    setSeason(season) {
      this.season = season || null;
      if (this.season && typeof this.season.init === "function") {
        this.season.init(this._createEnv(0));
      }
      if (this.season && typeof this.season.setAmount === "function") {
        this.season.setAmount(this.amount, this._createEnv(0));
      }
    }

    setAmount(count) {
      const clamped = Math.max(
        this.config.amount.min,
        Math.min(this.config.amount.max, Math.round(count))
      );
      this.amount = clamped;
      if (this.season && typeof this.season.setAmount === "function") {
        this.season.setAmount(clamped, this._createEnv(performance.now()));
      }
    }

    setOverrides(overrides) {
      this.overrides = Object.assign({}, overrides || {});
      if (this.season && typeof this.season.setOverrides === "function") {
        this.season.setOverrides(this.overrides, this._createEnv(performance.now()));
      }
    }

    clearInteractive() {
      if (this.season && typeof this.season.clearSnowballs === "function") {
        this.season.clearSnowballs();
      }
    }

    isRunning() {
      return this.running;
    }

    start() {
      if (this.running) {
        return;
      }
      this._ensureCanvas();
      this._handleResize();

      if (this.site && typeof this.site.attach === "function") {
        this.site.attach(() => {
          this.layoutDirty = true;
        });
      }

      window.addEventListener("resize", this._onResize, { passive: true });
      window.addEventListener("pointerdown", this._onPointerDown, { capture: true });
      window.addEventListener("pointermove", this._onPointerMove, { capture: true });
      window.addEventListener("pointerup", this._onPointerUp, { capture: true });
      window.addEventListener("pointercancel", this._onPointerUp, { capture: true });
      window.addEventListener("pointerleave", this._onPointerLeave, { passive: true });
      window.addEventListener("click", this._onClickCapture, { capture: true });
      document.addEventListener("visibilitychange", this._onVisibilityChange);

      this.running = true;
      this.layoutDirty = true;
      this.lastTimestamp = 0;

      if (this.season && typeof this.season.init === "function") {
        this.season.init(this._createEnv(0));
      }
      if (this.season && typeof this.season.setAmount === "function") {
        this.season.setAmount(this.amount, this._createEnv(0));
      }

      this._scheduleFrame();
    }

    stop() {
      if (!this.running) {
        return;
      }
      this.running = false;

      if (this.rafId !== null) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }

      window.removeEventListener("resize", this._onResize);
      window.removeEventListener("pointerdown", this._onPointerDown, { capture: true });
      window.removeEventListener("pointermove", this._onPointerMove, { capture: true });
      window.removeEventListener("pointerup", this._onPointerUp, { capture: true });
      window.removeEventListener("pointercancel", this._onPointerUp, { capture: true });
      window.removeEventListener("pointerleave", this._onPointerLeave);
      window.removeEventListener("click", this._onClickCapture, { capture: true });
      document.removeEventListener("visibilitychange", this._onVisibilityChange);

      this.activePointerId = null;
      this.dragMoved = false;
      this.swallowClickUntil = 0;
      if (this.canvas) {
        this.canvas.style.pointerEvents = "none";
        this.canvas.style.cursor = "";
      }

      if (this.site && typeof this.site.detach === "function") {
        this.site.detach();
      }

      this._resetPointer();
      this._clearCanvas();
    }

    destroy() {
      this.stop();
      if (this.canvas && this.canvas.parentNode) {
        this.canvas.parentNode.removeChild(this.canvas);
      }
      this.canvas = null;
      this.ctx = null;
    }

    _ensureCanvas() {
      if (this.canvas && this.canvas.isConnected) {
        return;
      }
      const existing = document.getElementById(this.canvasConfig.id);
      if (existing instanceof HTMLCanvasElement) {
        this.canvas = existing;
      } else {
        const canvas = document.createElement("canvas");
        canvas.id = this.canvasConfig.id;
        canvas.setAttribute("aria-hidden", "true");
        canvas.style.position = "fixed";
        canvas.style.inset = "0";
        canvas.style.width = "100vw";
        canvas.style.height = "100vh";
        canvas.style.pointerEvents = "none";
        canvas.style.zIndex = String(this.canvasConfig.zIndex);
        canvas.style.display = "block";
        document.documentElement.appendChild(canvas);
        this.canvas = canvas;
      }
      this.ctx = this.canvas.getContext("2d");
    }

    _handleResize() {
      if (!this.canvas || !this.ctx) {
        return;
      }
      const minSize = this.canvasConfig.minViewportSizePx;
      this.width = Math.max(minSize, window.innerWidth);
      this.height = Math.max(minSize, window.innerHeight);
      this.dpr = Math.min(this.canvasConfig.maxDpr, window.devicePixelRatio || 1);

      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.layoutDirty = true;
    }

    _updatePointerVelocity(event) {
      const now = performance.now();
      const x = event.clientX;
      const y = event.clientY;

      if (this.pointer.hasPrevious) {
        const dt = (now - this.pointer.lastTime) / this.canvasConfig.msPerSecond;
        if (dt > 0 && dt <= this.canvasConfig.pointerMaxDtSeconds) {
          const rawVx = (x - this.pointer.lastX) / dt;
          const rawVy = (y - this.pointer.lastY) / dt;
          const blend = this.canvasConfig.pointerVelocitySmoothing;
          this.pointer.vx = this.pointer.vx + (rawVx - this.pointer.vx) * blend;
          this.pointer.vy = this.pointer.vy + (rawVy - this.pointer.vy) * blend;
        }
      }

      this.pointer.active = true;
      this.pointer.x = x;
      this.pointer.y = y;
      this.pointer.lastX = x;
      this.pointer.lastY = y;
      this.pointer.lastTime = now;
      this.pointer.hasPrevious = true;
      return now;
    }

    _handlePointerDown(event) {
      if (!this.running || !this.season || typeof this.season.handlePointerDown !== "function") {
        return;
      }
      // Only capture primary button / touch / pen.
      if (event.button !== 0 && event.pointerType === "mouse") {
        return;
      }
      if (this.activePointerId !== null) {
        return;
      }

      const now = performance.now();
      this._refreshLayoutIfNeeded(now);
      const env = this._createEnv(now);

      const claimed = this.season.handlePointerDown(event.clientX, event.clientY, env);
      if (!claimed) {
        return;
      }

      this.activePointerId = event.pointerId;
      this.dragStartX = event.clientX;
      this.dragStartY = event.clientY;
      this.dragMoved = false;

      this.pointer.active = true;
      this.pointer.x = event.clientX;
      this.pointer.y = event.clientY;
      this.pointer.lastX = event.clientX;
      this.pointer.lastY = event.clientY;
      this.pointer.lastTime = now;
      this.pointer.vx = 0;
      this.pointer.vy = 0;
      this.pointer.hasPrevious = true;

      if (this.canvas) {
        this.canvas.style.pointerEvents = "auto";
        this.canvas.style.cursor = "grabbing";
      }

      event.preventDefault();
      event.stopPropagation();
    }

    _handlePointerMove(event) {
      const now = this._updatePointerVelocity(event);

      if (this.activePointerId !== event.pointerId) {
        // Passive cursor-brush interaction (no click required) over snow cap.
        if (
          this.running &&
          this.activePointerId === null &&
          this.season &&
          typeof this.season.handlePointerHover === "function"
        ) {
          this._refreshLayoutIfNeeded(now);
          this.season.handlePointerHover(
            event.clientX,
            event.clientY,
            this.pointer.vx,
            this.pointer.vy,
            this._createEnv(now)
          );
        }
        return;
      }
      if (
        !this.dragMoved &&
        Math.hypot(event.clientX - this.dragStartX, event.clientY - this.dragStartY) >=
          this.canvasConfig.dragThresholdPx
      ) {
        this.dragMoved = true;
      }

      if (this.season && typeof this.season.handlePointerMove === "function") {
        this._refreshLayoutIfNeeded(now);
        this.season.handlePointerMove(event.clientX, event.clientY, this._createEnv(now));
      }

      event.preventDefault();
      event.stopPropagation();
    }

    _handlePointerUp(event) {
      if (this.activePointerId !== event.pointerId) {
        return;
      }
      const now = performance.now();
      this._refreshLayoutIfNeeded(now);
      const env = this._createEnv(now);

      if (this.season && typeof this.season.handlePointerUp === "function") {
        this.season.handlePointerUp(
          event.clientX,
          event.clientY,
          this.pointer.vx,
          this.pointer.vy,
          env
        );
      }

      if (this.dragMoved) {
        this.swallowClickUntil = now + this.canvasConfig.clickSwallowWindowMs;
      }

      this.activePointerId = null;
      this.dragMoved = false;
      if (this.canvas) {
        this.canvas.style.pointerEvents = "none";
        this.canvas.style.cursor = "";
      }
      event.preventDefault();
      event.stopPropagation();
    }

    _handleClickCapture(event) {
      if (this.swallowClickUntil > 0 && performance.now() <= this.swallowClickUntil) {
        this.swallowClickUntil = 0;
        event.preventDefault();
        event.stopPropagation();
      }
    }

    _handlePointerLeave() {
      if (this.activePointerId === null) {
        this._resetPointer();
      }
    }

    _resetPointer() {
      this.pointer.active = false;
      this.pointer.vx = 0;
      this.pointer.vy = 0;
      this.pointer.hasPrevious = false;
    }

    _handleVisibilityChange() {
      if (!this.running) {
        return;
      }
      if (document.hidden) {
        if (this.rafId !== null) {
          window.cancelAnimationFrame(this.rafId);
          this.rafId = null;
        }
        this.lastTimestamp = 0;
      } else {
        this.layoutDirty = true;
        this.lastTimestamp = 0;
        this._scheduleFrame();
      }
    }

    _scheduleFrame() {
      if (!this.running || document.hidden || this.rafId !== null) {
        return;
      }
      this.rafId = window.requestAnimationFrame(this._onFrame);
    }

    _refreshLayoutIfNeeded(now) {
      if (!this.site || typeof this.site.getLayout !== "function") {
        return;
      }
      if (!this.layoutDirty && now - this.lastLayoutTime < this.canvasConfig.layoutRefreshMs) {
        // Keep the input box rect live every frame so the snow cap moves and stretches smoothly
        // during scrolling, multi-line typing, and window resizing.
        if (typeof this.site.getInputRect === "function") {
          const liveInput = this.site.getInputRect(this.width, this.height);
          this.layout.landRect = liveInput;
          this.layout.excludeRects = liveInput
            ? this.layout.overlayRects.concat([liveInput])
            : this.layout.overlayRects;
        }
        return;
      }
      this.layout = this.site.getLayout(this.width, this.height);
      this.lastLayoutTime = now;
      this.layoutDirty = false;
    }

    _clearCanvas() {
      if (!this.ctx) {
        return;
      }
      this.ctx.save();
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.ctx.restore();
    }

    _createEnv(now) {
      if (this.pointer.active && now - this.pointer.lastTime > this.canvasConfig.pointerIdleTimeoutMs) {
        this.pointer.vx = 0;
        this.pointer.vy = 0;
      }
      return {
        width: this.width,
        height: this.height,
        dpr: this.dpr,
        now,
        pointer: this.pointer,
        layout: this.layout,
        isDarkMode: this.layout ? Boolean(this.layout.isDarkMode) : true,
        overrides: this.overrides,
        config: this.config,
      };
    }

    _frame(timestamp) {
      this.rafId = null;
      if (!this.running || document.hidden) {
        return;
      }

      const rawDt =
        this.lastTimestamp > 0
          ? (timestamp - this.lastTimestamp) / this.canvasConfig.msPerSecond
          : 0;
      this.lastTimestamp = timestamp;
      const dt = Math.max(0, Math.min(this.canvasConfig.maxDeltaSeconds, rawDt));

      this._refreshLayoutIfNeeded(timestamp);
      const env = this._createEnv(timestamp);

      if (this.season) {
        if (typeof this.season.update === "function") {
          this.season.update(dt, env);
        }
        this._clearCanvas();
        if (typeof this.season.render === "function") {
          this.season.render(this.ctx, env);
        }
      }

      this._scheduleFrame();
    }
  }

  root.Engine = Engine;
})();
