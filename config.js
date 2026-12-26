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
      clearCommand: "chatsonal_clear_seq",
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
      pointerVelocitySmoothing: 0.42, // Smoothing blend factor (0-1) for cursor/throw velocity.
      pointerMaxDtSeconds: 0.1,       // Ignore huge gaps between pointer events when computing velocity.
      clickSwallowWindowMs: 250,      // Window after a canvas drag in which synthetic click is swallowed.
      dragThresholdPx: 3,             // Movement distance treated as an active drag.
      layoutRefreshMs: 250,           // Throttle interval for re-reading DOM element bounding boxes.
      minViewportSizePx: 1,           // Floor viewport dimensions to avoid zero-sized canvas math.
    },

    // Snow amount slider bounds and defaults shared by content script and popup.
    amount: {
      min: 0,                         // Minimum flake count (pauses visible snow while staying on).
      max: 240,                       // Maximum flake count allowed by the slider.
      step: 5,                        // Slider step size.
      defaultCount: 42,               // Calm sparse default matching claude.ai/new (~30-45 visible).
      reducedMotionCount: 20,         // Lower default flake count for prefers-reduced-motion users.
    },

    // Winter falling snow appearance, physics, cursor wind, fade, masking, and landing.
    winter: {
      // Appearance: crisp-soft tiny tilted flecks/ovals (like real drifting snow flecks).
      flakeColor: "#f3f5f7",          // Soft off-white flake color matching Claude's dark UI.
      flakeLightThemeColor: "#dce6f2",// Cool soft flake color for visibility on light backgrounds.
      minRadius: 1.0,                 // Smallest flake visual half-size in CSS pixels.
      maxRadius: 2.3,                 // Largest flake visual half-size in CSS pixels.
      flakeAspectMin: 0.55,           // Narrowest oval/fleck ratio (rice-grain silhouette).
      flakeAspectMax: 0.92,           // Roundest oval/fleck ratio.
      flakeSpinMaxRadPerSec: 1.4,     // Gentle tumbling rotation rate in radians/s.
      radiusCurveExponent: 1.45,      // >1 biases distribution toward delicate small specks.
      minOpacity: 0.28,               // Minimum flake opacity (distant misty specks).
      maxOpacity: 0.92,               // Maximum flake opacity (bright foreground flecks).

      // Falling speed (CSS pixels per second).
      minFallSpeed: 15,               // Slowest vertical speed (small distant flakes).
      maxFallSpeed: 38,               // Fastest vertical speed (larger close flakes).
      fallSpeedJitter: 0.2,           // Random per-flake speed variation ratio (+/-).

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

      // Bottom fade-out band (fades smoothly below the input box like claude.ai/new).
      bottomFadeRatio: 0.3,           // Bottom fraction of viewport height over which flakes fade.
      bottomFadeMinPx: 140,           // Minimum bottom fade band height in CSS pixels.

      // Occlusion masking (excluded elements never have snow drawn over them).
      excludePaddingPx: 2,            // Padding added around general excluded element boxes.
      defaultExcludeRadiusPx: 8,      // Corner radius for general excluded element boxes.
      inputMaskPaddingX: 0,           // Exact outer pill edge for pixel-accurate ball collision.
      inputMaskPaddingBottom: 0,      // Exact outer bottom edge for pixel-accurate ball collision.
      inputMaskPaddingTop: 0,         // Exact outer top edge so snow cap & balls kiss the border.
      inputCornerRadiusPx: 32,        // Fallback pill corner radius for Gemini's 64px input box.

      // Landing detection on top of the snow cap / chat input box.
      landEdgeTolerancePx: 6,         // Vertical hit tolerance around the snow surface.
      landHorizontalInsetPx: 6,       // Small inset so flakes land inside rounded side shoulders.

      // Step 2: dynamic wavy snow cap along the top of the input box (matched to claude.ai/new).
      // Starts completely bare (0 px), builds up smoothly over ~10-25 s while snow falls,
      // and leaves a cohesive thin ribbon with curled corner caps when snowballs roll across.
      snowCap: {
        // Key growth & height settings.
        startingHeight: 0,              // Completely bare at start (matches Claude t=0s).
        minVisibleHeightPx: 0.3,        // Hide segment only when truly bare.
        minResidualHeightPx: 2.0,       // Thin residual ribbon left behind after rolling/scooping.
        fullThicknessRefPx: 14,         // Height at which bottom overlap and waves reach full softness.
        growthSpeed: 2.2,               // Snow deposited per landing flake (multiplied by flake radius).
        ambientAccumulationPxPerSec: 0.85, // Smooth steady buildup while snow is falling (~15s to thick cap).
        ambientRateRefCount: 42,        // Reference flake count for scaling ambient buildup rate.
        powderDepositMultiplier: 0.22,  // Scales falling burst powder particles into pile growth.
        shatterSplashMultiplier: 0.18,  // Immediate soft mound deposited right where a ball shatters.
        maxHeight: 28,                  // Saturated max cap height matching Claude's ~18-26px cap.

        // Heightfield resolution and settling physics.
        columnWidthPx: 4,               // Horizontal spacing between heightfield columns (CSS px).
        minColumns: 28,                 // Minimum heightfield samples for narrow boxes.
        maxColumns: 320,                // Maximum heightfield samples for wide boxes.
        depositSpreadColumns: 5,        // Neighbor radius (in columns) lifted by each landing flake.
        depositSigmaColumns: 2.5,       // Gaussian softness of each flake's bump.
        depositWaveBiasMin: 0.72,       // Minimum wave multiplier so drifts build uneven soft mounds.
        depositWaveBiasSpan: 0.56,      // Extra wave multiplier range across the natural drift shape.
        settleRate: 2.6,                // Sideways diffusion rate per second so bumps stay smooth.
        maxSettleStepFactor: 0.42,      // Stability cap for explicit diffusion step per frame.

        // Picking up, hover-brushing, and consuming snow with snowballs.
        minPickupHeightPx: 1.8,         // Minimum local cap height required to scoop a new snowball.
        pickupExtraHitTopPx: 12,        // Extra vertical grab tolerance above the cap crest.
        pickupExtraHitBottomPx: 12,     // Extra vertical grab tolerance slightly below the box top edge.
        pickupScoopMaxPx: 16,           // Local cap depth scooped when starting a drag.
        rollConsumeMaxPxPerSec: 22,     // Max cap height consumed per second while rolling over snow.
        rollContactHeightSlackPx: 10,   // Distance tolerance above cap surface to count as rolling on snow.
        scoopPuffCount: 8,              // Tiny crisp flecks puffed when lifting a fresh snowball.
        hoverBrushEnabled: true,        // Moving cursor over cap brushes snow & plows snowballs (no click).
        hoverBrushTopSlackPx: 8,        // Distance above cap surface where hover cursor brushes snow.
        hoverBrushBottomSlackPx: 8,     // Distance below box rim where hover cursor brushes snow.
        hoverBrushRadiusPx: 20,         // Half-width brushed under a moving cursor (CSS px).
        hoverBrushMinSpeedPxPerSec: 28, // Ignore tiny pointer jitter when hover-brushing snow.
        hoverBrushDepthFactor: 0.32,    // Fraction of local snow depth swept away per fast brush stroke.
        hoverBrushPuffChance: 0.38,     // Probability of emitting tiny flecks while brushing snow.
        hoverBrushPuffMin: 2,           // Min flecks emitted by a hover brush puff.
        hoverBrushPuffMax: 5,           // Max flecks emitted by a hover brush puff.
        hoverFormBallAreaPx2: 190,      // Consumed snow area needed to plow a loose ball without clicking.
        hoverFormBallPushScale: 0.28,   // Initial roll speed multiplier from cursor velocity.
        hoverFormCooldownSeconds: 0.6,  // Brief cooldown before another hover-formed ball can spawn.

        // Circular corner wrapping (follows exact arc of both rounded rects & full pill boxes).
        maxWrapAngleRad: 1.02,          // Max corner arc angle wrapped (~58 deg; stops overhanging pills).
        minCornerThicknessPx: 1.0,      // Guarantees top and bottom curves never cross near tips.
        shoulderCurvePower: 1.85,       // Smoothness of snow dome tapering down to the pill border.
        shoulderMinWidthPx: 18,         // Minimum rounded shoulder taper width (CSS px).
        shoulderMaxWidthPx: 44,         // Maximum rounded shoulder taper width on full pills (CSS px).

        // Multi-harmonic drift bias wave (guides growing snow into soft rolling mounds).
        primaryWaveAmpPx: 8.5,        // Relative strength of broad drift mounds.
        primaryWaveCycles: 2.2,       // Number of broad wave cycles across the box width.
        primaryWavePhase: -0.35,      // Phase shift putting a soft mound slightly off-center.
        secondaryWaveAmpPx: 3.4,      // Relative strength of medium ripples.
        secondaryWaveCycles: 5.1,     // Medium ripple count across the box width.
        secondaryWavePhase: 1.1,      // Phase shift for medium ripples.
        tertiaryWaveAmpPx: 1.3,       // Subtle small organic undulation.
        tertiaryWaveCycles: 9.7,      // Small ripple count across the box width.
        tertiaryWavePhase: 0.4,       // Phase shift for small ripples.

        // Slightly wavy bottom edge overlapping the top of the input box (scales with snow depth).
        bottomOverlapBasePx: 5.5,     // Full overlap downward into the input box (CSS px).
        bottomOverlapWaveAmpPx: 1.8,  // Gentle ripple amplitude on the bottom edge (CSS px).
        bottomOverlapWaveCycles: 3.6, // Ripple frequency along the bottom edge.
        bottomOverlapWavePhase: 0.7,  // Phase shift for the bottom edge ripple.
        bottomCornerExtraDropPx: 8.5, // Extra overlap right at the rounded left/right corners.

        // Internal sculpted shadow ridge (layered drift depth).
        gradientMidStop: 0.55,        // Vertical stop for the snow cap's midtone color.
        innerShadeMinHeightPx: 7,     // Only show layered inner drift shade once snow builds up.
        innerShadeOffsetRatio: 0.44,  // Vertical fraction of height where soft shadow ridge starts.
        innerShadeWaveAmpPx: 4.5,     // Soft wave amplitude of the internal shaded drift.
        innerShadeWaveCycles: 2.7,    // Internal shadow drift wave count.
        innerShadeWavePhase: 1.9,     // Offset relative to main top ridge for layered look.
        backRidgeMinHeightPx: 9,      // Only show distant back drift silhouette once snow is thick.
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

        // Dark-theme snow cap palette (clean matte anti-aliased silhouette, no hard border).
        darkPalette: {
          topColor: "#f2f3f5",        // Bright crisp off-white along the top crest.
          midColor: "#e3e5e8",        // Soft matte cool-grey midtone.
          bottomColor: "#cfd3d8",     // Faint cool underside shadow band.
          innerShadeColor: "rgba(176, 184, 196, 0.24)", // Soft sculpted mound shadow.
          backRidgeColor: "rgba(202, 208, 216, 0.28)",  // Faint background drift layer.
          shadowColor: "rgba(0, 0, 0, 0.22)",           // Subtle contact shadow onto dark box.
          rimColor: "rgba(255, 255, 255, 0)",           // No harsh outline on dark mode (matches Claude).
          bottomEdgeColor: "rgba(0, 0, 0, 0)",          // Clean anti-aliased bottom edge.
          grainDarkColor: "rgba(136, 144, 156, 0.24)",  // Mottled matte dark speckles.
          grainLightColor: "rgba(255, 255, 255, 0.45)", // Fine bright speckles.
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

      // Delicate crystalline window-frost overlay clipped inside the rounded input box.
      frost: {
        enabled: true,                  // Set false to disable corner frost on the chat box.
        seed: 20261226,                 // Deterministic crystal layout seed (no flicker on resize).
        initialStrength: 0.65,          // Starting frost opacity factor (0-1) before cap builds.
        maxStrength: 1.0,               // Full frost opacity once the snow cap thickens.
        strengthEaseRate: 1.5,          // Smoothness of frost deepening over time.

        // Corner haze radii & asymmetric strengths (matches organic reference screenshot).
        mistCornerRadiusRatio: 0.58,    // Corner mist reach relative to box height (keeps center clear).
        edgeDustDepthRatio: 0.32,       // How far rim dust creeps inward along top/bottom edges.
        dustCountPer100Px: 145,         // Crystalline dust density scaled to box perimeter.
        dustEdgeFalloff: 2.3,           // >1 concentrates speckles tightly near edges and corners.
        dustMinSizePx: 0.55,            // Smallest frost crystal speck size (CSS px).
        dustMaxSizePx: 1.7,             // Largest frost crystal speck size (CSS px).
        dustBrightChance: 0.34,         // Share of brighter ice specks vs soft mist specks.

        // Asymmetric corner crystal strengths (0-1): heaviest top-right & bottom-left.
        corners: {
          topRight: { strength: 1.0, fronds: 16, lengthRatio: 0.56 },
          bottomLeft: { strength: 0.78, fronds: 11, lengthRatio: 0.44 },
          topLeft: { strength: 0.48, fronds: 7, lengthRatio: 0.34 },
          bottomRight: { strength: 0.44, fronds: 6, lengthRatio: 0.32 },
        },
        topRimFronds: 10,               // Spare delicate needles creeping down from the top rim.
        bottomRimFronds: 6,             // Spare delicate needles creeping up from the bottom rim.
        frondMinLengthPx: 8,            // Minimum ice-needle length (CSS px).
        frondMaxLengthPx: 34,           // Maximum ice-needle length along big corners (CSS px).
        frondLineWidthPx: 0.85,         // Hair-thin main crystal stem width (CSS px).
        frondBarbLineWidthPx: 0.6,      // Finer side-barb width (CSS px).
        frondBarbAngleRad: 0.68,        // Angle of side fern needles (~39 deg).
        frondBarbLengthRatio: 0.42,     // Side needle length relative to remaining main stem.
        frondBarbStepMin: 0.2,          // First barb position along stem (0-1).
        frondBarbStepMax: 0.88,         // Last barb position along stem (0-1).
        frondBarbSpacing: 0.16,         // Normalized step between needle pairs along a stem.
        frondSubBranchChance: 0.35,     // Chance of a secondary delicate fork on a barb.
        rimMistBandPx: 14,              // Subtle frosted border glow width inside the box rim.

        darkPalette: {
          mistColor: "rgba(206, 224, 245, 0.16)",       // Soft icy corner haze on dark input.
          rimMistColor: "rgba(218, 232, 248, 0.11)",    // Subtle frosted rim glow.
          dustColor: "rgba(218, 232, 248, 0.36)",       // Fine crystalline speckles.
          dustBrightColor: "rgba(244, 249, 255, 0.62)", // Crisp sparkling frost specks.
          frondColor: "rgba(222, 236, 252, 0.34)",      // Delicate fern-like ice needles.
          frondGlowColor: "rgba(196, 220, 248, 0.14)",  // Faint cold sheen behind major stems.
        },
        lightPalette: {
          mistColor: "rgba(128, 162, 206, 0.16)",       // Cool frosted haze visible on light input.
          rimMistColor: "rgba(138, 170, 212, 0.12)",    // Soft icy rim sheen.
          dustColor: "rgba(116, 150, 196, 0.34)",       // Cool matte frost speckles.
          dustBrightColor: "rgba(255, 255, 255, 0.72)", // Subtle sparkling ice highlights.
          frondColor: "rgba(104, 140, 188, 0.34)",      // Crisp cool-blue ice needles.
          frondGlowColor: "rgba(148, 182, 224, 0.16)",  // Faint frosty sheen.
        },
      },

      // Step 3: interactive snowballs, stacking snowmen, and powder bursts.
      snowballs: {
        // Core user-tunable settings (maxBallSize and maxBalls can be overridden in popup).
        maxBallSize: 34,              // Default maximum snowball radius in CSS pixels.
        maxBalls: 8,                  // Default maximum total snowballs (loose + stacked).
        burstHeight: 320,             // Height above input box top that bursts a ball (CSS px).
        gravity: 980,                 // Downward acceleration in CSS px/s².
        bounce: 0,                    // Restitution (0 = no bounce, wet-snow thud and roll).
        growthRate: 0.72,             // Scales consumed cap snow area into ball cross-section growth.
        lumpiness: 0.04,              // Gentle organic wobble so balls stay smooth and mostly round.

        // Slider bounds shared by popup UI.
        maxBallSizeMin: 16,           // Minimum selectable max ball radius in popup.
        maxBallSizeMax: 60,           // Maximum selectable max ball radius in popup.
        maxBallSizeStep: 2,           // Slider step for max ball size.
        maxBallsMin: 1,               // Minimum selectable max ball count in popup.
        maxBallsMax: 20,              // Maximum selectable max ball count in popup.
        maxBallsStep: 1,              // Slider step for max ball count.

        // Picking, rolling, dragging, and throwing physics.
        minBallRadius: 9,             // Starting radius when scooping a fresh snowball (CSS px).
        hitPaddingPx: 6,              // Extra grab radius around balls for easier clicking.
        subStepDistancePx: 5,         // Maximum ball travel distance per collision sub-step.
        maxSubSteps: 10,              // Hard cap on physics sub-steps per animation frame.
        maxThrowSpeed: 1050,          // Maximum flick velocity applied on release (CSS px/s).
        airDrag: 0.25,                // Gentle air drag rate per second.
        groundFriction: 2.2,          // Rolling deceleration on chat box like heavy wet snow.
        rollSpinBlend: 0.45,          // Smoothly couples ball rotation to tangential surface speed.
        groundNormalThresholdY: -0.25,// Surface normal Y below which a ball counts as resting/rolling.
        sideStopVelocityPx: 18,       // Below this speed while grounded, stop micro-creeping.
        dragFollowRate: 28,           // Smoothness factor for moving grabbed balls toward cursor.
        dragRollConsumeMinPx: 4,      // Minimum horizontal drag delta to trigger rolling snow pickup.

        // Collision bursting, stacking, and snowman knock-off.
        hardHitBurstSpeed: 420,       // Shatters when dropped from a little high (~90px) or flung hard.
        impactPuffMinSpeed: 120,      // Minimum landing speed that kicks up small contact flecks.
        impactPuffCountMin: 5,        // Smallest impact dust puff count.
        impactPuffCountMax: 10,       // Largest impact dust puff count.
        knockOffSpeed: 210,           // Hit speed that knocks pieces off a snowman stack.
        stackMaxImpactSpeed: 195,     // Maximum gentle drop speed that allows stacking.
        stackMaxHorizRatio: 0.72,     // Horizontal alignment tolerance relative to combined radii.
        stackMinVerticalRatio: 0.35,  // Incoming ball must sit above base ball to stack.
        stackOverlapRatio: 0.16,      // Slight snug vertical tuck between stacked snowballs.
        maxStackSize: 3,              // Maximum balls per snowman stack (2 = mini, 3 = full).
        knockOffImpulseScale: 0.65,   // Momentum fraction imparted to knocked-off snowman balls.
        knockOffUpwardLiftPx: 90,     // Small upward pop when a snowman ball is knocked loose.
        stackCooldownSeconds: 0.35,   // Brief delay before a just-detached ball can re-stack.

        // Slightly lumpy, round organic outline.
        contourSegments: 24,          // Curve control segments around each ball's circumference.
        lobeCountA: 3,                // First low-order harmonic lobe frequency.
        lobeCountB: 5,                // Second gentle harmonic lobe frequency.
        lobeWeightA: 0.65,            // Relative weight of first harmonic lobe.
        lobeWeightB: 0.35,            // Relative weight of second harmonic lobe.

        // Powdered snow burst particles (dense dome spray of crisp flecks & tiny clumps).
        powderCountMin: 52,           // Minimum powder particles spawned per burst.
        powderCountMax: 74,           // Maximum powder particles spawned per burst.
        powderSpeedMin: 40,           // Minimum outward burst speed (CSS px/s).
        powderSpeedMax: 240,          // Maximum outward burst speed (CSS px/s).
        powderUpwardBiasPx: 95,       // Upward dome puff matching Claude's burst spray.
        powderGravity: 210,           // Gentle downward drift gravity for powder (CSS px/s²).
        powderDrag: 2.3,              // Air resistance slowing burst particles into a lingering cloud.
        powderMinRadius: 0.9,         // Tiny crisp speck radius (CSS px).
        powderMaxRadius: 4.0,         // Larger irregular snow clump radius (CSS px).
        powderClumpChance: 0.22,      // Fraction of burst particles drawn as tiny irregular clumps.
        powderLifeMinSeconds: 0.65,   // Shortest particle lifetime before fading out.
        powderLifeMaxSeconds: 1.45,   // Longest particle lifetime before fading out.
        powderSwayAmpPx: 14,          // Gentle sideways flutter as powder drifts down.
        powderSwayFreq: 3.2,          // Flutter frequency in radians/s.

        // Ball rendering shading and original cozy snowman accessories.
        shadowBlurPx: 4,              // Soft contact shadow blur under grounded balls/snowmen.
        shadowOffsetYPx: 2,           // Downward shadow offset.
        outlineWidthPx: 1,            // Subtle edge stroke (used on light theme only).
        grainOpacity: 0.24,           // Rotating grain overlay opacity inside each ball.

        darkPalette: {
          highlight: "#f5f6f8",       // Upper-left lit matte highlight on balls.
          midtone: "#e5e7ea",         // Soft matte off-white body color matching cap.
          shade: "#cfd3d8",           // Cool crescent underside shadow.
          outline: "rgba(255, 255, 255, 0)",    // No dark/hard outline on dark mode (matches Claude).
          shadow: "rgba(0, 0, 0, 0.24)",        // Subtle contact shadow.
          powderColor: "#f6f7f9",     // Crisp bright white flecks/clumps on dark background.
        },
        lightPalette: {
          highlight: "#ffffff",       // Bright lit highlight.
          midtone: "#edf2f9",         // Gentle cool matte midtone.
          shade: "#cad6e6",           // Cool blue-grey underside for clear contrast on white.
          outline: "rgba(116, 140, 174, 0.45)", // Crisp soft rim on light theme.
          shadow: "rgba(48, 70, 106, 0.22)",    // Ground shadow on light theme.
          powderColor: "#dce6f4",     // Soft icy powder puffs visible against light background.
        },

        // Original snowman accessory palette (cozy winter beanie, striped scarf, twig arms).
        snowman: {
          eyeColor: "#1f2937",        // Smooth pebble eye color.
          eyeHighlightColor: "#ffffff",// Tiny eye catchlight.
          mouthColor: "#2d3748",      // Subtle smile pebble dots.
          carrotColor: "#f07c2e",     // Warm tapered carrot nose.
          carrotShadeColor: "#c95b17",// Underside shade on carrot nose.
          carrotLineColor: "#a8480d", // Fine carrot crease accents.
          beanieColor: "#2b6e78",     // Deep spruce-teal knitted beanie crown.
          beanieShadeColor: "#1c4d55",// Soft fold shading on beanie.
          beanieCuffColor: "#d95d4d", // Warm berry-coral folded cuff band.
          beanieRibColor: "rgba(255, 255, 255, 0.22)", // Subtle knit cuff ribbing.
          pomPomColor: "#f4f7fb",     // Fluffy snow-white pom-pom.
          scarfColor: "#d95d4d",      // Warm berry-coral scarf base.
          scarfStripeColor: "#f6c96b",// Soft golden scarf stripes.
          scarfShadeColor: "#ab4135", // Underside knot shadow.
          twigColor: "#6e4b32",       // Natural forked birch/twig arm color.
          twigHighlightColor: "#8f6547", // Subtle upper edge highlight on twig arms.
          buttonColor: "#243040",     // Cozy pebble buttons on body ball(s).
          tiltRadians: -0.14,         // Slight playful tilt for the knitted beanie.
          scarfWaveAmpRad: 0.08,      // Gentle tail sway amplitude.
          scarfWaveSpeed: 2.1,        // Gentle tail sway speed.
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
