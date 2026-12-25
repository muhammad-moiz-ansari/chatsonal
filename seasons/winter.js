(function () {
  "use strict";

  const root = (window.Chatsonal = window.Chatsonal || {});
  root.seasons = root.seasons || {};

  function randomBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function traceRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function isPointInsideRect(x, y, rect) {
    return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  function createFlakeSprite(cfg) {
    const size = cfg.spriteSizePx;
    const center = size / 2;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");

    const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
    gradient.addColorStop(0, cfg.flakeColor);
    gradient.addColorStop(cfg.spriteCoreStop, cfg.flakeColor);
    gradient.addColorStop(cfg.spriteMidStop, hexToRgba(cfg.flakeColor, cfg.flakeGlowAlpha));
    gradient.addColorStop(1, hexToRgba(cfg.flakeColor, 0));

    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(center, center, center, 0, Math.PI * 2);
    ctx.fill();
    return canvas;
  }

  function hexToRgba(hex, alpha) {
    const clean = hex.replace("#", "");
    const full =
      clean.length === 3
        ? clean
            .split("")
            .map((ch) => ch + ch)
            .join("")
        : clean;
    const value = parseInt(full, 16);
    const r = (value >> 16) & 255;
    const g = (value >> 8) & 255;
    const b = value & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  /**
   * Winter season: gentle falling snow, cursor-as-wind physics, bottom fade,
   * UI occlusion via destination-out masking, and landing on the input box top edge.
   */
  const winterSeason = {
    flakes: [],
    landedFlakes: [],
    targetCount: 0,
    elapsedSeconds: 0,
    sprite: null,
    lastLandRect: null,

    init(env) {
      const cfg = env.config.winter;
      if (!this.sprite) {
        this.sprite = createFlakeSprite(cfg);
      }
      this.targetCount = Math.max(0, this.targetCount);
      this._syncFlakeCount(env);
    },

    reset() {
      this.flakes = [];
      this.landedFlakes = [];
      this.elapsedSeconds = 0;
      this.lastLandRect = null;
    },

    getLandedFlakes() {
      return this.landedFlakes;
    },

    setAmount(count, env) {
      this.targetCount = Math.max(0, Math.round(count));
      this._syncFlakeCount(env);
    },

    _createFlake(env, randomY) {
      const cfg = env.config.winter;
      const depth = Math.pow(Math.random(), cfg.radiusCurveExponent);
      const radius = cfg.minRadius + (cfg.maxRadius - cfg.minRadius) * depth;
      const baseSpeed = cfg.minFallSpeed + (cfg.maxFallSpeed - cfg.minFallSpeed) * depth;
      const jitter = randomBetween(1 - cfg.fallSpeedJitter, 1 + cfg.fallSpeedJitter);
      const opacity = cfg.minOpacity + (cfg.maxOpacity - cfg.minOpacity) * depth;

      return {
        x: randomBetween(0, env.width),
        y: randomY ? randomBetween(0, env.height) : -cfg.spawnAboveTopPx - Math.random() * radius,
        radius,
        depth,
        fallSpeed: baseSpeed * jitter,
        opacity,
        driftAmplitude: randomBetween(cfg.minDriftAmplitude, cfg.maxDriftAmplitude),
        driftFrequency: randomBetween(cfg.minDriftFrequency, cfg.maxDriftFrequency),
        driftPhase: Math.random() * Math.PI * 2,
        windVx: 0,
        windVy: 0,
      };
    },

    _respawnFlake(flake, env) {
      const fresh = this._createFlake(env, false);
      Object.assign(flake, fresh);
    },

    _syncFlakeCount(env) {
      while (this.flakes.length < this.targetCount) {
        this.flakes.push(this._createFlake(env, true));
      }
      if (this.flakes.length > this.targetCount) {
        this.flakes.length = this.targetCount;
      }
    },

    _reconcileLandRect(landRect, cfg) {
      if (!landRect) {
        this.landedFlakes = [];
        this.lastLandRect = null;
        return;
      }
      if (this.lastLandRect) {
        const dx = landRect.left - this.lastLandRect.left;
        const dy = landRect.top - this.lastLandRect.top;
        const dw = Math.abs(landRect.width - this.lastLandRect.width);
        const tol = cfg.landedResizeShiftTolerancePx;
        if (Math.abs(dx) > tol || Math.abs(dy) > tol || dw > tol) {
          const minX = landRect.left + cfg.landHorizontalInsetPx;
          const maxX = landRect.right - cfg.landHorizontalInsetPx;
          if (maxX <= minX) {
            this.landedFlakes = [];
          } else {
            let writeIndex = 0;
            for (let i = 0; i < this.landedFlakes.length; i += 1) {
              const landed = this.landedFlakes[i];
              landed.x += dx;
              landed.y += dy;
              if (landed.x >= minX && landed.x <= maxX) {
                this.landedFlakes[writeIndex] = landed;
                writeIndex += 1;
              }
            }
            this.landedFlakes.length = writeIndex;
          }
        }
      }
      this.lastLandRect = {
        left: landRect.left,
        top: landRect.top,
        right: landRect.right,
        bottom: landRect.bottom,
        width: landRect.width,
      };
    },

    _tryLandFlake(flake, prevY, landRect, overlayRects, cfg) {
      if (!landRect) {
        return false;
      }
      const minX = landRect.left + cfg.landHorizontalInsetPx;
      const maxX = landRect.right - cfg.landHorizontalInsetPx;
      if (maxX <= minX || flake.x < minX || flake.x > maxX) {
        return false;
      }

      const surfaceY = landRect.top - cfg.landSurfaceOffsetY;
      const crossedTop =
        prevY <= surfaceY + cfg.landEdgeTolerancePx &&
        flake.y >= surfaceY - cfg.landEdgeTolerancePx;
      if (!crossedTop) {
        return false;
      }

      for (const rect of overlayRects) {
        if (isPointInsideRect(flake.x, surfaceY, rect)) {
          return false;
        }
      }

      const landed = {
        x: flake.x,
        y: surfaceY,
        radius: clamp(flake.radius, cfg.landedMinRadius, cfg.landedMaxRadius),
        age: 0,
        opacity: cfg.landedOpacity,
      };
      this.landedFlakes.push(landed);
      if (this.landedFlakes.length > cfg.maxLandedFlakes) {
        this.landedFlakes.shift();
      }
      return true;
    },

    update(dt, env) {
      if (dt <= 0) {
        return;
      }
      const cfg = env.config.winter;
      this.elapsedSeconds += dt;
      this._syncFlakeCount(env);

      const landRect = env.layout && env.layout.landRect ? env.layout.landRect : null;
      const overlayRects = env.layout && env.layout.overlayRects ? env.layout.overlayRects : [];
      this._reconcileLandRect(landRect, cfg);

      const pointer = env.pointer;
      const hasWind = pointer && pointer.active && (pointer.vx !== 0 || pointer.vy !== 0);
      const decay = Math.exp(-cfg.windEaseRate * dt);
      const wrapMargin = cfg.horizontalWrapMarginPx;

      for (let i = 0; i < this.flakes.length; i += 1) {
        const flake = this.flakes[i];
        const prevY = flake.y;

        if (hasWind) {
          const dx = flake.x - pointer.x;
          const dy = flake.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < cfg.windRadius) {
            const falloff = 1 - dist / cfg.windRadius;
            const depthScale =
              cfg.windDepthScaleMin + (cfg.windDepthScaleMax - cfg.windDepthScaleMin) * flake.depth;
            const pushX = pointer.vx * cfg.windStrength * falloff * depthScale;
            const pushY =
              pointer.vy * cfg.windStrength * cfg.windVerticalFactor * falloff * depthScale;
            flake.windVx = clamp(
              flake.windVx + pushX * dt * cfg.windResponseRate,
              -cfg.maxWindImpulse,
              cfg.maxWindImpulse
            );
            flake.windVy = clamp(
              flake.windVy + pushY * dt * cfg.windResponseRate,
              -cfg.maxWindImpulse,
              cfg.maxWindImpulse
            );
          }
        }

        flake.windVx *= decay;
        flake.windVy *= decay;

        const drift =
          Math.sin(this.elapsedSeconds * flake.driftFrequency + flake.driftPhase) *
          flake.driftAmplitude;

        flake.x += (drift + cfg.prevailingWindPxPerSec + flake.windVx) * dt;
        flake.y += (flake.fallSpeed + flake.windVy) * dt;

        if (this._tryLandFlake(flake, prevY, landRect, overlayRects, cfg)) {
          this._respawnFlake(flake, env);
          continue;
        }

        if (flake.y > env.height + flake.radius) {
          this._respawnFlake(flake, env);
          continue;
        }

        if (flake.x < -wrapMargin) {
          flake.x = env.width + wrapMargin;
        } else if (flake.x > env.width + wrapMargin) {
          flake.x = -wrapMargin;
        }
      }

      const maxAge = cfg.landedFadeStartSeconds + cfg.landedFadeDurationSeconds;
      let writeIndex = 0;
      for (let i = 0; i < this.landedFlakes.length; i += 1) {
        const landed = this.landedFlakes[i];
        landed.age += dt;
        if (landed.age < maxAge) {
          this.landedFlakes[writeIndex] = landed;
          writeIndex += 1;
        }
      }
      this.landedFlakes.length = writeIndex;
    },

    render(ctx, env) {
      if (!ctx || !this.sprite) {
        return;
      }
      const cfg = env.config.winter;
      const excludeRects = env.layout && env.layout.excludeRects ? env.layout.excludeRects : [];
      const overlayRects = env.layout && env.layout.overlayRects ? env.layout.overlayRects : [];

      const fadeHeight = Math.max(cfg.bottomFadeMinPx, env.height * cfg.bottomFadeRatio);
      const fadeStartY = env.height - fadeHeight;

      // 1. Draw falling snow flakes.
      for (let i = 0; i < this.flakes.length; i += 1) {
        const flake = this.flakes[i];
        let alpha = flake.opacity;
        if (flake.y > fadeStartY) {
          const fadeProgress = clamp((flake.y - fadeStartY) / fadeHeight, 0, 1);
          alpha *= 1 - fadeProgress;
        }
        if (alpha <= 0) {
          continue;
        }
        const drawSize = flake.radius * cfg.spriteRadiusScale;
        ctx.globalAlpha = alpha;
        ctx.drawImage(this.sprite, flake.x - drawSize / 2, flake.y - drawSize / 2, drawSize, drawSize);
      }
      ctx.globalAlpha = 1;

      // 2. Erase all excluded UI regions (sidebar, top bar, buttons, messages, input interior).
      // destination-out guarantees overlapping rects never cancel each other out.
      if (excludeRects.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "destination-out";
        ctx.fillStyle = cfg.flakeColor;
        for (let i = 0; i < excludeRects.length; i += 1) {
          const rect = excludeRects[i];
          traceRoundedRect(ctx, rect.left, rect.top, rect.width, rect.height, rect.radius);
          ctx.fill();
        }
        ctx.restore();
      }

      // 3. Draw landed flakes resting along the top rim of the input box.
      if (this.landedFlakes.length > 0) {
        for (let i = 0; i < this.landedFlakes.length; i += 1) {
          const landed = this.landedFlakes[i];
          let alpha = landed.opacity;
          if (landed.age > cfg.landedFadeStartSeconds) {
            const fadeT = (landed.age - cfg.landedFadeStartSeconds) / cfg.landedFadeDurationSeconds;
            alpha *= clamp(1 - fadeT, 0, 1);
          }
          if (alpha <= 0) {
            continue;
          }
          const drawW = landed.radius * cfg.spriteRadiusScale;
          const drawH = drawW * cfg.landedFlattenY;
          ctx.globalAlpha = alpha;
          ctx.drawImage(this.sprite, landed.x - drawW / 2, landed.y - drawH / 2, drawW, drawH);
        }
        ctx.globalAlpha = 1;

        // Ensure higher-level overlays (sidebar, top bar, modals, messages) still mask landed flakes.
        if (overlayRects.length > 0) {
          ctx.save();
          ctx.globalCompositeOperation = "destination-out";
          ctx.fillStyle = cfg.flakeColor;
          for (let i = 0; i < overlayRects.length; i += 1) {
            const rect = overlayRects[i];
            traceRoundedRect(ctx, rect.left, rect.top, rect.width, rect.height, rect.radius);
            ctx.fill();
          }
          ctx.restore();
        }
      }
    },
  };

  root.seasons.winter = winterSeason;
})();
