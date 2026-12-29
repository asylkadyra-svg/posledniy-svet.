import { createGame, WORLD, PYLONS, COLORS, WEAPONS } from './sim.js';
import { initAudio, sfx, toggleMute } from './audio.js';

const $ = id => document.getElementById(id);
const canvas = $('game'), g = canvas.getContext('2d');
let W = 0, H = 0, zoom = 1, dpr = 1;
function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  zoom = Math.max(W / 1500, H / 950);
}
addEventListener('resize', resize); resize();

// ---------- Меню ----------
let color = COLORS[0];
for (const c of COLORS) {
  const b = document.createElement('button');
  b.type = 'button'; b.style.setProperty('--c', c); b.setAttribute('aria-label', 'Цвет ' + c);
  if (c === color) b.className = 'on';
  b.onclick = () => { color = c; [...$('colors').children].forEach(x => x.className = x === b ? 'on' : ''); };
  $('colors').appendChild(b);
}
try { $('name').value = localStorage.getItem('nd-name') || ''; } catch {}

// ---------- Ввод ----------
const keys = {}, mouse = { x: 0, y: 0, down: false };
let weapon = 0;
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  keys[e.code] = true;
  if (['Digit1','Digit2','Digit3'].includes(e.code)) weapon = +e.code.slice(-1) - 1;
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', e => keys[e.code] = false);
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; });
addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
addEventListener('mousedown', e => { if (e.button === 0) mouse.down = true; });
addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; });
addEventListener('contextmenu', e => e.preventDefault());

// ---------- Сеть или демо ----------
let socket = null, local = null, myId = null, buffer = [], latest = null;
function loadScript(src) {
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = fail; document.head.appendChild(s);
    setTimeout(fail, 60000);
  });
}
async function connect(name) {
  // config.js или ?server=https://... задают адрес сервера; иначе пробуем тот же сайт.
  const server = new URLSearchParams(location.search).get('server') || window.NEON_SERVER || '';
  try {
    await loadScript(server.replace(/\/$/, '') + '/socket.io/socket.io.js');
    await new Promise((ok, fail) => {
      socket = window.io(server || undefined, { reconnection: false, timeout: 60000 });
      socket.on('connect', () => socket.emit('join', { name, color }));
      socket.on('joined', d => { myId = d.id; ok(); });
      socket.on('full', () => fail(new Error('full')));
      socket.on('connect_error', fail);
    });
    socket.on('state', s => { s.at = performance.now(); buffer.push(s); if (buffer.length > 30) buffer.shift(); handle(s.events); });
    socket.on('disconnect', () => { $('mode').textContent = 'Связь потеряна. Обновите страницу.'; });
    $('mode').textContent = 'ОНЛАЙН';
  } catch (err) {
    socket?.close(); socket = null;
    local = createGame();
    myId = local.addPlayer(name, color);
    for (let i = 0; i < 5; i++) local.addBot();
    $('mode').textContent = err && err.message === 'full' ? 'Сервер полон — демо с ботами' : 'ДЕМО с ботами';
  }
}

$('menu').onsubmit = async e => {
  e.preventDefault(); initAudio();
  const name = $('name').value.trim().slice(0, 14) || 'PILOT';
  try { localStorage.setItem('nd-name', name); } catch {}
  $('play').disabled = true; $('play').textContent = 'ПОДКЛЮЧЕНИЕ…';
  document.activeElement.blur();
  await connect(name);
  $('menu').hidden = true; $('hud').hidden = false;
};

// ---------- Эффекты ----------
let particles = [], rings = [], shake = 0, flash = 0, feed = [];
const trails = new Map(), cam = { x: WORLD.w / 2, y: WORLD.h / 2 };
function burst(x, y, c, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random());
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.3 + Math.random() * 0.4, c });
  }
}
function handle(events) {
  for (const e of events) {
    const near = e.x === undefined ? 1 : Math.max(0, 1 - Math.hypot(e.x - cam.x, e.y - cam.y) / 1100);
    const mine = e.id === myId;
    if (e.t === 'shot') { sfx('shot' + e.w, mine ? 1 : near * 0.5); if (mine) shake = Math.max(shake, [2, 6, 11][e.w]); }
    if (e.t === 'spark') burst(e.x, e.y, e.c, 6, 220);
    if (e.t === 'hit') { burst(e.x, e.y, e.c, 8, 260); sfx('hit', mine || e.by === myId ? 1 : near * 0.4);
      if (mine) { flash = 0.35; shake = 9; } else if (e.by === myId) shake = Math.max(shake, 4); }
    if (e.t === 'dash') { rings.push({ x: e.x, y: e.y, r: 10, max: 70, c: e.c }); sfx('dash', mine ? 1 : near * 0.5); }
    if (e.t === 'pick') { burst(e.x, e.y, '#ffffff', 18, 240); sfx('pick', mine ? 1 : near * 0.4); }
    if (e.t === 'kill') {
      burst(e.x, e.y, e.c, 60, 420); rings.push({ x: e.x, y: e.y, r: 20, max: 220, c: e.c });
      sfx('boom', mine || e.by === myId ? 1 : near); shake = Math.max(shake, mine || e.by === myId ? 16 : near * 10);
      feed.push({ text: `${e.a}  ▸  ${e.b}`, until: performance.now() + 4000 });
      feed = feed.slice(-5);
    }
  }
}

// Интерполяция других игроков: рисуем мир с задержкой 100 мс.
function viewState(now) {
  if (local) return latest;
  if (!buffer.length) return null;
  const t = now - 100;
  let i = buffer.length - 1;
  while (i > 0 && buffer[i].at > t) i--;
  const a = buffer[i], b = buffer[i + 1] || a;
  const k = b === a ? 0 : Math.max(0, Math.min(1, (t - a.at) / (b.at - a.at)));
  const prev = new Map(a.players.map(p => [p.id, p]));
  return { ...b, players: b.players.map(p => {
      const q = prev.get(p.id);
      if (!q || !q.alive || !p.alive) return p;
      return { ...p, x: q.x + (p.x - q.x) * k, y: q.y + (p.y - q.y) * k };
    }),
    bullets: a.bullets.map(x => ({ ...x, x: x.x + x.vx * k * (b.at - a.at) / 1000, y: x.y + x.vy * k * (b.at - a.at) / 1000 })) };
}

// ---------- Рисование ----------
const sprites = new Map();
function glow(x, y, r, c, alpha = 1) {
  let s = sprites.get(c);
  if (!s) {
    s = document.createElement('canvas'); s.width = s.height = 128;
    const q = s.getContext('2d'), grad = q.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, c + 'cc'); grad.addColorStop(0.35, c + '44'); grad.addColorStop(1, c + '00');
    q.fillStyle = grad; q.fillRect(0, 0, 128, 128); sprites.set(c, s);
  }
  g.globalAlpha = alpha; g.drawImage(s, x - r, y - r, r * 2, r * 2); g.globalAlpha = 1;
}
function ring(x, y, r, c, width) { g.strokeStyle = c; g.lineWidth = width; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); }
function grid(step, parallax, c, ox, oy) {
  g.strokeStyle = c; g.lineWidth = 1; g.beginPath();
  const sx = ((W / 2 - cam.x * zoom * parallax + ox) % (step * zoom) + step * zoom) % (step * zoom);
  const sy = ((H / 2 - cam.y * zoom * parallax + oy) % (step * zoom) + step * zoom) % (step * zoom);
  for (let x = sx; x < W; x += step * zoom) { g.moveTo(x, 0); g.lineTo(x, H); }
  for (let y = sy; y < H; y += step * zoom) { g.moveTo(0, y); g.lineTo(W, y); }
  g.stroke();
}

function draw(s, dt, now) {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#070a1c'; g.fillRect(0, 0, W, H);
  const me = s?.players.find(p => p.id === myId);
  if (me) { const k = 1 - Math.exp(-8 * dt); cam.x += (me.x - cam.x) * k; cam.y += (me.y - cam.y) * k; }
  const ox = (Math.random() - 0.5) * shake, oy = (Math.random() - 0.5) * shake;
  shake *= Math.exp(-9 * dt);
  grid(160, 0.5, '#1a1f4a', ox, oy); grid(80, 1, '#232b66', ox, oy);
  g.translate(W / 2 + ox, H / 2 + oy); g.scale(zoom, zoom); g.translate(-cam.x, -cam.y);
  g.strokeStyle = '#ff2bd6'; g.lineWidth = 5; g.strokeRect(0, 0, WORLD.w, WORLD.h);
  g.globalCompositeOperation = 'lighter';
  for (const o of PYLONS) {
    glow(o.x, o.y, o.r * 2, '#9d4dff', 0.7);
    ring(o.x, o.y, o.r, '#b77bff', 4); ring(o.x, o.y, o.r * 0.6 + Math.sin(now / 400 + o.x) * 4, '#4d7cff', 2);
  }
  if (!s) return;
  for (const o of s.orbs) {
    const c = { shield: '#00f0ff', over: '#f6ff00', speed: '#9d4dff' }[o.type], pulse = 1 + Math.sin(now / 200) * 0.12;
    glow(o.x, o.y, 48 * pulse, c); ring(o.x, o.y, 13 * pulse, c, 3);
  }
  for (const b of s.bullets) {
    const k = b.rail ? 0.07 : 0.025;
    g.strokeStyle = b.c; g.lineWidth = b.rail ? 7 : 4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - b.vx * k, b.y - b.vy * k); g.stroke();
    glow(b.x, b.y, 22, b.c);
  }
  const top = [...s.players].sort((a, b) => b.score - a.score)[0];
  for (const p of s.players) {
    let t = trails.get(p.id) || [];
    if (p.alive) t.push({ x: p.x, y: p.y }); else t = [];
    if (t.length > 18) t.shift();
    trails.set(p.id, t);
    for (let i = 1; i < t.length; i++) {
      if (Math.hypot(t[i].x - t[i-1].x, t[i].y - t[i-1].y) > 120) continue;
      g.globalAlpha = i / t.length * 0.6; g.strokeStyle = p.color; g.lineWidth = i / t.length * 14;
      g.beginPath(); g.moveTo(t[i-1].x, t[i-1].y); g.lineTo(t[i].x, t[i].y); g.stroke();
    }
    g.globalAlpha = 1;
    if (!p.alive) continue;
    const blink = p.inv && Math.floor(now / 80) % 2 ? 0.4 : 1;
    glow(p.x, p.y, p.charge ? 85 : 55, p.color, blink);
    g.save(); g.translate(p.x, p.y); g.rotate(p.angle); g.globalAlpha = blink;
    g.strokeStyle = p.color; g.lineWidth = 4; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(24, 0); g.lineTo(-16, 16); g.lineTo(-8, 0); g.lineTo(-16, -16); g.closePath(); g.stroke();
    g.restore();
    if (p.shield > 0) ring(p.x, p.y, 29, '#00f0ff', 1 + p.shield / 30);
    g.textAlign = 'center'; g.font = 'bold 15px system-ui'; g.fillStyle = '#fff';
    g.fillText((top && top.id === p.id && top.score > 0 ? '👑 ' : '') + p.name, p.x, p.y - 42);
    g.fillStyle = '#ffffff33'; g.fillRect(p.x - 25, p.y - 36, 50, 5);
    g.fillStyle = p.color; g.fillRect(p.x - 25, p.y - 36, p.hp / 2, 5);
  }
  particles = particles.filter(p => (p.life -= dt) > 0);
  for (const p of particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94;
    g.globalAlpha = Math.min(1, p.life * 2.5); g.fillStyle = p.c; g.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
  }
  rings = rings.filter(r => (r.r += (r.max - r.r) * Math.min(1, dt * 7)) < r.max - 4);
  for (const r of rings) { g.globalAlpha = 1 - r.r / r.max; ring(r.x, r.y, r.r, r.c, 6); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (flash > 0) { g.fillStyle = `rgba(255,255,255,${flash})`; g.fillRect(0, 0, W, H); flash -= dt * 1.8; }
}

function rows(el, list) {
  el.replaceChildren(...list.map(([text, c]) => { const d = document.createElement('div'); d.textContent = text; if (c) d.style.color = c; return d; }));
}
let hudAt = 0;
function hud(s, now) {
  if (!s || now - hudAt < 120) return;
  hudAt = now;
  const me = s.players.find(p => p.id === myId), sorted = [...s.players].sort((a, b) => b.score - a.score);
  const sec = Math.ceil(s.timeLeft);
  $('timer').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  rows($('board'), sorted.map((p, i) => [`${i + 1}. ${p.name}  ${p.score}${p.id === myId ? ' ◂' : ''}`, p.color]));
  rows($('feed'), feed.filter(f => f.until > now).map(f => [f.text]));
  if (me) $('status').textContent = `HP ${Math.ceil(me.hp)} · Щит ${Math.ceil(me.shield)} · ${WEAPONS[me.weapon].name} · Рывок ${me.dashCd > 0 ? me.dashCd.toFixed(1) + 'с' : 'готов'}`
    + (me.over > 0 ? ' · OVERCHARGE' : '') + (me.speed > 0 ? ' · SPEED' : '');
  $('banner').textContent = s.breakLeft > 0 ? `МАТЧ ОКОНЧЕН — победил ${sorted[0]?.name}. Новый через ${Math.ceil(s.breakLeft)}`
    : me && !me.alive ? 'УНИЧТОЖЕН — возрождение…' : '';
}

// ---------- Главный цикл ----------
let last = performance.now(), acc = 0, sent = 0;
function input() {
  return { up: keys.KeyW || keys.ArrowUp, down: keys.KeyS || keys.ArrowDown, left: keys.KeyA || keys.ArrowLeft,
    right: keys.KeyD || keys.ArrowRight, fire: mouse.down, dash: keys.Space || keys.ShiftLeft || keys.ShiftRight, weapon,
    angle: Math.atan2(mouse.y - H / 2, mouse.x - W / 2) };
}
function aimed() {
  const i = input(), me = latest?.players.find(p => p.id === myId) || buffer.at(-1)?.players.find(p => p.id === myId);
  if (me) i.angle = Math.atan2((mouse.y - H / 2) / zoom + cam.y - me.y, (mouse.x - W / 2) / zoom + cam.x - me.x);
  return i;
}
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (local) {
    local.setInput(myId, aimed());
    acc += dt;
    while (acc >= 1 / 60) { local.step(1 / 60); acc -= 1 / 60; }
    latest = local.snapshot(); handle(latest.events);
  } else if (socket && myId && now - sent > 33) { socket.emit('input', aimed()); sent = now; }
  const s = viewState(now);
  draw(s, dt, now); hud(s, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
