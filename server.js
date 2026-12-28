// Последний свет 3.0 — игровой сервер (Node.js 18+)
const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');
const crypto = require('crypto');

const app = express();
app.use(express.static(__dirname));
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));
const http = createServer(app);
const io = new Server(http, { cors: { origin: '*' }, pingInterval: 25000, pingTimeout: 20000 });

const players = {};
// Prototype account store. For durable accounts across Render restarts, attach PostgreSQL.
const accounts = new Map();
const accountSessions = new Map();
const NAME_COOLDOWN_MS = 15 * 60 * 1000;
function passwordHash(password,salt=crypto.randomBytes(16).toString('hex')) { return {salt,hash:crypto.scryptSync(password,salt,64).toString('hex')}; }
function verifyPassword(password,record) { const test=crypto.scryptSync(password,record.salt,64); return crypto.timingSafeEqual(test,Buffer.from(record.hash,'hex')); }
function accountPayload(p){return {name:p.name,hp:p.hp,xp:p.xp,level:p.level,inventory:p.inventory,x:p.x,z:p.z,lastNameChange:p.lastNameChange||0};}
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


// Отряды: максимум четыре игрока. Участник может предложить приглашение, но решение остаётся за лидером.
const parties = new Map();
const partyByMember = new Map();
const pendingPartyInvites = new Map();
function onlineRoster(){return Object.entries(players).map(([id,p])=>({id,name:p.name||'Путник',level:p.level||1}));}
function partyForMember(id){const partyId=partyByMember.get(id);return partyId?parties.get(partyId):null;}
function partySnapshot(id){
  const party=partyForMember(id);
  return {
    party:party?{id:party.id,leader:party.leader,leaderName:players[party.leader]?.name||'Лидер',members:party.members.map(memberId=>({id:memberId,name:players[memberId]?.name||'Игрок',level:players[memberId]?.level||1})),isLeader:party.leader===id}:null,
    approvals:party&&party.leader===id?[...party.approvals.entries()].map(([targetId,v])=>({targetId,targetName:players[targetId]?.name||'Игрок',requesterName:players[v.requesterId]?.name||'Участник'})):[],
    invite:pendingPartyInvites.get(id)||null,
    online:onlineRoster()
  };
}
function emitPartyState(id){if(players[id])io.to(id).emit('partyState',partySnapshot(id));}
function broadcastParty(party){for(const id of party.members)emitPartyState(id);}
function notify(id,message){if(players[id])io.to(id).emit('notice',message);}
function removeFromParty(id){
  const party=partyForMember(id);if(!party){partyByMember.delete(id);return;}
  if(party.leader===id){for(const memberId of party.members){partyByMember.delete(memberId);notify(memberId,'Лидер распустил отряд.');emitPartyState(memberId);}parties.delete(party.id);return;}
  party.members=party.members.filter(memberId=>memberId!==id);partyByMember.delete(id);
  for(const [targetId,req] of party.approvals)if(req.requesterId===id)party.approvals.delete(targetId);
  notify(id,'Ты покинул отряд.');emitPartyState(id);broadcastParty(party);
}

io.on('connection', socket => {
  const name = `Путник-${Math.floor(1000 + Math.random()*9000)}`;
  players[socket.id] = {
    x: 3, z: 7, rot: 0, name, hp:100, xp:0, level:1,
    inventory:{ crystal:0, wood:0, stone:0, potion:0 },
    lastAttack:0, lastHurt:0
  };
  const player = players[socket.id]; // Используем игрока этого соединения во всех обработчиках аккаунта.
  socket.emit('welcome', { id:socket.id, name, players:publicPlayers(), enemies, collected:[...collected], online:Object.keys(players).length });
  sendInventory(socket);
  socket.on('registerAccount', ({username,password}={}) => {
    username=String(username||'').trim().slice(0,18); password=String(password||'');
    if(!/^[\p{L}0-9_ -]{3,18}$/u.test(username) || password.length<6 || password.length>72){socket.emit('accountResult',{ok:false,message:'Ник: 3–18 символов. Пароль: минимум 6 символов.'});return;}
    const key=username.toLocaleLowerCase('ru'); if(accounts.has(key)){socket.emit('accountResult',{ok:false,message:'Этот ник уже занят.'});return;}
    const auth=passwordHash(password); const account={...auth,username,name:username,hp:player.hp,xp:0,level:1,inventory:{...player.inventory},x:player.x,z:player.z,lastNameChange:0};accounts.set(key,account);accountSessions.set(socket.id,key);player.name=username;socket.emit('accountResult',{ok:true,message:'Аккаунт создан. Прогресс привязан к нему.',account:accountPayload(account)});io.emit('playersState',publicPlayers());io.emit('onlinePlayers',onlineRoster());
  });
  socket.on('loginAccount', ({username,password}={}) => {
    const key=String(username||'').trim().toLocaleLowerCase('ru'),account=accounts.get(key);
    if(!account || !verifyPassword(String(password||''),account)){socket.emit('accountResult',{ok:false,message:'Неверный ник или пароль.'});return;}
    accountSessions.set(socket.id,key);player.name=account.name;player.hp=account.hp;player.xp=account.xp;player.level=account.level;player.inventory={...account.inventory};player.x=account.x;player.z=account.z;player.lastNameChange=account.lastNameChange||0;
    socket.emit('accountResult',{ok:true,message:'Вход выполнен. Прогресс загружен.',account:accountPayload(account)});sendInventory(socket);socket.emit('respawn',{x:player.x,z:player.z});io.emit('playersState',publicPlayers());io.emit('onlinePlayers',onlineRoster());
  });
  socket.on('changePlayerName', raw => {const key=accountSessions.get(socket.id),account=key&&accounts.get(key);if(!account){socket.emit('accountResult',{ok:false,message:'Сначала войди в аккаунт.'});return;}const now=Date.now();if(now-(account.lastNameChange||0)<NAME_COOLDOWN_MS){const left=Math.ceil((NAME_COOLDOWN_MS-(now-account.lastNameChange))/60000);socket.emit('accountResult',{ok:false,message:`Сменить ник можно через ${left} мин.`});return;}const next=String(raw||'').trim().slice(0,18);if(!/^[\p{L}0-9_ -]{3,18}$/u.test(next)){socket.emit('accountResult',{ok:false,message:'Ник должен содержать 3–18 допустимых символов.'});return;}const nextKey=next.toLocaleLowerCase('ru');if(accounts.has(nextKey)&&nextKey!==key){socket.emit('accountResult',{ok:false,message:'Этот ник уже занят.'});return;}accounts.delete(key);account.username=next;account.name=next;account.lastNameChange=now;accounts.set(nextKey,account);accountSessions.set(socket.id,nextKey);player.name=next;player.lastNameChange=now;socket.emit('accountResult',{ok:true,message:'Ник изменён. Следующая смена через 15 минут.',account:accountPayload(account)});io.emit('playersState',publicPlayers());io.emit('onlinePlayers',onlineRoster());});
  socket.on('saveProgress',()=>{const key=accountSessions.get(socket.id),account=key&&accounts.get(key);if(account){Object.assign(account,accountPayload(player));socket.emit('accountResult',{ok:true,message:'Прогресс сохранён.',account:accountPayload(account)});}});
  socket.broadcast.emit('systemMessage', `${name} присоединился к острову.`);
  broadcastWorld();
  io.emit('onlinePlayers',onlineRoster());
  emitPartyState(socket.id);

  socket.on('move', p => {
    const player = players[socket.id];
    if (!player || !p || ![p.x,p.z,p.rot].every(Number.isFinite)) return;
    player.x = Math.max(-160, Math.min(160, p.x));
    player.z = Math.max(-160, Math.min(160, p.z));
    player.rot = p.rot;
    io.emit('playersState', publicPlayers());
  });


  socket.on('partyCreate',()=>{
    if(partyForMember(socket.id)){socket.emit('notice','Ты уже состоишь в отряде.');return;}
    const id=`party-${crypto.randomBytes(5).toString('hex')}`;const party={id,leader:socket.id,members:[socket.id],approvals:new Map()};parties.set(id,party);partyByMember.set(socket.id,id);broadcastParty(party);socket.emit('notice','Отряд создан. Ты лидер и можешь приглашать игроков.');
  });
  socket.on('partyInviteRequest',({targetId}={})=>{
    const party=partyForMember(socket.id);const target=players[String(targetId||'')];
    if(!party){socket.emit('notice','Сначала создай отряд или вступи в него.');return;}
    if(!target||targetId===socket.id){socket.emit('notice','Игрок не найден.');return;}
    if(party.members.length>=4){socket.emit('notice','В отряде уже 4 игрока.');return;}
    if(partyByMember.has(targetId)){socket.emit('notice','Этот игрок уже состоит в отряде.');return;}
    if(party.leader===socket.id){
      const invite={partyId:party.id,leaderName:player.name,leaderId:socket.id};pendingPartyInvites.set(targetId,invite);io.to(targetId).emit('partyInvite',invite);socket.emit('notice',`Приглашение отправлено игроку ${target.name}.`);
    }else{
      party.approvals.set(targetId,{requesterId:socket.id});io.to(party.leader).emit('partyApprovalRequest',{targetId,targetName:target.name,requesterName:player.name});socket.emit('notice',`Запрос на приглашение ${target.name} отправлен лидеру.`);emitPartyState(party.leader);
    }
  });
  socket.on('partyApproveRequest',({targetId,approve}={})=>{
    const party=partyForMember(socket.id);if(!party||party.leader!==socket.id){socket.emit('notice','Только лидер может подтверждать приглашения.');return;}
    const request=party.approvals.get(targetId);const target=players[targetId];if(!request||!target){socket.emit('notice','Запрос уже недоступен.');return;}party.approvals.delete(targetId);
    if(approve&&party.members.length<4&&!partyByMember.has(targetId)){const invite={partyId:party.id,leaderName:player.name,leaderId:socket.id};pendingPartyInvites.set(targetId,invite);io.to(targetId).emit('partyInvite',invite);notify(request.requesterId,`Лидер разрешил пригласить ${target.name}.`);}
    else notify(request.requesterId,`Лидер отклонил приглашение для ${target.name}.`);
    emitPartyState(socket.id);
  });
  socket.on('partyAcceptInvite',({partyId}={})=>{
    const invite=pendingPartyInvites.get(socket.id);const party=parties.get(partyId);
    if(!invite||invite.partyId!==partyId||!party||party.members.length>=4||partyByMember.has(socket.id)){socket.emit('notice','Приглашение уже недействительно.');pendingPartyInvites.delete(socket.id);emitPartyState(socket.id);return;}
    pendingPartyInvites.delete(socket.id);party.members.push(socket.id);partyByMember.set(socket.id,party.id);broadcastParty(party);io.to(party.leader).emit('systemMessage',`${player.name} вступил(а) в отряд.`);
  });
  socket.on('partyDeclineInvite',()=>{pendingPartyInvites.delete(socket.id);emitPartyState(socket.id);socket.emit('notice','Приглашение отклонено.');});
  socket.on('partyLeave',()=>removeFromParty(socket.id));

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
    const accountKey=accountSessions.get(socket.id); if(accountKey&&accounts.has(accountKey)) Object.assign(accounts.get(accountKey),accountPayload(players[socket.id]||{}));
    accountSessions.delete(socket.id);
    pendingPartyInvites.delete(socket.id);
    removeFromParty(socket.id);
    const old = players[socket.id];
    if (old) io.emit('systemMessage', `${old.name} покинул остров.`);
    delete players[socket.id];
    broadcastWorld();
    io.emit('onlinePlayers',onlineRoster());
    for(const party of parties.values())broadcastParty(party);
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
http.listen(port, '0.0.0.0', () => console.log(`Последний свет 3.3 запущен на порту ${port}`));
