// Общая симуляция: работает на сервере (авторитетно) и в браузере (демо с ботами).
export const WORLD = { w: 2400, h: 1600 };
export const PYLONS = [
  [600,400,70],[1800,400,70],[600,1200,70],[1800,1200,70],
  [1200,800,120],[1200,250,45],[1200,1350,45],[280,800,55],[2120,800,55]
].map(([x,y,r]) => ({ x, y, r }));
export const COLORS = ['#00f0ff','#ff2bd6','#9d4dff','#f6ff00','#39ff88','#ff8a00','#4d7cff','#ff4d6d'];
export const WEAPONS = [
  { name: 'Pulse Blaster', cd: 0.16, dmg: 14, speed: 1100, life: 0.9,  n: 1, spread: 0.04, recoil: 14 },
  { name: 'Scatter Shot',  cd: 0.70, dmg: 11, speed: 900,  life: 0.35, n: 7, spread: 0.50, recoil: 120 },
  { name: 'Railgun',       cd: 1.30, dmg: 70, speed: 2600, life: 0.7,  n: 1, spread: 0,    recoil: 200, pierce: true, charge: 0.45 }
];
export const MATCH_TIME = 240, BREAK_TIME = 8, MAX_PLAYERS = 8;
const R = 18;
const BOT_NAMES = ['VEGA','NOVA','BLITZ','ECHO','RAZOR','PIXEL','ONYX','FLUX'];
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function freeSpot(avoid = []) {
  let best, bestScore = -1;
  for (let i = 0; i < 40; i++) {
    const p = { x: rand(80, WORLD.w - 80), y: rand(80, WORLD.h - 80) };
    if (PYLONS.some(o => Math.hypot(p.x - o.x, p.y - o.y) < o.r + 50)) continue;
    const score = Math.min(9999, ...avoid.map(o => Math.hypot(p.x - o.x, p.y - o.y)));
    if (score > bestScore) { best = p; bestScore = score; }
  }
  return best || { x: 120, y: 120 };
}

export function createGame() {
  const players = new Map();
  let bullets = [], events = [], nextId = 1, timeLeft = MATCH_TIME, breakLeft = 0;
  const orbs = ['shield','over','speed','shield','over','speed']
    .map((type, i) => ({ id: i, type, wait: 0, ...freeSpot() }));
  const emit = e => events.push(e);
  const living = () => [...players.values()].filter(p => p.alive);

  function spawn(p) {
    Object.assign(p, freeSpot(living()), { vx: 0, vy: 0, hp: 100, shield: 0, alive: true,
      inv: 1.5, cd: 0, charge: 0, dashCd: 0, over: 0, speed: 0, respawn: 0 });
  }
  function addPlayer(name, color, bot = false) {
    const p = { id: nextId++, name, color, bot, score: 0, kills: 0, deaths: 0, angle: 0, weapon: 0,
      input: {}, dashWas: false, think: 0 };
    players.set(p.id, p); spawn(p); return p.id;
  }
  function addBot() {
    const used = new Set([...players.values()].map(p => p.name));
    const name = BOT_NAMES.find(n => !used.has(n)) || 'BOT';
    return addPlayer(name, COLORS[Math.floor(Math.random() * COLORS.length)], true);
  }
  const removePlayer = id => players.delete(id);

  // Принимаем только нажатия и угол, всё проверяем.
  function setInput(id, i) {
    const p = players.get(id);
    if (!p || !i || typeof i !== 'object') return;
    p.input = { up: !!i.up, down: !!i.down, left: !!i.left, right: !!i.right, fire: !!i.fire,
      dash: !!i.dash, angle: Number.isFinite(i.angle) ? i.angle : p.angle,
      weapon: [0,1,2].includes(i.weapon) ? i.weapon : p.weapon };
  }

  function botThink(p, dt) {
    p.think -= dt;
    const foes = living().filter(o => o !== p);
    const dist = o => Math.hypot(o.x - p.x, o.y - p.y);
    const foe = foes.sort((a, b) => dist(a) - dist(b))[0];
    if (p.think > 0) return;
    p.think = rand(0.12, 0.3);
    let goal = foe || { x: 1200, y: 800 };
    const orb = orbs.filter(o => !o.wait).sort((a, b) => dist(a) - dist(b))[0];
    if (orb && (p.hp < 50 || dist(orb) < 250)) goal = orb;
    let dx = goal.x - p.x, dy = goal.y - p.y;
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    if (goal === foe && d < 320) { const s = p.id % 2 ? 1 : -1; [dx, dy] = [-dy * s, dx * s]; }
    for (const o of PYLONS) {
      const ox = p.x - o.x, oy = p.y - o.y, od = Math.hypot(ox, oy);
      if (od < o.r + 90) { dx += ox / od * 1.5; dy += oy / od * 1.5; }
    }
    const aim = foe ? Math.atan2(foe.y - p.y, foe.x - p.x) + rand(-0.16, 0.16) : p.angle;
    p.input = { up: dy < -0.3, down: dy > 0.3, left: dx < -0.3, right: dx > 0.3, angle: aim,
      fire: !!foe && dist(foe) < 650, dash: Math.random() < 0.04, weapon: foe && dist(foe) < 220 ? 1 : 0 };
  }

  function damage(target, dmg, by) {
    if (!target.alive || target.inv > 0) return;
    const absorbed = Math.min(target.shield, dmg);
    target.shield -= absorbed; target.hp -= dmg - absorbed;
    emit({ t: 'hit', x: target.x, y: target.y, id: target.id, by: by ? by.id : 0, c: target.color });
    if (target.hp > 0) return;
    target.alive = false; target.hp = 0; target.respawn = 2; target.deaths++;
    if (by && by !== target) { by.kills++; by.score += 100; by.shield = Math.min(100, by.shield + 30); }
    emit({ t: 'kill', x: target.x, y: target.y, c: target.color, id: target.id,
      by: by ? by.id : 0, a: by ? by.name : '?', b: target.name });
  }

  function shoot(p, w) {
    for (let k = 0; k < w.n; k++) {
      const a = p.angle + (w.n > 1 ? (k / (w.n - 1) - 0.5) * w.spread : rand(-w.spread, w.spread));
      bullets.push({ x: p.x, y: p.y, vx: Math.cos(a) * w.speed, vy: Math.sin(a) * w.speed,
        life: w.life, dmg: w.dmg, owner: p.id, color: p.color, pierce: !!w.pierce, hit: new Set() });
    }
    p.vx -= Math.cos(p.angle) * w.recoil; p.vy -= Math.sin(p.angle) * w.recoil;
    emit({ t: 'shot', x: p.x, y: p.y, id: p.id, w: p.weapon });
  }

  function stepPlayer(p, dt) {
    if (!p.alive) { p.respawn -= dt; if (p.respawn <= 0) spawn(p); return; }
    if (p.bot) botThink(p, dt);
    const i = p.input;
    p.angle = i.angle ?? p.angle;
    if (i.weapon !== undefined && i.weapon !== p.weapon) { p.weapon = i.weapon; p.charge = 0; }
    for (const k of ['inv','cd','dashCd','over','speed']) p[k] = Math.max(0, p[k] - dt);
    let ax = (i.right ? 1 : 0) - (i.left ? 1 : 0), ay = (i.down ? 1 : 0) - (i.up ? 1 : 0);
    const len = Math.hypot(ax, ay);
    const boost = p.speed > 0 ? 1.4 : 1;
    if (len) { ax /= len; ay /= len; p.vx += ax * 1600 * boost * dt; p.vy += ay * 1600 * boost * dt; }
    const drag = Math.exp(-3.4 * dt); p.vx *= drag; p.vy *= drag;
    if (i.dash && !p.dashWas && p.dashCd <= 0) {
      const dx = len ? ax : Math.cos(p.angle), dy = len ? ay : Math.sin(p.angle);
      p.vx += dx * 850; p.vy += dy * 850;
      p.dashCd = p.speed > 0 ? 0.8 : 1.6; p.inv = Math.max(p.inv, 0.25);
      emit({ t: 'dash', x: p.x, y: p.y, c: p.color, id: p.id });
    }
    p.dashWas = i.dash;
    p.x = clamp(p.x + p.vx * dt, R, WORLD.w - R); p.y = clamp(p.y + p.vy * dt, R, WORLD.h - R);
    for (const o of PYLONS) {
      const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy) || 1;
      if (d < o.r + R) {
        const nx = dx / d, ny = dy / d, vn = p.vx * nx + p.vy * ny;
        p.x = o.x + nx * (o.r + R); p.y = o.y + ny * (o.r + R);
        if (vn < 0) { p.vx -= 1.5 * vn * nx; p.vy -= 1.5 * vn * ny; }
      }
    }
    const w = WEAPONS[p.weapon], rate = p.over > 0 ? 0.5 : 1;
    if (i.fire && p.cd <= 0) {
      if (w.charge && p.charge < w.charge * rate) p.charge += dt;
      else { shoot(p, w); p.cd = w.cd * rate; p.charge = 0; }
    } else p.charge = 0;
    for (const o of orbs) {
      if (o.wait || Math.hypot(p.x - o.x, p.y - o.y) > R + 16) continue;
      if (o.type === 'shield') { p.hp = Math.min(100, p.hp + 40); p.shield = Math.min(100, p.shield + 50); }
      else p[o.type] = 8;
      o.wait = 10; emit({ t: 'pick', x: o.x, y: o.y, type: o.type, id: p.id });
    }
  }

  function stepBullet(b, dt) {
    // Подшаги, чтобы быстрые пули не пролетали сквозь цели.
    const n = Math.ceil(Math.hypot(b.vx, b.vy) * dt / 12) || 1;
    for (let s = 0; s < n; s++) {
      b.x += b.vx * dt / n; b.y += b.vy * dt / n;
      const wall = b.x < 0 || b.x > WORLD.w || b.y < 0 || b.y > WORLD.h;
      if (wall || PYLONS.some(o => Math.hypot(b.x - o.x, b.y - o.y) < o.r)) {
        emit({ t: 'spark', x: b.x, y: b.y, c: b.color }); return false;
      }
      for (const p of players.values()) {
        if (!p.alive || p.id === b.owner || b.hit.has(p.id)) continue;
        if (Math.hypot(b.x - p.x, b.y - p.y) < R + 5) {
          b.hit.add(p.id); damage(p, b.dmg, players.get(b.owner));
          if (!b.pierce) return false;
        }
      }
    }
    return (b.life -= dt) > 0;
  }

  function step(dt) {
    if (breakLeft > 0) {
      breakLeft -= dt;
      if (breakLeft <= 0) {
        timeLeft = MATCH_TIME; bullets = [];
        for (const p of players.values()) { p.score = p.kills = p.deaths = 0; spawn(p); }
      }
      return;
    }
    timeLeft -= dt;
    if (timeLeft <= 0) { breakLeft = BREAK_TIME; return; }
    for (const p of players.values()) stepPlayer(p, dt);
    bullets = bullets.filter(b => stepBullet(b, dt));
    for (const o of orbs) if (o.wait) {
      o.wait = Math.max(0, o.wait - dt);
      if (!o.wait) Object.assign(o, freeSpot(living()));
    }
  }

  const r1 = v => Math.round(v * 10) / 10;
  function snapshot() {
    const out = {
      timeLeft: Math.max(0, timeLeft), breakLeft: Math.max(0, breakLeft),
      players: [...players.values()].map(p => ({ id: p.id, name: p.name, color: p.color, x: r1(p.x), y: r1(p.y),
        angle: Math.round(p.angle * 100) / 100, hp: p.hp, shield: p.shield, alive: p.alive, inv: p.inv > 0,
        score: p.score, kills: p.kills, deaths: p.deaths, weapon: p.weapon, dashCd: r1(p.dashCd),
        over: r1(p.over), speed: r1(p.speed), charge: p.charge > 0 })),
      bullets: bullets.map(b => ({ x: r1(b.x), y: r1(b.y), vx: Math.round(b.vx), vy: Math.round(b.vy), c: b.color, rail: b.pierce })),
      orbs: orbs.filter(o => !o.wait).map(o => ({ type: o.type, x: r1(o.x), y: r1(o.y) })),
      events
    };
    events = [];
    return out;
  }
  return { players, addPlayer, addBot, removePlayer, setInput, step, snapshot };
}
