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

  function createGrainTile(capCfg, palette) {
    const size = capCfg.grainTileSizePx;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");

    for (let i = 0; i < capCfg.grainSpeckCount; i += 1) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const speck = randomBetween(capCfg.grainMinSizePx, capCfg.grainMaxSizePx);
      ctx.fillStyle =
        Math.random() < capCfg.grainDarkChance
          ? palette.grainDarkColor
          : palette.grainLightColor;
      ctx.fillRect(x, y, speck, speck);
    }
    return canvas;
  }

  /**
   * Traces a smooth polyline using midpoint quadratic curves.
   * When moveToFirst is true, starts a new subpath at points[0].
   */
  function traceSmoothPoints(ctx, points, moveToFirst) {
    if (points.length === 0) {
      return;
    }
    if (moveToFirst) {
      ctx.moveTo(points[0].x, points[0].y);
    } else {
      ctx.lineTo(points[0].x, points[0].y);
    }
    if (points.length === 1) {
      return;
    }
    if (points.length === 2) {
      ctx.lineTo(points[1].x, points[1].y);
      return;
    }
    for (let i = 1; i < points.length - 1; i += 1) {
      const midX = (points[i].x + points[i + 1].x) / 2;
      const midY = (points[i].y + points[i + 1].y) / 2;
      ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
    }
    const last = points[points.length - 1];
    ctx.lineTo(last.x, last.y);
  }

  /**
   * Dynamic heightfield snow cap that wraps around the rounded top corners of the
   * input box, grows where flakes land, settles sideways softly, and adapts to
   * light and dark themes.
   */
  const snowCap = {
    columns: 0,
    width: 0,
    baseHeight: [],
    extraHeight: [],
    nextExtra: [],
    bottomOffset: [],
    darkPattern: null,
    lightPattern: null,

    reset() {
      this.columns = 0;
      this.width = 0;
      this.baseHeight = [];
      this.extraHeight = [];
      this.nextExtra = [];
      this.bottomOffset = [];
    },

    _getCapBounds(landRect, capCfg) {
      const left = landRect.left - capCfg.cornerOverhangPx;
      const right = landRect.right + capCfg.cornerOverhangPx;
      const width = Math.max(0, right - left);
      const cornerRadius = clamp(
        landRect.radius || capCfg.minCornerWrapPx,
        capCfg.minCornerWrapPx,
        Math.max(capCfg.minCornerWrapPx, width * capCfg.maxCornerWrapRatio)
      );
      const wrapDropY = clamp(
        cornerRadius * capCfg.cornerWrapDropRatio,
        capCfg.minCornerWrapDropPx,
        capCfg.maxCornerWrapDropPx
      );
      const shoulderWidth = clamp(
        width * capCfg.shoulderWidthRatio,
        capCfg.shoulderMinWidthPx,
        capCfg.shoulderMaxWidthPx
      );
      return { left, right, width, cornerRadius, wrapDropY, shoulderWidth };
    },

    _waveOffset(u, capCfg, phaseShift) {
      const twoPi = Math.PI * 2;
      return (
        Math.sin(u * twoPi * capCfg.primaryWaveCycles + capCfg.primaryWavePhase + phaseShift) *
          capCfg.primaryWaveAmpPx +
        Math.sin(u * twoPi * capCfg.secondaryWaveCycles + capCfg.secondaryWavePhase + phaseShift) *
          capCfg.secondaryWaveAmpPx +
        Math.sin(u * twoPi * capCfg.tertiaryWaveCycles + capCfg.tertiaryWavePhase + phaseShift) *
          capCfg.tertiaryWaveAmpPx
      );
    },

    _shoulderFactor(distFromEdgePx, shoulderWidth, capCfg) {
      if (shoulderWidth <= 0 || distFromEdgePx >= shoulderWidth) {
        return 1;
      }
      const t = clamp(distFromEdgePx / shoulderWidth, 0, 1);
      return 1 - Math.pow(1 - t, capCfg.shoulderCurvePower);
    },

    _ensureGrid(landRect, capCfg) {
      const bounds = this._getCapBounds(landRect, capCfg);
      const desiredCols = clamp(
        Math.round(bounds.width / capCfg.columnWidthPx),
        capCfg.minColumns,
        capCfg.maxColumns
      );

      if (desiredCols === this.columns && Math.abs(bounds.width - this.width) <= capCfg.columnWidthPx) {
        return bounds;
      }

      const oldExtra = this.extraHeight;
      const oldCols = this.columns;
      const newExtra = new Array(desiredCols);

      for (let i = 0; i < desiredCols; i += 1) {
        if (oldCols > 1 && desiredCols > 1) {
          const srcPos = (i / (desiredCols - 1)) * (oldCols - 1);
          const low = Math.floor(srcPos);
          const high = Math.min(oldCols - 1, low + 1);
          const frac = srcPos - low;
          newExtra[i] = oldExtra[low] + (oldExtra[high] - oldExtra[low]) * frac;
        } else {
          newExtra[i] = 0;
        }
      }

      this.columns = desiredCols;
      this.width = bounds.width;
      this.extraHeight = newExtra;
      this.nextExtra = new Array(desiredCols).fill(0);
      this.baseHeight = new Array(desiredCols);
      this.bottomOffset = new Array(desiredCols);

      const twoPi = Math.PI * 2;
      for (let i = 0; i < desiredCols; i += 1) {
        const u = desiredCols > 1 ? i / (desiredCols - 1) : 0;
        const xOffset = u * bounds.width;
        const distFromEdge = Math.min(xOffset, bounds.width - xOffset);
        const shoulder = this._shoulderFactor(distFromEdge, bounds.shoulderWidth, capCfg);

        const rawTop = capCfg.startingHeight + this._waveOffset(u, capCfg, 0);
        const clampedTop = clamp(rawTop, 0, capCfg.maxHeight);
        const topH = clampedTop * shoulder - bounds.wrapDropY * (1 - shoulder);
        this.baseHeight[i] = topH;

        const bottomWave =
          Math.sin(u * twoPi * capCfg.bottomOverlapWaveCycles + capCfg.bottomOverlapWavePhase) *
          capCfg.bottomOverlapWaveAmpPx;
        const cornerExtra = (1 - shoulder) * capCfg.bottomCornerExtraDropPx;
        const minBottom = -topH + capCfg.minCornerThicknessPx;
        this.bottomOffset[i] = Math.max(
          minBottom,
          capCfg.bottomOverlapBasePx + bottomWave + cornerExtra
        );
      }

      return bounds;
    },

    surfaceYAt(worldX, landRect, capCfg) {
      if (!landRect || this.columns < 2) {
        return landRect ? landRect.top : 0;
      }
      const bounds = this._getCapBounds(landRect, capCfg);
      const u = clamp((worldX - bounds.left) / bounds.width, 0, 1);
      const floatIdx = u * (this.columns - 1);
      const low = Math.floor(floatIdx);
      const high = Math.min(this.columns - 1, low + 1);
      const frac = floatIdx - low;
      const base = this.baseHeight[low] + (this.baseHeight[high] - this.baseHeight[low]) * frac;
      const extra = this.extraHeight[low] + (this.extraHeight[high] - this.extraHeight[low]) * frac;
      return landRect.top - (base + extra);
    },

    deposit(worldX, flakeRadius, landRect, capCfg) {
      if (!landRect || this.columns < 2) {
        return;
      }
      const bounds = this._getCapBounds(landRect, capCfg);
      const u = clamp((worldX - bounds.left) / bounds.width, 0, 1);
      const centerIdx = Math.round(u * (this.columns - 1));
      const amount = capCfg.growthSpeed * flakeRadius;
      const spread = capCfg.depositSpreadColumns;
      const twoSigmaSq = 2 * capCfg.depositSigmaColumns * capCfg.depositSigmaColumns;

      for (let d = -spread; d <= spread; d += 1) {
        const idx = centerIdx + d;
        if (idx <= 0 || idx >= this.columns - 1) {
          continue;
        }
        const weight = Math.exp(-(d * d) / twoSigmaSq);
        const maxExtra = Math.max(0, capCfg.maxHeight - Math.max(0, this.baseHeight[idx]));
        const uCol = idx / (this.columns - 1);
        const distFromEdge = Math.min(uCol * bounds.width, (1 - uCol) * bounds.width);
        const shoulder = this._shoulderFactor(distFromEdge, bounds.shoulderWidth, capCfg);
        this.extraHeight[idx] = Math.min(
          maxExtra * shoulder,
          this.extraHeight[idx] + amount * weight * shoulder
        );
      }
    },

    update(dt, landRect, capCfg) {
      if (!landRect) {
        this.reset();
        return;
      }
      this._ensureGrid(landRect, capCfg);
      if (this.columns < 3 || dt <= 0) {
        return;
      }

      const stepFactor = Math.min(capCfg.maxSettleStepFactor, capCfg.settleRate * dt);
      const src = this.extraHeight;
      const dst = this.nextExtra;
      dst[0] = src[0];
      dst[this.columns - 1] = src[this.columns - 1];

      for (let i = 1; i < this.columns - 1; i += 1) {
        const avgNeighbor = (src[i - 1] + src[i + 1]) / 2;
        dst[i] = src[i] + stepFactor * (avgNeighbor - src[i]);
      }

      this.extraHeight = dst;
      this.nextExtra = src;
    },

    _getGrainPattern(ctx, capCfg, palette, isDarkMode) {
      const key = isDarkMode ? "darkPattern" : "lightPattern";
      if (!this[key]) {
        const tile = createGrainTile(capCfg, palette);
        this[key] = ctx.createPattern(tile, "repeat");
      }
      return this[key];
    },

    _buildPoints(bounds, landRect, capCfg, phaseShift, heightBoost) {
      const n = this.columns;
      const topPoints = new Array(n);
      const bottomPoints = new Array(n);

      for (let i = 0; i < n; i += 1) {
        const u = n > 1 ? i / (n - 1) : 0;
        const x = bounds.left + u * bounds.width;
        let topH = this.baseHeight[i] + this.extraHeight[i];

        if (phaseShift !== 0 || heightBoost !== 0) {
          const distFromEdge = Math.min(u * bounds.width, (1 - u) * bounds.width);
          const shoulder = this._shoulderFactor(distFromEdge, bounds.shoulderWidth, capCfg);
          const shiftedWave =
            this._waveOffset(u, capCfg, phaseShift) - this._waveOffset(u, capCfg, 0);
          topH += (shiftedWave + heightBoost) * shoulder;
        }

        topPoints[i] = { x, y: landRect.top - topH };
        bottomPoints[n - 1 - i] = { x, y: landRect.top + this.bottomOffset[i] };
      }

      return { topPoints, bottomPoints };
    },

    _traceCapPath(ctx, topPoints, bottomPoints) {
      ctx.beginPath();
      traceSmoothPoints(ctx, topPoints, true);
      traceSmoothPoints(ctx, bottomPoints, false);
      ctx.closePath();
    },

    render(ctx, landRect, capCfg, isDarkMode) {
      if (!landRect) {
        return;
      }
      const bounds = this._ensureGrid(landRect, capCfg);
      if (this.columns < 2 || bounds.width <= 0) {
        return;
      }

      const palette = isDarkMode ? capCfg.darkPalette : capCfg.lightPalette;
      const mainShape = this._buildPoints(bounds, landRect, capCfg, 0, 0);
      const backShape = this._buildPoints(
        bounds,
        landRect,
        capCfg,
        capCfg.backRidgePhaseShift,
        capCfg.backRidgeBoostPx
      );

      let minY = landRect.top;
      let maxY = landRect.top;
      for (let i = 0; i < mainShape.topPoints.length; i += 1) {
        if (mainShape.topPoints[i].y < minY) {
          minY = mainShape.topPoints[i].y;
        }
      }
      for (let i = 0; i < mainShape.bottomPoints.length; i += 1) {
        if (mainShape.bottomPoints[i].y > maxY) {
          maxY = mainShape.bottomPoints[i].y;
        }
      }

      // 1. Subtle distant back drift behind the front snow silhouette.
      ctx.save();
      this._traceCapPath(ctx, backShape.topPoints, mainShape.bottomPoints);
      ctx.fillStyle = palette.backRidgeColor;
      ctx.fill();
      ctx.restore();

      // 2. Underside contact shadow cast softly onto the input box.
      ctx.save();
      this._traceCapPath(ctx, mainShape.topPoints, mainShape.bottomPoints);
      ctx.shadowColor = palette.shadowColor;
      ctx.shadowBlur = capCfg.shadowBlurPx;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = capCfg.shadowOffsetYPx;
      ctx.fillStyle = palette.bottomColor;
      ctx.fill();
      ctx.restore();

      // 3. Main snow cap fill, sculpted internal shadow wave, and matte grain texture.
      ctx.save();
      this._traceCapPath(ctx, mainShape.topPoints, mainShape.bottomPoints);
      ctx.clip();

      const grad = ctx.createLinearGradient(0, minY, 0, maxY);
      grad.addColorStop(0, palette.topColor);
      grad.addColorStop(capCfg.gradientMidStop, palette.midColor);
      grad.addColorStop(1, palette.bottomColor);
      ctx.fillStyle = grad;
      ctx.fillRect(bounds.left, minY, bounds.width, maxY - minY);

      // Soft secondary inner drift shading for layered volume.
      const shadePoints = new Array(this.columns);
      const twoPi = Math.PI * 2;
      for (let i = 0; i < this.columns; i += 1) {
        const u = i / (this.columns - 1);
        const x = bounds.left + u * bounds.width;
        const heightHere = Math.max(0, this.baseHeight[i] + this.extraHeight[i]);
        const shadeWave =
          Math.sin(u * twoPi * capCfg.innerShadeWaveCycles + capCfg.innerShadeWavePhase) *
          capCfg.innerShadeWaveAmpPx;
        const shadeY = landRect.top - heightHere * capCfg.innerShadeOffsetRatio + shadeWave;
        shadePoints[i] = { x, y: shadeY };
      }
      ctx.beginPath();
      traceSmoothPoints(ctx, shadePoints, true);
      traceSmoothPoints(ctx, mainShape.bottomPoints, false);
      ctx.closePath();
      ctx.fillStyle = palette.innerShadeColor;
      ctx.fill();

      // Faint grainy snow texture clipped strictly inside the cap.
      const pattern = this._getGrainPattern(ctx, capCfg, palette, isDarkMode);
      if (pattern) {
        ctx.globalAlpha = capCfg.grainOpacity;
        ctx.fillStyle = pattern;
        ctx.fillRect(bounds.left, minY, bounds.width, maxY - minY);
        ctx.globalAlpha = 1;
      }

      ctx.restore();

      // 4. Crisp subtle rim along top crest and bottom wavy edge (helps light-theme separation).
      ctx.save();
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.lineWidth = capCfg.rimLineWidthPx;

      ctx.beginPath();
      traceSmoothPoints(ctx, mainShape.topPoints, true);
      ctx.strokeStyle = palette.rimColor;
      ctx.stroke();

      ctx.beginPath();
      traceSmoothPoints(ctx, mainShape.bottomPoints, true);
      ctx.strokeStyle = palette.bottomEdgeColor;
      ctx.stroke();
      ctx.restore();
    },
  };

  /**
   * Winter season: gentle falling snow, cursor-as-wind physics, bottom fade,
   * UI occlusion via destination-out masking, and a dynamic sculpted snow cap
   * resting on the top of the chat input box.
   */
  const winterSeason = {
    flakes: [],
    targetCount: 0,
    elapsedSeconds: 0,
    sprite: null,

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
      this.elapsedSeconds = 0;
      snowCap.reset();
    },

    getSnowCap() {
      return snowCap;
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
      Object.assign(flake, this._createFlake(env, false));
    },

    _syncFlakeCount(env) {
      while (this.flakes.length < this.targetCount) {
        this.flakes.push(this._createFlake(env, true));
      }
      if (this.flakes.length > this.targetCount) {
        this.flakes.length = this.targetCount;
      }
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

      const surfaceY = snowCap.surfaceYAt(flake.x, landRect, cfg.snowCap);
      const crossedSurface =
        prevY <= surfaceY + cfg.landEdgeTolerancePx &&
        flake.y >= surfaceY - cfg.landEdgeTolerancePx;
      if (!crossedSurface) {
        return false;
      }

      for (let i = 0; i < overlayRects.length; i += 1) {
        if (isPointInsideRect(flake.x, surfaceY, overlayRects[i])) {
          return false;
        }
      }

      snowCap.deposit(flake.x, flake.radius, landRect, cfg.snowCap);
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
      snowCap.update(dt, landRect, cfg.snowCap);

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
    },

    render(ctx, env) {
      if (!ctx || !this.sprite) {
        return;
      }
      const cfg = env.config.winter;
      const excludeRects = env.layout && env.layout.excludeRects ? env.layout.excludeRects : [];
      const overlayRects = env.layout && env.layout.overlayRects ? env.layout.overlayRects : [];
      const landRect = env.layout && env.layout.landRect ? env.layout.landRect : null;
      const isDarkMode = Boolean(env.isDarkMode);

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

      // 3. Draw the dynamic sculpted snow cap hugging the top of the input box.
      if (landRect) {
        snowCap.render(ctx, landRect, cfg.snowCap, isDarkMode);

        // Keep higher-level overlays (sidebar, top bar, messages, buttons) above the cap too.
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
