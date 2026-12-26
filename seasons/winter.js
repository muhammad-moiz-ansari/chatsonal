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

  /**
   * Computes collision info between a circle (cx, cy, r) and a solid rounded rectangle.
   * Returns { nx, ny, penetration, contactX, contactY } or null when not colliding.
   */
  function roundedRectCollision(cx, cy, r, rect) {
    const cr = clamp(rect.radius || 0, 0, Math.min(rect.width, rect.height) / 2);
    const innerLeft = rect.left + cr;
    const innerTop = rect.top + cr;
    const innerRight = rect.right - cr;
    const innerBottom = rect.bottom - cr;

    const closestX = clamp(cx, innerLeft, innerRight);
    const closestY = clamp(cy, innerTop, innerBottom);
    const dx = cx - closestX;
    const dy = cy - closestY;
    const dist = Math.hypot(dx, dy);

    if (dist > 0) {
      const signedDist = dist - cr;
      if (signedDist >= r) {
        return null;
      }
      const nx = dx / dist;
      const ny = dy / dist;
      return {
        nx,
        ny,
        penetration: r - signedDist,
        contactX: closestX + nx * cr,
        contactY: closestY + ny * cr,
      };
    }

    // Ball center is strictly inside the inner rectangle (e.g. box moved/grew over it).
    // Push out through the nearest outer face.
    const distLeft = cx - rect.left;
    const distRight = rect.right - cx;
    const distTop = cy - rect.top;
    const distBottom = rect.bottom - cy;
    const minDist = Math.min(distLeft, distRight, distTop, distBottom);

    if (minDist === distTop) {
      return { nx: 0, ny: -1, penetration: distTop + r, contactX: cx, contactY: rect.top };
    }
    if (minDist === distBottom) {
      return { nx: 0, ny: 1, penetration: distBottom + r, contactX: cx, contactY: rect.bottom };
    }
    if (minDist === distLeft) {
      return { nx: -1, ny: 0, penetration: distLeft + r, contactX: rect.left, contactY: cy };
    }
    return { nx: 1, ny: 0, penetration: distRight + r, contactX: rect.right, contactY: cy };
  }

  /**
   * Builds a smooth, slightly lumpy yet mostly round closed contour for a snowball.
   * When landRect is provided, vertices that would poke inside the rounded chat box
   * are clamped flush to the outer boundary for pixel-accurate edge-to-edge contact.
   */
  function traceBallContour(ctx, ball, ballCfg, landRect) {
    const segments = ballCfg.contourSegments;
    const twoPi = Math.PI * 2;
    const points = new Array(segments);

    for (let i = 0; i < segments; i += 1) {
      const localAngle = (i / segments) * twoPi;
      const lobeA = Math.sin(localAngle * ballCfg.lobeCountA + ball.lobePhaseA) * ballCfg.lobeWeightA;
      const lobeB = Math.sin(localAngle * ballCfg.lobeCountB + ball.lobePhaseB) * ballCfg.lobeWeightB;
      const radiusScale = 1 + ballCfg.lumpiness * (lobeA + lobeB);
      const r = ball.radius * radiusScale;
      const worldAngle = localAngle + ball.rotation;
      let px = ball.x + Math.cos(worldAngle) * r;
      let py = ball.y + Math.sin(worldAngle) * r;

      if (landRect) {
        const hit = roundedRectCollision(px, py, 0, landRect);
        if (hit && hit.penetration > 0) {
          px += hit.nx * hit.penetration;
          py += hit.ny * hit.penetration;
        }
      }
      points[i] = { x: px, y: py };
    }

    const firstMidX = (points[segments - 1].x + points[0].x) / 2;
    const firstMidY = (points[segments - 1].y + points[0].y) / 2;
    ctx.beginPath();
    ctx.moveTo(firstMidX, firstMidY);
    for (let i = 0; i < segments; i += 1) {
      const next = points[(i + 1) % segments];
      const midX = (points[i].x + next.x) / 2;
      const midY = (points[i].y + next.y) / 2;
      ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
    }
    ctx.closePath();
  }

  /**
   * Dynamic heightfield snow cap along the top of the chat input box.
   * Starts as a delicate thin white line, builds up organically from falling flakes,
   * wraps smoothly around both rounded corners, and loses snow wherever picked up or rolled.
   */
  const snowCap = {
    columns: 0,
    width: 0,
    heights: [],
    nextHeights: [],
    waveBias: [],
    shoulderFactors: [],
    bottomFullOffsets: [],
    darkPattern: null,
    lightPattern: null,

    reset() {
      this.columns = 0;
      this.width = 0;
      this.heights = [];
      this.nextHeights = [];
      this.waveBias = [];
      this.shoulderFactors = [];
      this.bottomFullOffsets = [];
    },

    _getBounds(landRect, capCfg) {
      const cornerRadius = clamp(
        landRect.radius || 0,
        0,
        Math.min(landRect.width, landRect.height) / 2
      );
      const innerLeft = landRect.left + cornerRadius;
      const innerRight = landRect.right - cornerRadius;
      const maxAngle = typeof capCfg.maxWrapAngleRad === "number" ? capCfg.maxWrapAngleRad : 1.02;
      const wrapSpan = cornerRadius * Math.sin(maxAngle);
      const left = innerLeft - wrapSpan;
      const right = innerRight + wrapSpan;
      const width = Math.max(0, right - left);
      const shoulderWidth = clamp(
        wrapSpan > 0 ? wrapSpan : capCfg.shoulderMinWidthPx,
        capCfg.shoulderMinWidthPx,
        capCfg.shoulderMaxWidthPx
      );
      return { left, right, width, cornerRadius, innerLeft, innerRight, wrapSpan, shoulderWidth };
    },

    /**
     * Exact outer circular-arc Y coordinate of the rounded/pill input box top edge at x.
     */
    _rimYAt(x, landRect, bounds) {
      const r = bounds.cornerRadius;
      if (r <= 0) {
        return landRect.top;
      }
      let dx = 0;
      if (x < bounds.innerLeft) {
        dx = Math.min(r, bounds.innerLeft - x);
      } else if (x > bounds.innerRight) {
        dx = Math.min(r, x - bounds.innerRight);
      }
      if (dx <= 0) {
        return landRect.top;
      }
      return landRect.top + r - Math.sqrt(Math.max(0, r * r - dx * dx));
    },

    _rawWave(u, capCfg, phaseShift) {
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
      const bounds = this._getBounds(landRect, capCfg);
      const desiredCols = clamp(
        Math.round(bounds.width / capCfg.columnWidthPx),
        capCfg.minColumns,
        capCfg.maxColumns
      );

      if (desiredCols === this.columns && Math.abs(bounds.width - this.width) <= capCfg.columnWidthPx) {
        return bounds;
      }

      const oldHeights = this.heights;
      const oldCols = this.columns;
      const newHeights = new Array(desiredCols);
      const newWaveBias = new Array(desiredCols);
      const newShoulders = new Array(desiredCols);
      const newBottomFull = new Array(desiredCols);

      const maxRawAmp =
        capCfg.primaryWaveAmpPx + capCfg.secondaryWaveAmpPx + capCfg.tertiaryWaveAmpPx;
      const twoPi = Math.PI * 2;

      for (let i = 0; i < desiredCols; i += 1) {
        const u = desiredCols > 1 ? i / (desiredCols - 1) : 0;
        const xOffset = u * bounds.width;
        const distFromEdge = Math.min(xOffset, bounds.width - xOffset);
        const shoulder = this._shoulderFactor(distFromEdge, bounds.shoulderWidth, capCfg);
        newShoulders[i] = shoulder;

        const normWave = maxRawAmp > 0 ? (this._rawWave(u, capCfg, 0) / maxRawAmp + 1) / 2 : 0.5;
        newWaveBias[i] = capCfg.depositWaveBiasMin + normWave * capCfg.depositWaveBiasSpan;

        const bottomWave =
          Math.sin(u * twoPi * capCfg.bottomOverlapWaveCycles + capCfg.bottomOverlapWavePhase) *
          capCfg.bottomOverlapWaveAmpPx;
        const cornerExtra = (1 - shoulder) * capCfg.bottomCornerExtraDropPx;
        newBottomFull[i] = capCfg.bottomOverlapBasePx + bottomWave + cornerExtra;

        if (oldCols > 1 && desiredCols > 1) {
          const srcPos = u * (oldCols - 1);
          const low = Math.floor(srcPos);
          const high = Math.min(oldCols - 1, low + 1);
          const frac = srcPos - low;
          newHeights[i] = oldHeights[low] + (oldHeights[high] - oldHeights[low]) * frac;
        } else {
          // Initial delicate thin white line along the top edge of the box.
          newHeights[i] = capCfg.startingHeight * shoulder;
        }
      }

      this.columns = desiredCols;
      this.width = bounds.width;
      this.heights = newHeights;
      this.nextHeights = new Array(desiredCols).fill(0);
      this.waveBias = newWaveBias;
      this.shoulderFactors = newShoulders;
      this.bottomFullOffsets = newBottomFull;

      return bounds;
    },

    heightAt(worldX, landRect, capCfg) {
      if (!landRect || this.columns < 2) {
        return 0;
      }
      const bounds = this._getBounds(landRect, capCfg);
      const u = clamp((worldX - bounds.left) / bounds.width, 0, 1);
      const floatIdx = u * (this.columns - 1);
      const low = Math.floor(floatIdx);
      const high = Math.min(this.columns - 1, low + 1);
      const frac = floatIdx - low;
      return this.heights[low] + (this.heights[high] - this.heights[low]) * frac;
    },

    surfaceYAt(worldX, landRect, capCfg) {
      if (!landRect) {
        return 0;
      }
      const bounds = this._getBounds(landRect, capCfg);
      return this._rimYAt(worldX, landRect, bounds) - this.heightAt(worldX, landRect, capCfg);
    },

    deposit(worldX, flakeRadius, landRect, capCfg) {
      if (!landRect || this.columns < 2) {
        return;
      }
      const bounds = this._getBounds(landRect, capCfg);
      const u = clamp((worldX - bounds.left) / bounds.width, 0, 1);
      const centerIdx = Math.round(u * (this.columns - 1));
      const baseAmount = capCfg.growthSpeed * flakeRadius;
      const spread = capCfg.depositSpreadColumns;
      const twoSigmaSq = 2 * capCfg.depositSigmaColumns * capCfg.depositSigmaColumns;

      for (let d = -spread; d <= spread; d += 1) {
        const idx = centerIdx + d;
        if (idx < 0 || idx >= this.columns) {
          continue;
        }
        const weight = Math.exp(-(d * d) / twoSigmaSq);
        const shoulder = this.shoulderFactors[idx];
        const colMax = capCfg.maxHeight * shoulder;
        const delta = baseAmount * weight * this.waveBias[idx] * shoulder;
        this.heights[idx] = Math.min(colMax, this.heights[idx] + delta);
      }
    },

    /**
     * Scoops/consumes snow across [worldX - radiusPx, worldX + radiusPx].
     * Returns consumed cross-sectional snow area in CSS px².
     */
    consume(worldX, radiusPx, maxDepthPx, landRect, capCfg) {
      if (!landRect || this.columns < 2 || radiusPx <= 0 || maxDepthPx <= 0) {
        return 0;
      }
      const bounds = this._getBounds(landRect, capCfg);
      const colStep = bounds.width / (this.columns - 1);
      const startX = worldX - radiusPx;
      const endX = worldX + radiusPx;
      const minResidualBase =
        typeof capCfg.minResidualHeightPx === "number" ? capCfg.minResidualHeightPx : 0;
      let consumedArea = 0;

      for (let i = 0; i < this.columns; i += 1) {
        const colX = bounds.left + i * colStep;
        if (colX < startX || colX > endX) {
          continue;
        }
        const norm = (colX - worldX) / radiusPx;
        const weight = Math.max(0, 1 - norm * norm);
        // Leave a delicate residual ribbon (like claude.ai/new) instead of tearing gaps.
        const floorH = Math.min(this.heights[i], minResidualBase * this.shoulderFactors[i]);
        const available = Math.max(0, this.heights[i] - floorH);
        const take = Math.min(available, maxDepthPx * weight);
        if (take > 0) {
          this.heights[i] -= take;
          consumedArea += take * colStep;
        }
      }
      return consumedArea;
    },

    update(dt, landRect, capCfg, ambientScale) {
      if (!landRect) {
        this.reset();
        return;
      }
      this._ensureGrid(landRect, capCfg);
      if (this.columns < 3 || dt <= 0) {
        return;
      }

      // Smooth steady accumulation while snow falls (matches Claude's 0px -> thick cap in ~15-25s).
      const rate = capCfg.ambientAccumulationPxPerSec || 0;
      const scale = typeof ambientScale === "number" ? Math.max(0, ambientScale) : 0;
      if (rate > 0 && scale > 0) {
        const baseGain = rate * scale * dt;
        for (let i = 0; i < this.columns; i += 1) {
          const shoulder = this.shoulderFactors[i];
          const colMax = capCfg.maxHeight * shoulder;
          if (this.heights[i] < colMax) {
            this.heights[i] = Math.min(
              colMax,
              this.heights[i] + baseGain * this.waveBias[i] * shoulder
            );
          }
        }
      }

      const stepFactor = Math.min(capCfg.maxSettleStepFactor, capCfg.settleRate * dt);
      const src = this.heights;
      const dst = this.nextHeights;
      dst[0] = src[0];
      dst[this.columns - 1] = src[this.columns - 1];

      for (let i = 1; i < this.columns - 1; i += 1) {
        const avgNeighbor = (src[i - 1] + src[i + 1]) / 2;
        dst[i] = Math.max(0, src[i] + stepFactor * (avgNeighbor - src[i]));
      }

      this.heights = dst;
      this.nextHeights = src;
    },

    getGrainPattern(ctx, capCfg, palette, isDarkMode) {
      const key = isDarkMode ? "darkPattern" : "lightPattern";
      if (!this[key]) {
        const tile = createGrainTile(capCfg, palette);
        this[key] = ctx.createPattern(tile, "repeat");
      }
      return this[key];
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
      const pattern = this.getGrainPattern(ctx, capCfg, palette, isDarkMode);
      const colStep = bounds.width / (this.columns - 1);
      const twoPi = Math.PI * 2;

      // Render contiguous visible segments so scooped-out gaps reveal the bare box rim.
      let startIdx = -1;
      for (let i = 0; i <= this.columns; i += 1) {
        const visible = i < this.columns && this.heights[i] > capCfg.minVisibleHeightPx;
        if (visible && startIdx === -1) {
          startIdx = i;
        } else if (!visible && startIdx !== -1) {
          const endIdx = i - 1;
          this._renderSegment(
            ctx,
            startIdx,
            endIdx,
            bounds,
            colStep,
            landRect,
            capCfg,
            palette,
            pattern,
            twoPi
          );
          startIdx = -1;
        }
      }
    },

    _renderSegment(
      ctx,
      startIdx,
      endIdx,
      bounds,
      colStep,
      landRect,
      capCfg,
      palette,
      pattern,
      twoPi
    ) {
      const count = endIdx - startIdx + 1;
      if (count < 2) {
        return;
      }

      const topPoints = new Array(count);
      const bottomPoints = new Array(count);
      const backTopPoints = new Array(count);
      let peakHeight = 0;
      let minY = landRect.top;
      let maxY = landRect.top;

      for (let k = 0; k < count; k += 1) {
        const idx = startIdx + k;
        const u = idx / (this.columns - 1);
        const x = bounds.left + idx * colStep;
        const h = this.heights[idx];
        const shoulder = this.shoulderFactors[idx];
        const depthScale = clamp(h / capCfg.fullThicknessRefPx, 0, 1);
        const rimY = this._rimYAt(x, landRect, bounds);

        if (h > peakHeight) {
          peakHeight = h;
        }

        // Taper smoothly to zero at outer pill tips and at edges of any gap.
        let edgeTaper = 1;
        if (k === 0 && startIdx > 0) {
          edgeTaper = 0;
        } else if (k === count - 1 && endIdx < this.columns - 1) {
          edgeTaper = 0;
        }

        const effectiveH = h * edgeTaper;
        const topY = rimY - effectiveH;
        // Bottom edge hugs strictly INSIDE the actual pill rim so nothing ever hangs in mid-air.
        const bottomOverlap = Math.max(
          this.bottomFullOffsets[idx] * depthScale * edgeTaper * shoulder,
          capCfg.minCornerThicknessPx * depthScale * edgeTaper * shoulder - effectiveH
        );
        const bottomY = rimY + Math.max(0, bottomOverlap);

        topPoints[k] = { x, y: topY };
        bottomPoints[count - 1 - k] = { x, y: bottomY };

        // Keep back drift strictly inside the flat top interior so nothing floats above pill corners.
        const inCornerArc = x < bounds.innerLeft || x > bounds.innerRight;
        const shiftedWave =
          (this._rawWave(u, capCfg, capCfg.backRidgePhaseShift) - this._rawWave(u, capCfg, 0)) /
          Math.max(1, capCfg.primaryWaveAmpPx + capCfg.secondaryWaveAmpPx);
        const backExtra = inCornerArc
          ? 0
          : (capCfg.backRidgeBoostPx + Math.max(0, shiftedWave) * capCfg.backRidgeBoostPx) *
            depthScale *
            shoulder *
            shoulder *
            edgeTaper;
        backTopPoints[k] = { x, y: topY - backExtra };

        if (topY < minY) {
          minY = topY;
        }
        if (bottomY > maxY) {
          maxY = bottomY;
        }
      }

      const traceMain = () => {
        ctx.beginPath();
        traceSmoothPoints(ctx, topPoints, true);
        traceSmoothPoints(ctx, bottomPoints, false);
        ctx.closePath();
      };

      // 1. Subtle distant back drift once snow is thick enough.
      if (peakHeight >= capCfg.backRidgeMinHeightPx) {
        ctx.save();
        ctx.beginPath();
        traceSmoothPoints(ctx, backTopPoints, true);
        traceSmoothPoints(ctx, bottomPoints, false);
        ctx.closePath();
        ctx.fillStyle = palette.backRidgeColor;
        ctx.fill();
        ctx.restore();
      }

      // 2. Soft underside contact shadow onto the chat box.
      ctx.save();
      traceMain();
      ctx.shadowColor = palette.shadowColor;
      ctx.shadowBlur = capCfg.shadowBlurPx * clamp(peakHeight / capCfg.fullThicknessRefPx, 0, 1);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = capCfg.shadowOffsetYPx;
      ctx.fillStyle = palette.bottomColor;
      ctx.fill();
      ctx.restore();

      // 3. Clipped snow body, layered inner drift shadow, and matte grainy texture.
      ctx.save();
      traceMain();
      ctx.clip();

      const gradHeight = Math.max(1, maxY - minY);
      const grad = ctx.createLinearGradient(0, minY, 0, maxY);
      grad.addColorStop(0, palette.topColor);
      grad.addColorStop(capCfg.gradientMidStop, palette.midColor);
      grad.addColorStop(1, palette.bottomColor);
      ctx.fillStyle = grad;
      ctx.fillRect(bounds.left + startIdx * colStep, minY, (count - 1) * colStep, gradHeight);

      if (peakHeight >= capCfg.innerShadeMinHeightPx) {
        const shadePoints = new Array(count);
        for (let k = 0; k < count; k += 1) {
          const idx = startIdx + k;
          const u = idx / (this.columns - 1);
          const x = bounds.left + idx * colStep;
          const depthScale = clamp(this.heights[idx] / capCfg.fullThicknessRefPx, 0, 1);
          const shadeWave =
            Math.sin(u * twoPi * capCfg.innerShadeWaveCycles + capCfg.innerShadeWavePhase) *
            capCfg.innerShadeWaveAmpPx *
            depthScale;
          const shadeY =
            landRect.top - this.heights[idx] * capCfg.innerShadeOffsetRatio + shadeWave;
          shadePoints[k] = { x, y: shadeY };
        }
        ctx.beginPath();
        traceSmoothPoints(ctx, shadePoints, true);
        traceSmoothPoints(ctx, bottomPoints, false);
        ctx.closePath();
        ctx.fillStyle = palette.innerShadeColor;
        ctx.fill();
      }

      if (pattern) {
        ctx.globalAlpha = capCfg.grainOpacity;
        ctx.fillStyle = pattern;
        ctx.fillRect(bounds.left + startIdx * colStep, minY, (count - 1) * colStep, gradHeight);
        ctx.globalAlpha = 1;
      }

      ctx.restore();

      // 4. Delicate crest and bottom edge definition (skipped when alpha is 0, e.g. dark mode).
      if (palette.rimColor !== "rgba(255, 255, 255, 0)" || palette.bottomEdgeColor !== "rgba(0, 0, 0, 0)") {
        ctx.save();
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.lineWidth = capCfg.rimLineWidthPx;

        if (palette.rimColor !== "rgba(255, 255, 255, 0)") {
          ctx.beginPath();
          traceSmoothPoints(ctx, topPoints, true);
          ctx.strokeStyle = palette.rimColor;
          ctx.stroke();
        }
        if (palette.bottomEdgeColor !== "rgba(0, 0, 0, 0)") {
          ctx.beginPath();
          traceSmoothPoints(ctx, bottomPoints, true);
          ctx.strokeStyle = palette.bottomEdgeColor;
          ctx.stroke();
        }
        ctx.restore();
      }
    },
  };

  /**
   * Deterministic PRNG (mulberry32) so frost crystal patterns stay stable across resizes.
   */
  function createSeededRandom(seed) {
    let state = seed >>> 0;
    return function nextRandom() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Draws a delicate branching ice-crystal fern dendrite growing inward from the box rim.
   */
  function drawFrostFrond(ctx, x, y, angle, length, frostCfg, palette, rand, alphaScale) {
    const endX = x + Math.cos(angle) * length;
    const endY = y + Math.sin(angle) * length;

    // Faint cold sheen underneath the main needle.
    ctx.save();
    ctx.globalAlpha *= alphaScale;
    ctx.lineCap = "round";
    ctx.strokeStyle = palette.frondGlowColor;
    ctx.lineWidth = frostCfg.frondLineWidthPx * 2.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    // Crisp hair-thin main crystal stem.
    ctx.strokeStyle = palette.frondColor;
    ctx.lineWidth = frostCfg.frondLineWidthPx;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    // V-shaped side fern barbs along the stem.
    ctx.lineWidth = frostCfg.frondBarbLineWidthPx;
    for (let t = frostCfg.frondBarbStepMin; t <= frostCfg.frondBarbStepMax; t += frostCfg.frondBarbSpacing) {
      const bx = x + Math.cos(angle) * length * t;
      const by = y + Math.sin(angle) * length * t;
      const barbLen = length * (1 - t * 0.58) * frostCfg.frondBarbLengthRatio * (0.7 + rand() * 0.5);
      for (const side of [-1, 1]) {
        const bAngle = angle + side * (frostCfg.frondBarbAngleRad + (rand() - 0.5) * 0.16);
        const ex = bx + Math.cos(bAngle) * barbLen;
        const ey = by + Math.sin(bAngle) * barbLen;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Occasional finer secondary fork near the outer half of a barb.
        if (rand() < frostCfg.frondSubBranchChance && barbLen > 5) {
          const midX = (bx + ex) / 2;
          const midY = (by + ey) / 2;
          const subAngle = bAngle + side * frostCfg.frondBarbAngleRad * 0.7;
          ctx.beginPath();
          ctx.moveTo(midX, midY);
          ctx.lineTo(midX + Math.cos(subAngle) * barbLen * 0.45, midY + Math.sin(subAngle) * barbLen * 0.45);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  /**
   * Cached crystalline window-frost overlay clipped strictly inside the rounded input box.
   * Rebuilt only when box size, corner radius, DPR, or light/dark theme changes.
   */
  const windowFrost = {
    canvas: null,
    key: "",
    strength: 0,

    reset() {
      this.canvas = null;
      this.key = "";
      this.strength = 0;
    },

    update(dt, frostCfg, avgCapHeight, fullRefPx) {
      if (!frostCfg || !frostCfg.enabled) {
        this.strength = 0;
        return;
      }
      if (this.strength === 0) {
        this.strength = frostCfg.initialStrength;
      }
      const depthFactor = fullRefPx > 0 ? clamp(avgCapHeight / fullRefPx, 0, 1) : 0;
      const target =
        frostCfg.initialStrength + (frostCfg.maxStrength - frostCfg.initialStrength) * depthFactor;
      const blend = Math.min(1, frostCfg.strengthEaseRate * dt);
      this.strength += (target - this.strength) * blend;
    },

    _buildCache(w, h, r, dpr, frostCfg, isDarkMode) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      const ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const palette = isDarkMode ? frostCfg.darkPalette : frostCfg.lightPalette;
      const rand = createSeededRandom(frostCfg.seed);
      const clampedR = clamp(r, 0, Math.min(w, h) / 2);

      // Clip strictly inside the rounded pill input box.
      traceRoundedRect(ctx, 0, 0, w, h, clampedR);
      ctx.clip();

      // 1. Subtle icy mist border hugging the rounded rim.
      traceRoundedRect(ctx, 0, 0, w, h, clampedR);
      ctx.strokeStyle = palette.rimMistColor;
      ctx.lineWidth = frostCfg.rimMistBandPx;
      ctx.stroke();

      // 2. Asymmetric radial icy haze at the 4 corners (leaves center readable).
      const baseCornerMist = h * frostCfg.mistCornerRadiusRatio;
      const cornerSpecs = [
        { cx: w - clampedR * 0.25, cy: clampedR * 0.25, spec: frostCfg.corners.topRight, aMin: Math.PI * 0.56, aMax: Math.PI * 0.98 },
        { cx: clampedR * 0.25, cy: h - clampedR * 0.25, spec: frostCfg.corners.bottomLeft, aMin: -Math.PI * 0.44, aMax: -Math.PI * 0.02 },
        { cx: clampedR * 0.25, cy: clampedR * 0.25, spec: frostCfg.corners.topLeft, aMin: Math.PI * 0.02, aMax: Math.PI * 0.44 },
        { cx: w - clampedR * 0.25, cy: h - clampedR * 0.25, spec: frostCfg.corners.bottomRight, aMin: Math.PI * 1.02, aMax: Math.PI * 1.44 },
      ];

      for (let i = 0; i < cornerSpecs.length; i += 1) {
        const c = cornerSpecs[i];
        const mistR = Math.max(18, baseCornerMist * (0.75 + c.spec.strength * 0.55));
        const grad = ctx.createRadialGradient(c.cx, c.cy, 0, c.cx, c.cy, mistR);
        grad.addColorStop(0, palette.mistColor);
        grad.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.save();
        ctx.globalAlpha = c.spec.strength;
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      // 3. Fine crystalline dust speckles tightly hugging corners and top/bottom edges.
      const perimeter = 2 * (w + h);
      const totalDust = Math.round((perimeter / 100) * frostCfg.dustCountPer100Px);
      const maxEdgeDepth = h * frostCfg.edgeDustDepthRatio;

      for (let i = 0; i < totalDust; i += 1) {
        let px;
        let py;
        let alpha = 1;
        const pick = rand();

        if (pick < 0.72) {
          // Corner-concentrated frost spray (heaviest top-right & bottom-left).
          const cPick = rand();
          let cIdx = 0;
          if (cPick < 0.44) {
            cIdx = 0; // top-right
          } else if (cPick < 0.74) {
            cIdx = 1; // bottom-left
          } else if (cPick < 0.88) {
            cIdx = 2; // top-left
          } else {
            cIdx = 3; // bottom-right
          }
          const c = cornerSpecs[cIdx];
          const reachX = Math.max(24, w * 0.16 * (0.55 + c.spec.strength * 0.65));
          const reachY = Math.max(18, h * 0.82 * (0.55 + c.spec.strength * 0.45));
          const fx = Math.pow(rand(), frostCfg.dustEdgeFalloff);
          const fy = Math.pow(rand(), frostCfg.dustEdgeFalloff * 0.9);
          px = cIdx === 0 || cIdx === 3 ? w - fx * reachX : fx * reachX;
          py = cIdx === 0 || cIdx === 2 ? fy * reachY : h - fy * reachY;
          alpha = (0.35 + rand() * 0.65) * c.spec.strength * (1 - Math.max(fx, fy) * 0.6);
        } else {
          // Sparse dust clinging along the top and bottom borders.
          px = rand() * w;
          const depth = Math.pow(rand(), frostCfg.dustEdgeFalloff) * maxEdgeDepth;
          py = rand() < 0.62 ? depth : h - depth;
          alpha = (0.2 + rand() * 0.45) * (1 - depth / Math.max(1, maxEdgeDepth));
        }

        const sz = frostCfg.dustMinSizePx + rand() * (frostCfg.dustMaxSizePx - frostCfg.dustMinSizePx);
        ctx.save();
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.fillStyle = rand() < frostCfg.dustBrightChance ? palette.dustBrightColor : palette.dustColor;
        ctx.beginPath();
        ctx.arc(px, py, sz * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 4. Delicate branching ice-crystal fern dendrites anchored around the 4 corners.
      for (let i = 0; i < cornerSpecs.length; i += 1) {
        const c = cornerSpecs[i];
        const maxLen = Math.min(
          frostCfg.frondMaxLengthPx,
          Math.max(frostCfg.frondMinLengthPx, h * c.spec.lengthRatio)
        );
        for (let f = 0; f < c.spec.fronds; f += 1) {
          const t = c.spec.fronds > 1 ? f / (c.spec.fronds - 1) : 0.5;
          const baseX =
            i === 0 || i === 3
              ? w - clampedR * 0.1 - rand() * (w * 0.11 * c.spec.strength + clampedR * 0.4)
              : clampedR * 0.1 + rand() * (w * 0.11 * c.spec.strength + clampedR * 0.4);
          const baseY =
            i === 0 || i === 2
              ? rand() * clampedR * 0.55
              : h - rand() * clampedR * 0.55;
          const angle = c.aMin + t * (c.aMax - c.aMin) + (rand() - 0.5) * 0.25;
          const len =
            (frostCfg.frondMinLengthPx + rand() * (maxLen - frostCfg.frondMinLengthPx)) *
            (0.7 + rand() * 0.45);
          drawFrostFrond(ctx, baseX, baseY, angle, len, frostCfg, palette, rand, c.spec.strength);
        }
      }

      // Sparse delicate needles creeping inward from the top and bottom flat rims.
      for (let f = 0; f < frostCfg.topRimFronds; f += 1) {
        const x = clampedR + rand() * Math.max(1, w - clampedR * 2);
        const angle = Math.PI * 0.5 + (rand() - 0.5) * 0.65;
        const minL = frostCfg.frondMinLengthPx * 0.7;
        const len = minL + rand() * (frostCfg.frondMaxLengthPx * 0.48 - minL);
        drawFrostFrond(ctx, x, 0, angle, len, frostCfg, palette, rand, 0.58);
      }
      for (let f = 0; f < frostCfg.bottomRimFronds; f += 1) {
        const x = clampedR + rand() * Math.max(1, w - clampedR * 2);
        const angle = -Math.PI * 0.5 + (rand() - 0.5) * 0.65;
        const minL = frostCfg.frondMinLengthPx * 0.6;
        const len = minL + rand() * (frostCfg.frondMaxLengthPx * 0.36 - minL);
        drawFrostFrond(ctx, x, h, angle, len, frostCfg, palette, rand, 0.45);
      }

      return canvas;
    },

    render(ctx, landRect, frostCfg, dpr, isDarkMode) {
      if (!frostCfg || !frostCfg.enabled || !landRect || this.strength <= 0) {
        return;
      }
      const w = Math.max(1, Math.round(landRect.width));
      const h = Math.max(1, Math.round(landRect.height));
      const r = Math.round(landRect.radius || 0);
      const key = `${w}x${h}@${r}:${isDarkMode ? "d" : "l"}:${dpr}`;

      if (this.key !== key || !this.canvas) {
        this.canvas = this._buildCache(w, h, r, dpr, frostCfg, isDarkMode);
        this.key = key;
      }

      ctx.save();
      ctx.globalAlpha = clamp(this.strength, 0, 1);
      ctx.drawImage(this.canvas, landRect.left, landRect.top, landRect.width, landRect.height);
      ctx.restore();
    },
  };

  /**
   * Draws original cozy accessories for stacked snowmen (2+ balls):
   * - Knitted winter beanie with ribbed cuff and fluffy pom-pom
   * - Pebble eyes with tiny catchlights, playful carrot nose, pebble smile
   * - Striped warm scarf with swaying tail
   * - Forked birch/twig arms
   * - Pebble buttons on lower body ball(s)
   */
  function drawSnowmanAccessories(ctx, unit, ballCfg, elapsedSeconds) {
    const s = ballCfg.snowman;
    const count = unit.balls.length;
    if (count < 2) {
      return;
    }

    const head = unit.balls[count - 1];
    const body = unit.balls[count - 2];
    const hr = head.radius;
    const br = body.radius;

    // 1. Forked twig arms behind/beside body ball.
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const side of [-1, 1]) {
      const startX = body.x + side * br * 0.78;
      const startY = body.y - br * 0.12;
      const elbowX = startX + side * br * 0.58;
      const elbowY = startY - br * 0.28;
      const tipX = elbowX + side * br * 0.42;
      const tipY = elbowY - br * 0.34;

      ctx.strokeStyle = s.twigColor;
      ctx.lineWidth = Math.max(1.5, br * 0.12);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(elbowX, elbowY + br * 0.08, tipX, tipY);
      ctx.stroke();

      // Forked twig fingers.
      ctx.lineWidth = Math.max(1, br * 0.08);
      ctx.beginPath();
      ctx.moveTo(elbowX + side * br * 0.2, elbowY - br * 0.14);
      ctx.lineTo(elbowX + side * br * 0.46, elbowY - br * 0.02);
      ctx.moveTo(elbowX + side * br * 0.26, elbowY - br * 0.2);
      ctx.lineTo(elbowX + side * br * 0.24, elbowY - br * 0.48);
      ctx.stroke();
    }
    ctx.restore();

    // 2. Pebble buttons on all body balls below the head.
    ctx.save();
    ctx.fillStyle = s.buttonColor;
    for (let i = 0; i < count - 1; i += 1) {
      const seg = unit.balls[i];
      const btnCount = i === count - 2 ? 2 : 3;
      const btnRadius = Math.max(1.5, seg.radius * 0.1);
      for (let b = 0; b < btnCount; b += 1) {
        const offsetNorm = (b - (btnCount - 1) / 2) * 0.42;
        ctx.beginPath();
        ctx.arc(seg.x, seg.y + seg.radius * (offsetNorm + 0.14), btnRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 3. Warm striped winter scarf tucked into the neck seam with fluttering tail.
    const neckY = (head.y + head.radius * 0.72 + (body.y - body.radius * 0.72)) / 2;
    const scarfWidth = hr * 1.92;
    const scarfHeight = Math.max(5, hr * 0.44);
    const sway = Math.sin(elapsedSeconds * s.scarfWaveSpeed + unit.id) * s.scarfWaveAmpRad;

    ctx.save();
    // Tail hanging to the right.
    ctx.save();
    ctx.translate(head.x + hr * 0.48, neckY + scarfHeight * 0.25);
    ctx.rotate(sway + 0.16);
    const tailW = Math.max(5, hr * 0.42);
    const tailH = hr * 1.15;
    traceRoundedRect(ctx, -tailW / 2, 0, tailW, tailH, tailW * 0.35);
    ctx.fillStyle = s.scarfColor;
    ctx.fill();
    ctx.fillStyle = s.scarfStripeColor;
    ctx.fillRect(-tailW / 2, tailH * 0.34, tailW, Math.max(2, tailH * 0.15));
    ctx.fillRect(-tailW / 2, tailH * 0.68, tailW, Math.max(2, tailH * 0.15));
    ctx.restore();

    // Main neck wrap.
    traceRoundedRect(
      ctx,
      head.x - scarfWidth / 2,
      neckY - scarfHeight / 2,
      scarfWidth,
      scarfHeight,
      scarfHeight * 0.45
    );
    ctx.fillStyle = s.scarfColor;
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = s.scarfShadeColor;
    ctx.fillRect(
      head.x - scarfWidth / 2,
      neckY + scarfHeight * 0.12,
      scarfWidth,
      scarfHeight * 0.4
    );
    ctx.fillStyle = s.scarfStripeColor;
    const stripeCount = 3;
    const stripeGap = scarfWidth / (stripeCount + 1);
    for (let i = 1; i <= stripeCount; i += 1) {
      ctx.fillRect(
        head.x - scarfWidth / 2 + stripeGap * i - 2,
        neckY - scarfHeight / 2,
        Math.max(2, hr * 0.16),
        scarfHeight
      );
    }
    ctx.restore();
    ctx.restore();

    // 4. Face: expressive pebble eyes, subtle smile pebbles, playful carrot nose.
    const eyeY = head.y - hr * 0.14;
    const eyeOffsetX = hr * 0.34;
    const eyeR = Math.max(1.5, hr * 0.13);

    ctx.save();
    for (const side of [-1, 1]) {
      const ex = head.x + side * eyeOffsetX;
      ctx.fillStyle = s.eyeColor;
      ctx.beginPath();
      ctx.arc(ex, eyeY, eyeR * (side === 1 ? 1.05 : 0.95), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = s.eyeHighlightColor;
      ctx.beginPath();
      ctx.arc(ex - eyeR * 0.28, eyeY - eyeR * 0.3, Math.max(0.6, eyeR * 0.32), 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle pebble smile.
    ctx.fillStyle = s.mouthColor;
    const mouthDots = 5;
    for (let m = 0; m < mouthDots; m += 1) {
      const t = (m / (mouthDots - 1)) * 2 - 1;
      const mx = head.x + t * hr * 0.34;
      const my = head.y + hr * 0.44 - Math.pow(Math.abs(t), 1.8) * hr * 0.11;
      ctx.beginPath();
      ctx.arc(mx, my, Math.max(0.9, hr * 0.065), 0, Math.PI * 2);
      ctx.fill();
    }

    // Tapered orange carrot nose.
    const noseLen = hr * 0.92;
    const noseBaseR = Math.max(2.2, hr * 0.19);
    const noseY = head.y + hr * 0.08;
    ctx.beginPath();
    ctx.moveTo(head.x - noseBaseR * 0.2, noseY - noseBaseR);
    ctx.lineTo(head.x + noseLen, noseY + noseBaseR * 0.32);
    ctx.lineTo(head.x - noseBaseR * 0.2, noseY + noseBaseR);
    ctx.quadraticCurveTo(head.x - noseBaseR * 0.85, noseY, head.x - noseBaseR * 0.2, noseY - noseBaseR);
    ctx.closePath();
    ctx.fillStyle = s.carrotColor;
    ctx.fill();

    // Carrot underside shade + fine ridge marks.
    ctx.save();
    ctx.clip();
    ctx.fillStyle = s.carrotShadeColor;
    ctx.fillRect(head.x - noseBaseR, noseY + noseBaseR * 0.15, noseLen + noseBaseR * 2, noseBaseR);
    ctx.strokeStyle = s.carrotLineColor;
    ctx.lineWidth = Math.max(0.8, hr * 0.05);
    ctx.beginPath();
    ctx.moveTo(head.x + noseLen * 0.28, noseY - noseBaseR * 0.4);
    ctx.lineTo(head.x + noseLen * 0.28, noseY + noseBaseR * 0.45);
    ctx.moveTo(head.x + noseLen * 0.58, noseY - noseBaseR * 0.15);
    ctx.lineTo(head.x + noseLen * 0.58, noseY + noseBaseR * 0.45);
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    // 5. Original tilted knitted winter beanie with ribbed cuff and fluffy pom-pom.
    ctx.save();
    ctx.translate(head.x, head.y - hr * 0.66);
    ctx.rotate(s.tiltRadians);

    const crownW = hr * 1.56;
    const crownH = hr * 0.92;
    const cuffH = Math.max(5, hr * 0.36);
    const cuffW = hr * 1.72;

    // Beanie dome.
    ctx.beginPath();
    ctx.moveTo(-crownW / 2, 0);
    ctx.quadraticCurveTo(-crownW / 2, -crownH * 1.12, 0, -crownH);
    ctx.quadraticCurveTo(crownW / 2, -crownH * 1.12, crownW / 2, 0);
    ctx.closePath();
    ctx.fillStyle = s.beanieColor;
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = s.beanieShadeColor;
    ctx.beginPath();
    ctx.arc(crownW * 0.28, -crownH * 0.32, crownW * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Fluffy pom-pom perched on top.
    ctx.fillStyle = s.pomPomColor;
    ctx.beginPath();
    ctx.arc(0, -crownH - hr * 0.14, Math.max(3, hr * 0.26), 0, Math.PI * 2);
    ctx.fill();

    // Folded ribbed cuff band.
    traceRoundedRect(ctx, -cuffW / 2, -cuffH * 0.48, cuffW, cuffH, cuffH * 0.42);
    ctx.fillStyle = s.beanieCuffColor;
    ctx.fill();

    ctx.strokeStyle = s.beanieRibColor;
    ctx.lineWidth = Math.max(1, hr * 0.06);
    const ribs = 7;
    for (let r = 1; r < ribs; r += 1) {
      const rx = -cuffW / 2 + (cuffW / ribs) * r;
      ctx.beginPath();
      ctx.moveTo(rx, -cuffH * 0.4);
      ctx.lineTo(rx, cuffH * 0.44);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Winter season: falling snow, cursor-as-wind, dynamic scoopable snow cap,
   * slightly lumpy rolling snowballs, stacking snowmen, and powder bursts.
   */
  const winterSeason = {
    flakes: [],
    units: [],
    powder: [],
    nextUnitId: 1,
    targetCount: 0,
    elapsedSeconds: 0,
    overrides: {},

    // Active drag and hover-brush state.
    drag: null,
    hoverAccumArea: 0,
    hoverCooldown: 0,

    init(env) {
      if (env && env.overrides) {
        this.overrides = env.overrides;
      }
      this.targetCount = Math.max(0, this.targetCount);
      this._syncFlakeCount(env);
    },

    reset() {
      this.flakes = [];
      this.units = [];
      this.powder = [];
      this.drag = null;
      this.hoverAccumArea = 0;
      this.hoverCooldown = 0;
      this.elapsedSeconds = 0;
      snowCap.reset();
      windowFrost.reset();
    },

    clearSnowballs() {
      this.units = [];
      this.powder = [];
      this.drag = null;
      this.hoverAccumArea = 0;
      this.hoverCooldown = 0;
    },

    getSnowCap() {
      return snowCap;
    },

    getUnits() {
      return this.units;
    },

    setAmount(count, env) {
      this.targetCount = Math.max(0, Math.round(count));
      this._syncFlakeCount(env);
    },

    setOverrides(overrides, env) {
      this.overrides = Object.assign({}, overrides || {});
      const cfg = env.config.winter.snowballs;
      const maxSize = this._getMaxBallSize(cfg);
      const maxBalls = this._getMaxBalls(cfg);

      // Clamp existing ball sizes down smoothly if the user lowered maxBallSize.
      for (let u = 0; u < this.units.length; u += 1) {
        const unit = this.units[u];
        for (let i = 0; i < unit.balls.length; i += 1) {
          if (unit.balls[i].radius > maxSize) {
            unit.balls[i].radius = maxSize;
          }
        }
        this._alignStack(unit, cfg);
      }

      // Trim excess oldest units if user lowered maxBalls.
      while (this._totalBallCount() > maxBalls && this.units.length > 0) {
        const removed = this.units.shift();
        if (this.drag && this.drag.unit === removed) {
          this.drag = null;
        }
      }
    },

    _getMaxBallSize(ballCfg) {
      return typeof this.overrides.maxBallSize === "number"
        ? clamp(this.overrides.maxBallSize, ballCfg.maxBallSizeMin, ballCfg.maxBallSizeMax)
        : ballCfg.maxBallSize;
    },

    _getMaxBalls(ballCfg) {
      return typeof this.overrides.maxBalls === "number"
        ? Math.round(clamp(this.overrides.maxBalls, ballCfg.maxBallsMin, ballCfg.maxBallsMax))
        : ballCfg.maxBalls;
    },

    _totalBallCount() {
      let total = 0;
      for (let i = 0; i < this.units.length; i += 1) {
        total += this.units[i].balls.length;
      }
      return total;
    },

    _createBall(x, y, radius) {
      return {
        x,
        y,
        radius,
        rotation: Math.random() * Math.PI * 2,
        omega: 0,
        lobePhaseA: Math.random() * Math.PI * 2,
        lobePhaseB: Math.random() * Math.PI * 2,
      };
    },

    _createUnit(balls, vx, vy, cooldown) {
      const unit = {
        id: this.nextUnitId,
        balls,
        vx: vx || 0,
        vy: vy || 0,
        grounded: false,
        cooldown: cooldown || 0,
      };
      this.nextUnitId += 1;
      return unit;
    },

    _alignStack(unit, ballCfg) {
      if (unit.balls.length < 2) {
        return;
      }
      const base = unit.balls[0];
      for (let i = 1; i < unit.balls.length; i += 1) {
        const below = unit.balls[i - 1];
        const curr = unit.balls[i];
        curr.x = base.x;
        curr.y = below.y - (below.radius + curr.radius) * (1 - ballCfg.stackOverlapRatio);
      }
    },

    _spawnPowder(x, y, radius, baseVx, baseVy, ballCfg, customCount, settlesToPile) {
      const count =
        typeof customCount === "number"
          ? customCount
          : Math.round(randomBetween(ballCfg.powderCountMin, ballCfg.powderCountMax));
      const canSettle = settlesToPile !== false;
      for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = randomBetween(ballCfg.powderSpeedMin, ballCfg.powderSpeedMax);
        const life = randomBetween(ballCfg.powderLifeMinSeconds, ballCfg.powderLifeMaxSeconds);
        const isClump = Math.random() < (ballCfg.powderClumpChance || 0);
        const r = isClump
          ? randomBetween((ballCfg.powderMinRadius + ballCfg.powderMaxRadius) * 0.45, ballCfg.powderMaxRadius)
          : randomBetween(ballCfg.powderMinRadius, (ballCfg.powderMinRadius + ballCfg.powderMaxRadius) * 0.55);
        this.powder.push({
          x: x + Math.cos(angle) * Math.random() * radius * 0.6,
          y: y + Math.sin(angle) * Math.random() * radius * 0.6,
          vx: Math.cos(angle) * speed + baseVx * 0.2,
          vy: Math.sin(angle) * speed - ballCfg.powderUpwardBiasPx + baseVy * 0.12,
          radius: r,
          aspect: randomBetween(0.55, 0.95),
          angle: Math.random() * Math.PI * 2,
          spin: randomBetween(-2.2, 2.2),
          age: 0,
          life,
          phase: Math.random() * Math.PI * 2,
          settlesToPile: canSettle,
        });
      }
    },

    _burstUnit(unit, ballCfg, landRect, capCfg) {
      for (let i = 0; i < unit.balls.length; i += 1) {
        const b = unit.balls[i];
        this._spawnPowder(b.x, b.y, b.radius, unit.vx, unit.vy, ballCfg, undefined, true);
        // Immediate soft splash mound when a ball shatters directly against the box top.
        if (landRect && capCfg && capCfg.shatterSplashMultiplier > 0) {
          const bounds = snowCap._getBounds(landRect, capCfg);
          if (
            b.x >= bounds.left &&
            b.x <= bounds.right &&
            Math.abs(b.y - landRect.top) <= b.radius + capCfg.maxHeight
          ) {
            snowCap.deposit(b.x, b.radius * capCfg.shatterSplashMultiplier, landRect, capCfg);
          }
        }
      }
      if (this.drag && this.drag.unit === unit) {
        this.drag = null;
      }
    },

    _removeUnit(unit) {
      const idx = this.units.indexOf(unit);
      if (idx !== -1) {
        this.units.splice(idx, 1);
      }
      if (this.drag && this.drag.unit === unit) {
        this.drag = null;
      }
    },

    _growBallFromSnow(ball, consumedArea, ballCfg, landRect) {
      if (consumedArea <= 0) {
        return;
      }
      const maxSize = this._getMaxBallSize(ballCfg);
      if (ball.radius < maxSize) {
        const newRadius = Math.sqrt(
          ball.radius * ball.radius + (consumedArea * ballCfg.growthRate) / Math.PI
        );
        ball.radius = Math.min(maxSize, newRadius);
      }
      // Immediately push the grown ball flush outside the exact rounded box boundary.
      if (landRect) {
        const hit = roundedRectCollision(ball.x, ball.y, ball.radius, landRect);
        if (hit && hit.penetration > 0) {
          ball.x += hit.nx * hit.penetration;
          ball.y += hit.ny * hit.penetration;
        }
      }
    },

    /**
     * Passive hover brush (no click required, matches claude.ai/new):
     * moving the cursor across the snow cap sweeps snow away with small fleck puffs
     * and naturally plows up a rolling snowball once enough snow is gathered.
     */
    handlePointerHover(x, y, vx, vy, env) {
      if (this.drag) {
        return;
      }
      const winterCfg = env.config.winter;
      const capCfg = winterCfg.snowCap;
      const ballCfg = winterCfg.snowballs;
      const landRect = env.layout && env.layout.landRect ? env.layout.landRect : null;
      if (!capCfg.hoverBrushEnabled || !landRect) {
        return;
      }

      const bounds = snowCap._getBounds(landRect, capCfg);
      if (x < bounds.left || x > bounds.right) {
        return;
      }
      const localH = snowCap.heightAt(x, landRect, capCfg);
      if (localH <= capCfg.minVisibleHeightPx) {
        return;
      }
      const rimY = snowCap._rimYAt(x, landRect, bounds);
      const surfaceY = rimY - localH;
      if (
        y < surfaceY - capCfg.hoverBrushTopSlackPx ||
        y > rimY + capCfg.hoverBrushBottomSlackPx
      ) {
        return;
      }
      if (Math.abs(vx) < capCfg.hoverBrushMinSpeedPxPerSec) {
        return;
      }

      const consumeDepth = Math.max(0, localH * capCfg.hoverBrushDepthFactor);
      const consumedArea = snowCap.consume(
        x,
        capCfg.hoverBrushRadiusPx,
        consumeDepth,
        landRect,
        capCfg
      );
      if (consumedArea <= 0) {
        return;
      }

      if (Math.random() < capCfg.hoverBrushPuffChance) {
        const puffCount = Math.round(
          randomBetween(capCfg.hoverBrushPuffMin, capCfg.hoverBrushPuffMax)
        );
        this._spawnPowder(x, surfaceY, capCfg.hoverBrushRadiusPx * 0.5, vx * 0.25, -40, ballCfg, puffCount);
      }

      this.hoverAccumArea += consumedArea;
      if (
        this.hoverCooldown <= 0 &&
        this.hoverAccumArea >= capCfg.hoverFormBallAreaPx2 &&
        this._totalBallCount() < this._getMaxBalls(ballCfg)
      ) {
        const dir = vx >= 0 ? 1 : -1;
        const spawnX = clamp(x + dir * ballCfg.minBallRadius, bounds.left, bounds.right);
        const spawnRimY = snowCap._rimYAt(spawnX, landRect, bounds);
        const ball = this._createBall(
          spawnX,
          spawnRimY - ballCfg.minBallRadius,
          ballCfg.minBallRadius
        );
        this._growBallFromSnow(ball, this.hoverAccumArea, ballCfg, landRect);
        const initVx = clamp(vx * capCfg.hoverFormBallPushScale, -ballCfg.maxThrowSpeed, ballCfg.maxThrowSpeed);
        ball.omega = initVx / Math.max(1, ball.radius);
        const unit = this._createUnit([ball], initVx, 0, 0);
        this.units.push(unit);
        this.hoverAccumArea = 0;
        this.hoverCooldown = capCfg.hoverFormCooldownSeconds;
      }
    },

    handlePointerDown(x, y, env) {
      const winterCfg = env.config.winter;
      const capCfg = winterCfg.snowCap;
      const ballCfg = winterCfg.snowballs;
      const landRect = env.layout && env.layout.landRect ? env.layout.landRect : null;

      // 1. Check existing balls/snowmen first (front-to-back, top-to-bottom within a stack).
      for (let u = this.units.length - 1; u >= 0; u -= 1) {
        const unit = this.units[u];
        for (let i = unit.balls.length - 1; i >= 0; i -= 1) {
          const b = unit.balls[i];
          const hitRadius = b.radius + ballCfg.hitPaddingPx;
          if (Math.hypot(x - b.x, y - b.y) <= hitRadius) {
            if (i === 0) {
              // Dragging the bottom ball moves the entire snowman/ball.
              unit.vx = 0;
              unit.vy = 0;
              unit.grounded = false;
              this.drag = {
                unit,
                offsetX: b.x - x,
                offsetY: b.y - y,
                lastX: b.x,
                lastY: b.y,
                scoopedFromCap: false,
              };
              return true;
            }
            // Dragging the top (or upper) ball detaches it from the stack below.
            const detachedBalls = unit.balls.splice(i);
            const detachedUnit = this._createUnit(detachedBalls, 0, 0, ballCfg.stackCooldownSeconds);
            unit.cooldown = ballCfg.stackCooldownSeconds;
            this.units.push(detachedUnit);
            const head = detachedBalls[0];
            this.drag = {
              unit: detachedUnit,
              offsetX: head.x - x,
              offsetY: head.y - y,
              lastX: head.x,
              lastY: head.y,
              scoopedFromCap: false,
            };
            return true;
          }
        }
      }

      // 2. Otherwise check if grabbing the snow cap to scoop a brand-new snowball.
      if (landRect && this._totalBallCount() < this._getMaxBalls(ballCfg)) {
        const bounds = snowCap._getBounds(landRect, capCfg);
        if (x >= bounds.left && x <= bounds.right) {
          const localH = snowCap.heightAt(x, landRect, capCfg);
          const rimY = snowCap._rimYAt(x, landRect, bounds);
          const surfaceY = rimY - localH;
          if (
            localH >= capCfg.minPickupHeightPx &&
            y >= surfaceY - capCfg.pickupExtraHitTopPx &&
            y <= rimY + capCfg.pickupExtraHitBottomPx
          ) {
            const consumedArea = snowCap.consume(
              x,
              ballCfg.minBallRadius,
              capCfg.pickupScoopMaxPx,
              landRect,
              capCfg
            );
            const ball = this._createBall(x, Math.min(y, surfaceY), ballCfg.minBallRadius);
            this._growBallFromSnow(ball, consumedArea, ballCfg, landRect);
            if (capCfg.scoopPuffCount > 0) {
              this._spawnPowder(
                x,
                surfaceY,
                ball.radius * 0.6,
                0,
                0,
                ballCfg,
                capCfg.scoopPuffCount
              );
            }
            const unit = this._createUnit([ball], 0, 0, 0);
            this.units.push(unit);
            this.drag = {
              unit,
              offsetX: 0,
              offsetY: 0,
              lastX: ball.x,
              lastY: ball.y,
              scoopedFromCap: true,
            };
            return true;
          }
        }
      }

      return false;
    },

    handlePointerMove(x, y, env) {
      if (!this.drag) {
        return;
      }
      const winterCfg = env.config.winter;
      const capCfg = winterCfg.snowCap;
      const ballCfg = winterCfg.snowballs;
      const landRect = env.layout && env.layout.landRect ? env.layout.landRect : null;
      const unit = this.drag.unit;
      const base = unit.balls[0];

      const targetX = x + this.drag.offsetX;
      const targetY = y + this.drag.offsetY;
      const dx = targetX - this.drag.lastX;

      base.x = targetX;
      base.y = targetY;

      // Rolling a single ball along the snow cap consumes snow and grows it.
      if (unit.balls.length === 1 && landRect) {
        const bounds = snowCap._getBounds(landRect, capCfg);
        if (base.x >= bounds.left && base.x <= bounds.right) {
          const surfaceY = snowCap.surfaceYAt(base.x, landRect, capCfg);
          const nearCap =
            base.y + base.radius >= surfaceY - capCfg.rollContactHeightSlackPx &&
            base.y - base.radius <= landRect.top + capCfg.pickupExtraHitBottomPx;
          if (nearCap && Math.abs(dx) >= ballCfg.dragRollConsumeMinPx) {
            base.rotation += dx / base.radius;
            const rollRatio = clamp(Math.abs(dx) / Math.max(1, base.radius), 0, 1);
            const consumedArea = snowCap.consume(
              base.x,
              base.radius,
              capCfg.pickupScoopMaxPx * rollRatio,
              landRect,
              capCfg
            );
            this._growBallFromSnow(base, consumedArea, ballCfg, landRect);
          }
        }
      }

      // Keep dragged single snowball flush against the exact outer rounded box boundary.
      if (unit.balls.length === 1 && landRect) {
        const hit = roundedRectCollision(base.x, base.y, base.radius, landRect);
        if (hit && hit.penetration > 0) {
          base.x += hit.nx * hit.penetration;
          base.y += hit.ny * hit.penetration;
        }
      }

      this._alignStack(unit, ballCfg);
      this.drag.lastX = base.x;
      this.drag.lastY = base.y;
    },

    handlePointerUp(x, y, vx, vy, env) {
      if (!this.drag) {
        return;
      }
      const ballCfg = env.config.winter.snowballs;
      const unit = this.drag.unit;
      const speed = Math.hypot(vx, vy);
      if (speed > ballCfg.maxThrowSpeed) {
        const scale = ballCfg.maxThrowSpeed / speed;
        unit.vx = vx * scale;
        unit.vy = vy * scale;
      } else {
        unit.vx = vx;
        unit.vy = vy;
      }
      unit.grounded = false;
      this.drag = null;

      // Allow immediate gentle stacking check when dropped straight onto another ball.
      this._resolveUnitPairs(ballCfg, env);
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
        aspect: randomBetween(cfg.flakeAspectMin, cfg.flakeAspectMax),
        angle: Math.random() * Math.PI * 2,
        spin: randomBetween(-cfg.flakeSpinMaxRadPerSec, cfg.flakeSpinMaxRadPerSec),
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

    _collideUnitWithBox(unit, landRect, subDt, winterCfg) {
      const ballCfg = winterCfg.snowballs;
      const capCfg = winterCfg.snowCap;
      if (!landRect) {
        return false;
      }

      let strongest = null;
      for (let i = 0; i < unit.balls.length; i += 1) {
        const b = unit.balls[i];
        const hit = roundedRectCollision(b.x, b.y, b.radius, landRect);
        if (hit && (!strongest || hit.penetration > strongest.penetration)) {
          strongest = hit;
        }
      }

      if (!strongest) {
        unit.grounded = false;
        return false;
      }

      // Push entire ball or stack out of the solid box (handles resizing/growing boxes).
      const pushX = strongest.nx * strongest.penetration;
      const pushY = strongest.ny * strongest.penetration;
      for (let i = 0; i < unit.balls.length; i += 1) {
        unit.balls[i].x += pushX;
        unit.balls[i].y += pushY;
      }

      const vn = unit.vx * strongest.nx + unit.vy * strongest.ny;
      if (vn < 0) {
        const impactSpeed = -vn;
        if (impactSpeed >= ballCfg.hardHitBurstSpeed) {
          this._burstUnit(unit, ballCfg, landRect, capCfg);
          return true;
        }

        // Small dust puff on medium landings (matches claude.ai/new video).
        if (impactSpeed >= ballCfg.impactPuffMinSpeed) {
          const puffCount = Math.round(
            randomBetween(ballCfg.impactPuffCountMin, ballCfg.impactPuffCountMax)
          );
          this._spawnPowder(
            strongest.contactX,
            strongest.contactY,
            unit.balls[0].radius * 0.5,
            unit.vx * 0.15,
            -25,
            ballCfg,
            puffCount
          );
        }

        // Apply restitution (default bounce = 0 -> wet snow thuds with no bounce).
        unit.vx -= (1 + ballCfg.bounce) * vn * strongest.nx;
        unit.vy -= (1 + ballCfg.bounce) * vn * strongest.ny;

        // Hard slam on a snowman stack knocks top ball(s) off.
        if (unit.balls.length > 1 && impactSpeed >= ballCfg.knockOffSpeed) {
          const topBall = unit.balls.pop();
          const knocked = this._createUnit(
            [topBall],
            unit.vx + randomBetween(-ballCfg.knockOffUpwardLiftPx, ballCfg.knockOffUpwardLiftPx),
            -ballCfg.knockOffUpwardLiftPx,
            ballCfg.stackCooldownSeconds
          );
          unit.cooldown = ballCfg.stackCooldownSeconds;
          this.units.push(knocked);
        }
      }

      // Rolling physics along the top/rounded corner surface like actual heavy snow.
      if (strongest.ny < ballCfg.groundNormalThresholdY) {
        unit.grounded = true;
        const tx = -strongest.ny;
        const ty = strongest.nx;
        let vt = unit.vx * tx + unit.vy * ty;
        const dragFactor = Math.exp(-ballCfg.groundFriction * subDt);
        const newVt = vt * dragFactor;
        const clampedVt = Math.abs(newVt) < ballCfg.sideStopVelocityPx ? 0 : newVt;
        const dv = clampedVt - vt;
        unit.vx += dv * tx;
        unit.vy += dv * ty;

        if (unit.balls.length === 1) {
          const ball = unit.balls[0];
          const targetOmega = clampedVt / ball.radius;
          ball.omega += (targetOmega - ball.omega) * ballCfg.rollSpinBlend;

          // Consume snow from the cap whenever a loose ball rolls across it.
          if (Math.abs(clampedVt) > 0) {
            const consumedArea = snowCap.consume(
              strongest.contactX,
              ball.radius,
              capCfg.rollConsumeMaxPxPerSec * subDt,
              landRect,
              capCfg
            );
            this._growBallFromSnow(ball, consumedArea, ballCfg, landRect);
          }
        }
      }

      return false;
    },

    _tryStackUnits(unitA, unitB, ballA, ballB, relSpeed, ballCfg) {
      if (unitA.cooldown > 0 || unitB.cooldown > 0) {
        return false;
      }
      if (this.drag && (this.drag.unit === unitA || this.drag.unit === unitB)) {
        return false;
      }
      if (relSpeed > ballCfg.stackMaxImpactSpeed) {
        return false;
      }

      // Determine upper vs lower unit.
      let upper = unitA;
      let lower = unitB;
      let upperBall = ballA;
      let lowerBall = ballB;
      if (ballA.y > ballB.y) {
        upper = unitB;
        lower = unitA;
        upperBall = ballB;
        lowerBall = ballA;
      }

      // Only stack onto the topmost ball of the lower unit.
      if (lower.balls[lower.balls.length - 1] !== lowerBall) {
        return false;
      }
      if (upper.balls[0] !== upperBall) {
        return false;
      }
      if (upper.balls.length + lower.balls.length > ballCfg.maxStackSize) {
        return false;
      }

      const verticalGap = lowerBall.y - upperBall.y;
      const horizGap = Math.abs(upperBall.x - lowerBall.x);
      const maxHoriz = (lowerBall.radius + upperBall.radius) * ballCfg.stackMaxHorizRatio;
      const minVert = lowerBall.radius * ballCfg.stackMinVerticalRatio;

      if (verticalGap >= minVert && horizGap <= maxHoriz) {
        for (let i = 0; i < upper.balls.length; i += 1) {
          upper.balls[i].omega = 0;
          lower.balls.push(upper.balls[i]);
        }
        lower.vx *= 0.25;
        lower.vy = Math.min(0, lower.vy);
        this._alignStack(lower, ballCfg);
        this._removeUnit(upper);
        return true;
      }
      return false;
    },

    _resolveUnitPairs(ballCfg, env) {
      const toBurst = new Set();
      const spawned = [];

      for (let i = 0; i < this.units.length; i += 1) {
        const unitA = this.units[i];
        if (!unitA || toBurst.has(unitA)) {
          continue;
        }
        for (let j = i + 1; j < this.units.length; j += 1) {
          const unitB = this.units[j];
          if (!unitB || toBurst.has(unitB)) {
            continue;
          }

          // Test ball-ball pairs across unitA and unitB.
          let merged = false;
          for (let a = 0; a < unitA.balls.length && !merged; a += 1) {
            const ballA = unitA.balls[a];
            for (let b = 0; b < unitB.balls.length && !merged; b += 1) {
              const ballB = unitB.balls[b];
              const dx = ballB.x - ballA.x;
              const dy = ballB.y - ballA.y;
              const minDist = ballA.radius + ballB.radius;
              const dist = Math.hypot(dx, dy);

              if (dist >= minDist || dist === 0) {
                continue;
              }

              const nx = dx / dist;
              const ny = dy / dist;
              const rvx = unitB.vx - unitA.vx;
              const rvy = unitB.vy - unitA.vy;
              const relAlongNormal = rvx * nx + rvy * ny;
              const relSpeed = Math.hypot(rvx, rvy);

              // Check gentle stacking first.
              if (this._tryStackUnits(unitA, unitB, ballA, ballB, relSpeed, ballCfg)) {
                merged = true;
                if (this.units[i] !== unitA) {
                  i -= 1;
                } else {
                  j -= 1;
                }
                break;
              }

              // Very hard collision bursts the faster moving ball(s).
              if (relSpeed >= ballCfg.hardHitBurstSpeed) {
                const speedA = Math.hypot(unitA.vx, unitA.vy);
                const speedB = Math.hypot(unitB.vx, unitB.vy);
                if (speedA >= speedB) {
                  toBurst.add(unitA);
                } else {
                  toBurst.add(unitB);
                }
                continue;
              }

              // Fast collision knocks piece(s) off a snowman stack.
              if (relSpeed >= ballCfg.knockOffSpeed) {
                if (unitB.balls.length > 1 && b > 0 && !(this.drag && this.drag.unit === unitB)) {
                  const detached = unitB.balls.splice(b);
                  const knocked = this._createUnit(
                    detached,
                    unitA.vx * ballCfg.knockOffImpulseScale + nx * ballCfg.knockOffUpwardLiftPx,
                    -ballCfg.knockOffUpwardLiftPx,
                    ballCfg.stackCooldownSeconds
                  );
                  unitB.cooldown = ballCfg.stackCooldownSeconds;
                  spawned.push(knocked);
                } else if (unitA.balls.length > 1 && a > 0 && !(this.drag && this.drag.unit === unitA)) {
                  const detached = unitA.balls.splice(a);
                  const knocked = this._createUnit(
                    detached,
                    unitB.vx * ballCfg.knockOffImpulseScale - nx * ballCfg.knockOffUpwardLiftPx,
                    -ballCfg.knockOffUpwardLiftPx,
                    ballCfg.stackCooldownSeconds
                  );
                  unitA.cooldown = ballCfg.stackCooldownSeconds;
                  spawned.push(knocked);
                }
              }

              // Positional separation weighted by cross-section area.
              const overlap = minDist - dist;
              const dragA = this.drag && this.drag.unit === unitA;
              const dragB = this.drag && this.drag.unit === unitB;
              const massA = ballA.radius * ballA.radius;
              const massB = ballB.radius * ballB.radius;
              const invMassA = dragA ? 0 : 1 / massA;
              const invMassB = dragB ? 0 : 1 / massB;
              const invSum = invMassA + invMassB;
              if (invSum <= 0) {
                continue;
              }

              const moveA = overlap * (invMassA / invSum);
              const moveB = overlap * (invMassB / invSum);
              for (let k = 0; k < unitA.balls.length; k += 1) {
                unitA.balls[k].x -= nx * moveA;
                unitA.balls[k].y -= ny * moveA;
              }
              for (let k = 0; k < unitB.balls.length; k += 1) {
                unitB.balls[k].x += nx * moveB;
                unitB.balls[k].y += ny * moveB;
              }

              if (relAlongNormal < 0) {
                const jImpulse = (-(1 + ballCfg.bounce) * relAlongNormal) / invSum;
                unitA.vx -= jImpulse * invMassA * nx;
                unitA.vy -= jImpulse * invMassA * ny;
                unitB.vx += jImpulse * invMassB * nx;
                unitB.vy += jImpulse * invMassB * ny;
              }
            }
          }
          if (merged && this.units[i] !== unitA) {
            break;
          }
        }
      }

      for (let i = 0; i < spawned.length; i += 1) {
        this.units.push(spawned[i]);
      }
      const burstLandRect = env && env.layout ? env.layout.landRect : null;
      const burstCapCfg = env && env.config && env.config.winter ? env.config.winter.snowCap : null;
      toBurst.forEach((unit) => {
        this._burstUnit(unit, ballCfg, burstLandRect, burstCapCfg);
        this._removeUnit(unit);
      });
    },

    _updateSnowballs(dt, env, landRect) {
      const winterCfg = env.config.winter;
      const ballCfg = winterCfg.snowballs;
      if (this.units.length === 0) {
        return;
      }

      let maxSpeed = 0;
      for (let i = 0; i < this.units.length; i += 1) {
        const unit = this.units[i];
        if (unit.cooldown > 0) {
          unit.cooldown = Math.max(0, unit.cooldown - dt);
        }
        if (this.drag && this.drag.unit === unit) {
          continue;
        }
        const speed = Math.hypot(unit.vx, unit.vy);
        if (speed > maxSpeed) {
          maxSpeed = speed;
        }
      }

      const subSteps = clamp(
        Math.ceil((maxSpeed * dt) / ballCfg.subStepDistancePx),
        1,
        ballCfg.maxSubSteps
      );
      const subDt = dt / subSteps;

      for (let step = 0; step < subSteps; step += 1) {
        for (let i = this.units.length - 1; i >= 0; i -= 1) {
          const unit = this.units[i];
          if (this.drag && this.drag.unit === unit) {
            // Still push grabbed units gently out if the box expands into them while holding? No, keep free drag responsive.
            continue;
          }

          unit.vy += ballCfg.gravity * subDt;
          const airDamp = Math.exp(-ballCfg.airDrag * subDt);
          unit.vx *= airDamp;

          const moveX = unit.vx * subDt;
          const moveY = unit.vy * subDt;
          for (let k = 0; k < unit.balls.length; k += 1) {
            const b = unit.balls[k];
            b.x += moveX;
            b.y += moveY;
            if (!unit.grounded && unit.balls.length === 1) {
              b.rotation += b.omega * subDt;
            } else if (unit.grounded && unit.balls.length === 1) {
              b.rotation += b.omega * subDt;
            }
          }

          const burst = this._collideUnitWithBox(unit, landRect, subDt, winterCfg);
          if (burst) {
            this.units.splice(i, 1);
            continue;
          }

          // Burst if higher than burstHeight above the chat box.
          const topBall = unit.balls[unit.balls.length - 1];
          if (landRect && topBall.y - topBall.radius < landRect.top - ballCfg.burstHeight) {
            this._burstUnit(unit, ballCfg, landRect, winterCfg.snowCap);
            this.units.splice(i, 1);
            continue;
          }

          // Remove cleanly if leaving left, right, or bottom edge (no edge bouncing).
          const base = unit.balls[0];
          const maxR = base.radius;
          if (
            base.x + maxR < 0 ||
            base.x - maxR > env.width ||
            base.y - maxR > env.height
          ) {
            this.units.splice(i, 1);
          }
        }

        this._resolveUnitPairs(ballCfg, env);
      }
    },

    _updatePowder(dt, ballCfg, landRect, capCfg) {
      let writeIdx = 0;
      const dragFactor = Math.exp(-ballCfg.powderDrag * dt);
      const bounds = landRect && capCfg ? snowCap._getBounds(landRect, capCfg) : null;
      const depMult = capCfg && typeof capCfg.powderDepositMultiplier === "number"
        ? capCfg.powderDepositMultiplier
        : 0;

      for (let i = 0; i < this.powder.length; i += 1) {
        const p = this.powder[i];
        p.age += dt;
        if (p.age >= p.life) {
          continue;
        }
        p.vx *= dragFactor;
        p.vy = p.vy * dragFactor + ballCfg.powderGravity * dt;
        const sway = Math.sin(p.age * ballCfg.powderSwayFreq + p.phase) * ballCfg.powderSwayAmpPx;
        const prevY = p.y;
        p.x += (p.vx + sway) * dt;
        p.y += p.vy * dt;
        p.angle += p.spin * dt;

        // Shattered snow powder that falls onto the chat box adds back into the snow pile.
        if (p.settlesToPile && p.vy > 0 && bounds && depMult > 0) {
          if (p.x >= bounds.left && p.x <= bounds.right) {
            const surfaceY = snowCap.surfaceYAt(p.x, landRect, capCfg);
            if (prevY <= surfaceY + p.radius && p.y >= surfaceY - p.radius) {
              snowCap.deposit(p.x, p.radius * depMult, landRect, capCfg);
              continue;
            }
          }
        }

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
      if (this.hoverCooldown > 0) {
        this.hoverCooldown = Math.max(0, this.hoverCooldown - dt);
      }
      this._syncFlakeCount(env);

      const landRect = env.layout && env.layout.landRect ? env.layout.landRect : null;
      const overlayRects = env.layout && env.layout.overlayRects ? env.layout.overlayRects : [];
      const refCount = Math.max(1, cfg.snowCap.ambientRateRefCount || 42);
      const ambientScale = this.targetCount > 0 ? this.targetCount / refCount : 0;
      snowCap.update(dt, landRect, cfg.snowCap, ambientScale);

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
        flake.angle += flake.spin * dt;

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

      this._updateSnowballs(dt, env, landRect);
      this._updatePowder(dt, cfg.snowballs, landRect, cfg.snowCap);

      let avgCapHeight = 0;
      if (snowCap.heights.length > 0) {
        let sum = 0;
        for (let i = 0; i < snowCap.heights.length; i += 1) {
          sum += snowCap.heights[i];
        }
        avgCapHeight = sum / snowCap.heights.length;
      }
      windowFrost.update(dt, cfg.frost, avgCapHeight, cfg.snowCap.fullThicknessRefPx);
    },

    _renderBall(ctx, ball, ballCfg, ballPalette, grainPattern, landRect) {
      ctx.save();

      // Contact shadow.
      traceBallContour(ctx, ball, ballCfg, landRect);
      ctx.shadowColor = ballPalette.shadow;
      ctx.shadowBlur = ballCfg.shadowBlurPx;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = ballCfg.shadowOffsetYPx;
      ctx.fillStyle = ballPalette.midtone;
      ctx.fill();
      ctx.restore();

      // 3D lit spherical gradient + rotating grain texture clipped inside lumpy outline.
      ctx.save();
      traceBallContour(ctx, ball, ballCfg, landRect);
      ctx.clip();

      const litX = ball.x - ball.radius * 0.34;
      const litY = ball.y - ball.radius * 0.34;
      const grad = ctx.createRadialGradient(
        litX,
        litY,
        ball.radius * 0.12,
        ball.x,
        ball.y,
        ball.radius * 1.15
      );
      grad.addColorStop(0, ballPalette.highlight);
      grad.addColorStop(0.55, ballPalette.midtone);
      grad.addColorStop(1, ballPalette.shade);
      ctx.fillStyle = grad;
      ctx.fillRect(
        ball.x - ball.radius * 1.3,
        ball.y - ball.radius * 1.3,
        ball.radius * 2.6,
        ball.radius * 2.6
      );

      if (grainPattern) {
        ctx.save();
        ctx.translate(ball.x, ball.y);
        ctx.rotate(ball.rotation);
        ctx.globalAlpha = ballCfg.grainOpacity;
        ctx.fillStyle = grainPattern;
        const size = ball.radius * 2.6;
        ctx.fillRect(-size / 2, -size / 2, size, size);
        ctx.restore();
      }
      ctx.restore();

      // Subtle rim stroke for light-theme separation only.
      if (ballPalette.outline !== "rgba(255, 255, 255, 0)") {
        ctx.save();
        traceBallContour(ctx, ball, ballCfg, landRect);
        ctx.lineWidth = ballCfg.outlineWidthPx;
        ctx.strokeStyle = ballPalette.outline;
        ctx.stroke();
        ctx.restore();
      }
    },

    render(ctx, env) {
      if (!ctx) {
        return;
      }
      const cfg = env.config.winter;
      const ballCfg = cfg.snowballs;
      const excludeRects = env.layout && env.layout.excludeRects ? env.layout.excludeRects : [];
      const overlayRects = env.layout && env.layout.overlayRects ? env.layout.overlayRects : [];
      const landRect = env.layout && env.layout.landRect ? env.layout.landRect : null;
      const isDarkMode = Boolean(env.isDarkMode);

      const fadeHeight = Math.max(cfg.bottomFadeMinPx, env.height * cfg.bottomFadeRatio);
      const fadeStartY = env.height - fadeHeight;
      const flakeColor = isDarkMode ? cfg.flakeColor : cfg.flakeLightThemeColor;

      // 1. Draw falling snow flecks (small tilted irregular ovals like claude.ai/new).
      ctx.save();
      ctx.fillStyle = flakeColor;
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
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.ellipse(
          flake.x,
          flake.y,
          flake.radius,
          flake.radius * flake.aspect,
          flake.angle,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.restore();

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

      const capPalette = isDarkMode ? cfg.snowCap.darkPalette : cfg.snowCap.lightPalette;
      const ballPalette = isDarkMode ? ballCfg.darkPalette : ballCfg.lightPalette;
      const draggedUnit = this.drag ? this.drag.unit : null;
      const grainPattern =
        this.units.length > 0
          ? snowCap.getGrainPattern(ctx, cfg.snowCap, capPalette, isDarkMode)
          : null;

      // 3. Draw resting snowballs & snowmen FIRST so the snow cap overlaps and buries
      // their bottom edge naturally as snow accumulates (matches claude.ai/new).
      for (let u = 0; u < this.units.length; u += 1) {
        const unit = this.units[u];
        if (unit === draggedUnit) {
          continue;
        }
        for (let i = 0; i < unit.balls.length; i += 1) {
          this._renderBall(ctx, unit.balls[i], ballCfg, ballPalette, grainPattern, landRect);
        }
        if (unit.balls.length >= 2) {
          drawSnowmanAccessories(ctx, unit, ballCfg, this.elapsedSeconds);
        }
      }

      // 4. Draw delicate crystalline window frost clipped inside the rounded input box.
      if (landRect && cfg.frost) {
        windowFrost.render(ctx, landRect, cfg.frost, env.dpr || 1, isDarkMode);
      }

      // 5. Draw dynamic snow cap IN FRONT of resting snowballs and top rim frost.
      if (landRect) {
        snowCap.render(ctx, landRect, cfg.snowCap, isDarkMode);
      }

      // 5. Draw actively dragged ball/snowman IN FRONT of the snow cap for crisp pickup feel.
      if (draggedUnit) {
        for (let i = 0; i < draggedUnit.balls.length; i += 1) {
          this._renderBall(ctx, draggedUnit.balls[i], ballCfg, ballPalette, grainPattern, landRect);
        }
        if (draggedUnit.balls.length >= 2) {
          drawSnowmanAccessories(ctx, draggedUnit, ballCfg, this.elapsedSeconds);
        }
      }

      // 6. Draw powdered snow burst flecks & tiny irregular clumps in front of greeting text.
      if (this.powder.length > 0) {
        ctx.save();
        ctx.fillStyle = ballPalette.powderColor;
        for (let i = 0; i < this.powder.length; i += 1) {
          const p = this.powder[i];
          const alpha = clamp(1 - p.age / p.life, 0, 1);
          if (alpha <= 0) {
            continue;
          }
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.ellipse(
            p.x,
            p.y,
            p.radius,
            p.radius * (p.aspect || 0.8),
            p.angle || 0,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
        ctx.restore();
      }

      // 7. Keep higher-level overlays (sidebar, top bar, messages, buttons) above the cap & balls.
      if ((landRect || this.units.length > 0 || this.powder.length > 0) && overlayRects.length > 0) {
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
    },
  };

  root.seasons.winter = winterSeason;
})();
