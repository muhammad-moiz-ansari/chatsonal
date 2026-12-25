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

  function traceClosedSmoothPoints(ctx, points) {
    const n = points.length;
    if (n < 3) {
      return;
    }
    const firstMidX = (points[n - 1].x + points[0].x) / 2;
    const firstMidY = (points[n - 1].y + points[0].y) / 2;
    ctx.beginPath();
    ctx.moveTo(firstMidX, firstMidY);
    for (let i = 0; i < n; i += 1) {
      const curr = points[i];
      const next = points[(i + 1) % n];
      const midX = (curr.x + next.x) / 2;
      const midY = (curr.y + next.y) / 2;
      ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
    }
    ctx.closePath();
  }

  /**
   * Computes closest point and outward normal on a rounded rectangle relative to (cx, cy).
   */
  function resolveCircleRoundedRect(ball, rect, bounce, friction, pushOutPad, restThreshold) {
    const r = Math.max(0, Math.min(rect.radius || 0, rect.width / 2, rect.height / 2));
    const innerLeft = rect.left + r;
    const innerRight = rect.right - r;
    const innerTop = rect.top + r;
    const innerBottom = rect.bottom - r;

    const closestX = clamp(ball.x, innerLeft, innerRight);
    const closestY = clamp(ball.y, innerTop, innerBottom);
    const dx = ball.x - closestX;
    const dy = ball.y - closestY;
    const distSq = dx * dx + dy * dy;
    const minDist = ball.r + r;

    if (distSq >= minDist * minDist) {
      return { hit: false, impactSpeed: 0, onTopSurface: false };
    }

    let nx = 0;
    let ny = -1;
    let penetration = 0;

    if (distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      nx = dx / dist;
      ny = dy / dist;
      penetration = minDist - dist;
    } else {
      // Ball center is inside the inner rectangle: push out toward the nearest face.
      const toLeft = ball.x - rect.left;
      const toRight = rect.right - ball.x;
      const toTop = ball.y - rect.top;
      const toBottom = rect.bottom - ball.y;
      const smallest = Math.min(toLeft, toRight, toTop, toBottom);
      if (smallest === toTop) {
        nx = 0;
        ny = -1;
        penetration = toTop + ball.r;
      } else if (smallest === toBottom) {
        nx = 0;
        ny = 1;
        penetration = toBottom + ball.r;
      } else if (smallest === toLeft) {
        nx = -1;
        ny = 0;
        penetration = toLeft + ball.r;
      } else {
        nx = 1;
        ny = 0;
        penetration = toRight + ball.r;
      }
    }

    ball.x += nx * (penetration + pushOutPad);
    ball.y += ny * (penetration + pushOutPad);

    const vn = ball.vx * nx + ball.vy * ny;
    let impactSpeed = 0;
    if (vn < 0) {
      impactSpeed = -vn;
      const effectiveBounce = impactSpeed < restThreshold ? 0 : bounce;
      ball.vx -= (1 + effectiveBounce) * vn * nx;
      ball.vy -= (1 + effectiveBounce) * vn * ny;

      // Apply tangential rolling friction on contact.
      const tx = -ny;
      const ty = nx;
      const vt = ball.vx * tx + ball.vy * ty;
      const nextVt = vt * friction;
      ball.vx += (nextVt - vt) * tx;
      ball.vy += (nextVt - vt) * ty;
    }

    const onTopSurface = ny < -0.5;
    return { hit: true, impactSpeed, onTopSurface, nx, ny };
  }

  /**
   * Dynamic heightfield snow cap wrapping around the rounded top corners of the input box.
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

    containsPoint(worldX, worldY, landRect, capCfg, padY) {
      if (!landRect) {
        return false;
      }
      const bounds = this._ensureGrid(landRect, capCfg);
      if (worldX < bounds.left || worldX > bounds.right) {
        return false;
      }
      const topY = this.surfaceYAt(worldX, landRect, capCfg) - padY;
      const bottomY = landRect.top + capCfg.bottomOverlapBasePx + padY;
      return worldY >= topY && worldY <= bottomY;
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

    carve(worldX, depth, spreadColumns, landRect, capCfg) {
      if (!landRect || this.columns < 2 || depth <= 0) {
        return;
      }
      const bounds = this._getCapBounds(landRect, capCfg);
      const u = clamp((worldX - bounds.left) / bounds.width, 0, 1);
      const centerIdx = Math.round(u * (this.columns - 1));
      const sigma = Math.max(1, spreadColumns * 0.5);
      const twoSigmaSq = 2 * sigma * sigma;

      for (let d = -spreadColumns; d <= spreadColumns; d += 1) {
        const idx = centerIdx + d;
        if (idx <= 0 || idx >= this.columns - 1) {
          continue;
        }
        const weight = Math.exp(-(d * d) / twoSigmaSq);
        const minExtra = -Math.max(0, this.baseHeight[idx] - capCfg.minCornerThicknessPx);
        this.extraHeight[idx] = Math.max(minExtra, this.extraHeight[idx] - depth * weight);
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

      const pattern = this._getGrainPattern(ctx, capCfg, palette, isDarkMode);
      if (pattern) {
        ctx.globalAlpha = capCfg.grainOpacity;
        ctx.fillStyle = pattern;
        ctx.fillRect(bounds.left, minY, bounds.width, maxY - minY);
        ctx.globalAlpha = 1;
      }

      ctx.restore();

      // 4. Crisp subtle rim along top crest and bottom wavy edge.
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
   * Builds deterministic radial multipliers for a slightly lumpy snowball outline.
   */
  function createLumpProfile(cfg) {
    const count = cfg.outlinePoints;
    const phaseA = Math.random() * Math.PI * 2;
    const phaseB = Math.random() * Math.PI * 2;
    const radii = new Array(count);
    for (let i = 0; i < count; i += 1) {
      const theta = (i / count) * Math.PI * 2;
      const bump =
        Math.sin(theta * cfg.lumpHarmonicA + phaseA) * 0.6 +
        Math.sin(theta * cfg.lumpHarmonicB + phaseB) * 0.4;
      radii[i] = 1 + bump * cfg.lumpiness;
    }
    return radii;
  }

  function getBallOutlinePoints(ball) {
    const n = ball.profile.length;
    const points = new Array(n);
    for (let i = 0; i < n; i += 1) {
      const theta = (i / n) * Math.PI * 2 + ball.angle;
      const rad = ball.r * ball.profile[i];
      points[i] = {
        x: ball.x + Math.cos(theta) * rad,
        y: ball.y + Math.sin(theta) * rad,
      };
    }
    return points;
  }

  /**
   * Draws an original-style snowman's accessories: twig arms, striped scarf,
   * coal buttons, shiny eyes, carrot nose, and jaunty winter hat.
   */
  function drawSnowmanAccessories(ctx, stack, palette) {
    const count = stack.length;
    if (count < 2) {
      return;
    }
    const bottom = stack[0];
    const head = stack[count - 1];
    const torso = count >= 3 ? stack[1] : bottom;

    // 1. Stick arms on torso ball.
    const armY = torso.y - torso.r * 0.1;
    const armReach = torso.r * 1.65;
    ctx.save();
    ctx.strokeStyle = palette.armColor;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(2, torso.r * 0.14);

    // Left arm + twig fork.
    ctx.beginPath();
    ctx.moveTo(torso.x - torso.r * 0.85, armY);
    ctx.lineTo(torso.x - armReach, armY - torso.r * 0.48);
    ctx.moveTo(torso.x - torso.r * 1.32, armY - torso.r * 0.28);
    ctx.lineTo(torso.x - torso.r * 1.52, armY - torso.r * 0.72);
    ctx.moveTo(torso.x - torso.r * 1.32, armY - torso.r * 0.28);
    ctx.lineTo(torso.x - torso.r * 1.68, armY - torso.r * 0.24);
    ctx.stroke();

    // Right arm + twig fork.
    ctx.beginPath();
    ctx.moveTo(torso.x + torso.r * 0.85, armY);
    ctx.lineTo(torso.x + armReach, armY - torso.r * 0.48);
    ctx.moveTo(torso.x + torso.r * 1.32, armY - torso.r * 0.28);
    ctx.lineTo(torso.x + torso.r * 1.52, armY - torso.r * 0.72);
    ctx.moveTo(torso.x + torso.r * 1.32, armY - torso.r * 0.28);
    ctx.lineTo(torso.x + torso.r * 1.68, armY - torso.r * 0.24);
    ctx.stroke();
    ctx.restore();

    // 2. Coal buttons on torso (3-ball stacks get 2 classic buttons).
    if (count >= 3) {
      ctx.save();
      ctx.fillStyle = palette.buttonColor;
      const btnR = Math.max(1.8, torso.r * 0.12);
      ctx.beginPath();
      ctx.arc(torso.x, torso.y - torso.r * 0.12, btnR, 0, Math.PI * 2);
      ctx.arc(torso.x, torso.y + torso.r * 0.34, btnR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Cozy striped scarf around the neck between head and torso.
    const neckY = head.y + head.r * 0.78;
    const scarfW = head.r * 1.55;
    const scarfH = Math.max(5, head.r * 0.38);
    ctx.save();
    traceRoundedRect(ctx, head.x - scarfW / 2, neckY - scarfH / 2, scarfW, scarfH, scarfH / 2);
    ctx.fillStyle = palette.scarfMain;
    ctx.fill();

    // Scarf stripes.
    ctx.strokeStyle = palette.scarfStripe;
    ctx.lineWidth = Math.max(1.4, scarfH * 0.24);
    ctx.beginPath();
    ctx.moveTo(head.x - scarfW * 0.28, neckY - scarfH * 0.42);
    ctx.lineTo(head.x - scarfW * 0.28, neckY + scarfH * 0.42);
    ctx.moveTo(head.x + scarfW * 0.22, neckY - scarfH * 0.42);
    ctx.lineTo(head.x + scarfW * 0.22, neckY + scarfH * 0.42);
    ctx.stroke();

    // Trailing scarf tail on the right.
    traceRoundedRect(
      ctx,
      head.x + head.r * 0.28,
      neckY,
      Math.max(5, scarfH * 0.85),
      head.r * 0.95,
      Math.max(2, scarfH * 0.35)
    );
    ctx.fillStyle = palette.scarfMain;
    ctx.fill();
    ctx.strokeStyle = palette.scarfStripe;
    ctx.beginPath();
    ctx.moveTo(head.x + head.r * 0.34, neckY + head.r * 0.68);
    ctx.lineTo(head.x + head.r * 0.28 + Math.max(5, scarfH * 0.85) - 2, neckY + head.r * 0.68);
    ctx.stroke();
    ctx.restore();

    // 4. Eyes with tiny sparkle highlights.
    const eyeY = head.y - head.r * 0.16;
    const eyeOffsetX = head.r * 0.34;
    const eyeR = Math.max(1.8, head.r * 0.12);
    ctx.save();
    ctx.fillStyle = palette.eyeColor;
    ctx.beginPath();
    ctx.arc(head.x - eyeOffsetX, eyeY, eyeR, 0, Math.PI * 2);
    ctx.arc(head.x + eyeOffsetX, eyeY, eyeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.eyeHighlight;
    ctx.beginPath();
    ctx.arc(head.x - eyeOffsetX - eyeR * 0.25, eyeY - eyeR * 0.25, eyeR * 0.35, 0, Math.PI * 2);
    ctx.arc(head.x + eyeOffsetX - eyeR * 0.25, eyeY - eyeR * 0.25, eyeR * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 5. Carrot nose pointing gently to the right.
    const noseY = head.y + head.r * 0.1;
    const noseLen = head.r * 0.9;
    const noseHalfH = Math.max(2, head.r * 0.17);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(head.x, noseY - noseHalfH);
    ctx.lineTo(head.x + noseLen, noseY - noseHalfH * 0.18);
    ctx.lineTo(head.x, noseY + noseHalfH);
    ctx.closePath();
    ctx.fillStyle = palette.noseColor;
    ctx.fill();
    ctx.strokeStyle = palette.noseHighlight;
    ctx.lineWidth = Math.max(1, noseHalfH * 0.3);
    ctx.beginPath();
    ctx.moveTo(head.x + noseLen * 0.12, noseY - noseHalfH * 0.32);
    ctx.lineTo(head.x + noseLen * 0.72, noseY - noseHalfH * 0.14);
    ctx.stroke();
    ctx.restore();

    // 6. Jaunty winter hat sitting slightly tilted on the head.
    ctx.save();
    ctx.translate(head.x, head.y - head.r * 0.72);
    ctx.rotate(-0.1);
    const brimW = head.r * 1.95;
    const brimH = Math.max(4, head.r * 0.28);
    const crownW = head.r * 1.2;
    const crownH = head.r * 0.95;
    const bandH = Math.max(3, crownH * 0.22);

    traceRoundedRect(ctx, -crownW / 2, -crownH, crownW, crownH + 1, crownW * 0.14);
    ctx.fillStyle = palette.hatCrown;
    ctx.fill();

    ctx.fillStyle = palette.hatBand;
    ctx.fillRect(-crownW / 2, -bandH - 1, crownW, bandH);

    traceRoundedRect(ctx, -brimW / 2, -brimH / 2, brimW, brimH, brimH / 2);
    ctx.fillStyle = palette.hatBrim;
    ctx.fill();
    ctx.restore();
  }

  /**
   * Winter season: falling snow, cursor wind, sculpted wavy snow cap,
   * lumpy snowballs, rounded-box collisions, snowmen stacking, and powder bursts.
   */
  const winterSeason = {
    flakes: [],
    balls: [],
    powder: [],
    targetCount: 0,
    elapsedSeconds: 0,
    sprite: null,
    nextBallId: 1,
    nextStackId: 1,
    maxBallSizeOverride: null,
    maxBallsOverride: null,

    // Active drag state.
    drag: null,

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
      this.balls = [];
      this.powder = [];
      this.drag = null;
      this.elapsedSeconds = 0;
      snowCap.reset();
    },

    clearSnowballs() {
      this.balls = [];
      this.powder = [];
      this.drag = null;
    },

    applyOptions(options) {
      if (!options) {
        return;
      }
      if (typeof options.maxBallSize === "number") {
        this.maxBallSizeOverride = options.maxBallSize;
        for (let i = 0; i < this.balls.length; i += 1) {
          if (this.balls[i].r > this.maxBallSizeOverride) {
            this.balls[i].r = this.maxBallSizeOverride;
          }
        }
      }
      if (typeof options.maxBalls === "number") {
        this.maxBallsOverride = Math.max(0, Math.round(options.maxBalls));
        while (this.balls.length > this.maxBallsOverride) {
          const removed = this.balls.shift();
          if (removed && removed.stackId !== null) {
            this._reindexStack(removed.stackId);
          }
        }
      }
    },

    _getBallCfg(env) {
      const base = env.config.snowballs;
      return {
        ...base,
        maxBallSize: this.maxBallSizeOverride !== null ? this.maxBallSizeOverride : base.maxBallSize,
        maxBalls: this.maxBallsOverride !== null ? this.maxBallsOverride : base.maxBalls,
      };
    },

    getSnowCap() {
      return snowCap;
    },

    getBalls() {
      return this.balls;
    },

    getPowderCount() {
      return this.powder.length;
    },

    setAmount(count, env) {
      this.targetCount = Math.max(0, Math.round(count));
      this._syncFlakeCount(env);
    },

    _createBall(x, y, radius, ballCfg) {
      const ball = {
        id: this.nextBallId++,
        x,
        y,
        r: Math.min(radius, ballCfg.maxBallSize),
        vx: 0,
        vy: 0,
        angle: Math.random() * Math.PI * 2,
        profile: createLumpProfile(ballCfg),
        stackId: null,
        stackIndex: 0,
        grounded: false,
      };
      this.balls.push(ball);
      return ball;
    },

    _spawnPowder(x, y, radius, ballCfg) {
      const count = Math.round(randomBetween(ballCfg.powderCountMin, ballCfg.powderCountMax));
      for (let i = 0; i < count; i += 1) {
        if (this.powder.length >= ballCfg.powderMaxParticles) {
          this.powder.shift();
        }
        const angle = Math.random() * Math.PI * 2;
        const speed = randomBetween(ballCfg.powderMinSpeed, ballCfg.powderMaxSpeed);
        const life = randomBetween(ballCfg.powderMinLife, ballCfg.powderMaxLife);
        this.powder.push({
          x: x + Math.cos(angle) * Math.random() * radius * 0.6,
          y: y + Math.sin(angle) * Math.random() * radius * 0.6,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - speed * 0.25,
          r: randomBetween(ballCfg.powderMinRadius, ballCfg.powderMaxRadius),
          age: 0,
          life,
        });
      }
    },

    _getStackMembers(stackId) {
      if (stackId === null) {
        return [];
      }
      const members = [];
      for (let i = 0; i < this.balls.length; i += 1) {
        if (this.balls[i].stackId === stackId) {
          members.push(this.balls[i]);
        }
      }
      members.sort((a, b) => a.stackIndex - b.stackIndex);
      return members;
    },

    _reindexStack(stackId) {
      const members = this._getStackMembers(stackId);
      if (members.length <= 1) {
        for (let i = 0; i < members.length; i += 1) {
          members[i].stackId = null;
          members[i].stackIndex = 0;
        }
        return;
      }
      for (let i = 0; i < members.length; i += 1) {
        members[i].stackIndex = i;
      }
    },

    _detachBallFromStack(ball) {
      if (ball.stackId === null) {
        return;
      }
      const oldStackId = ball.stackId;
      ball.stackId = null;
      ball.stackIndex = 0;
      this._reindexStack(oldStackId);
    },

    _removeBall(ball, burst, ballCfg) {
      const idx = this.balls.indexOf(ball);
      if (idx === -1) {
        return;
      }
      const oldStackId = ball.stackId;
      this.balls.splice(idx, 1);
      if (oldStackId !== null) {
        this._reindexStack(oldStackId);
      }
      if (burst) {
        this._spawnPowder(ball.x, ball.y, ball.r, ballCfg);
      }
      if (this.drag && this.drag.balls && this.drag.balls.indexOf(ball) !== -1) {
        this.drag = null;
      }
    },

    _tryStackBall(movingBall, targetBall, ballCfg) {
      if (movingBall.stackId !== null) {
        return false;
      }
      const targetStack = targetBall.stackId !== null
        ? this._getStackMembers(targetBall.stackId)
        : [targetBall];
      if (targetStack.length >= ballCfg.maxStackSize) {
        return false;
      }
      const topBall = targetStack[targetStack.length - 1];
      if (movingBall.y >= topBall.y) {
        return false;
      }
      const maxOffsetX = (movingBall.r + topBall.r) * ballCfg.stackAlignRatio;
      if (Math.abs(movingBall.x - topBall.x) > maxOffsetX) {
        return false;
      }
      const relSpeed = Math.hypot(movingBall.vx - topBall.vx, movingBall.vy - topBall.vy);
      if (relSpeed > ballCfg.stackMaxDropSpeed) {
        return false;
      }
      const stackId = topBall.stackId !== null ? topBall.stackId : this.nextStackId++;
      if (topBall.stackId === null) {
        topBall.stackId = stackId;
        topBall.stackIndex = 0;
      }
      movingBall.stackId = stackId;
      movingBall.stackIndex = targetStack.length;
      movingBall.vx = topBall.vx;
      movingBall.vy = topBall.vy;
      movingBall.x = topBall.x;
      movingBall.y = topBall.y - (topBall.r + movingBall.r) * (1 - ballCfg.stackOverlapRatio);
      return true;
    },

    // --- Pointer handlers called by Engine only when interacting ---

    onPointerDown(x, y, env) {
      const ballCfg = this._getBallCfg(env);
      const landRect = env.layout && env.layout.landRect ? env.layout.landRect : null;
      const capCfg = env.config.winter.snowCap;

      // 1. Check balls top-to-bottom (so grabbing the top ball of a snowman wins).
      for (let i = this.balls.length - 1; i >= 0; i -= 1) {
        const ball = this.balls[i];
        const dist = Math.hypot(x - ball.x, y - ball.y);
        if (dist <= ball.r) {
          if (ball.stackId !== null) {
            const members = this._getStackMembers(ball.stackId);
            if (ball.stackIndex === 0 && members.length > 1) {
              // Grab bottom ball -> drag the whole snowman together.
              for (let m = 0; m < members.length; m += 1) {
                members[m].vx = 0;
                members[m].vy = 0;
              }
              this.drag = {
                kind: "stack",
                balls: members,
                primary: ball,
                offsets: members.map((m) => ({ dx: m.x - x, dy: m.y - y })),
                lastX: x,
                lastY: y,
                rollingOnCap: false,
              };
              return true;
            }
            // Grab top (or upper) ball -> peel it off the stack.
            this._detachBallFromStack(ball);
          }

          ball.vx = 0;
          ball.vy = 0;
          this.drag = {
            kind: "ball",
            balls: [ball],
            primary: ball,
            offsets: [{ dx: 0, dy: 0 }],
            lastX: x,
            lastY: y,
            rollingOnCap: false,
          };
          return true;
        }
      }

      // 2. Check snow cap -> scoop a new snowball and carve the cap.
      if (
        landRect &&
        this.balls.length < ballCfg.maxBalls &&
        snowCap.containsPoint(x, y, landRect, capCfg, ballCfg.capPickupPaddingY)
      ) {
        snowCap.carve(x, ballCfg.capCarveDepth, ballCfg.capCarveSpreadColumns, landRect, capCfg);
        const surfaceY = snowCap.surfaceYAt(x, landRect, capCfg);
        const ball = this._createBall(x, surfaceY - ballCfg.startRadius * 0.5, ballCfg.startRadius, ballCfg);
        this.drag = {
          kind: "ball",
          balls: [ball],
          primary: ball,
          offsets: [{ dx: 0, dy: 0 }],
          lastX: x,
          lastY: y,
          rollingOnCap: true,
        };
        return true;
      }

      return false;
    },

    onPointerMove(x, y, env) {
      if (!this.drag) {
        return;
      }
      const ballCfg = this._getBallCfg(env);
      const landRect = env.layout && env.layout.landRect ? env.layout.landRect : null;
      const capCfg = env.config.winter.snowCap;

      const dx = x - this.drag.lastX;
      const dy = y - this.drag.lastY;
      this.drag.lastX = x;
      this.drag.lastY = y;

      if (this.drag.kind === "stack") {
        for (let i = 0; i < this.drag.balls.length; i += 1) {
          const b = this.drag.balls[i];
          const off = this.drag.offsets[i];
          b.x = x + off.dx;
          b.y = y + off.dy;
          b.vx = 0;
          b.vy = 0;
        }
        return;
      }

      const ball = this.drag.primary;
      ball.x = x;
      ball.y = y;
      ball.vx = 0;
      ball.vy = 0;

      // Rotate and grow while rolling along the snow cap!
      const moveDist = Math.hypot(dx, dy);
      if (landRect && moveDist > 0) {
        const capBoundsLeft = landRect.left - capCfg.cornerOverhangPx;
        const capBoundsRight = landRect.right + capCfg.cornerOverhangPx;
        const overCapX = x >= capBoundsLeft && x <= capBoundsRight;
        const surfaceY = snowCap.surfaceYAt(x, landRect, capCfg);
        const nearCapY = Math.abs(y - surfaceY) <= ballCfg.capRollToleranceY + ball.r;
        if (overCapX && nearCapY) {
          this.drag.rollingOnCap = true;
          ball.angle += (dx / Math.max(1, ball.r)) * ballCfg.spinRollRatio;
          if (ball.r < ballCfg.maxBallSize) {
            ball.r = Math.min(ballCfg.maxBallSize, ball.r + Math.abs(dx) * ballCfg.growthRate);
            snowCap.carve(
              x,
              Math.abs(dx) * ballCfg.capRollCarveFactor,
              ballCfg.capCarveSpreadColumns,
              landRect,
              capCfg
            );
          }
        } else {
          this.drag.rollingOnCap = false;
        }
      }
    },

    onPointerUp(x, y, vx, vy, env) {
      if (!this.drag) {
        return;
      }
      const ballCfg = this._getBallCfg(env);
      const speed = Math.hypot(vx, vy);
      const scale = speed > ballCfg.maxThrowSpeed ? ballCfg.maxThrowSpeed / speed : 1;
      const throwVx = vx * ballCfg.throwVelocityScale * scale;
      const throwVy = vy * ballCfg.throwVelocityScale * scale;

      for (let i = 0; i < this.drag.balls.length; i += 1) {
        const b = this.drag.balls[i];
        b.vx = throwVx;
        b.vy = throwVy;
      }

      this.drag = null;
    },

    // --- Falling snow helpers ---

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

    // --- Ball physics update (sub-stepped) ---

    _updateBalls(dt, env) {
      const ballCfg = this._getBallCfg(env);
      const landRect = env.layout && env.layout.landRect ? env.layout.landRect : null;
      const draggedSet = new Set(this.drag ? this.drag.balls : []);

      // Choose substeps adaptively so fast balls never pass through the chat box.
      let maxSpeed = 0;
      let minRadius = ballCfg.maxBallSize;
      for (let i = 0; i < this.balls.length; i += 1) {
        const b = this.balls[i];
        const spd = Math.hypot(b.vx, b.vy);
        if (spd > maxSpeed) {
          maxSpeed = spd;
        }
        if (b.r < minRadius) {
          minRadius = b.r;
        }
      }
      const requiredSteps =
        minRadius > 0
          ? Math.ceil((maxSpeed * dt) / Math.max(1, minRadius * ballCfg.substepDistanceFactor))
          : ballCfg.physicsSubsteps;
      const substeps = clamp(
        Math.max(ballCfg.physicsSubsteps, requiredSteps),
        ballCfg.physicsSubsteps,
        ballCfg.maxSubsteps
      );
      const subDt = dt / substeps;
      const toBurst = new Set();

      for (let step = 0; step < substeps; step += 1) {
        // 1. Integrate motion for free balls (skip stacked upper balls; they follow base ball).
        for (let i = 0; i < this.balls.length; i += 1) {
          const b = this.balls[i];
          if (draggedSet.has(b) || toBurst.has(b)) {
            continue;
          }
          if (b.stackId !== null && b.stackIndex > 0) {
            continue;
          }
          b.vy += ballCfg.gravity * subDt;
          b.vx *= Math.pow(ballCfg.airDrag, subDt * 60);
          b.vy *= Math.pow(ballCfg.airDrag, subDt * 60);
          b.x += b.vx * subDt;
          b.y += b.vy * subDt;
          b.grounded = false;

          if (landRect) {
            const col = resolveCircleRoundedRect(
              b,
              landRect,
              ballCfg.bounce,
              ballCfg.rollingFriction,
              ballCfg.pushOutPaddingPx,
              ballCfg.restSpeedThreshold
            );
            if (col.hit) {
              if (col.impactSpeed >= ballCfg.hardHitBurstSpeed) {
                toBurst.add(b);
                continue;
              }
              if (col.onTopSurface) {
                b.grounded = true;
                b.angle += (b.vx * subDt) / Math.max(1, b.r) * ballCfg.spinRollRatio;
              }
            }
          }
        }

        // 2. Align upper stacked balls directly onto their lower neighbor.
        const visitedStacks = new Set();
        for (let i = 0; i < this.balls.length; i += 1) {
          const b = this.balls[i];
          if (b.stackId === null || visitedStacks.has(b.stackId)) {
            continue;
          }
          visitedStacks.add(b.stackId);
          const members = this._getStackMembers(b.stackId);
          for (let m = 1; m < members.length; m += 1) {
            const lower = members[m - 1];
            const upper = members[m];
            if (draggedSet.has(upper) || draggedSet.has(lower)) {
              continue;
            }
            const targetY = lower.y - (lower.r + upper.r) * (1 - ballCfg.stackOverlapRatio);
            const lerp = Math.min(1, ballCfg.stackSnapLerp * subDt);
            upper.x += (lower.x - upper.x) * lerp;
            upper.y += (targetY - upper.y) * lerp;
            upper.vx = lower.vx;
            upper.vy = lower.vy;
            upper.grounded = lower.grounded;
          }
        }

        // 3. Ball-to-ball collisions, stacking, knockoffs, and hard-hit bursts.
        for (let i = 0; i < this.balls.length; i += 1) {
          const a = this.balls[i];
          if (toBurst.has(a)) {
            continue;
          }
          for (let j = i + 1; j < this.balls.length; j += 1) {
            const b = this.balls[j];
            if (toBurst.has(b)) {
              continue;
            }
            if (a.stackId !== null && a.stackId === b.stackId) {
              continue;
            }
            if (draggedSet.has(a) && draggedSet.has(b)) {
              continue;
            }

            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const distSq = dx * dx + dy * dy;
            const minDist = a.r + b.r;
            if (distSq >= minDist * minDist || distSq < 1e-6) {
              continue;
            }

            // Gentle drop onto another ball can form a snowman stack!
            if (!draggedSet.has(a) && !draggedSet.has(b)) {
              if (this._tryStackBall(a, b, ballCfg) || this._tryStackBall(b, a, ballCfg)) {
                continue;
              }
            }

            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = minDist - dist;

            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const impactSpeed = Math.abs(rvx * nx + rvy * ny);

            // Hard impact bursts fast moving ball(s).
            if (impactSpeed >= ballCfg.hardHitBurstSpeed) {
              if (!draggedSet.has(a) && Math.hypot(a.vx, a.vy) >= Math.hypot(b.vx, b.vy)) {
                toBurst.add(a);
              } else if (!draggedSet.has(b)) {
                toBurst.add(b);
              }
              continue;
            }

            // Fast collision knocks upper pieces off a snowman!
            if (impactSpeed >= ballCfg.knockOffSpeed) {
              if (a.stackId !== null && a.stackIndex > 0) {
                this._detachBallFromStack(a);
                a.vy -= impactSpeed * ballCfg.knockOffVerticalBoost;
              }
              if (b.stackId !== null && b.stackIndex > 0) {
                this._detachBallFromStack(b);
                b.vy -= impactSpeed * ballCfg.knockOffVerticalBoost;
              }
            }

            const massA = a.r * a.r;
            const massB = b.r * b.r;
            const invMassA = draggedSet.has(a) ? 0 : 1 / massA;
            const invMassB = draggedSet.has(b) ? 0 : 1 / massB;
            const invMassSum = invMassA + invMassB;
            if (invMassSum === 0) {
              continue;
            }

            a.x -= nx * overlap * (invMassA / invMassSum);
            a.y -= ny * overlap * (invMassA / invMassSum);
            b.x += nx * overlap * (invMassB / invMassSum);
            b.y += ny * overlap * (invMassB / invMassSum);

            const velAlongNormal = rvx * nx + rvy * ny;
            if (velAlongNormal < 0) {
              const e = Math.abs(velAlongNormal) < ballCfg.restSpeedThreshold ? 0 : ballCfg.bounce;
              const impulse = (-(1 + e) * velAlongNormal) / invMassSum;
              a.vx -= impulse * invMassA * nx;
              a.vy -= impulse * invMassA * ny;
              b.vx += impulse * invMassB * nx;
              b.vy += impulse * invMassB * ny;
            }
          }
        }
      }

      // Apply bursts and check burst height / window edge despawns.
      const margin = ballCfg.despawnMarginPx;
      const burstCeilingY = landRect ? landRect.top - ballCfg.burstHeight : -Infinity;

      for (let i = this.balls.length - 1; i >= 0; i -= 1) {
        const b = this.balls[i];
        if (toBurst.has(b)) {
          this._removeBall(b, true, ballCfg);
          continue;
        }
        if (draggedSet.has(b)) {
          continue;
        }
        if (landRect && b.y - b.r < burstCeilingY) {
          this._removeBall(b, true, ballCfg);
          continue;
        }
        if (
          b.x + b.r < -margin ||
          b.x - b.r > env.width + margin ||
          b.y - b.r > env.height + margin
        ) {
          this._removeBall(b, false, ballCfg);
        }
      }

      // Update drifting powder particles.
      const powderDrag = Math.pow(ballCfg.powderDrag, dt * 60);
      let writeIdx = 0;
      for (let i = 0; i < this.powder.length; i += 1) {
        const p = this.powder[i];
        p.age += dt;
        if (p.age >= p.life) {
          continue;
        }
        p.vy += ballCfg.powderGravity * dt;
        p.vx *= powderDrag;
        p.vy *= powderDrag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        this.powder[writeIdx] = p;
        writeIdx += 1;
      }
      this.powder.length = writeIdx;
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

      this._updateBalls(dt, env);
    },

    _renderBallsAndSnowmen(ctx, env) {
      const ballCfg = this._getBallCfg(env);
      const palette = env.isDarkMode ? ballCfg.darkPalette : ballCfg.lightPalette;

      // Render each ball with its rotating lumpy outline and soft lighting.
      for (let i = 0; i < this.balls.length; i += 1) {
        const b = this.balls[i];
        const pts = getBallOutlinePoints(b);

        ctx.save();
        traceClosedSmoothPoints(ctx, pts);
        ctx.shadowColor = palette.ballShadow;
        ctx.shadowBlur = Math.max(4, b.r * 0.28);
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = Math.max(1, b.r * 0.12);

        const grad = ctx.createRadialGradient(
          b.x - b.r * 0.3,
          b.y - b.r * 0.35,
          b.r * 0.1,
          b.x,
          b.y,
          b.r * 1.1
        );
        grad.addColorStop(0, palette.ballTop);
        grad.addColorStop(0.6, palette.ballMid);
        grad.addColorStop(1, palette.ballBottom);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();

        ctx.save();
        traceClosedSmoothPoints(ctx, pts);
        ctx.strokeStyle = palette.ballOutline;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      // Draw accessories on every stacked snowman (2 or 3 balls).
      const drawnStacks = new Set();
      for (let i = 0; i < this.balls.length; i += 1) {
        const b = this.balls[i];
        if (b.stackId === null || drawnStacks.has(b.stackId)) {
          continue;
        }
        drawnStacks.add(b.stackId);
        const members = this._getStackMembers(b.stackId);
        if (members.length >= 2) {
          drawSnowmanAccessories(ctx, members, palette);
        }
      }

      // Draw drifting powdered snow burst particles.
      if (this.powder.length > 0) {
        ctx.save();
        ctx.fillStyle = palette.powderColor;
        for (let i = 0; i < this.powder.length; i += 1) {
          const p = this.powder[i];
          const alpha = clamp(1 - p.age / p.life, 0, 1);
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * (0.6 + 0.4 * alpha), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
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

      // 4. Draw interactive snowballs, snowmen, and powder bursts.
      this._renderBallsAndSnowmen(ctx, env);
    },
  };

  root.seasons.winter = winterSeason;
})();
