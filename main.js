/* Scroll, layout and the few things you can press. */
(() => {
'use strict';
const { SCENES, PAL, line, clamp, seg, smooth, mix } = window.SIGNAL;
const $ = id => document.getElementById(id);
const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let motion = !reduced.matches, pinned = false;

const chapters = [...document.querySelectorAll('.ch')].map(el => ({
  el,
  name: el.dataset.scene,
  scene: SCENES[el.dataset.scene],
  pal: el.classList.contains('dark') ? PAL.dark : PAL.light,
  frame: el.querySelector('.frame'),
  cv: el.querySelector('.stage'),
  art: el.querySelector('.art'),
  steps: [...el.querySelectorAll('.steps li')],
  lits: [...el.querySelectorAll('[data-lit]')],
  p: null, target: 0, near: false, seen: false, dirty: true, size: null
}));
const byName = name => chapters.find(c => c.name === name);

/* ---------- hero name, split into letters so the repair can light them ---------- */
const h1 = $('name');
h1.setAttribute('aria-label', h1.textContent);
h1.innerHTML = h1.textContent.split(' ').map(word =>
  `<span class="w" aria-hidden="true">${[...word].map(c => `<span class="l">${c}</span>`).join('')}</span>`).join(' ');
const letters = [...h1.querySelectorAll('.l')];

/* ---------- SQL demo: ticket, approval by the user's manager, look, fix ---------- */
const MSG = [
  'A user finds a wrong bill. What comes first?',
  'The ticket is in. The approval request goes to the user’s own manager.',
  'Approved by the user’s manager. Now I can open the record.',
  'Found it: Rp10.000.000 should be Rp1.000.000. One zero too many.',
  'Fixed. The bill is right and no other bill changed. Press 1 to try it again.'
];
const sql = { q: 0, v: [0, 0, 0, 0], hand: false, warn: 0 };
const out = $('out'), steps = [...document.querySelectorAll('#do button')];
function tell(message, stop) {
  if (out.textContent !== message) out.textContent = message;
  out.classList.toggle('stop', !!stop);
}
function markSteps() {
  steps.forEach((b, i) => {
    const ok = i < sql.q;
    b.classList.toggle('ok', ok);
    b.setAttribute('aria-pressed', ok);
  });
}
$('do').addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const n = +button.dataset.step;
  sql.hand = true;
  if (n === 0 && sql.q === 4) { sql.q = 0; sql.warn = 0; tell(MSG[0]); }
  else if (n < sql.q) tell('Already done.');
  else if (n > sql.q) {
    sql.warn = motion ? 1 : .999;
    tell(['Stopped. There is no ticket yet.', 'Stopped. The user’s manager has not approved this yet.', 'Stopped. Look at the record first, so you change the right one.'][sql.q], true);
    if (motion) { button.classList.remove('shake'); void button.offsetWidth; button.classList.add('shake'); }
  } else { sql.q++; sql.warn = 0; tell(MSG[sql.q]); }
  markSteps();
  byName('invoice').dirty = true;
  kick();
});

/* Scroll plays the four steps until the visitor takes over. Returns true while still moving. */
function stepSql(ch, dt) {
  let moving = false;
  if (!sql.hand && motion) {
    const v = [seg(ch.p, .08, .26), seg(ch.p, .32, .5), smooth(ch.p, .56, .66), smooth(ch.p, .74, .9)];
    const q = v[3] > .5 ? 4 : v[2] > .5 ? 3 : v[1] > .5 ? 2 : v[0] > .5 ? 1 : 0;
    sql.v = v;
    if (q !== sql.q) { sql.q = q; tell(MSG[q]); markSteps(); }
  } else {
    sql.v = sql.v.map((value, i) => {
      const to = sql.q > i ? 1 : 0;
      if (!motion) return to;
      const rate = [1.3, 1.5, .55, 1.8][i];
      const next = value + clamp(to - value, -dt * 3, dt / rate);
      if (next !== to) moving = true;
      return next;
    });
  }
  if (sql.warn > 0 && motion) {
    sql.warn = Math.max(0, sql.warn - dt / 1.8);
    moving = true;
  }
  return moving;
}

/* ---------- copy email ---------- */
const copy = $('copy');
let copyTimer;
copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText('idzharism@gmail.com');
    copy.textContent = 'Copied';
  } catch {
    copy.textContent = 'Select the address above';
  }
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { copy.textContent = 'Copy email'; }, 2000);
});

/* ---------- layout ---------- */
function setMode() {
  motion = !reduced.matches;
  // low enough that a phone's toolbar sliding in and out never flips the layout mid-scroll
  pinned = motion && innerHeight >= 500;
  root.classList.toggle('motion', motion);
  root.classList.toggle('pinned', pinned);
}

function measure(ch) {
  // with motion reduced, a story is shown as its key moments side by side
  const frames = ch.scene.frames;
  if (frames && ch.art) {
    if (!motion) {
      const w = ch.art.clientWidth, cols = w > 560 ? 2 : 1, [dw, dh] = ch.scene.size;
      ch.art.style.height = `${Math.ceil(frames.length / cols) * (w / cols) * dh / dw}px`;
      ch.art.style.flex = 'none';
      ch.cols = cols;
    } else { ch.art.style.height = ''; ch.art.style.flex = ''; }
  }
  const f = ch.frame.getBoundingClientRect();
  const a = ch.art.getBoundingClientRect();
  ch.size = { W: f.width, H: f.height };
  ch.box = { x: a.left - f.left, y: a.top - f.top, w: a.width, h: a.height };
  if (ch.name === 'hero') {
    ch.letters = letters.map(l => { const r = l.getBoundingClientRect(); return r.left - f.left + r.width / 2; });
  }
  if (ch.name === 'lights') {
    ch.rows = [...ch.el.querySelectorAll('dl > div')].map(d => { const r = d.getBoundingClientRect(); return r.top - f.top + r.height / 2; });
  }
  ch.dirty = true;
}

function sizeCanvas(ch) {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = Math.round(ch.size.W * dpr), h = Math.round(ch.size.H * dpr);
  if (ch.cv.width !== w || ch.cv.height !== h) { ch.cv.width = w; ch.cv.height = h; }
  return dpr;
}

/* ---------- progress ---------- */
function progress(ch) {
  if (!motion || ch.name === 'qa') return 1;
  const r = ch.el.getBoundingClientRect(), vh = innerHeight;
  if (ch.name === 'contact') return clamp((vh - r.top) / Math.min(r.height, vh));
  if (pinned) return clamp(-r.top / Math.max(1, r.height - ch.frame.offsetHeight));
  if (ch.name === 'hero') return clamp(scrollY / (vh * .5));
  const target = ch.name === 'lights' ? ch.el.querySelector('dl') : ch.art;
  const a = target.getBoundingClientRect();
  return clamp((vh * .82 - a.top) / (vh * .66));
}

/* ---------- drawing ---------- */
function spine(ctx, ch, ports, fixed, gx, H) {
  const pal = ch.pal, R = 18;
  const before = ch.index > 1 ? chapters[ch.index - 1].scene.residual : 2.2;
  const [ix, iy] = ports.in, [ox, oy] = ports.out;
  const into = ports.above
    ? [[gx, 0], [gx, 64], [gx - R, 82], [ix + R, 82], [ix, 82 + R], [ix, iy]]
    : [[gx, 0], [gx, iy - R], [gx - R / 3, iy - R / 4], [gx - R, iy], [ix, iy]];
  const outof = ports.above
    ? [[ox, oy], [ox, H - 58], [ox + R, H - 40], [gx - R, H - 40], [gx, H - 22], [gx, H]]
    : [[ox, oy], [gx - R, oy], [gx - R / 3, oy + R / 4], [gx, oy + R], [gx, H]];
  line(ctx, pal, into, 'ok', { amp: before, seed: 2 });
  const amp = ports.outAmp ?? mix(5, ch.scene.residual, fixed);
  line(ctx, pal, outof, fixed > .5 ? 'ok' : 'bad', { amp: fixed > .5 ? ch.scene.residual : amp, seed: 6 });
}

function draw(ch, t) {
  const dpr = sizeCanvas(ch);
  const ctx = ch.cv.getContext('2d');
  const { W, H } = ch.size;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const gx = W - (W <= 900 ? 8 : 28);
  const p = ch.p, pal = ch.pal, scene = ch.scene;
  const c = { ctx, pal, W, H, gx, rect: ch.box, p, rows: ch.rows, sql };

  if (ch.name === 'hero') {
    const repair = motion ? seg(p, .02, .74) : 1;
    const head = scene.custom({ ...c, t: motion ? t : 0, repair });
    letters.forEach((l, i) => l.classList.toggle('on', repair >= .999 || (repair > 0 && ch.letters[i] <= head)));
    return;
  }
  if (ch.name === 'contact' || ch.name === 'qa') { scene.custom(c); return; }

  if (!motion && scene.frames) {
    const cols = ch.cols || 1, rows = Math.ceil(scene.frames.length / cols);
    const w = ch.box.w / cols, h = ch.box.h / rows;
    let first, last;
    scene.frames.forEach((at, i) => {
      const area = { x: ch.box.x + (i % cols) * w, y: ch.box.y + Math.floor(i / cols) * h, w: w - 10, h: h - 10 };
      const ports = scene.art(c, at, area);
      if (!i) first = ports;
      last = ports;
      ctx.fillStyle = pal.ink;
      ctx.font = '700 15px "Schibsted", system-ui, sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillText(`${i + 1}.`, area.x, area.y + 2);
    });
    line(ctx, pal, [[gx, 0], [gx, H]], 'ok', { amp: scene.residual });
    return first && last;
  }

  const ports = scene.art(c, p, ch.box);
  spine(ctx, ch, ports, ch.name === 'tickets' ? (ports.tone === 'ok' ? 1 : 0) : scene.repairedBy(p), gx, H);
}

/* words that change at the same moment as the picture */
const count = $('count');
const skillRows = [...document.querySelectorAll('#skills dl > div')];
function words(ch) {
  if (ch.steps.length) {
    let now = 0;
    ch.steps.forEach((li, i) => { if (ch.p >= +li.dataset.at) now = i; });
    ch.steps.forEach((li, i) => li.classList.toggle('on', i === now));
  }
  ch.lits.forEach(li => {
    const [a, b] = li.dataset.lit.split(',').map(Number);
    li.classList.toggle('lit', motion && ch.p >= a && ch.p < b);
  });
  if (ch.name === 'tickets') {
    const solved = String(80 - ch.scene.left(ch.p));
    if (count.textContent !== solved) count.textContent = solved;
  }
  if (ch.name === 'lights') {
    const n = ch.scene.count(ch.p);
    skillRows.forEach((row, i) => row.classList.toggle('on', i < n));
  }
}

/* ---------- the loop only runs while something is changing ---------- */
let raf = 0, last = 0, idle = 0;
function kick() { if (!raf) raf = requestAnimationFrame(frame); }
function frame(now) {
  raf = 0;
  const dt = Math.min(.05, (now - last) / 1000 || .016);
  last = now;
  let more = false;
  for (const ch of chapters) {
    if (!ch.near || !ch.size) continue;
    ch.target = progress(ch);
    const before = ch.p;
    if (ch.p === null || !motion) ch.p = ch.target;
    else {
      ch.p += (ch.target - ch.p) * (1 - Math.exp(-dt * 13));
      if (Math.abs(ch.target - ch.p) < .0006) ch.p = ch.target; else more = true;
    }
    let redraw = ch.dirty || before !== ch.p;
    if (ch.name === 'invoice') {
      if (stepSql(ch, dt)) { more = true; redraw = true; }
      else if (sql.warn === 0 && ch.warned) redraw = true;
      ch.warned = sql.warn > 0;
    }
    // the broken signal keeps flickering while you look at it
    if (ch.name === 'hero' && motion && ch.seen && ch.p < .74) {
      more = true;
      if (now - idle > 130) { idle = now; redraw = true; }
    }
    if (redraw) { words(ch); draw(ch, now / 1000); ch.dirty = false; }
  }
  if (more) kick();
}

/* ---------- navigation ---------- */
const nav = $('nav'), meter = $('meter'), rail = $('rail');
const links = new Map([...rail.querySelectorAll('a')].map(a => [a.getAttribute('href').slice(1), a]));
let current = null;
function navigation() {
  const max = root.scrollHeight - innerHeight;
  meter.style.transform = `scaleX(${max > 0 ? clamp(scrollY / max) : 0})`;
  let under = chapters[0], middle = chapters[0];
  for (const ch of chapters) {
    const r = ch.el.getBoundingClientRect();
    if (r.top <= 30) under = ch;
    if (r.top <= innerHeight * .5) middle = ch;
  }
  nav.classList.toggle('dark', under.pal.dark);
  nav.classList.toggle('light', !under.pal.dark);
  if (middle !== current) {
    current = middle;
    const active = middle.el.dataset.nav || middle.el.id;
    links.forEach((a, id) => {
      if (id === active) {
        a.setAttribute('aria-current', 'true');
        rail.scrollTo({ left: a.offsetLeft - rail.offsetLeft - rail.clientWidth / 2 + a.offsetWidth / 2, behavior: motion ? 'smooth' : 'auto' });
      } else a.removeAttribute('aria-current');
    });
  }
}

/* ---------- start ---------- */
chapters.forEach((ch, i) => { ch.index = i; });
setMode();

const near = new IntersectionObserver(entries => {
  for (const entry of entries) {
    const ch = chapters.find(c => c.el === entry.target);
    ch.near = entry.isIntersecting;
    if (ch.near) { if (!ch.size) measure(ch); ch.p = null; ch.dirty = true; }
    else { ch.cv.width = ch.cv.height = 0; }     // free memory off screen
  }
  kick();
}, { rootMargin: '40% 0px' });
const seen = new IntersectionObserver(entries => {
  for (const entry of entries) chapters.find(c => c.el === entry.target).seen = entry.isIntersecting;
  kick();
});

let relayout = 0;
function layout() {
  cancelAnimationFrame(relayout);
  relayout = requestAnimationFrame(() => {
    chapters.forEach(ch => { if (ch.size || ch.near) measure(ch); });
    navigation();
    kick();
  });
}
const resize = new ResizeObserver(layout);
chapters.forEach(ch => {
  near.observe(ch.el);
  seen.observe(ch.el);
  resize.observe(ch.frame);
  if (ch.art) resize.observe(ch.art);
});
addEventListener('resize', () => { setMode(); layout(); });
reduced.addEventListener('change', () => { setMode(); layout(); });
addEventListener('scroll', () => {
  navigation();
  kick();
}, { passive: true });
document.querySelectorAll('details').forEach(d => d.addEventListener('toggle', layout));
if (document.fonts) document.fonts.ready.then(layout);
// make the text in the drawings use our font as soon as it arrives
if (document.fonts) document.fonts.load('700 20px Schibsted').then(layout, () => {});
navigation();
})();
