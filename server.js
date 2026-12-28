// Последний свет 3.0 — игровой сервер (Node.js 18+)
const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
app.use(express.static(__dirname));
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));
const http = createServer(app);
const io = new Server(http, { cors: { origin: '*' }, pingInterval: 25000, pingTimeout: 20000 });

const players = {};
const resources = [
  { id:'crystal-1', type:'crystal', x:18, z:12 }, { id:'crystal-2', type:'crystal', x:-24, z:28 },
  { id:'crystal-3', type:'crystal', x:37, z:-22 }, { id:'crystal-4', type:'crystal', x:-43, z:-31 },
  { id:'crystal-5', type:'crystal', x:58, z:24 }, { id:'crystal-6', type:'crystal', x:-63, z:13 },
  { id:'wood-1', type:'wood', x:10, z:35 }, { id:'wood-2', type:'wood', x:-12, z:52 },
  { id:'wood-3', type:'wood', x:46, z:42 }, { id:'wood-4', type:'wood', x:-52, z:-3 },
  { id:'stone-1', type:'stone', x:72, z:-34 }, { id:'stone-2', type:'stone', x:-79, z:41 },
  { id:'stone-3', type:'stone', x:90, z:15 }, { id:'stone-4', type:'stone', x:-91, z:-48 }
];
const collected = new Set();
const enemies = {
  'wolf-1': { id:'wolf-1', x:27, z:8, hp:100, maxHp:100, alive:true },
  'wolf-2': { id:'wolf-2', x:47, z:-6, hp:100, maxHp:100, alive:true },
  'wolf-3': { id:'wolf-3', x:-57, z:30, hp:100, maxHp:100, alive:true },
  'wolf-4': { id:'wolf-4', x:88, z:45, hp:160, maxHp:160, alive:true, boss:true }
};
const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);
function publicPlayers() {
  const out = {};
  for (const [id,p] of Object.entries(players)) out[id] = { x:p.x, z:p.z, rot:p.rot, name:p.name, hp:p.hp, level:p.level };
  return out;
}
function sendInventory(socket) {
  const p = players[socket.id]; if (p) socket.emit('playerData', { inventory:p.inventory, hp:p.hp, xp:p.xp, level:p.level });
}
function broadcastWorld() {
  io.emit('worldState', { players:publicPlayers(), enemies, collected:[...collected], online:Object.keys(players).length });
}

io.on('connection', socket => {
  const name = `Путник-${Math.floor(1000 + Math.random()*9000)}`;
  players[socket.id] = {
    x: 3, z: 7, rot: 0, name, hp:100, xp:0, level:1,
    inventory:{ crystal:0, wood:0, stone:0, potion:0 },
    lastAttack:0, lastHurt:0
  };
  socket.emit('welcome', { id:socket.id, name, players:publicPlayers(), enemies, collected:[...collected], online:Object.keys(players).length });
  sendInventory(socket);
  socket.broadcast.emit('systemMessage', `${name} присоединился к острову.`);
  broadcastWorld();

  socket.on('move', p => {
    const player = players[socket.id];
    if (!player || !p || ![p.x,p.z,p.rot].every(Number.isFinite)) return;
    player.x = Math.max(-160, Math.min(160, p.x));
    player.z = Math.max(-160, Math.min(160, p.z));
    player.rot = p.rot;
    io.emit('playersState', publicPlayers());
  });

  socket.on('chatMessage', raw => {
    const player = players[socket.id];
    if (!player || typeof raw !== 'string') return;
    const message = raw.trim().slice(0,120);
    if (!message) return;
    io.emit('chatMessage', { name:player.name, message, time:Date.now() });
  });

  socket.on('collectResource', resourceId => {
    const player = players[socket.id];
    const resource = resources.find(r => r.id === resourceId);
    if (!player || !resource || collected.has(resourceId) || distance(player,resource) > 4.5) return;
    collected.add(resourceId);
    player.inventory[resource.type] = (player.inventory[resource.type] || 0) + 1;
    socket.emit('playerData', { inventory:player.inventory, hp:player.hp, xp:player.xp, level:player.level });
    io.emit('resourceCollected', resourceId);
    io.emit('systemMessage', `${player.name} нашёл: ${resource.type === 'crystal' ? 'кристалл памяти' : resource.type === 'wood' ? 'древесину' : 'камень'}.`);
  });

  socket.on('craftPotion', () => {
    const p = players[socket.id];
    if (!p) return;
    if (p.inventory.wood < 2 || p.inventory.crystal < 1) {
      socket.emit('notice', 'Для зелья нужны 2 древесины и 1 кристалл.'); return;
    }
    p.inventory.wood -= 2; p.inventory.crystal -= 1; p.inventory.potion += 1;
    socket.emit('playerData', { inventory:p.inventory, hp:p.hp, xp:p.xp, level:p.level });
    socket.emit('notice', 'Создано лечебное зелье!');
  });

  socket.on('usePotion', () => {
    const p = players[socket.id]; if (!p) return;
    if (p.inventory.potion < 1) { socket.emit('notice','У тебя нет лечебных зелий.'); return; }
    if (p.hp >= 100) { socket.emit('notice','Здоровье уже полное.'); return; }
    p.inventory.potion -= 1; p.hp = Math.min(100,p.hp+45);
    socket.emit('playerData', { inventory:p.inventory, hp:p.hp, xp:p.xp, level:p.level });
  });

  socket.on('attackEnemy', enemyId => {
    const p = players[socket.id], enemy = enemies[enemyId], now = Date.now();
    if (!p || !enemy || !enemy.alive || now-p.lastAttack < 550 || distance(p,enemy)>5.2) return;
    p.lastAttack = now;
    enemy.hp = Math.max(0, enemy.hp - 35);
    if (enemy.hp === 0) {
      enemy.alive = false;
      p.xp += enemy.boss ? 100 : 30;
      if (p.xp >= p.level*100) { p.xp -= p.level*100; p.level += 1; socket.emit('notice',`Новый уровень: ${p.level}!`); }
      socket.emit('playerData', { inventory:p.inventory, hp:p.hp, xp:p.xp, level:p.level });
      io.emit('systemMessage', `${playerName(p)} победил ${enemy.boss ? 'Стража пустоши' : 'дикого волка'}!`);
    }
    io.emit('enemyUpdate', { id:enemy.id, x:enemy.x, z:enemy.z, hp:enemy.hp, alive:enemy.alive });
  });

  socket.on('disconnect', () => {
    const old = players[socket.id];
    if (old) io.emit('systemMessage', `${old.name} покинул остров.`);
    delete players[socket.id];
    broadcastWorld();
  });
});
function playerName(p) { return p.name || 'Игрок'; }

// Простое поведение врагов: они приближаются к ближайшему игроку и атакуют рядом.
setInterval(() => {
  let changed = false;
  for (const enemy of Object.values(enemies)) {
    if (!enemy.alive) continue;
    let target = null, best = 24;
    for (const p of Object.values(players)) {
      const d = distance(enemy,p);
      if (d < best) { best = d; target = p; }
    }
    if (target && best > 2.4) {
      const step = enemy.boss ? 0.20 : 0.13;
      enemy.x += (target.x-enemy.x)/best*step;
      enemy.z += (target.z-enemy.z)/best*step;
      changed = true;
    } else if (target && best <= 2.4 && Date.now()-target.lastHurt > 1400) {
      target.lastHurt = Date.now(); target.hp = Math.max(0,target.hp-(enemy.boss?12:7));
      if (target.hp === 0) { target.hp = 100; target.x = 3; target.z = 7; io.emit('noticeToPlayer', { name:target.name, text:'Ты потерял сознание и вернулся к лагерю.' }); }
      for (const [id,p] of Object.entries(players)) if (p === target) {
        io.to(id).emit('playerData',{inventory:p.inventory,hp:p.hp,xp:p.xp,level:p.level});
        if (p.x === 3 && p.z === 7) io.to(id).emit('respawn',{x:3,z:7});
      }
    }
  }
  if (changed) io.emit('enemyPositions', Object.values(enemies).filter(e=>e.alive).map(e=>({id:e.id,x:e.x,z:e.z})));
}, 250);

const port = process.env.PORT || 3000;
http.listen(port, '0.0.0.0', () => console.log(`Последний свет 3.0 запущен на порту ${port}`));
