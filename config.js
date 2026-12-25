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
      maxBallSize: "chatsonal_max_ball_size",
      maxBalls: "chatsonal_max_balls",
      clearToken: "chatsonal_clear_token",
    },

    // Media query used to detect users who prefer reduced motion.
    reducedMotionQuery: "(prefers-reduced-motion: reduce)",

    // Theme detection settings for adapting snow cap shading to light and dark UIs.
    theme: {
      darkColorSchemeQuery: "(prefers-color-scheme: dark)", // Fallback OS theme query.
      darkLuminanceThreshold: 140,    // 0-255 perceived brightness below this counts as dark theme.
      luminanceWeightR: 0.299,        // Red channel weight for perceived brightness.
      luminanceWeightG: 0.587,        // Green channel weight for perceived brightness.
      luminanceWeightB: 0.114,        // Blue channel weight for perceived brightness.
      transparentAlphaThreshold: 0.1, // Skip nearly transparent backgrounds when detecting theme.
    },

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

    // Step 3: interactive snowballs, snowmen, rounded-box collisions, and powder bursts.
    snowballs: {
      // Required core settings (maxBallSize and maxBalls can be overridden in the popup).
      maxBallSize: 34,                // Maximum snowball radius in CSS pixels.
      maxBalls: 12,                   // Maximum active snowballs allowed on screen at once.
      burstHeight: 290,               // Height above the chat box top edge where balls burst (CSS px).
      gravity: 980,                   // Downward acceleration in CSS px/s^2.
      bounce: 0.42,                   // Restitution on box and ball collisions (0 = clay, 1 = bouncy).
      growthRate: 0.085,              // Radius gained per pixel rolled along the snow cap.
      lumpiness: 0.095,               // Organic radial bumpiness amplitude (fraction of radius).

      // Popup slider bounds for maxBallSize and maxBalls.
      maxBallSizeMin: 18,             // Minimum allowed "Max ball size" slider value (CSS px radius).
      maxBallSizeMax: 52,             // Maximum allowed "Max ball size" slider value (CSS px radius).
      maxBallSizeStep: 2,             // Slider step for max ball size.
      maxBallsMin: 2,                 // Minimum allowed "Max balls" slider value.
      maxBallsMax: 24,                // Maximum allowed "Max balls" slider value.
      maxBallsStep: 1,                // Slider step for max balls.

      // Picking up from the snow cap and rolling.
      startRadius: 11,                // Initial radius when scooping a snowball off the cap (CSS px).
      capPickupPaddingY: 12,          // Extra grab band above/below the cap surface for easy pickup.
      capCarveDepth: 5.5,             // Depth removed from the snow cap when scooping a ball.
      capCarveSpreadColumns: 6,       // Half-width in columns of the scoop depression on the cap.
      capRollCarveFactor: 0.045,      // Cap height shaved per px rolled while growing a ball.
      capRollToleranceY: 18,          // Vertical band near cap top where dragging grows the ball.
      dragMinDistancePx: 4,           // Pointer move threshold to classify an interaction as a drag.
      clickSuppressMs: 180,           // Window after pointerup to swallow the trailing click event.
      throwVelocityScale: 1.0,        // Multiplier applied to pointer release velocity when flicking.
      maxThrowSpeed: 1250,            // Clamp on throw velocity in CSS px/s.
      rollingFriction: 0.96,          // Horizontal damping per frame while sliding on the box.
      airDrag: 0.996,                 // Subtle per-frame air drag on thrown balls.
      spinRollRatio: 1.0,             // Rotation radians per arc length traveled / radius.
      restSpeedThreshold: 14,         // Below this speed (px/s), small resting bounces settle to zero.

      // Physics sub-stepping so fast balls never tunnel through the chat box.
      physicsSubsteps: 4,             // Base physics sub-steps per animation frame.
      maxSubsteps: 12,                // Upper cap when a very fast ball needs extra steps.
      substepDistanceFactor: 0.45,    // Max travel per sub-step as a fraction of ball radius.
      pushOutPaddingPx: 0.5,          // Small clearance when pushing balls out of a moving/growing box.

      // Ball-to-ball collisions and bursting.
      hardHitBurstSpeed: 760,         // Impact speed (px/s) that bursts a ball into powder.
      knockOffSpeed: 210,             // Ball impact speed (px/s) that breaks a snowman stack.
      knockOffVerticalBoost: 0.28,    // Slight upward kick when a piece is knocked off a snowman.
      despawnMarginPx: 60,            // Extra margin outside left/right/bottom window edges before removal.

      // Stacking snowballs into snowmen.
      maxStackSize: 3,                // Maximum balls in a single snowman stack (2 or 3).
      stackMaxDropSpeed: 210,         // Gentle drop speed threshold required to stack cleanly.
      stackAlignRatio: 0.68,          // Max horizontal center offset as a fraction of sum of radii.
      stackOverlapRatio: 0.14,        // Vertical overlap fraction so stacked balls sit nestled.
      stackSnapLerp: 14,              // Rate at which stacked balls softly align to their column.

      // Lumpy outline geometry (rendered visually while physics uses a plain circle).
      outlinePoints: 20,              // Number of radial control points around each lumpy snowball.
      lumpHarmonicA: 3,               // Low-frequency lumpiness harmonic.
      lumpHarmonicB: 5,               // Medium-frequency lumpiness harmonic.

      // Powdered snow burst particles.
      powderCountMin: 18,             // Minimum powder particles on burst.
      powderCountMax: 34,             // Maximum powder particles on burst.
      powderMinSpeed: 55,             // Slowest initial burst scatter speed (px/s).
      powderMaxSpeed: 220,            // Fastest initial burst scatter speed (px/s).
      powderGravity: 210,             // Gentle downward drift acceleration for powder (px/s^2).
      powderDrag: 0.94,               // Air drag slowing powder down smoothly per frame.
      powderMinRadius: 1.5,           // Smallest powder puff radius (CSS px).
      powderMaxRadius: 4.5,           // Largest powder puff radius (CSS px).
      powderMinLife: 0.55,            // Minimum particle lifetime in seconds.
      powderMaxLife: 1.25,            // Maximum particle lifetime in seconds.
      powderMaxParticles: 240,        // Global safety cap on active powder particles.

      // Original-style snowman accessories & palette (works in light and dark themes).
      darkPalette: {
        ballTop: "#f7f9fc",
        ballMid: "#e3e8f0",
        ballBottom: "#c9d2df",
        ballOutline: "rgba(255, 255, 255, 0.42)",
        ballShadow: "rgba(0, 0, 0, 0.28)",
        eyeColor: "#1d2430",
        eyeHighlight: "#ffffff",
        noseColor: "#ff7a29",
        noseHighlight: "#ffb066",
        hatCrown: "#2b3240",
        hatBrim: "#1e2430",
        hatBand: "#d94f5c",
        scarfMain: "#d94f5c",
        scarfStripe: "#f7e3c3",
        armColor: "#6d4c37",
        buttonColor: "#263042",
        powderColor: "#eef3fa",
      },
      lightPalette: {
        ballTop: "#ffffff",
        ballMid: "#eef3fa",
        ballBottom: "#d5dfee",
        ballOutline: "rgba(104, 128, 164, 0.55)",
        ballShadow: "rgba(42, 62, 94, 0.2)",
        eyeColor: "#1f2937",
        eyeHighlight: "#ffffff",
        noseColor: "#f26b1d",
        noseHighlight: "#ffae61",
        hatCrown: "#354155",
        hatBrim: "#232c3b",
        hatBand: "#c93f4c",
        scarfMain: "#c93f4c",
        scarfStripe: "#fff0d6",
        armColor: "#6a4731",
        buttonColor: "#2d3a4f",
        powderColor: "#dce6f4",
      },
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

      // Landing detection on top of the snow cap / chat input box.
      landEdgeTolerancePx: 6,         // Vertical hit tolerance around the snow surface.
      landHorizontalInsetPx: 6,       // Small inset so flakes land inside rounded side shoulders.

      // Step 2: thick, wavy, grainy dynamic snow cap along the top of the input box.
      snowCap: {
        // Key growth & height settings.
        startingHeight: 16,           // Base snow cap thickness above the box top edge (CSS px).
        growthSpeed: 0.85,            // Height added per landing flake (multiplied by flake radius).
        maxHeight: 42,                // Maximum total cap thickness above the box top edge (CSS px).

        // Heightfield resolution and settling physics.
        columnWidthPx: 4,             // Horizontal spacing between heightfield columns (CSS px).
        minColumns: 28,               // Minimum heightfield samples for narrow boxes.
        maxColumns: 320,              // Maximum heightfield samples for wide boxes.
        depositSpreadColumns: 4,      // Neighbor radius (in columns) lifted by each landing flake.
        depositSigmaColumns: 1.85,    // Gaussian softness of each flake's bump.
        settleRate: 2.8,              // Sideways diffusion rate per second so bumps stay soft.
        maxSettleStepFactor: 0.42,    // Stability cap for explicit diffusion step per frame.

        // Corner wrapping and organic wave contours (inspired by soft holiday drifts).
        cornerOverhangPx: 2,          // Slight horizontal overhang past outer left/right border.
        minCornerWrapPx: 12,          // Fallback corner wrap radius when box radius is tiny.
        maxCornerWrapRatio: 0.2,      // Upper corner wrap radius as a fraction of box width.
        cornerWrapDropRatio: 0.36,    // How far left/right snow cheeks curve down around corners.
        minCornerWrapDropPx: 5,       // Minimum downward wrap at left/right corners (CSS px).
        maxCornerWrapDropPx: 11,      // Maximum downward wrap at left/right corners (CSS px).
        minCornerThicknessPx: 3,      // Guarantees top and bottom curves never cross at corners.
        shoulderCurvePower: 2.4,      // Controls how smoothly the cap rounds down at left/right ends.
        shoulderWidthRatio: 0.11,     // Fraction of box width used for rounded side shoulders.
        shoulderMinWidthPx: 18,       // Minimum rounded shoulder width on narrow boxes (CSS px).
        shoulderMaxWidthPx: 38,       // Maximum rounded shoulder width on wide boxes (CSS px).

        // Multi-harmonic top drift wave (creates broad gentle mounds like the reference).
        primaryWaveAmpPx: 8.5,        // Height variation of the broad main drift mounds (CSS px).
        primaryWaveCycles: 2.2,       // Number of broad wave cycles across the box width.
        primaryWavePhase: -0.35,      // Phase shift putting a soft mound slightly off-center.
        secondaryWaveAmpPx: 3.4,      // Height variation of medium ripples (CSS px).
        secondaryWaveCycles: 5.1,     // Medium ripple count across the box width.
        secondaryWavePhase: 1.1,      // Phase shift for medium ripples.
        tertiaryWaveAmpPx: 1.3,       // Subtle small organic undulation (CSS px).
        tertiaryWaveCycles: 9.7,      // Small ripple count across the box width.
        tertiaryWavePhase: 0.4,       // Phase shift for small ripples.

        // Slightly wavy bottom edge overlapping the top of the input box.
        bottomOverlapBasePx: 5.5,     // Base overlap downward into the input box (CSS px).
        bottomOverlapWaveAmpPx: 1.8,  // Gentle ripple amplitude on the bottom edge (CSS px).
        bottomOverlapWaveCycles: 3.6, // Ripple frequency along the bottom edge.
        bottomOverlapWavePhase: 0.7,  // Phase shift for the bottom edge ripple.
        bottomCornerExtraDropPx: 8.5, // Extra overlap right at the rounded left/right corners.

        // Internal sculpted shadow ridge (layered drift depth).
        gradientMidStop: 0.55,        // Vertical stop for the snow cap's midtone color.
        innerShadeOffsetRatio: 0.44,  // Vertical fraction of height where soft shadow ridge starts.
        innerShadeWaveAmpPx: 4.5,     // Soft wave amplitude of the internal shaded drift.
        innerShadeWaveCycles: 2.7,    // Internal shadow drift wave count.
        innerShadeWavePhase: 1.9,     // Offset relative to main top ridge for layered look.
        backRidgeBoostPx: 2.5,        // Subtle extra peak behind the front snow silhouette.
        backRidgePhaseShift: 0.9,     // Horizontal phase offset for the faint back drift.

        // Subtle matte grainy snow texture (offscreen repeating pattern).
        grainTileSizePx: 96,          // Side length of the repeating grain tile (pixels).
        grainSpeckCount: 520,         // Number of faint light/dark specks per tile.
        grainMinSizePx: 0.7,          // Smallest speck size in pixels.
        grainMaxSizePx: 1.8,          // Largest speck size in pixels.
        grainDarkChance: 0.52,        // Share of darker speckles vs brighter speckles.
        grainOpacity: 0.24,           // Overall blend opacity of the grain overlay inside the cap.

        // Underside contact shadow and crisp edge stroke.
        shadowBlurPx: 6,              // Soft blur radius below the wavy bottom edge.
        shadowOffsetYPx: 2,           // Downward offset for the underside contact shadow.
        rimLineWidthPx: 1,            // Thickness of the faint crest/edge definition line.

        // Dark-theme snow cap palette.
        darkPalette: {
          topColor: "#eef2f6",        // Bright crisp snow along the top mounds.
          midColor: "#e2e6eb",        // Soft matte white-grey midtone.
          bottomColor: "#d3d8e0",     // Gently shaded lower lip overlapping the box.
          innerShadeColor: "rgba(168, 178, 194, 0.28)", // Soft sculpted mound shadow.
          backRidgeColor: "rgba(196, 204, 214, 0.35)",  // Faint background drift layer.
          shadowColor: "rgba(0, 0, 0, 0.28)",           // Contact shadow onto dark box.
          rimColor: "rgba(255, 255, 255, 0.35)",        // Subtle top highlight edge.
          bottomEdgeColor: "rgba(0, 0, 0, 0.12)",       // Subtle lower lip definition.
          grainDarkColor: "rgba(130, 140, 155, 0.28)",  // Darker matte grain specks.
          grainLightColor: "rgba(255, 255, 255, 0.55)", // Lighter sparkling grain specks.
        },

        // Light-theme snow cap palette (cool shadows keep white snow crisp on light boxes).
        lightPalette: {
          topColor: "#ffffff",        // Pure bright snow on the lit top ridge.
          midColor: "#f0f4fa",        // Subtle cool icy midtone.
          bottomColor: "#dce5f2",     // Soft blue-grey lower shade for separation.
          innerShadeColor: "rgba(138, 158, 190, 0.24)", // Cool drift shadow.
          backRidgeColor: "rgba(178, 194, 218, 0.38)",  // Subtle distant ridge behind cap.
          shadowColor: "rgba(52, 74, 110, 0.22)",       // Soft contact shadow on light box.
          rimColor: "rgba(148, 168, 198, 0.5)",         // Gentle outline so cap pops on white.
          bottomEdgeColor: "rgba(96, 120, 158, 0.28)",  // Defined wavy lower edge on white.
          grainDarkColor: "rgba(120, 142, 174, 0.26)",  // Cool matte grain specks.
          grainLightColor: "rgba(255, 255, 255, 0.72)", // Soft bright grain specks.
        },
      },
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
