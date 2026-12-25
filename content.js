(() => {
  const COL = 4, PAD = 18, MAX_PILE = 26, MAX_R = 42;
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483647';
  document.documentElement.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  let cfg = { enabled: true, amount: 150 };
  let W, H, box, rect, light = false;
  let flakes = [], bits = [], balls = [], pile = [];
  let held = null, trail = [], swallow = false, raf = 0, last = 0;

  function resize() {
    const d = devicePixelRatio || 1;
    W = innerWidth; H = innerHeight;
    canvas.width = W * d; canvas.height = H * d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
  }

  // Find the rounded chat box around the text editor, and the page theme.
  function refresh() {
    const editor = document.querySelector('rich-textarea, [contenteditable="true"]');
    box = editor;
    for (let el = editor; el && el !== document.body; el = el.parentElement) {
      if (parseFloat(getComputedStyle(el).borderTopLeftRadius) >= 16) { box = el; break; }
    }
    const [r, g, b, a = 1] = (getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) || []).map(Number);
    light = document.body.classList.contains('light-theme') || (a > 0 && r + g + b > 380);
  }

  const flake = (y = -5) => ({ x: Math.random() * W, y, r: 1 + Math.random() * 2.2, s: 0.4 + Math.random(), p: Math.random() * 6.3 });

  const col = x => {
    if (!rect) return -1;
    const i = Math.floor((x - rect.left - PAD) / COL);
    return i >= 0 && i < pile.length ? i : -1;
  };

  function addSnow(i, amount) {
    for (let k = -2; k <= 2; k++) {
      const j = i + k;
      if (j < 0 || j >= pile.length) continue;
      const cap = MAX_PILE * Math.min(1, (Math.min(j, pile.length - 1 - j) + 1) / 8);
      pile[j] = Math.max(0, Math.min(cap, pile[j] + amount / (1 + Math.abs(k))));
    }
  }

  function detach(b) {
    if (b.below) b.below.above = null;
    b.below = null; b.vx = b.vy = 0;
  }

  function splat(b) {
    detach(b);
    if (b.above) b.above.below = null;
    b.above = null;
    balls.splice(balls.indexOf(b), 1);
    for (let k = 0; k < 18; k++) bits.push({ x: b.x, y: b.y, vx: Math.random() * 8 - 4, vy: Math.random() * -6, r: 1 + Math.random() * 3, life: 40 });
  }

  function update(dt) {
    rect = box && box.isConnected ? box.getBoundingClientRect() : null;
    if (rect && rect.width > PAD * 2) {
      const n = Math.floor((rect.width - PAD * 2) / COL);
      if (pile.length !== n) pile = Array.from({ length: n }, (_, i) => pile[i] ?? 10);
    } else rect = null;

    for (const f of flakes) {
      const prev = f.y;
      f.p += 0.02 * dt;
      f.y += f.s * dt;
      f.x += Math.sin(f.p) * 0.4 * dt;
      const i = col(f.x);
      const top = i >= 0 ? rect.top - pile[i] : null;
      if (top !== null && prev <= top && f.y >= top) { addSnow(i, f.r * 2); Object.assign(f, flake()); }
      else if (f.y > H) Object.assign(f, flake());
    }

    for (const b of [...balls]) {
      if (b === held || b.below || !balls.includes(b)) continue;
      const i = col(b.x);
      const floor = i >= 0 && b.y < rect.top + 60 ? rect.top - pile[i] * 0.5 : H;
      b.vy += 0.5 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      const speed = Math.hypot(b.vx, b.vy);
      if (speed > 9 && !b.above) {
        const hit = balls.find(o => o !== b && o !== held && Math.hypot(o.x - b.x, o.y - b.y) < o.r + b.r);
        if (hit) {
          const push = b.vx * 0.4;
          detach(hit); hit.vx = push; hit.vy = -4;
          splat(b); continue;
        }
      }
      if (b.x < b.r || b.x > W - b.r) {
        if (speed > 12 && b.r < 18) { splat(b); continue; }
        b.x = Math.max(b.r, Math.min(W - b.r, b.x));
        b.vx *= -0.4;
      }
      if (b.y + b.r > floor) {
        if (speed > 16 && b.r < 18) { splat(b); continue; }
        b.y = floor - b.r; b.vy = 0; b.vx *= 0.85;
      }
    }

    for (const base of balls) {
      if (base.below) continue;
      for (let c = base; c.above; c = c.above) {
        c.above.x = c.x;
        c.above.y = c.y - (c.r + c.above.r) * 0.8;
      }
    }

    bits = bits.filter(p => (p.life -= dt) > 0);
    for (const p of bits) { p.vy += 0.4 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  }

  function circle(x, y, r, color) {
    if (color) ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }

  function line(color, width, x1, y1, x2, y2) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }

  function dress(head, body) {
    const { x, y, r } = head;
    for (const s of [-1, 1]) {
      const ex = body.x + s * (body.r + 20), ey = body.y - 16;
      line('#7a5230', 3, body.x + s * body.r * 0.8, body.y, ex, ey);
      line('#7a5230', 2, ex - s * 8, ey + 7, ex - s * 6, ey - 4);
      circle(x + s * r * 0.3, y - r * 0.12, Math.max(1.5, r * 0.1), '#222');
    }
    for (const k of [-0.1, 0.3]) circle(body.x, body.y + body.r * k, Math.max(1.5, body.r * 0.08), '#222');
    ctx.fillStyle = '#f08a24';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + r * 0.9, y + r * 0.18); ctx.lineTo(x, y + r * 0.26); ctx.fill();
    line('#2f6fdb', r * 0.28, x - r * 0.62, y + r * 0.72, x + r * 0.62, y + r * 0.72);
    line('#2f6fdb', r * 0.22, x - r * 0.35, y + r * 0.75, x - r * 0.48, y + r * 1.35);
    ctx.fillStyle = '#2f6fdb';
    ctx.beginPath(); ctx.arc(x, y - r * 0.55, r * 0.7, Math.PI, Math.PI * 2); ctx.fill();
    circle(x, y - r * 1.32, r * 0.2, '#9cc2ff');
  }

  function draw() {
    const snow = light ? '#d6e6fa' : '#fff', edge = light ? '#86a9d4' : '#c3d0e0';
    ctx.clearRect(0, 0, W, H);
    if (rect && pile.length) {
      const x0 = rect.left + PAD;
      ctx.beginPath(); ctx.moveTo(x0, rect.top + 1);
      pile.forEach((h, i) => ctx.lineTo(x0 + i * COL, rect.top - h));
      ctx.lineTo(x0 + pile.length * COL, rect.top + 1);
      ctx.fillStyle = snow; ctx.fill();
    }
    ctx.fillStyle = light ? '#8fb0dc' : '#fff';
    for (const f of flakes) circle(f.x, f.y, f.r);
    for (const base of balls) {
      if (base.below) continue;
      let top = base;
      for (let c = base; c; c = c.above) {
        circle(c.x, c.y, c.r, snow);
        ctx.strokeStyle = edge; ctx.lineWidth = 1.5; ctx.stroke();
        top = c;
      }
      if (top !== base) dress(top, top.below);
    }
    for (const p of bits) circle(p.x, p.y, p.r, snow);
  }

  function tick(t) {
    const dt = Math.min((t - last) / 16.7, 3) || 1;
    last = t;
    update(dt); draw();
    raf = requestAnimationFrame(tick);
  }

  function apply() {
    cancelAnimationFrame(raf);
    held = null;
    canvas.style.display = cfg.enabled ? '' : 'none';
    if (!cfg.enabled) return;
    resize(); refresh();
    flakes = Array.from({ length: cfg.amount }, () => flake(Math.random() * H));
    raf = requestAnimationFrame(tick);
  }

  // Capture phase: only grab the pointer when it is on snow, so Gemini works as normal.
  addEventListener('pointerdown', e => {
    if (!cfg.enabled || e.button !== 0) return;
    const x = e.clientX, y = e.clientY;
    let b = [...balls].reverse().find(o => Math.hypot(o.x - x, o.y - y) < o.r + 4);
    const i = col(x);
    if (!b && i >= 0 && pile[i] > 2 && y <= rect.top + 1 && y >= rect.top - pile[i] - 6) {
      if (balls.length >= 30) splat(balls[0]);
      b = { x, y, vx: 0, vy: 0, r: 10, below: null, above: null };
      balls.push(b);
      addSnow(i, -6);
    }
    if (!b) return;
    detach(b);
    held = b; trail = [e]; swallow = true;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);

  addEventListener('pointermove', e => {
    if (!held) return;
    const i = col(e.clientX);
    // Rolling along the pile makes the ball bigger.
    if (i >= 0 && pile[i] > 1 && !held.above && held.r < MAX_R && Math.abs(e.clientY - (rect.top - pile[i])) < held.r + 14) {
      const moved = Math.abs(e.clientX - held.x);
      held.r = Math.min(MAX_R, held.r + moved * 0.03);
      addSnow(i, -moved * 0.08);
    }
    held.x = e.clientX; held.y = e.clientY;
    trail.push(e);
    if (trail.length > 5) trail.shift();
  }, true);

  function release(e) {
    if (!held) return;
    const a = trail[0], ms = Math.max(16, e.timeStamp - a.timeStamp);
    held.vx = (e.clientX - a.clientX) / ms * 16;
    held.vy = (e.clientY - a.clientY) / ms * 16;
    // A gentle drop on top of another ball stacks them.
    if (Math.hypot(held.vx, held.vy) < 6) {
      const base = balls.find(o => o !== held && !o.above && held.y < o.y && Math.hypot(o.x - held.x, o.y - held.y) < o.r + held.r + 12);
      if (base) { base.above = held; held.below = base; held.vx = held.vy = 0; }
    }
    held = null;
    setTimeout(() => { swallow = false; });
  }
  addEventListener('pointerup', release, true);
  addEventListener('pointercancel', release, true);
  addEventListener('click', e => {
    if (swallow) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  addEventListener('resize', resize);
  setInterval(() => cfg.enabled && refresh(), 1000);
  chrome.storage.local.get(cfg, saved => { cfg = saved; apply(); });
  chrome.storage.onChanged.addListener(changes => {
    if (changes.clearAt) { balls = []; held = null; }
    if (changes.enabled || changes.amount) {
      if (changes.enabled) cfg.enabled = changes.enabled.newValue;
      if (changes.amount) cfg.amount = changes.amount.newValue;
      apply();
    }
  });
})();
