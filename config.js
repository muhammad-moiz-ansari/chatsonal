(function () {
  "use strict";

  const root = (window.Chatsonal = window.Chatsonal || {});

  root.config = {
    // Active season key (must match an entry in window.Chatsonal.seasons).
    defaultSeason: "winter",

    // Whether the effect starts enabled before the user saves a preference.
    defaultEnabled: true,

    // Keys stored in chrome.storage.local (preferences only; never chat content).
    storageKeys: {
      enabled: "chatsonal_enabled",
      amount: "chatsonal_amount",
    },

    // Media query used to detect users who prefer reduced motion.
    reducedMotionQuery: "(prefers-reduced-motion: reduce)",

    // Core canvas overlay and loop settings.
    canvas: {
      id: "chatsonal-overlay-canvas", // DOM id assigned to the overlay canvas.
      zIndex: 2147483000,             // Stacking order above page background and greeting text.
      maxDpr: 2,                      // Upper cap on devicePixelRatio for sharp yet fast drawing.
      maxDeltaSeconds: 0.05,          // Clamp frame dt so tab switches do not teleport flakes.
      msPerSecond: 1000,              // Milliseconds in one second for rAF timestamp conversion.
      pointerIdleTimeoutMs: 120,      // Delay after pointer stops before wind velocity drops to zero.
      pointerVelocitySmoothing: 0.35, // Smoothing blend factor (0-1) for cursor velocity.
      pointerMaxDtSeconds: 0.1,       // Ignore huge gaps between pointer events when computing velocity.
      layoutRefreshMs: 250,           // Throttle interval for re-reading DOM element bounding boxes.
      minViewportSizePx: 1,           // Floor viewport dimensions to avoid zero-sized canvas math.
    },

    // Snow amount slider bounds and defaults shared by content script and popup.
    amount: {
      min: 0,                         // Minimum flake count (pauses visible snow while staying on).
      max: 240,                       // Maximum flake count allowed by the slider.
      step: 5,                        // Slider step size.
      defaultCount: 95,               // Default flake count for standard motion preference.
      reducedMotionCount: 35,         // Lower default flake count for prefers-reduced-motion users.
    },

    // Winter falling snow appearance, physics, cursor wind, fade, masking, and landing.
    winter: {
      // Appearance.
      flakeColor: "#ffffff",          // Primary snowflake color.
      flakeGlowAlpha: 0.38,           // Outer soft halo alpha on the cached flake sprite.
      spriteSizePx: 64,               // Cached offscreen sprite width/height in pixels.
      spriteCoreStop: 0.35,           // Radial gradient stop where solid core begins fading.
      spriteMidStop: 0.65,            // Radial gradient stop for soft halo falloff.
      minRadius: 1.1,                 // Smallest flake visual radius in CSS pixels.
      maxRadius: 3.6,                 // Largest flake visual radius in CSS pixels.
      radiusCurveExponent: 1.35,      // >1 biases distribution toward smaller, delicate flakes.
      minOpacity: 0.34,               // Minimum flake opacity (farther flakes).
      maxOpacity: 0.9,                // Maximum flake opacity (closer flakes).
      spriteRadiusScale: 2.0,         // Draw diameter multiplier relative to flake core radius.

      // Falling speed (CSS pixels per second).
      minFallSpeed: 16,               // Slowest vertical speed (small distant flakes).
      maxFallSpeed: 44,               // Fastest vertical speed (larger close flakes).
      fallSpeedJitter: 0.18,          // Random per-flake speed variation ratio (+/-).

      // Gentle sideways drift.
      minDriftAmplitude: 6,           // Minimum horizontal sway speed in px/s.
      maxDriftAmplitude: 18,          // Maximum horizontal sway speed in px/s.
      minDriftFrequency: 0.28,        // Minimum sway frequency in radians/s.
      maxDriftFrequency: 0.82,        // Maximum sway frequency in radians/s.
      prevailingWindPxPerSec: 4,      // Slight continuous horizontal breeze in px/s.

      // Cursor-as-wind physics.
      windRadius: 140,                // Distance from cursor in CSS px that pushes flakes.
      windStrength: 0.3,              // Scales cursor speed (px/s) into flake velocity impulse.
      windResponseRate: 2.6,          // How quickly cursor wind transfers into flake velocity.
      windVerticalFactor: 0.22,       // Fraction of cursor vertical speed applied to flakes.
      maxWindImpulse: 220,            // Cap on wind-induced speed in px/s.
      windEaseRate: 2.5,              // Exponential decay rate returning flakes to normal drift.
      windDepthScaleMin: 0.5,         // Wind response multiplier for smallest flakes.
      windDepthScaleMax: 1.2,         // Wind response multiplier for largest flakes.

      // Spawn and wrap margins.
      spawnAboveTopPx: 14,            // Spawn newly recycled flakes slightly above the top edge.
      horizontalWrapMarginPx: 24,     // Wrap flakes slightly outside viewport left/right edges.

      // Bottom fade-out band.
      bottomFadeRatio: 0.2,           // Bottom fraction of viewport height over which flakes fade.
      bottomFadeMinPx: 110,           // Minimum bottom fade band height in CSS pixels.

      // Occlusion masking (excluded elements never have snow drawn over them).
      excludePaddingPx: 2,            // Padding added around general excluded element boxes.
      defaultExcludeRadiusPx: 8,      // Corner radius for general excluded element boxes.
      inputMaskPaddingX: 2,           // Horizontal padding on the chat input box exclusion mask.
      inputMaskPaddingBottom: 2,      // Bottom padding on the chat input box exclusion mask.
      inputMaskPaddingTop: 0,         // Top padding kept flush so landed flakes sit on the rim.
      inputCornerRadiusPx: 28,        // Default corner radius for the rounded chat input box.

      // Landing flakes on the top edge of the chat input box (step 2 piles them up).
      landEdgeTolerancePx: 5,         // Vertical hit tolerance around input box top edge.
      landHorizontalInsetPx: 22,      // Keep landings inside the flat top span between rounded corners.
      landSurfaceOffsetY: 0,          // Vertical offset above input top edge for rested flakes.
      maxLandedFlakes: 180,           // Maximum settled flakes kept in memory for step 2 piling.
      landedMinRadius: 1.3,           // Smallest rendered radius for a settled flake.
      landedMaxRadius: 2.8,           // Largest rendered radius for a settled flake.
      landedFlattenY: 0.62,           // Vertical squash factor so landed flakes rest on the rim.
      landedOpacity: 0.88,            // Base opacity of settled flakes.
      landedFadeStartSeconds: 22,     // Step 1: age before old settled flakes begin fading.
      landedFadeDurationSeconds: 6,   // Step 1: fade-out duration for old settled flakes.
      landedResizeShiftTolerancePx: 2,// Minimum input box move/resize to re-anchor landed flakes.
    },

    // Popup UI text referenced by popup.js.
    popup: {
      reducedMotionHint: "Reduced motion detected (lower default).",
    },

    // Site-specific selectors and behavior tuning.
    // Verified live selectors for gemini.google.com are defined in sites/gemini.js once inspected.
    sites: {
      gemini: {
        hostname: "gemini.google.com",
        buttonPaddingPx: 2,           // Extra margin around individual buttons/chips.
        buttonCornerRadiusPx: 12,     // Corner radius for button/chip occlusion masks.
        messagePaddingPx: 4,          // Extra margin around chat message blocks.
        messageCornerRadiusPx: 16,    // Corner radius for message block occlusion masks.
        sidebarPaddingPx: 0,          // Sidebar edge padding (kept exact to border).
        sidebarCornerRadiusPx: 0,     // Sidebar corner radius (flush with viewport edge).
        topBarPaddingPx: 0,           // Top bar edge padding (kept exact to border).
        topBarCornerRadiusPx: 0,      // Top bar corner radius (flush with viewport edge).
        minElementSizePx: 4,          // Ignore hidden/degenerate elements smaller than this.
      },
    },
  };
})();
