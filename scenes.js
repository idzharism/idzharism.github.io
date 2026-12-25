/* Every picture is a pure function of scroll progress p (0 to 1), so it plays backwards too.
   One glowing line runs down the right edge of the page, draws each object and leaves steadier. */
(() => {
'use strict';

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const seg = (p, a, b) => clamp((p - a) / (b - a));
const smooth = (p, a, b) => { const k = seg(p, a, b); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * k;
const TAU = Math.PI * 2;
const FONT = '"Schibsted", system-ui, sans-serif';

const PAL = {
  dark: {
    dark: true, bg: '#0a0b0d', ink: '#f3f1ea', soft: 'rgba(243,241,234,.5)', faint: 'rgba(243,241,234,.16)',
    ok: '#c8ff45', bad: '#ffae2b', okInk: '#c8ff45', badInk: '#ffae2b', card: '#14161a', okFill: 'rgba(200,255,69,.14)', badFill: 'rgba(255,174,43,.14)'
  },
  light: {
    dark: false, bg: '#f3f1ea', ink: '#0e0f12', soft: 'rgba(14,15,18,.5)', faint: 'rgba(14,15,18,.14)',
    ok: '#456100', bad: '#a45a00', okInk: '#456100', badInk: '#8a4a00', card: '#fffefa', okFill: '#e4ffa3', badFill: '#ffe4b5',
    okHalo: '#c8ff45', badHalo: '#ffc35c'
  }
};

/* ---------- the line ---------- */
const rnd = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const jag = (s, seed) => (Math.sin(s * .23 + seed) + Math.sin(s * .61 + seed * 2.3) * .7 + Math.sin(s * 1.37 + seed) * .45) / 1.9;

function lengthOf(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}

/* Path through pts, up to `reveal` of its length, optionally jittery (amp) and broken (gap). */
function trace(pts, { reveal = 1, amp = 0, gap = 0, seed = 1, u = 1 }) {
  const path = new Path2D();
  const total = lengthOf(pts), end = total * reveal;
  if (end <= 0) return path;
  const noisy = amp > .05 || gap > 0, step = Math.max(.5, 4.5 * u) || 4.5;   // never zero or negative
  let done = 0, pen = false;
  for (let i = 1; i < pts.length && done < end; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const len = Math.hypot(bx - ax, by - ay);
    if (!len) continue;
    const nx = -(by - ay) / len, ny = (bx - ax) / len;
    const stop = Math.min(len, end - done);
    if (!noisy) {
      if (!pen) { path.moveTo(ax, ay); pen = true; }
      path.lineTo(ax + (bx - ax) * stop / len, ay + (by - ay) * stop / len);
    } else {
      for (let d = 0; ; d += step) {
        const t = Math.min(d, stop), s = done + t, su = s / u;
        const taper = clamp(Math.min(su, total / u - su) / 34);
        const o = jag(su, seed) * amp * taper;
        const x = ax + (bx - ax) * t / len + nx * o, y = ay + (by - ay) * t / len + ny * o;
        const broken = gap > 0 && taper >= 1 && rnd(Math.floor(su / 26) + seed * 13) < gap;
        if (broken) pen = false;
        else if (!pen) { path.moveTo(x, y); pen = true; }
        else path.lineTo(x, y);
        if (t >= stop) break;
      }
    }
    done += len;
  }
  return path;
}

function glow(ctx, path, pal, tone, { u = 1, w = 2.2, alpha = 1 } = {}) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const col = tone === 'bad' ? pal.bad : tone === 'ink' ? pal.ink : pal.ok;
  const layer = (width, color, a) => { ctx.globalAlpha = a * alpha; ctx.lineWidth = width * u; ctx.strokeStyle = color; ctx.stroke(path); };
  if (tone === 'ink') { layer(w, col, 1); }
  else if (pal.dark) {
    ctx.globalCompositeOperation = 'lighter';
    layer(w * 5.5, col, .07);
    layer(w * 2.8, col, .18);
    layer(w, col, 1);
  } else {
    const halo = tone === 'bad' ? pal.badHalo : pal.okHalo;
    layer(w * 5.5, halo, .25);
    layer(w * 2.8, halo, .8);
    layer(w * .9, col, 1);
  }
  ctx.restore();
}

/* A stroke of the line. tone: ok | bad | ink */
function line(ctx, pal, pts, tone = 'ok', opt = {}) {
  glow(ctx, trace(pts, opt), pal, tone, opt);
}

/* polyline helpers */
const arc = (cx, cy, r, a0, a1, n = 24) => Array.from({ length: n + 1 }, (_, i) => {
  const a = mix(a0, a1, i / n);
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});
function rounded(x, y, w, h, r, from = 0) {
  const c = [
    ...arc(x + w - r, y + r, r, -Math.PI / 2, 0, 6), ...arc(x + w - r, y + h - r, r, 0, Math.PI / 2, 6),
    ...arc(x + r, y + h - r, r, Math.PI / 2, Math.PI, 6), ...arc(x + r, y + r, r, Math.PI, Math.PI * 1.5, 6)
  ];
  const out = c.slice(from).concat(c.slice(0, from));
  out.push(out[0]);
  return out;
}

/* ---------- drawing helpers (design coordinates) ---------- */
function view(box, W, H) {
  const s = Math.max(.05, Math.min(box.w / W, box.h / H));
  const ox = box.x + (box.w - W * s) / 2, oy = box.y + (box.h - H * s) / 2;
  return { s, u: 1 / s, ox, oy, W, H, P: (x, y) => [ox + x * s, oy + y * s] };
}
const enter = (ctx, v) => { ctx.save(); ctx.translate(v.ox, v.oy); ctx.scale(v.s, v.s); };
const rrect = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); };

function box(ctx, x, y, w, h, r, fill, stroke, lw = 1.5) {
  rrect(ctx, x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
/* text that never gets smaller than 11 screen pixels */
function text(ctx, v, str, x, y, size, color, { weight = 600, align = 'center', max } = {}) {
  const px = Math.max(size, 11 * v.u);
  ctx.font = `${weight} ${px}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (max) ctx.fillText(str, x, y, max); else ctx.fillText(str, x, y);
}
/* speech / status bubble with its tip at (x, y) */
function bubble(ctx, v, str, x, y, tone, pal, k = 1, size = 22) {
  if (k <= .02) return;
  const px = Math.max(size, 11.5 * v.u);
  ctx.save();
  ctx.font = `700 ${px}px ${FONT}`;
  const w = ctx.measureText(str).width + px * 1.3, h = px * 1.85, tail = px * .45;
  const cx = clamp(x, w / 2 + 4, v.W - w / 2 - 4);
  ctx.translate(x, y);
  const sc = k < 1 ? k * (1 + .25 * Math.sin(k * Math.PI)) : 1;
  ctx.scale(sc, sc);
  ctx.translate(-x, -y);
  ctx.globalAlpha *= clamp(k * 2);
  const fill = tone === 'ok' ? pal.ok : tone === 'bad' ? pal.bad : pal.ink;
  const ink = pal.dark ? '#0a0b0d' : tone === 'bad' ? '#1c0f00' : '#f3f1ea';
  const bg = !pal.dark && tone === 'ok' ? '#c8ff45' : !pal.dark && tone === 'bad' ? '#ffc35c' : fill;
  ctx.fillStyle = bg;
  rrect(ctx, cx - w / 2, y - tail - h, w, h, h / 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - tail, y - tail - 1);
  ctx.lineTo(x, y);
  ctx.lineTo(x + tail, y - tail - 1);
  ctx.fill();
  ctx.fillStyle = !pal.dark && tone === 'ok' ? '#0e0f12' : ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, cx, y - tail - h / 2 + px * .04);
  ctx.restore();
}
/* a round-limbed figure standing on (x, y). arms 0 = down, 1 = raised. walk = distance walked */
function person(ctx, x, y, h, color, { arms = 0, walk = null, slump = 0, alpha = 1 } = {}) {
  if (alpha <= .01) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const sw = walk == null ? 0 : Math.sin(walk / (h * .14)), bob = walk == null ? 0 : Math.abs(Math.cos(walk / (h * .14))) * h * .02;
  const hip = y - h * .38 - bob, neck = y - h * .66 - bob + slump * h * .03;
  ctx.beginPath();
  ctx.arc(x + slump * h * .05, y - h * .855 - bob + slump * h * .05, h * .12, 0, TAU);
  ctx.fill();
  ctx.lineWidth = h * .2;
  ctx.beginPath(); ctx.moveTo(x, neck + h * .02); ctx.lineTo(x, hip - h * .03); ctx.stroke();
  ctx.lineWidth = h * .085;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + side * h * .045, hip);
    ctx.lineTo(x + side * h * .075 + side * sw * h * .14, y - h * .04 - Math.max(0, side * sw) * h * .03);
    ctx.stroke();
    ctx.lineWidth = h * .07;
    ctx.beginPath();
    ctx.moveTo(x + side * h * .12, neck + h * .03);
    ctx.quadraticCurveTo(
      x + side * h * mix(.2, .27, arms), neck + h * mix(.14, -.02, arms),
      x + side * h * mix(.17, .24, arms) - side * sw * h * .09, neck + h * mix(.27, -.22, arms));
    ctx.stroke();
    ctx.lineWidth = h * .085;
  }
  ctx.restore();
}
function tick(ctx, x, y, r, color, lw, k = 1) {
  if (k <= 0) return;
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.stroke(trace([[x - r, y], [x - r * .25, y + r * .7], [x + r, y - r * .65]], { reveal: k }));
}

/* ---------- chapters ----------
   art(c, p, box) draws inside box and returns where the line comes in and leaves (screen px),
   and how fixed things are (0 = still broken, 1 = steady). */
const SCENES = {};

/* 1. hero: the broken signal repairs itself, letter by letter */
SCENES.hero = {
  custom(c) {
    const { ctx, pal, W, H, gx, rect, t, repair } = c;
    const y = rect.y + rect.h / 2, R = Math.min(22, rect.h / 2);
    const head = mix(-20, gx - R, repair);
    const wave = [];
    for (let x = -20; x <= head; x += 5) {
      const k = ((x % 150) + 150) % 150;
      // a calm, regular heartbeat
      const beat = k < 14 ? -Math.sin(k / 14 * Math.PI) * 9 : k < 26 ? Math.sin((k - 14) / 12 * Math.PI) * 5 : 0;
      wave.push([x, y + beat * clamp((head - x) / 40) * clamp((gx - R - x) / 60)]);
    }
    if (wave.length > 1) line(ctx, pal, wave, 'ok', { w: 2.6 });
    const down = [[gx - R, y], [gx - R / 3, y + R / 4], [gx, y + R], [gx, H]];
    if (repair < 1) {
      const seed = 3 + (t ? Math.floor(t * 7) % 5 * .9 : 0);
      const flat = [];
      for (let x = head + 14; x < gx - R; x += 6) flat.push([x, y]);
      flat.push([gx - R, y]);
      line(ctx, pal, flat, 'bad', { w: 2, amp: 11, gap: .34, seed, alpha: .85 });
      line(ctx, pal, down, 'bad', { w: 2, amp: 5, gap: .28, seed: 9, alpha: .7 });
      if (repair > 0) {
        ctx.save();
        ctx.fillStyle = pal.ok;
        ctx.globalAlpha = .18; ctx.beginPath(); ctx.arc(head, y, 18, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(head, y, 4.5, 0, TAU); ctx.fill();
        ctx.restore();
      }
    } else line(ctx, pal, down, 'ok', { w: 2.4 });
    return head;
  }
};

/* 2. 2019 to 2024: each year of study draws more of the graduation cap */
SCENES.study = {
  size: [660, 540], residual: 0, repairedBy: () => 1,
  art(c, p, area) {
    const { ctx, pal } = c, v = view(area, 660, 540), u = v.u;
    const prog = seg(p, .06, .74), year = 2019 + Math.floor(prog * 5 + 1e-6), done = smooth(p, .74, .9);
    const lift = -Math.sin(done * Math.PI) * 36;
    enter(ctx, v);

    const cy = 196 + lift;
    const top = [[524, cy], [330, cy - 96], [136, cy], [330, cy + 96], [524, cy]];
    if (done > 0) {
      ctx.save(); ctx.globalAlpha = done; ctx.fillStyle = pal.okFill;
      ctx.beginPath(); top.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.fill(); ctx.restore();
    }
    // the unfinished part waits as a faint guide
    const skull = [[222, cy + 44], [222, cy + 130], [270, cy + 156], [330, cy + 165], [390, cy + 156], [438, cy + 130], [438, cy + 44]];
    ctx.setLineDash([3 * u, 8 * u]); ctx.strokeStyle = pal.soft; ctx.lineWidth = 1.2 * u;
    ctx.stroke(trace(top, {})); ctx.stroke(trace(skull, {}));
    ctx.setLineDash([]);
    const draw = .18 + .82 * prog;
    line(ctx, pal, top, 'ok', { u, w: 3, reveal: clamp(draw * 1.55) });
    line(ctx, pal, skull, 'ok', { u, w: 3, reveal: clamp((draw - .55) / .45) });

    // tassel: swings across when the degree is earned
    const tx = mix(492, 168, smooth(p, .76, .9)), sway = Math.sin(done * Math.PI * 3) * 14 * (1 - done);
    ctx.strokeStyle = pal.ink; ctx.fillStyle = pal.ink; ctx.lineWidth = 3 * u; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(330, cy); ctx.quadraticCurveTo(mix(330, tx, .7), cy - 12, tx + sway, cy + 30); ctx.lineTo(tx + sway, cy + 96); ctx.stroke();
    ctx.beginPath(); ctx.arc(330, cy, 9, 0, TAU); ctx.fill();
    rrect(ctx, tx + sway - 9, cy + 92, 18, 34, 7); ctx.fill();

    // five years, one tick each
    const X = i => 66 + i * 105.6;
    ctx.strokeStyle = pal.faint; ctx.lineWidth = 2 * u;
    ctx.beginPath(); ctx.moveTo(X(0), 456); ctx.lineTo(X(5), 456); ctx.stroke();
    const at = X(prog * 5);
    line(ctx, pal, [[136, cy], [66, cy + 70], [66, 456], [Math.max(66.5, at), 456]], 'ok', { u, w: 3 });
    for (let i = 0; i < 6; i++) {
      const on = prog * 5 >= i - 1e-6, now = 2019 + i === year;
      ctx.beginPath(); ctx.arc(X(i), 456, now ? 10 : 6, 0, TAU);
      ctx.fillStyle = on ? pal.ok : pal.bg; ctx.fill();
      ctx.strokeStyle = on ? pal.ok : pal.soft; ctx.lineWidth = 2 * u; ctx.stroke();
      text(ctx, v, String(2019 + i), X(i), 495, now ? 30 : 20, now ? pal.ink : '#53565e', { weight: now ? 800 : 500 });
    }
    ctx.restore();
    return { in: v.P(524, cy), out: v.P(X(prog * 5), 456), tone: 'ok' };
  }
};

/* 3. 2023: testing a lift before people ride it */
SCENES.lift = {
  size: [660, 660], residual: 0.1, frames: [.19, .34, .665, .985],
  repairedBy: p => smooth(p, .66, .72),
  art(c, p, area) {
    const { ctx, pal } = c, v = view(area, 660, 660), u = v.u;
    const GROUND = 604, floors = [604, 481, 358, 235, 112], L = 252, R = 472, CW = 196, CH = 110;
    const jam = smooth(p, .235, .265) * (1 - smooth(p, .66, .72));
    const fix = smooth(p, .64, .71), smoothRun = p > .72;
    // where the cabin floor is
    let y = mix(GROUND, 318, smooth(p, .05, .245));
    y = mix(y, GROUND, smooth(p, .735, .8));
    y = mix(y, 235, smooth(p, .915, .995));
    const shake = jam * (p < .36 ? 1 : .3) * Math.sin(p * 900) * 4;
    const tilt = jam * .085 + jam * (p < .36 ? Math.sin(p * 640) * .015 : 0);
    enter(ctx, v);

    // building: floors and shaft
    ctx.strokeStyle = pal.faint; ctx.lineWidth = 2 * u;
    for (const f of floors) { ctx.beginPath(); ctx.moveTo(36, f); ctx.lineTo(L - 12, f); ctx.moveTo(R + 12, f); ctx.lineTo(R + 70, f); ctx.stroke(); }
    // guide rails; the left one has the fault: a bent section that catches the cabin
    const bend = 24 * (1 - fix);
    const rail = [[L - 8, 40], [L - 8, 222], [L - 8 + bend, 244], [L - 8 - bend * .5, 262], [L - 8 + bend, 280], [L - 8, 302], [L - 8, GROUND]];
    ctx.strokeStyle = pal.soft; ctx.lineWidth = 2.5 * u;
    ctx.stroke(trace(rail, {}));
    ctx.beginPath(); ctx.moveTo(R + 8, 40); ctx.lineTo(R + 8, GROUND); ctx.stroke();
    if (p > .44 && p < .74) line(ctx, pal, rail.slice(1, 6), fix > .5 ? 'ok' : 'bad', { u, w: 3 });

    // motor wheel and cable: the cable is the line itself
    const cx = 362, turn = y / 26;
    const cable = jam > .5 ? 'bad' : 'ok';
    line(ctx, pal, [[cx, 66], [cx, y - CH]], cable, { u, w: 2.6, amp: jam * 8, seed: 4 });
    ctx.strokeStyle = pal.ink; ctx.lineWidth = 2.5 * u;
    ctx.beginPath(); ctx.arc(cx, 48, 22, 0, TAU); ctx.stroke();
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(cx, 48); ctx.lineTo(cx + Math.cos(turn + i * TAU / 3) * 22, 48 + Math.sin(turn + i * TAU / 3) * 22); ctx.stroke(); }

    // cabin
    const open = smooth(p, .805, .845) - smooth(p, .895, .915);
    const walk = seg(p, .845, .895), riding = p >= .895;
    ctx.save();
    ctx.translate(cx + shake, y - CH / 2); ctx.rotate(tilt); ctx.translate(-cx, -(y - CH / 2));
    const tone = jam > .5 ? pal.bad : smoothRun ? pal.ok : pal.ink;
    box(ctx, cx - CW / 2, y - CH, CW, CH, 14, pal.card);
    // a test load stands in for people while the lift is checked
    const load = 1 - smooth(p, .805, .835);
    if (load > 0) {
      ctx.save(); ctx.globalAlpha = load;
      ctx.strokeStyle = pal.ink; ctx.lineWidth = 2.5 * u;
      for (const dx of [-46, 4]) { rrect(ctx, cx + dx, y - 50, 42, 44, 6); ctx.stroke(); ctx.beginPath(); ctx.moveTo(cx + dx + 8, y - 42); ctx.lineTo(cx + dx + 34, y - 14); ctx.moveTo(cx + dx + 34, y - 42); ctx.lineTo(cx + dx + 8, y - 14); ctx.stroke(); }
      ctx.restore();
    }
    if (riding) { person(ctx, cx - 36, y - 5, 88, pal.ink, { arms: smooth(p, .95, .98) }); person(ctx, cx + 36, y - 5, 88, pal.ink, { arms: smooth(p, .96, .99) }); }
    // doors
    const dw = (CW / 2 - 6) * (1 - open * .88);
    for (const side of [0, 1]) {
      const x = side ? cx + CW / 2 - 4 - dw : cx - CW / 2 + 4;
      box(ctx, x, y - CH + 6, dw, CH - 12, 7, open > .5 ? pal.faint : 'rgba(243,241,234,.05)', pal.soft, 1.2 * u);
    }
    ctx.lineWidth = 3 * u; ctx.strokeStyle = tone; rrect(ctx, cx - CW / 2, y - CH, CW, CH, 14); ctx.stroke();
    if (smoothRun || jam > .5) line(ctx, pal, rounded(cx - CW / 2, y - CH, CW, CH, 14), jam > .5 ? 'bad' : 'ok', { u, w: 2.4 });
    ctx.restore();

    // people wait on the ground floor until it is safe
    if (!riding) {
      const a = mix(92, cx - 36, walk), b = mix(160, cx + 36, walk);
      const moving = walk > 0 && walk < 1;
      person(ctx, a, GROUND - (walk > .8 ? 5 : 0), mix(96, 88, walk), pal.ink, { walk: moving ? a : null });
      person(ctx, b, GROUND - (walk > .8 ? 5 : 0), mix(96, 88, walk), pal.ink, { walk: moving ? b : null });
    }

    // looking for the fault
    const scan = seg(p, .335, .445);
    if (scan > 0 && scan < 1) line(ctx, pal, [[L - 24, mix(GROUND, 262, scan)], [R + 24, mix(GROUND, 262, scan)]], 'ok', { u, w: 2 });
    const found = smooth(p, .435, .455) * (1 - smooth(p, .72, .745));
    if (found > 0) {
      ctx.strokeStyle = fix > .5 ? pal.ok : pal.bad; ctx.lineWidth = 3 * u;
      ctx.beginPath(); ctx.arc(L - 2, 262, mix(80, 40, found), 0, TAU); ctx.stroke();
    }
    // the repair travels up to the fault
    const climb = seg(p, .48, .62);
    if (climb > 0 && p < .72) {
      const at = mix(GROUND, 262, climb);
      line(ctx, pal, [[L - 34, GROUND], [L - 34, at], [L - 8 + bend * .4, at]], 'ok', { u, w: 2 });
      ctx.fillStyle = pal.ok; ctx.beginPath(); ctx.arc(L - 8 + bend * .4, at, 8, 0, TAU); ctx.fill();
      if (climb >= 1 && fix < 1) for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU + p * 40, r = 18 + rnd(i) * 20;
        line(ctx, pal, [[L + Math.cos(a) * r * .5, 262 + Math.sin(a) * r * .5], [L + Math.cos(a) * r, 262 + Math.sin(a) * r]], 'ok', { u, w: 1.6 });
      }
    }

    bubble(ctx, v, 'Stuck!', cx, y - CH - 18, 'bad', pal, smooth(p, .262, .285) * (1 - smooth(p, .42, .44)), 28);
    bubble(ctx, v, 'Bug found', 160, 214, fix > .5 ? 'ok' : 'bad', pal, smooth(p, .448, .47) * (1 - smooth(p, .7, .72)), 26);
    bubble(ctx, v, 'Fixed', cx + 74, y - CH - 12, 'ok', pal, smooth(p, .745, .775), 28);
    ctx.restore();
    return { in: v.P(cx + 22, 48), out: v.P(R + 70, GROUND), tone: fix > .5 ? 'ok' : 'bad' };
  }
};

/* 4. 2024: locked doors open one after another */
SCENES.doors = {
  size: [660, 560], residual: 0.2, frames: [.08, .3, .56, .92],
  repairedBy: p => smooth(p, .73, .78),
  art(c, p, area) {
    const { ctx, pal } = c, v = view(area, 660, 560), u = v.u;
    const FLOOR = 462, TOP = 170, WIDE = 156, X = [34, 252, 470];
    const AT = [.14, .40, .66];
    const say = ["I can't log in", 'It shows an error', 'How does this work?'];
    enter(ctx, v);
    ctx.strokeStyle = pal.faint; ctx.lineWidth = 2 * u;
    ctx.beginPath(); ctx.moveTo(8, FLOOR); ctx.lineTo(652, FLOOR); ctx.stroke();

    X.forEach((x, i) => {
      const t = AT[i];
      const call = seg(p, t - .075, t);       // the line reaches the lock
      const unlock = smooth(p, t, t + .03);
      const open = smooth(p, t + .025, t + .085);
      const done = open > .6;

      // behind the door: their work
      box(ctx, x, TOP, WIDE, FLOOR - TOP, 4, done ? pal.okFill : '#e6e3da');
      if (open > 0) {
        ctx.save(); ctx.globalAlpha = open; ctx.strokeStyle = ctx.fillStyle = pal.ink; ctx.lineWidth = 3 * u;
        box(ctx, x + 66, 292, 74, 50, 6, pal.card, pal.ink, 3 * u);
        ctx.beginPath(); ctx.moveTo(x + 103, 342); ctx.lineTo(x + 103, 362); ctx.moveTo(x + 56, 364); ctx.lineTo(x + 148, 364); ctx.moveTo(x + 66, 364); ctx.lineTo(x + 66, FLOOR); ctx.moveTo(x + 140, 364); ctx.lineTo(x + 140, FLOOR); ctx.stroke();
        tick(ctx, x + 103, 317, 14, pal.ok, 5, seg(open, .5, 1));
        ctx.restore();
      }
      // the door swings on its left hinge
      const right = x + WIDE - (WIDE - 30) * open, dy = 30 * open;
      ctx.beginPath();
      ctx.moveTo(x, TOP); ctx.lineTo(right, TOP + dy * .2); ctx.lineTo(right, FLOOR - dy * .2 + dy * .6); ctx.lineTo(x, FLOOR); ctx.closePath();
      ctx.fillStyle = pal.card; ctx.fill();
      ctx.strokeStyle = pal.ink; ctx.lineWidth = 2 * u; ctx.stroke();

      // padlock
      const lx = x + mix(WIDE / 2, 22, open), ly = 268;
      ctx.save(); ctx.globalAlpha = 1 - smooth(p, t + .06, t + .085);
      ctx.strokeStyle = unlock > .5 ? pal.ok : pal.bad; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.beginPath();
      const rise = unlock * 16;
      ctx.moveTo(lx - 15, ly - 2 - rise); ctx.lineTo(lx - 15, ly - 18 - rise); ctx.arc(lx, ly - 18 - rise, 15, Math.PI, 0); ctx.lineTo(lx + 15, ly - 2 - rise * (1 - unlock));
      ctx.stroke();
      box(ctx, lx - 25, ly - 4, 50, 40, 9, unlock > .5 ? '#c8ff45' : '#ffc35c');
      ctx.fillStyle = '#0e0f12'; ctx.beginPath(); ctx.arc(lx, ly + 12, 5.5, 0, TAU); ctx.fill(); ctx.fillRect(lx - 2.5, ly + 13, 5, 12);
      ctx.restore();

      // the door frame is drawn by the line
      const frame = [[x, FLOOR], [x, TOP], [x + WIDE, TOP], [x + WIDE, FLOOR]];
      line(ctx, pal, frame, unlock > .5 ? 'ok' : 'bad', { u, w: 2.6, amp: unlock > .5 ? 0 : 2.4, seed: i + 2 });
      if (call > 0 && open < 1) {
        // runs along the floor from the main line, then up to the lock
        const hx = x + WIDE / 2, path = [[626, FLOOR], [hx, FLOOR], [hx, ly + 36]];
        line(ctx, pal, path, 'ok', { u, w: 2.4, reveal: call, alpha: 1 - open });
      }

      // the person waiting outside
      const px = x + mix(108, 34, open);
      person(ctx, px, FLOOR + 8, 132, pal.ink, { arms: smooth(p, t + .07, t + .1), slump: 1 - smooth(p, t, t + .06) });
      const by = i === 1 ? 96 : 152;
      bubble(ctx, v, say[i], x + WIDE / 2, by, 'ink', pal, 1 - smooth(p, t + .045, t + .065), 21);
      bubble(ctx, v, 'Thank you!', x + WIDE / 2, by, 'ok', pal, smooth(p, t + .07, t + .095), 23);
    });
    ctx.restore();
    const fixed = p > AT[2] + .03;
    return { in: v.P(626, TOP), out: v.P(626, FLOOR), tone: fixed ? 'ok' : 'bad' };
  }
};

/* 5. 2025: the slow loading bar is fixed before anyone has to wait */
SCENES.queue = {
  size: [660, 560], residual: 1.6, frames: [.1, .32, .56, .84],
  repairedBy: p => smooth(p, .66, .72),
  art(c, p, area) {
    const { ctx, pal } = c, v = view(area, 660, 560), u = v.u;
    const slow = smooth(p, .17, .24), fix = smooth(p, .62, .69), bad = slow > .5 && fix < .5;
    const fill = mix(mix(1, .3, slow) + slow * seg(p, .24, .62) * .08, 1, smooth(p, .65, .72));
    enter(ctx, v);

    // the feed into the system; a tangle here is what makes it slow
    const KY = 74, kx = 392, knot = slow * (1 - fix);
    const feed = [[636, KY], [kx + 40, KY]];
    for (let i = 0; i <= 60; i++) {
      const k = i / 60, a = k * TAU * 2;
      feed.push([kx + 40 - 80 * k + Math.sin(a) * 34 * knot, KY + (Math.cos(a) - 1) * 26 * knot]);
    }
    feed.push([98, KY], [74, KY + 24], [74, 196], [92, 196]);
    line(ctx, pal, feed, bad ? 'bad' : 'ok', { u, w: 2.6, amp: knot * 2.5, seed: 8 });

    // the loading bar
    const BX = 92, BW = 434, BY = 168, BH = 56;
    box(ctx, BX, BY, BW, BH, BH / 2, pal.card, bad ? pal.bad : pal.ok, 2 * u);
    ctx.save();
    rrect(ctx, BX + 7, BY + 7, BW - 14, BH - 14, (BH - 14) / 2); ctx.clip();
    ctx.fillStyle = bad ? pal.bad : pal.ok;
    const fw = (BW - 14) * fill;
    rrect(ctx, BX + 7, BY + 7, fw, BH - 14, (BH - 14) / 2); ctx.fill();
    // stripes move quickly when healthy and crawl when slow
    const flow = p * 2600 - slow * (1 - fix) * seg(p, .2, .66) * 2000;
    ctx.strokeStyle = 'rgba(10,11,13,.28)'; ctx.lineWidth = 12;
    for (let x = BX - 40 + ((flow % 42) + 42) % 42; x < BX + 7 + fw; x += 42) { ctx.beginPath(); ctx.moveTo(x, BY + BH); ctx.lineTo(x + 26, BY); ctx.stroke(); }
    ctx.restore();
    // hourglass while it lags
    const lag = slow * (1 - fix);
    if (lag > .05) {
      ctx.save(); ctx.globalAlpha = lag; ctx.translate(BX + BW - 42, BY - 44); ctx.rotate(Math.PI * smooth((p * 9) % 1, .65, 1));
      line(ctx, pal, [[-15, -20], [15, -20], [-15, 20], [15, 20], [-15, -20]], 'bad', { w: 2.4 });
      ctx.restore();
    }

    // the system's entrance
    const GX = 532, GY = 448;
    line(ctx, pal, [[BX + BW, BY + BH / 2], [590, BY + BH / 2], [590, 292]], bad ? 'bad' : 'ok', { u, w: 2.6 });
    box(ctx, GX, 292, 104, GY - 292, 16, bad ? pal.badFill : pal.okFill, null);
    line(ctx, pal, [[GX, GY], [GX, 308], [GX + 16, 292], [GX + 88, 292], [GX + 104, 308], [GX + 104, GY]], bad ? 'bad' : 'ok', { u, w: 2.6 });

    // magnifier follows the line to the cause
    const seek = smooth(p, .42, .56), lens = smooth(p, .415, .44) * (1 - smooth(p, .7, .73));
    if (lens > 0) {
      const mx = mix(110, kx, seek), my = KY - 18 * knot;
      ctx.save(); ctx.globalAlpha = lens; ctx.strokeStyle = pal.ink; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(mx, my, 48, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(mx + 35, my + 35); ctx.lineTo(mx + 64, my + 64); ctx.stroke();
      ctx.restore();
    }

    // people on their way; they never have to stop
    for (let i = 0; i < 4; i++) {
      const x = 118 - i * 112 + p * 590;
      if (x < 18 || x > 590) continue;
      const a = Math.min(seg(x, 18, 60), 1 - seg(x, 548, 588));
      person(ctx, x, GY, 116, pal.ink, { walk: x, alpha: a, arms: x > 500 ? .8 : 0 });
    }

    bubble(ctx, v, 'Slowing down', 250, 158, 'bad', pal, smooth(p, .19, .215) * (1 - smooth(p, .4, .42)), 26);
    bubble(ctx, v, 'Fixed early', 250, 158, 'ok', pal, smooth(p, .7, .73), 26);
    ctx.strokeStyle = pal.faint; ctx.lineWidth = 2 * u;
    ctx.beginPath(); ctx.moveTo(10, GY + 4); ctx.lineTo(650, GY + 4); ctx.stroke();
    ctx.restore();
    return { in: v.P(636, KY), out: v.P(636, GY), tone: bad ? 'bad' : 'ok' };
  }
};

/* 6. tickets: the number is exactly the tickets ticked off on the wall */
SCENES.tickets = {
  residual: 1.2,
  repairedBy: p => smooth(p, .86, .9),
  left: p => 80 - Math.round(80 * seg(p, .07, .88)),
  art(c, p, area) {
    const { ctx, pal } = c;
    const left = this.left(p), solved = 80 - left;
    const cols = area.w / area.h > 1.02 ? 10 : 8, rows = 80 / cols;
    const pad = 16, aw = area.w - pad * 2, ah = area.h - pad * 2;
    const tw = Math.min(aw / cols * .87, ah / rows * .8 * 1.75), th = Math.min(tw / 1.5, ah / rows * .8);
    const cw = Math.min(aw / cols, tw / .84), ch = Math.min(ah / rows, th / .74);
    const x0 = area.x + (area.w - cw * cols) / 2, y0 = area.y + (area.h - ch * rows) / 2;
    const at = i => [x0 + (i % cols) * cw + (cw - tw) / 2, y0 + Math.floor(i / cols) * ch + (ch - th) / 2];
    const notch = th * .16;

    const open = new Path2D(), slot = new Path2D(), marks = new Path2D(), dots = new Path2D(), done = new Path2D();
    for (let i = 0; i < 80; i++) {
      const [x, y] = at(i);
      if (i >= solved) {
        // a ticket: stub with two notches, one person asking
        const r = Math.min(5, th * .18), m = y + th / 2;
        open.moveTo(x + r, y);
        open.arcTo(x + tw, y, x + tw, y + th, r);
        open.lineTo(x + tw, m - notch); open.arc(x + tw, m, notch, -Math.PI / 2, Math.PI / 2, true);
        open.arcTo(x + tw, y + th, x, y + th, r);
        open.arcTo(x, y + th, x, y, r);
        open.lineTo(x, m + notch); open.arc(x, m, notch, Math.PI / 2, -Math.PI / 2, true);
        open.arcTo(x, y, x + tw, y, r);
        const hx = x + tw * .3;
        dots.moveTo(hx + th * .12, y + th * .34); dots.arc(hx, y + th * .34, th * .12, 0, TAU);
        dots.moveTo(hx + th * .22, y + th * .78); dots.arc(hx, y + th * .78, th * .22, Math.PI, 0);
        marks.moveTo(x + tw * .52, y + th * .39); marks.lineTo(x + tw * .82, y + th * .39);
        marks.moveTo(x + tw * .52, y + th * .63); marks.lineTo(x + tw * .72, y + th * .63);
      } else {
        const cx = x + tw / 2, cy = y + th / 2, s = th * .22;
        done.moveTo(cx - s, cy); done.lineTo(cx - s * .25, cy + s * .7); done.lineTo(cx + s, cy - s * .65);
        slot.roundRect(x, y, tw, th, 5);
      }
    }
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.fillStyle = pal.card; ctx.fill(open);
    ctx.strokeStyle = pal.ink; ctx.lineWidth = 1.3; ctx.stroke(open);
    ctx.fillStyle = '#e88a00'; ctx.fill(dots);
    ctx.strokeStyle = pal.soft; ctx.lineWidth = Math.max(1, th * .07); ctx.stroke(marks);
    ctx.setLineDash([2, 4]); ctx.strokeStyle = pal.faint; ctx.lineWidth = 1; ctx.stroke(slot); ctx.setLineDash([]);
    ctx.restore();
    glow(ctx, done, pal, 'ok', { w: Math.max(1.6, th * .07) });

    // the line runs down the margin to the ticket being solved
    const lx = x0 - 7, top = y0 - 8, bottom = y0 + ch * rows + 8, right = x0 + cw * cols;
    const i = Math.min(79, solved), row = Math.floor(i / cols);
    const rowY = y0 + row * ch + (ch + th) / 2 + Math.min(5, (ch - th) / 2);
    const path = [[right, top], [lx + 10, top], [lx, top + 10]];
    if (left > 0) {
      path.push([lx, rowY - 8], [lx + 8, rowY], [at(i)[0] + (solved ? tw * .5 : 0), rowY]);
      line(ctx, pal, path, 'ok', { w: 2.2 });
    } else {
      path.push([lx, bottom - 8], [lx + 8, bottom], [right, bottom]);
      line(ctx, pal, path, 'ok', { w: 2.4 });
    }
    return { in: [right, top], out: [right, bottom], tone: left ? 'bad' : 'ok', outAmp: left / 80 * 5 };
  }
};

/* 7. one month: three tracks moving in parallel */
SCENES.month = {
  size: [660, 590], residual: 0.9, frames: null,
  repairedBy: () => 1,
  art(c, p, area) {
    const { ctx, pal } = c, v = view(area, 660, 590), u = v.u;
    const m = seg(p, .07, .8), x0 = 46, x1 = 588, at = mix(x0, x1, m), Y = [208, 360, 512];
    enter(ctx, v);
    text(ctx, v, 'One month', x0, 48, 34, pal.ink, { align: 'left', weight: 750 });
    // thirty days
    for (let d = 0; d <= 30; d++) {
      const x = mix(x0, x1, d / 30), week = d % 7 === 0;
      ctx.fillStyle = x <= at && m > 0 ? pal.ok : pal.faint;
      ctx.fillRect(x - 1.5, week ? 76 : 80, 3, week ? 22 : 14);
    }
    ['UAT', 'User manual', 'Helpdesk'].forEach((n, i) => {
      const y = Y[i];
      text(ctx, v, n, x0, y - 80, 28, pal.ink, { align: 'left', weight: 700 });
      ctx.strokeStyle = pal.faint; ctx.lineWidth = 2 * u;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
      bubble(ctx, v, 'Done', x1 - 24, y - 58, 'ok', pal, smooth(p, .8 + i * .025, .83 + i * .025), 24);
    });

    // UAT: check after check before people use the system
    for (let k = 0; k < 9; k++) {
      const x = 76 + k * 57, on = seg(at, x - 6, x + 30);
      box(ctx, x - 15, Y[0] - 48, 30, 30, 7, on >= 1 ? pal.okFill : null, on > 0 ? pal.ok : pal.soft, 2 * u);
      tick(ctx, x, Y[0] - 33, 9, pal.ok, 3.5, on);
    }
    // user manual: pages get written
    for (let k = 0; k < 7; k++) {
      const x = 64 + k * 73, w = seg(at, x, x + 62);
      box(ctx, x, Y[1] - 66, 46, 56, 5, pal.card, w > 0 ? pal.ink : pal.soft, 1.6 * u);
      ctx.strokeStyle = pal.ok; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
      for (let r = 0; r < 4; r++) {
        const rk = seg(w, r / 4, (r + 1) / 4);
        if (rk > 0) { ctx.beginPath(); ctx.moveTo(x + 9, Y[1] - 53 + r * 11); ctx.lineTo(x + 9 + (r === 3 ? 17 : 28) * rk, Y[1] - 53 + r * 11); ctx.stroke(); }
      }
    }

    // the single line splits into three tracks and joins again
    const lanes = Y.map(y => {
      const pts = [[x0, y], [x0 + 1, y]];
      for (let x = x0 + 4; x <= at; x += 4) {
        let dy = 0;
        if (y === Y[2]) {            // helpdesk: a steady pulse that never stops
          const k = (x - x0) % 68;
          dy = k > 22 && k < 46 ? -Math.sin((k - 22) / 24 * TAU) * 30 * Math.sin((k - 22) / 24 * Math.PI) : 0;
        }
        pts.push([x, y + dy]);
      }
      return pts;
    });
    line(ctx, pal, [[636, 12], [30, 12], [14, 28], [14, Y[2] - 14], [28, Y[2]], [x0, Y[2]]], 'ok', { u, w: 2.4 });
    for (const y of [Y[0], Y[1]]) line(ctx, pal, [[14, y - 14], [28, y], [x0, y]], 'ok', { u, w: 2.4 });
    lanes.forEach(pts => line(ctx, pal, pts, 'ok', { u, w: 3 }));
    if (m > 0 && m < 1) {
      ctx.setLineDash([5 * u, 7 * u]); ctx.strokeStyle = pal.soft; ctx.lineWidth = 1.5 * u;
      ctx.beginPath(); ctx.moveTo(at, 104); ctx.lineTo(at, Y[2] + 30); ctx.stroke(); ctx.setLineDash([]);
    }
    if (m > 0) for (const y of Y) { ctx.fillStyle = pal.ok; ctx.beginPath(); ctx.arc(at, y, 7, 0, TAU); ctx.fill(); }
    const join = smooth(p, .82, .9);
    if (join > 0) for (const y of Y) line(ctx, pal, [[x1, y], [618, y], [632, Math.min(y + 14, 556)], [636, 566]], 'ok', { u, w: 2.4, reveal: join });
    ctx.restore();
    return { in: v.P(636, 12), out: v.P(636, 566), tone: 'ok' };
  }
};

/* 8. SQL: approval, look, fix. v holds how far each of the three steps has happened */
SCENES.invoice = {
  size: [660, 620], residual: 0.6,
  repairedBy: () => 1,
  art(c, p, area) {
    const { ctx, pal } = c, v = view(area, 660, 620), u = v.u;
    const [t, a, b, f] = c.sql.v, q = c.sql.q, warn = c.sql.warn;
    const shake = warn > 0 && warn < .999 ? Math.sin(warn * 34) * 9 * warn : 0;   // .999 = refusal held still
    const fixed = f > .85, soft = '#53565e', open = a > .9, tiny = v.s < .42;   // short phones: fewer words, nothing collides
    enter(ctx, v);

    // who does what: the user asks, their manager approves, then I act
    const USER = 112, BOSS = 330, ME = 548, FEET = 200, HEAD = 82;
    const sent = smooth(t, .4, 1), handed = smooth(a, .5, 1);
    const turn = handed > .5 ? ME : sent > .5 ? BOSS : USER;
    ctx.strokeStyle = pal.faint; ctx.lineWidth = 2 * u;
    ctx.beginPath(); ctx.moveTo(USER, FEET + 6); ctx.lineTo(ME, FEET + 6); ctx.stroke();
    if (sent > 0) line(ctx, pal, [[USER, FEET + 6], [mix(mix(USER, BOSS, sent), ME, handed), FEET + 6]], 'ok', { u, w: 2.6 });
    const glad = smooth(f, .85, 1);
    [[USER, 'User', glad], [BOSS, tiny ? 'Manager' : 'User’s manager', 0], [ME, 'Me', 0]].forEach(([x, name, arms]) => {
      const on = x === turn || (x === USER && glad > 0);
      person(ctx, x, FEET, 108, on ? pal.ink : '#a9a9a4', { arms });
      text(ctx, v, name, x, FEET + 32, 21, on ? pal.ink : soft, { weight: on ? 750 : 550 });
    });

    // the ticket travels from hand to hand; the manager's tick goes with it
    const made = smooth(t, 0, .35);
    if (made > 0) {
      const tx = mix(mix(USER + 62, BOSS + 62, sent), ME - 66, handed), ty = 142 - Math.sin(sent * Math.PI) * 14 - Math.sin(handed * Math.PI) * 14;
      ctx.save(); ctx.translate(tx, ty); ctx.scale(made, made);
      box(ctx, -31, -23, 62, 46, 8, a > .3 ? '#e4ffa3' : pal.card, a > .3 ? pal.ok : pal.ink, 2.5);
      if (a > .3) tick(ctx, 0, 0, 13, pal.ok, 5, seg(a, .3, .5));
      else { ctx.strokeStyle = pal.ink; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-18, -7); ctx.lineTo(18, -7); ctx.moveTo(-18, 6); ctx.lineTo(7, 6); ctx.stroke(); }
      ctx.restore();
    }

    // one voice at a time, always above the person speaking
    const say = (str, x, tone, k) => bubble(ctx, v, str, x, HEAD, tone, pal, k, 22);
    if (warn > 0) say(q === 0 ? 'No ticket yet' : q === 1 ? 'Not approved yet' : 'Look first', ME, 'bad', clamp(warn * 4));
    else if (glad > 0) say('Thank you!', USER, 'ok', glad);
    else if (b > .5) say('One zero too many', ME, 'bad', smooth(b, .5, .9) * (1 - smooth(f, .1, .3)));
    else if (handed > .5) say('Now I can start', ME, 'ink', smooth(a, .75, 1) * (1 - smooth(b, .1, .4)));
    else if (a > .25) say('Approved', BOSS, 'ok', smooth(a, .25, .45));
    else if (sent > .5) say('Let me check this', BOSS, 'ink', smooth(t, .75, 1));
    else say(made > 0 ? 'Please fix this' : 'This bill is wrong!', USER, 'ink', 1 - smooth(t, .5, .7));

    // the records: only the middle one is ever touched
    [[262, 'Invoice 1023', 'Rp750.000'], [536, 'Invoice 1025', 'Rp2.400.000']].forEach(([y, id, sum]) => {
      box(ctx, 44, y, 562, 56, 16, pal.card, pal.faint, 2 * u);
      text(ctx, v, tiny ? id.slice(-4) : id, 74, y + 29, 20, soft, { align: 'left', weight: 550 });
      text(ctx, v, sum, 576, y + 29, 24, soft, { align: 'right', weight: 700 });
    });
    ctx.save();
    ctx.translate(shake, 0);
    box(ctx, 44, 332, 562, 190, 24, pal.card);
    line(ctx, pal, rounded(44, 332, 562, 190, 24), fixed ? 'ok' : 'bad', { u, w: 2.6 });
    text(ctx, v, 'Invoice 1024', 74, 372, 26, pal.ink, { align: 'left', weight: 750 });

    // the number, glyph by glyph, so the extra zero can leave
    ctx.font = `800 78px ${FONT}`;
    const str = 'Rp10.000.000', widths = [...str].map(ch => ctx.measureText(ch).width);
    const total = widths.reduce((s, w) => s + w, 0), k = Math.min(1, 500 / total), EXTRA = 4;
    const pull = smooth(f, 0, .3), fall = seg(f, .3, .7), close = smooth(f, .55, .85);
    let x = 74, x2 = 74, zero = 0;
    const NY = 456;
    ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    [...str].forEach((ch, i) => {
      const w = widths[i] * k;
      const isExtra = i === EXTRA - 1;
      ctx.save();
      if (isExtra) {
        zero = x + w / 2;
        ctx.translate(zero + fall * 80, NY - pull * 22 + fall * fall * 170);
        ctx.rotate(fall * 2.2);
        ctx.globalAlpha = 1 - seg(f, .5, .7);
        ctx.fillStyle = b > .4 ? '#c96f00' : pal.ink;
      } else {
        ctx.translate(mix(x + w / 2, x2 + w / 2, close), NY);
        ctx.fillStyle = fixed ? pal.ok : pal.ink;
      }
      ctx.scale(k, 1);
      ctx.font = `800 78px ${FONT}`;
      ctx.fillText(ch, 0, 0);
      ctx.restore();
      x += w; if (!isExtra) x2 += w;
    });

    // look before touching
    const look = smooth(b, 0, 1) * (1 - smooth(f, .05, .25));
    if (look > 0) {
      const r = mix(80, 32, look);
      ctx.save(); ctx.globalAlpha = look; ctx.strokeStyle = pal.ink; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.ellipse(zero, NY, r, r * 1.3, 0, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(zero + r * .68, NY + r * .96); ctx.lineTo(zero + r * 1.2, NY + r * 1.6); ctx.stroke();
      ctx.restore();
    }

    // the record stays locked until the approved ticket reaches me
    const lx = 560, ly = 372, rise = smooth(a, .85, 1) * 9;
    if (!tiny) text(ctx, v, open ? 'Approved' : 'Locked', lx - 30, ly, 20, open ? pal.ok : pal.badInk, { align: 'right', weight: 700 });
    ctx.strokeStyle = open ? pal.ok : '#c96f00'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(lx - 9, ly - 4 - rise); ctx.lineTo(lx - 9, ly - 9 - rise); ctx.arc(lx, ly - 9 - rise, 9, Math.PI, 0); ctx.lineTo(lx + 9, ly - 4); ctx.stroke();
    box(ctx, lx - 16, ly - 4, 32, 24, 6, open ? '#c8ff45' : '#ffc35c');
    if (open) tick(ctx, lx, ly + 8, 6, '#0e0f12', 3);
    ctx.restore();

    ctx.restore();
    return { in: v.P(606, 390), out: v.P(606, 470), tone: fixed ? 'ok' : 'bad' };
  }
};

/* 9. skills: the lights come on, one for each */
SCENES.lights = {
  residual: 0.4,
  repairedBy: () => 1,
  count: p => (p < .06 ? 0 : Math.min(7, Math.floor((p - .06) / .12) + 1)),
  art(c, p, area) {
    const { ctx, pal } = c;
    const tall = area.h > area.w;
    const pts = c.rows && tall
      ? c.rows.map(y => [area.x + area.w / 2, y])
      : Array.from({ length: 7 }, (_, i) => [area.x + area.w * (i + .5) / 7, area.y + area.h / 2]);
    const R = tall ? 17 : Math.min(17, area.w / 17);
    const lit = i => smooth(p, .06 + i * .12, .1 + i * .12);
    for (let i = 0; i < 6; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = Math.sign(bx - ax) * R, dy = Math.sign(by - ay) * R;
      const seg2 = [[ax + dx, ay + dy], [bx - dx, by - dy]];
      ctx.strokeStyle = pal.faint; ctx.lineWidth = 2; ctx.stroke(trace(seg2, {}));
      line(ctx, pal, seg2, 'ok', { reveal: lit(i + 1) });
    }
    pts.forEach(([x, y], i) => {
      const k = lit(i);
      if (k > 0) {
        ctx.save(); ctx.fillStyle = pal.ok;
        for (const [r, al] of [[2.7, .07], [1.85, .13], [1, 1]]) { ctx.globalAlpha = al * k; ctx.beginPath(); ctx.arc(x, y, R * r, 0, TAU); ctx.fill(); }
        ctx.restore();
      }
      ctx.strokeStyle = k > .5 ? pal.ok : pal.soft; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.stroke();
      // filament
      ctx.strokeStyle = k > .5 ? '#0a0b0d' : pal.soft; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(x - R * .45, y + R * .2); ctx.lineTo(x - R * .2, y - R * .3); ctx.lineTo(x, y + R * .15); ctx.lineTo(x + R * .2, y - R * .3); ctx.lineTo(x + R * .45, y + R * .2); ctx.stroke();
    });
    const first = pts[0], last = pts[6];
    return tall
      ? { in: [first[0], first[1] - R], out: [last[0], last[1] + R], tone: 'ok', above: true }
      : { in: [last[0] + R, last[1]], out: [last[0] + R, last[1]], tone: 'ok' };
  }
};

/* QA sample: a page to read, so the line only passes by */
SCENES.qa = {
  residual: 0,
  repairedBy: () => 1,
  custom({ ctx, pal, gx, H }) { line(ctx, pal, [[gx, 0], [gx, H]], 'ok', { amp: 0 }); }
};

/* 10. contact: the signal, perfectly steady */
SCENES.contact = {
  residual: 0,
  repairedBy: () => 1,
  custom(c) {
    const { ctx, pal, H, gx, rect, p, W } = c;
    const y = rect.y + rect.h / 2, R = 22;
    const end = Math.max(20, W * .5 - Math.min(W * .4, 420));
    const pts = [[gx, 0], [gx, y - R], [gx - R / 3, y - R / 4], [gx - R, y]];
    for (let x = gx - R - 4; x >= end; x -= 4) {
      const k = (((gx - x) % 190) + 190) % 190;
      const beat = k < 18 ? -Math.sin(k / 18 * Math.PI) * 12 : k < 32 ? Math.sin((k - 18) / 14 * Math.PI) * 6 : 0;
      pts.push([x, y + beat * clamp((gx - R - x) / 40) * clamp((x - end) / 60)]);
    }
    const above = y / lengthOf(pts);
    const reveal = clamp(above + (1 - above) * smooth(p, .25, .85));
    line(ctx, pal, pts, 'ok', { w: 2.6, reveal });
    if (reveal >= 1) {
      ctx.fillStyle = '#c8ff45'; ctx.globalAlpha = .6; ctx.beginPath(); ctx.arc(end, y, 13, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = pal.ok; ctx.beginPath(); ctx.arc(end, y, 6, 0, TAU); ctx.fill();
    }
    return H;
  }
};

window.SIGNAL = { SCENES, PAL, line, clamp, seg, smooth, mix };
})();
