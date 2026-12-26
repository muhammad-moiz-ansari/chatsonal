# Chatsonal

A lightweight Manifest V3 browser extension that adds gentle, interactive seasonal effects to AI chat sites. Currently ships with **Winter** on **gemini.google.com**, designed modularly so more seasons and sites (Claude, ChatGPT, WhatsApp Web) can be added later.

- Plain JavaScript, zero dependencies, zero build step
- Only the `storage` permission — no network requests, no remote code, no chat content saved
- Works on desktop Chrome and Edge

## Install

1. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
2. Enable **Developer mode**.
3. Click **Load unpacked** and choose the `chatsonal` folder.
4. Open `https://gemini.google.com`.

## How to Play

- **Watch it accumulate:** The chat box starts bare (`0px`) and builds smoothly over ~15–25 seconds into a soft, wavy, grainy snow cap while snow falls.
- **Brush & plow (no click needed):** Move your cursor across the snow cap to sweep snow away with tiny puffs of flecks—keep sweeping across thick snow to plow up a rolling snowball automatically.
- **Scoop a snowball:** Click and drag directly on the snow cap to scoop out a snowball (with a tiny puff of flecks; a delicate residual ribbon with curled corners stays behind and rebuilds as new snow falls).
- **Roll to grow:** Drag or roll a snowball along the snow cap to pack on more snow—the snow under the ball is consumed as it grows.
- **Throw:** Flick a snowball and release to throw it. It rolls realistically across the chat box (with no bounce), slides off rounded corners, and disappears cleanly if it leaves the left, right, or bottom edge of the screen.
- **Burst & pile back up:** Throwing a ball higher than the configured burst height above the chat box—or slamming it very hard (or dropping from ~100px+)—shatters it into a dense spray of flecks and clumps that **drifts back down and adds snow to the pile**.
- **Corner frost:** Delicate crystalline window frost with branching fern needles and mist hugs the inside corners of the rounded chat box (cached offscreen, clipped strictly inside the border, dark & light theme aware; toggle via `config.winter.frost.enabled`).
- **Build a snowman:** Gently drop one snowball onto another (up to 3 high). Any stack of 2 or 3 balls gets pebble eyes, a carrot nose, a tilted knitted winter beanie, a striped scarf, twig arms, and coal buttons.
- **Move or take apart:**
  - Drag the **bottom ball** to move the whole snowman.
  - Drag the **top ball** (or any upper ball) to pop it off.
  - Throw a fast snowball into a snowman to knock pieces off.
- **Wind:** Move your cursor through falling flakes to gently push them in the direction of motion.

Pointers are only captured on the snow cap, snowballs, or snowmen, and the trailing click after a drag is swallowed so Gemini behaves normally everywhere else.

## Popup Controls

Click the **Chatsonal** toolbar icon to adjust settings live (overrides `config.js` defaults and persists in `chrome.storage.local`):

- **On/Off switch** — stops the animation loop completely and clears the canvas when off
- **Snow amount** — flake count slider (defaults lower when `prefers-reduced-motion: reduce` is enabled)
- **Max ball size** — maximum snowball radius (`px`)
- **Max balls** — maximum active snowballs (loose + stacked)
- **Clear snowballs** — clears all snowballs, snowmen, and powder particles
- **Reset to defaults** — removes saved overrides so values fall back to `config.js`

## Settings (`config.js`)

All tunable numbers, colors, physics constants, limits, and text live in [config.js](config.js) with comments:

- **Falling snow:** counts, reduced-motion default, sizes, speeds, sideways drift, wind radius/strength/easing, bottom fade band
- **Snow cap:** `startingHeight`, `growthSpeed`, `maxHeight`, wave shape, corner wrap, grain texture, dark/light palettes
- **Snowballs & snowmen:** `maxBallSize`, `maxBalls`, `burstHeight`, `gravity`, `bounce` (`0` default for realistic wet snow), `growthRate`, `lumpiness`, sub-steps, stacking/knock-off thresholds, powder burst settings, and original snowman accessory palette

Reload the extension in `chrome://extensions` after editing `config.js`.

## Project Structure

```text
manifest.json       MV3 manifest (content scripts loaded in order)
config.js           Single source of truth for all settings & colors
core/engine.js      Overlay canvas, DPR scaling, rAF loop, pointer capture
seasons/winter.js   Falling snow, scoopable snow cap, snowballs, snowmen
sites/gemini.js     SPA-aware DOM finder & light/dark theme detector
main.js             Wires matching site + season + storage preferences
popup/              Popup UI (popup.html, popup.css, popup.js)
```

### Adding Sites or Seasons

- **New site:** Add a file under `sites/` registering on `window.Chatsonal.sites`, add its script to `manifest.json`, and add its hostname match pattern.
- **New season:** Add a file under `seasons/` registering on `window.Chatsonal.seasons` with `init`, `setAmount`, `update`, `render` (plus optional pointer handlers), and list it in `manifest.json`.
- **Chat message masking:** `SELECTORS.messages` in `sites/gemini.js` is currently empty pending live inspection of an active Gemini conversation; add verified message selectors there once inspected.

## License

See [LICENSE](LICENSE).
