# Chatsonal

Gentle seasonal effects for AI chat sites. Built with plain JavaScript, Manifest V3, zero dependencies, and no build step.

Currently supports **Winter** on **gemini.google.com**, with a modular structure ready for more seasons and sites (Claude, ChatGPT, WhatsApp Web).

## Install (Chrome / Edge)

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select this folder (`chatsonal`).
4. Open [gemini.google.com](https://gemini.google.com).

Only the `storage` permission is used to remember your preferences. There are no network requests, no remote code, and no chat content is read or saved.

## How to Play

- **Falling snow & cursor wind:** Snow gently falls across the page (passing in front of the greeting text, never over the sidebar, top bar, buttons, or inside the chat input box). Move your cursor near flakes to blow them sideways.
- **Dynamic snow cap:** Snow settles into a thick, wavy, grainy cap along the top of the chat input box and wraps around both rounded corners. Landing flakes slowly raise the cap where they hit and settle sideways softly.
- **Pick up & roll:** Drag straight from the snow cap to scoop a snowball (the cap loses snow at that spot). Roll it along the cap to grow it up to `maxBallSize`.
- **Throw & bounce:** Flick a snowball to throw it. The chat box is solid—balls collide with its top, bottom, left, right sides, and rounded corners, and roll off the edges.
- **Burst:** Balls thrown higher than `burstHeight` above the chat box—or hit very hard—burst into drifting powdered snow that fades away. Balls leaving the left, right, or bottom edges of the window disappear.
- **Build a snowman:** Gently drop one snowball on top of another (up to 3 high). Stacked balls get eyes, a carrot nose, a tilted winter hat, a striped scarf, stick arms, and buttons (on 3-ball stacks).
- **Move or take apart:** Drag the **bottom ball** to move the whole snowman, or drag the **top ball** to take it off. A fast snowball can also knock pieces off a snowman.

## Settings

### Toolbar Popup
Click the **Chatsonal** extension icon in your toolbar:
- **On/off switch** — Stops and clears the animation loop when turned off.
- **Snow amount** — Adjusts falling flake count live (respects `prefers-reduced-motion: reduce` by defaulting to fewer flakes).
- **Max ball size** — Overrides `config.js` maximum snowball radius.
- **Max balls** — Overrides `config.js` maximum number of active snowballs.
- **Clear snowballs** — Removes all snowballs and snowmen from open Gemini tabs.
- **Reset to defaults** — Clears saved popup overrides and restores defaults from `config.js`.

### Customizing `config.js`
All tunable numbers, colors, physics constants, and limits live in `config.js` with comments:
- `amount` — Default and reduced-motion flake counts and slider bounds.
- `winter` — Flake sizes, fall speeds, drift, cursor wind, bottom fade, and masking paddings.
- `winter.snowCap` — `startingHeight`, `growthSpeed`, `maxHeight`, wave shape, grain texture, and light/dark palettes.
- `snowballs` — `maxBallSize`, `maxBalls`, `burstHeight`, `gravity`, `bounce`, `growthRate`, `lumpiness`, sub-steps, stacking thresholds, powder particles, and light/dark snowman palettes.

## Project Structure

```text
manifest.json        MV3 manifest (content script load order & storage permission)
config.js            All settings, physics values, limits, and colors
core/engine.js       Canvas overlay, HiDPI scaling, rAF loop, pointer capture
seasons/winter.js    Falling snow, snow cap, snowballs, snowmen, powder bursts
sites/gemini.js      SPA-aware element finder & light/dark theme detection
main.js              Loads matching site/season and syncs storage changes
popup/               Toolbar popup (HTML, CSS, JS)
```

## Notes

- Active conversation message selectors in `sites/gemini.js` (`SELECTORS.messages`) are currently empty until inspected inside a live chat with messages.
- After editing `config.js` or any source file, click **Reload** on Chatsonal in `chrome://extensions` and refresh Gemini.
