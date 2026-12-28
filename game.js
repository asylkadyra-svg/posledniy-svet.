import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { io } from 'https://cdn.socket.io/4.7.5/socket.io.esm.min.js';

// ---------- Сцена и рендер ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8bb9c8);
scene.fog = new THREE.Fog(0x8bb9c8, 48, 190);
const camera = new THREE.PerspectiveCamera(66, innerWidth / innerHeight, 0.1, 500);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, matchMedia('(pointer:coarse)').matches ? 1.6 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
document.body.insertBefore(renderer.domElement, document.body.firstChild);

scene.add(new THREE.HemisphereLight(0xd8f1ff, 0x40503a, 1.85));
const sun = new THREE.DirectionalLight(0xffe4bd, 2.65);
sun.position.set(-45, 75, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -145; sun.shadow.camera.right = 145;
sun.shadow.camera.top = 145; sun.shadow.camera.bottom = -145;
scene.add(sun);
const fillLight = new THREE.DirectionalLight(0x8dbbdc, 0.65);
fillLight.position.set(45, 25, -55); scene.add(fillLight);

const material = (color, roughness = 0.9, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
const mats = {
  grass: material(0x526d4c), darkGrass: material(0x3d5941), path: material(0x93836d),
  wood: material(0x67492f), woodLight: material(0x987047), stone: material(0x68736f),
  roof: material(0x493b34), water: material(0x286d85, 0.28, { metalness: 0.12 }),
  crystal: material(0x60d9eb, 0.24, { emissive: 0x145c6a, metalness: 0.38 }),
  bark: material(0x60432e), leaves: material(0x2a573e), leaves2: material(0x376a49)
};

// Процедурная текстура травы: добавляет мелкую фактуру без загрузки тяжёлых картинок.
const grassCanvas=document.createElement('canvas');grassCanvas.width=256;grassCanvas.height=256;
const grassCtx=grassCanvas.getContext('2d');grassCtx.fillStyle='#526d4c';grassCtx.fillRect(0,0,256,256);
let grassSeed=9182;for(let i=0;i<5200;i++){grassSeed=(grassSeed*16807)%2147483647;const x=grassSeed%256;grassSeed=(grassSeed*16807)%2147483647;const y=grassSeed%256;const v=grassSeed%3;grassCtx.fillStyle=['rgba(190,205,125,.12)','rgba(20,45,28,.16)','rgba(220,220,160,.08)'][v];grassCtx.fillRect(x,y,1+(grassSeed%3),1);}
const grassTexture=new THREE.CanvasTexture(grassCanvas);grassTexture.wrapS=grassTexture.wrapT=THREE.RepeatWrapping;grassTexture.repeat.set(18,18);grassTexture.anisotropy=8;mats.grass.map=grassTexture;mats.grass.color.set(0xffffff);mats.grass.needsUpdate=true;

function addMesh(geometry, mat, x, y, z, parent = scene) {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
}
function makeBox(x, y, z, sx, sy, sz, color, parent = scene) {
  return addMesh(new THREE.BoxGeometry(sx, sy, sz), typeof color === 'number' ? material(color) : color, x, y, z, parent);
}

// ---------- Большой остров и ориентиры ----------
const ground = addMesh(new THREE.PlaneGeometry(320, 320), mats.grass, 0, -0.15, 0);
ground.rotation.x = -Math.PI / 2;
// Вода вокруг берега. Земля заканчивается резкой линией, а водная плоскость расположена ниже.
const water = addMesh(new THREE.PlaneGeometry(520, 520), mats.water, 0, -0.42, 0);
water.rotation.x = -Math.PI / 2;
// Холмы
for (const h of [
  [-112, 1.5, -92, 26, 4, 22], [-94, 2.2, -108, 23, 5, 18], [105, 2, -98, 30, 4, 24],
  [115, 3, 65, 28, 6, 30], [-118, 1.7, 82, 25, 4, 23], [60, 1.1, 100, 34, 3, 24]
]) {
  const hill = addMesh(new THREE.SphereGeometry(1, 16, 10), material(0x62765a), h[0], h[1], h[2]);
  hill.scale.set(h[3], h[4], h[5]);
}
// Дороги между ключевыми зонами
function pathSegment(x, z, width, length, angle = 0) {
  const p = addMesh(new THREE.PlaneGeometry(width, length), mats.path, x, -0.045, z);
  p.rotation.x = -Math.PI / 2; p.rotation.z = angle; return p;
}
pathSegment(1, -29, 8, 92, -0.1);
pathSegment(20, -68, 7, 68, 0.58);
pathSegment(-43, -25, 6, 78, -0.75);
pathSegment(46, 22, 6, 72, 0.8);

function tree(x, z, scale = 1, colorIndex = 0) {
  const g = new THREE.Group(); scene.add(g); g.position.set(x, 0, z); g.scale.setScalar(scale);
  addMesh(new THREE.CylinderGeometry(0.18, 0.29, 2.5, 7), mats.bark, 0, 1.25, 0, g);
  for (let i = 0; i < 3; i++) {
    addMesh(new THREE.ConeGeometry(1.45 - i * 0.2, 2.65, 7), colorIndex ? mats.leaves2 : mats.leaves, 0, 2.45 + i * 0.72, 0, g);
  }
  return g;
}
// Лесные массивы — оставляем свободные площадки у лагеря и построек.
let seed = 8731;
function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
for (let i = 0; i < 185; i++) {
  const x = (rand() - 0.5) * 285, z = (rand() - 0.5) * 285;
  const nearCamp = Math.hypot(x + 4, z - 4) < 24;
  const nearTown = Math.hypot(x + 13, z + 8) < 17;
  const nearLighthouse = Math.hypot(x - 93, z + 86) < 16;
  if (!nearCamp && !nearTown && !nearLighthouse) tree(x, z, 0.68 + rand() * 0.72, rand() > 0.5 ? 1 : 0);
}
// Камни и обломки
for (let i = 0; i < 78; i++) {
  const x = (rand() - 0.5) * 280, z = (rand() - 0.5) * 280;
  if (Math.hypot(x + 4, z - 4) < 15) continue;
  const r = 0.45 + rand() * 1.8;
  const rock = addMesh(new THREE.DodecahedronGeometry(r, 0), mats.stone, x, r * 0.45, z);
  rock.scale.y = 0.55 + rand() * 0.5; rock.rotation.set(rand(), rand(), rand());
}

// Небольшие пучки травы и полевые цветы — много деталей при небольшом числе draw calls.
const tuftGeometry=new THREE.ConeGeometry(0.12,0.52,4);const tuftMaterial=new THREE.MeshStandardMaterial({color:0x83a85d,roughness:1});
const tufts=new THREE.InstancedMesh(tuftGeometry,tuftMaterial,720);const tuftDummy=new THREE.Object3D();let tuftCount=0;
for(let i=0;i<720;i++){const x=(rand()-.5)*292,z=(rand()-.5)*292;if(Math.hypot(x+4,z-4)<22)continue;tuftDummy.position.set(x,0.16,z);tuftDummy.rotation.set(0,rand()*Math.PI,0);const sc=.35+rand()*.8;tuftDummy.scale.set(sc,sc,sc);tuftDummy.updateMatrix();tufts.setMatrixAt(tuftCount++,tuftDummy.matrix);}
tufts.count=tuftCount;tufts.instanceMatrix.needsUpdate=true;scene.add(tufts);

function cabin(x, z, size = 7, color = 0x806246) {
  const g = new THREE.Group(); scene.add(g); g.position.set(x, 0, z);
  makeBox(0, 2, 0, size, 4, size * 0.78, color, g);
  const roof = addMesh(new THREE.ConeGeometry(size * 0.76, 2.65, 4), mats.roof, 0, 5.15, 0, g);
  roof.rotation.y = Math.PI / 4;
  makeBox(0, 1.15, size * 0.4, size * 0.22, 2.3, 0.16, 0x3a2b24, g);
  makeBox(-size * 0.27, 2.55, size * 0.395, 1.15, 0.9, 0.12, 0x8bc2ce, g);
  makeBox(size * 0.27, 2.55, size * 0.395, 1.15, 0.9, 0.12, 0x8bc2ce, g);
  return g;
}
cabin(-8, -6, 8, 0x79634b); cabin(12, -15, 7, 0x73583e); cabin(-22, 17, 9, 0x806347);
// Верстак, ящики, бочки и заборчики лагеря
makeBox(6, 0.7, 5, 2.8, 1.4, 1.2, 0x765333);
makeBox(-12, 0.55, 4, 1.5, 1.1, 1.5, 0x8b673e);
for (let i = 0; i < 6; i++) {
  const barrel = addMesh(new THREE.CylinderGeometry(0.42, 0.48, 1.15, 10), mats.wood, -18 + i * 1.6, 0.58, -13);
  barrel.rotation.z = (i % 2) * 0.08;
}
// Костёр лагеря
makeBox(0, 0.38, 0, 4.2, 0.76, 4.2, 0x665d50);
for (let i = 0; i < 4; i++) {
  const log = addMesh(new THREE.CylinderGeometry(0.16, 0.16, 2.1, 8), mats.wood, 0, 0.55, 0);
  log.rotation.z = Math.PI / 2; log.rotation.y = i * Math.PI / 2;
}
const fireLight = new THREE.PointLight(0xff873b, 4.2, 20); fireLight.position.set(0, 2.1, 0); scene.add(fireLight);
const fireFlames = [];
for (let i = 0; i < 5; i++) {
  const flame = addMesh(new THREE.ConeGeometry(0.23 + rand() * 0.18, 1.25 + rand() * 0.5, 6), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffa23c : 0xffe17a }), (rand() - 0.5) * 0.5, 0.95, (rand() - 0.5) * 0.5);
  fireFlames.push(flame);
}
// Северо-западные руины обсерватории
for (let i = 0; i < 7; i++) {
  const a = i / 7 * Math.PI * 2;
  const pillar = makeBox(-69 + Math.cos(a) * 10, 2.2, -73 + Math.sin(a) * 10, 2.3, 4.4 + rand() * 2.5, 2.3, 0x777b78);
  pillar.rotation.z = (rand() - 0.5) * 0.12;
}
makeBox(-69, 0.45, -73, 13, 0.9, 13, 0x554f45);
// Старый рудник — входная арка и рельсы
makeBox(-91, 2.3, 38, 2, 4.6, 2, 0x4e4237); makeBox(-81, 2.3, 38, 2, 4.6, 2, 0x4e4237);
makeBox(-86, 4.5, 38, 12, 1.3, 2, 0x4e4237);
pathSegment(-86, 53, 2.6, 27, 0);
for (let z = 42; z < 66; z += 3) makeBox(-86, 0.12, z, 3.4, 0.18, 0.5, 0x5b5148);
// Маяк на востоке
const lighthouse = new THREE.Group(); scene.add(lighthouse); lighthouse.position.set(96, 0, -91);
addMesh(new THREE.CylinderGeometry(3.1, 4.5, 21, 12), material(0xd8d4c4), 0, 10.5, 0, lighthouse);
addMesh(new THREE.CylinderGeometry(3.7, 3.7, 1.2, 12), material(0x7c3d36), 0, 21.3, 0, lighthouse);
addMesh(new THREE.ConeGeometry(4.2, 3.4, 12), mats.roof, 0, 23.6, 0, lighthouse);
const beacon = new THREE.PointLight(0x9feaff, 2.4, 85); beacon.position.set(0, 21.2, 0); lighthouse.add(beacon);
for (let i = 0; i < 4; i++) makeBox(0, 4 + i * 4.1, 3.06, 1.0, 1.3, 0.1, 0x7ebac4, lighthouse);
// Пустошь эх и площадка босса
for (let i = 0; i < 22; i++) {
  const x = 70 + rand() * 48, z = 28 + rand() * 38;
  const deadTree = addMesh(new THREE.CylinderGeometry(0.22, 0.42, 4 + rand() * 3, 6), material(0x4c453e), x, 2, z);
  deadTree.rotation.z = (rand() - 0.5) * 0.45;
}
makeBox(91, 0.15, 48, 25, 0.3, 22, 0x514a43);
// Указатели на развилке
function sign(x, z, txt) {
  const post = addMesh(new THREE.CylinderGeometry(0.12, 0.15, 2.5, 7), mats.wood, x, 1.25, z);
  const board = makeBox(x, 2.1, z, 2.8, 0.65, 0.18, 0x745333);
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 64;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#f1dcb7'; ctx.font = 'bold 28px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(txt, 128, 42);
  const tex = new THREE.CanvasTexture(canvas); const label = addMesh(new THREE.PlaneGeometry(2.55, 0.57), new THREE.MeshBasicMaterial({ map: tex, transparent: true }), x, 2.1, z + 0.105);
  return [post, board, label];
}
sign(9, -2, 'МАЯК'); sign(-18, 5, 'РУДНИК'); sign(5, 12, 'ЛЕС');

// ---------- Игровой персонаж ----------
function makeLabel(text) {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 64;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = 'rgba(4,14,24,.78)'; ctx.roundRect(4, 4, 248, 56, 16); ctx.fill();
  ctx.fillStyle = '#eaf7ff'; ctx.font = 'bold 25px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(text, 128, 40);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }));
  sprite.scale.set(3.0, 0.75, 1); return sprite;
}
function makeCharacter(color = 0x315c79, name = '') {
  const g = new THREE.Group();
  const body = addMesh(new THREE.CapsuleGeometry(0.46, 0.88, 5, 9), material(color), 0, 1.12, 0, g);
  const head = addMesh(new THREE.SphereGeometry(0.32, 14, 12), material(0xd3a47c), 0, 1.96, 0.04, g);
  const pack = addMesh(new THREE.BoxGeometry(0.52, 0.62, 0.27), mats.woodLight, 0, 1.22, -0.38, g);
  const sword = new THREE.Group(); sword.position.set(0.48, 1.15, 0.12); g.add(sword);
  addMesh(new THREE.BoxGeometry(0.13, 0.75, 0.12), material(0xb8d5e0, 0.28, { metalness:0.72 }), 0, 0.43, 0, sword);
  addMesh(new THREE.BoxGeometry(0.35, 0.12, 0.16), mats.wood, 0, 0.05, 0, sword);
  sword.visible = false;
  if (name) { const tag = makeLabel(name); tag.position.y = 2.8; g.add(tag); }
  g.userData = { body, head, pack, sword, attackUntil:0 };
  return g;
}
const player = makeCharacter(0x315c79);
scene.add(player); player.position.set(3, 0, 7);
const npc = makeCharacter(0xb58a43, 'Мирон · Гид'); scene.add(npc); npc.position.set(1, 0, -2);
npc.userData.sword.visible = false;
const guideMarker = addMesh(new THREE.TorusGeometry(1.15, 0.09, 8, 32), new THREE.MeshBasicMaterial({ color:0x45d9ff }), 1, 0.13, -2);
guideMarker.rotation.x = Math.PI / 2;

// ---------- Ресурсы и противники ----------
const resourceData = [
  ['crystal-1','crystal',18,12], ['crystal-2','crystal',-24,28], ['crystal-3','crystal',37,-22], ['crystal-4','crystal',-43,-31], ['crystal-5','crystal',58,24], ['crystal-6','crystal',-63,13],
  ['wood-1','wood',10,35], ['wood-2','wood',-12,52], ['wood-3','wood',46,42], ['wood-4','wood',-52,-3],
  ['stone-1','stone',72,-34], ['stone-2','stone',-79,41], ['stone-3','stone',90,15], ['stone-4','stone',-91,-48]
];
const resourceMeshes = new Map();
function createResource([id,type,x,z]) {
  if (resourceMeshes.has(id)) return;
  const g = new THREE.Group(); scene.add(g); g.position.set(x,0,z);
  if (type === 'crystal') {
    addMesh(new THREE.OctahedronGeometry(0.72), mats.crystal, 0, 0.85, 0, g);
    const glow = new THREE.PointLight(0x51dfff, 0.65, 5); glow.position.y = 0.9; g.add(glow);
  } else if (type === 'wood') {
    for (let i = 0; i < 3; i++) { const log = addMesh(new THREE.CylinderGeometry(0.24,0.24,1.9,8), mats.woodLight, (i-1)*0.22, 0.28+i*0.12, 0, g); log.rotation.z = Math.PI/2; log.rotation.y = i*0.22; }
  } else {
    for (let i=0;i<3;i++) { const rock = addMesh(new THREE.DodecahedronGeometry(0.48+i*0.08,0), mats.stone, (i-1)*0.45, 0.42, (i%2)*0.25, g); rock.rotation.set(i*0.3,i*0.8,0.2); }
  }
  g.userData = { id, type, baseY:0 }; resourceMeshes.set(id,g);
}
resourceData.forEach(createResource);
const enemyMeshes = new Map();
function createWolf(data) {
  if (enemyMeshes.has(data.id)) return enemyMeshes.get(data.id);
  const boss = !!data.boss;
  const g = new THREE.Group(); scene.add(g); g.position.set(data.x,0,data.z); g.scale.setScalar(boss ? 1.55 : 1);
  const fur = material(boss ? 0x302e38 : 0x5e514a, 0.95);
  const body = addMesh(new THREE.CapsuleGeometry(0.42,0.75,4,8), fur, 0, 0.78, 0, g); body.rotation.x = Math.PI/2;
  addMesh(new THREE.SphereGeometry(0.32,12,10), fur, 0, 1.0, 0.58, g);
  for (const side of [-1,1]) {
    const ear = addMesh(new THREE.ConeGeometry(0.12,0.34,5), fur, side*0.2, 1.35, 0.62, g); ear.rotation.z = side*-0.18;
    const eye = addMesh(new THREE.SphereGeometry(0.055,8,8), material(boss?0xff493e:0xf2c56d,0.25,{emissive:boss?0x5d0000:0x3b2800}), side*0.2, 1.08, 0.84, g);
  }
  for (const x of [-0.25,0.25]) for (const z of [-0.38,0.38]) addMesh(new THREE.CylinderGeometry(0.09,0.11,0.58,6), fur, x, 0.35, z, g);
  // Полоска здоровья над зверем
  const barBg = addMesh(new THREE.PlaneGeometry(1.5,0.13), material(0x341c24), 0, 1.85, 0, g);
  const bar = addMesh(new THREE.PlaneGeometry(1.44,0.08), new THREE.MeshBasicMaterial({color:0xe35d60}), 0, 1.85, 0.01, g);
  g.userData = { id:data.id, hp:data.hp, maxHp:data.maxHp, bar, barBg, targetX:data.x, targetZ:data.z, alive:true, boss };
  enemyMeshes.set(data.id,g); return g;
}
function updateEnemy(data) {
  let g = enemyMeshes.get(data.id); if (!g && data.alive) g = createWolf(data);
  if (!g) return;
  if (data.x !== undefined) { g.userData.targetX = data.x; g.userData.targetZ = data.z; }
  if (data.hp !== undefined) { g.userData.hp = data.hp; g.userData.bar.scale.x = Math.max(0.001,data.hp / (g.userData.maxHp || 100)); g.userData.bar.position.x = -0.72 * (1-data.hp/(g.userData.maxHp||100)); }
  if (data.alive === false) { scene.remove(g); enemyMeshes.delete(data.id); }
}

// ---------- Сетевой режим ----------
const socket = io({ transports:['websocket','polling'], reconnection:true, reconnectionAttempts:Infinity, timeout:10000 });
let playerId = null, playerName = 'Путник', onlineCount = 1;
const remotePlayers = new Map();
const inventory = { crystal:0, wood:0, stone:0, potion:0 };
let hp = 100, xp = 0, level = 1, questStep = 0;
function updateCount(n) { onlineCount = n ?? onlineCount; document.getElementById('players').textContent = `Игроков онлайн: ${onlineCount}`; }
function applyPlayers(state) {
  if (!state) return;
  const active = new Set(Object.keys(state).filter(id => id !== playerId));
  for (const [id, data] of Object.entries(state)) {
    if (id === playerId) continue;
    let remote = remotePlayers.get(id);
    if (!remote) {
      const colors = [0x9b72bb,0x3e9b8d,0xb5784a,0x6c8ec3,0x9b9c52];
      let hash=0; for (const c of id) hash=(hash*31+c.charCodeAt(0))>>>0;
      const model = makeCharacter(colors[hash%colors.length], data.name || 'Игрок'); scene.add(model);
      remote = { model, target:new THREE.Vector3(data.x,0,data.z), rot:data.rot||0 };
      remotePlayers.set(id,remote);
    }
    remote.target.set(data.x,0,data.z); remote.rot = data.rot || 0;
  }
  for (const [id, remote] of remotePlayers) if (!active.has(id)) { scene.remove(remote.model); remotePlayers.delete(id); }
  updateCount(Object.keys(state).length);
}
function applyInventory(data) {
  if (!data) return;
  if (data.inventory) Object.assign(inventory,data.inventory);
  if (Number.isFinite(data.hp)) hp=data.hp;
  if (Number.isFinite(data.xp)) xp=data.xp;
  if (Number.isFinite(data.level)) level=data.level;
  document.getElementById('invCrystal').textContent=inventory.crystal;
  document.getElementById('invWood').textContent=inventory.wood;
  document.getElementById('invStone').textContent=inventory.stone;
  document.getElementById('invPotion').textContent=inventory.potion;
  document.getElementById('hpFill').style.width=`${hp}%`;
  document.getElementById('vitalsText').textContent=`Здоровье: ${hp} · Уровень ${level}`;
  document.getElementById('xpFill').style.width=`${Math.min(100,xp/(level*100)*100)}%`;
  updateQuest();
}
socket.on('connect',()=>{ playerId=socket.id; toast('Связь с игровым сервером установлена'); });
socket.on('welcome',data=>{
  playerId=data.id; playerName=data.name; document.getElementById('playerName').textContent=playerName;
  applyPlayers(data.players); updateCount(data.online);
  if (data.enemies) Object.values(data.enemies).forEach(e=>{ if(e.alive) createWolf(e); });
  if (data.collected) data.collected.forEach(id=>{ const g=resourceMeshes.get(id); if(g){scene.remove(g);resourceMeshes.delete(id);} });
});
socket.on('playersState',applyPlayers);
socket.on('worldState',data=>{
  if(data.players) applyPlayers(data.players); updateCount(data.online);
  if(data.enemies) Object.values(data.enemies).forEach(e=>{ if(e.alive) updateEnemy(e); else updateEnemy({id:e.id,alive:false}); });
  if(data.collected) data.collected.forEach(id=>{ const g=resourceMeshes.get(id); if(g){scene.remove(g);resourceMeshes.delete(id);} });
});
socket.on('playerData',applyInventory);
socket.on('respawn',pos=>{ player.position.set(pos.x,0,pos.z); toast('Ты вернулся к лагерю.'); });
socket.on('resourceCollected',payload=>{
  const id=typeof payload==='string'?payload:payload.id;
  const g=resourceMeshes.get(id); if(g){scene.remove(g);resourceMeshes.delete(id);}
});
socket.on('enemyUpdate',updateEnemy);
socket.on('enemyPositions',list=>list.forEach(updateEnemy));
socket.on('notice',toast);
socket.on('noticeToPlayer',data=>{ if(data.name===playerName) toast(data.text); });
socket.on('systemMessage',addChatLine);
socket.on('chatMessage',addChatLine);
socket.on('disconnect',()=>toast('Связь потеряна. Переподключаемся…'));
socket.on('reconnect',()=>toast('Снова в игре!'));

// ---------- Интерфейс ----------
let toastTimer;
function toast(message) { const el=document.getElementById('toast'); el.textContent=message; el.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove('show'),2500); }
function addChatLine(data) {
  const log=document.getElementById('chatlog'); const line=document.createElement('div'); line.className='chatline';
  if (typeof data==='string') line.textContent=data;
  else { const who=document.createElement('b'); who.textContent=data.name+': '; line.append(who,document.createTextNode(data.message)); }
  log.appendChild(line); while(log.children.length>45) log.removeChild(log.firstChild); log.scrollTop=log.scrollHeight;
}
function toggleWindow(name) {
  const el=document.getElementById(name); const opening=!el.classList.contains('open');
  document.querySelectorAll('.window').forEach(w=>w.classList.remove('open')); if(opening) el.classList.add('open');
}
document.querySelectorAll('[data-window]').forEach(btn=>btn.addEventListener('click',()=>toggleWindow(btn.dataset.window)));
document.querySelectorAll('[data-close]').forEach(btn=>btn.addEventListener('click',()=>document.getElementById(btn.dataset.close).classList.remove('open')));
const guidePages = [
  ['Добро пожаловать на остров Последний свет. Я Мирон, проводник. Здесь опасно, но ты не один: другие игроки находятся в том же мире.','Начало'],
  ['Двигайся левым джойстиком. Толкай его вверх, чтобы идти вперёд. На компьютере используй W, A, S, D. Поверни камеру свайпом по правой части экрана.','Движение и камера'],
  ['Подойди ко мне у костра и нажми E. Затем ищи голубые кристаллы памяти. Подойди к кристаллу и нажми E, чтобы собрать его.','Первое задание'],
  ['Кнопка РЮКЗАК показывает ресурсы. Из дерева и кристаллов можно создавать зелья. Карта показывает лагеря, рудник, руины, лес и маяк.','Рюкзак и карта'],
  ['Кнопка УДАР или F атакует ближайшего врага. БЕГ или Shift ускоряет движение. Игроков онлайн показывает, сколько путников сейчас подключено. Удачи!','Бой и мультиплеер']
];
let guidePage=0;
function showGuidePage(){const [t,label]=guidePages[guidePage];document.getElementById('guideText').textContent=t;document.getElementById('guideCount').textContent=`${label} · Шаг ${guidePage+1} из ${guidePages.length}`;document.getElementById('guideFill').style.width=`${(guidePage+1)/guidePages.length*100}%`;document.getElementById('guidePrev').disabled=guidePage===0;document.getElementById('guideNext').textContent=guidePage===guidePages.length-1?'Повторить':'Далее';}
document.getElementById('guidePrev').addEventListener('click',()=>{guidePage=Math.max(0,guidePage-1);showGuidePage();});
document.getElementById('guideNext').addEventListener('click',()=>{guidePage=(guidePage+1)%guidePages.length;showGuidePage();});
document.getElementById('guideDone').addEventListener('click',()=>document.getElementById('guide').classList.remove('open'));
showGuidePage();

document.getElementById('craftBtn').addEventListener('click',()=>socket.emit('craftPotion'));
document.getElementById('usePotionBtn').addEventListener('click',()=>socket.emit('usePotion'));
document.getElementById('chatform').addEventListener('submit',e=>{e.preventDefault();const input=document.getElementById('chatinput');const text=input.value.trim();if(text){socket.emit('chatMessage',text);input.value='';input.blur();}});
async function enterFullscreen(){try{if(!document.fullscreenElement){const root=document.documentElement;if(root.requestFullscreen)await root.requestFullscreen({navigationUI:'hide'});else if(root.webkitRequestFullscreen)root.webkitRequestFullscreen();else toast('Полный экран недоступен в этом браузере. Открой меню браузера и выбери «На весь экран».');}else{await document.exitFullscreen();}}catch(e){toast('Браузер не разрешил полный экран. Попробуй меню браузера.');}}
document.getElementById('fullBtn').addEventListener('click',enterFullscreen);
document.getElementById('mobileFullBtn').addEventListener('click',enterFullscreen);


// ---------- Задания, сбор и бой ----------
function updateQuest() {
  if (questStep === 1 && inventory.crystal >= 3) questStep = 2;
  const q = [
    ['Задание: поговори с проводником','Подойди к человеку в жёлтой куртке и нажми E.'],
    [`Задание: собери 3 кристалла памяти (${Math.min(3,inventory.crystal)}/3)`,'Кристаллы светятся голубым. Открывай рюкзак, чтобы смотреть ресурсы.'],
    ['Задание: вернись к проводнику','Отнеси три осколка к костру.'],
    ['Глава 1 завершена','Сигнал маяка снова звучит. Исследуй новые области острова!']
  ][questStep];
  document.getElementById('quest').textContent=q[0]; document.getElementById('progress').textContent=q[1];
}
function interact() {
  const d=player.position.distanceTo(npc.position);
  if (questStep===0 && d<5) { questStep=1; toast('Проводник: «Маяк снова подал сигнал. Найди три осколка памяти.»'); updateQuest(); return; }
  if (questStep===2 && d<5) { questStep=3; toast('Глава 1 завершена! Дорога к маяку открыта.'); updateQuest(); return; }
  const near = [...resourceMeshes.entries()].map(([id,g])=>({id,g,d:Math.hypot(player.position.x-g.position.x,player.position.z-g.position.z)})).filter(r=>r.d<4.4).sort((a,b)=>a.d-b.d)[0];
  if (near) { socket.emit('collectResource',near.id); toast('Подбираем ресурс…'); return; }
  if (d<7) { document.getElementById('guide').classList.add('open'); showGuidePage(); toast('Мирон открыл журнал подсказок.'); return; }
  toast('Подойди ближе к персонажу или ресурсу.');
}
function attack() {
  const nearest=[...enemyMeshes.entries()].map(([id,g])=>({id,g,d:Math.hypot(player.position.x-g.position.x,player.position.z-g.position.z)})).filter(e=>e.d<5.3).sort((a,b)=>a.d-b.d)[0];
  if(!nearest){toast('Враг слишком далеко. Подойди ближе.');return;}
  socket.emit('attackEnemy',nearest.id); player.userData.sword.visible=true; player.userData.attackUntil=performance.now()+320;
}
window.addEventListener('keydown',e=>{
  if (e.target instanceof HTMLInputElement) return;
  keys[e.code]=true;
  if(e.code==='KeyE') interact(); if(e.code==='KeyF') attack();
  if(e.code==='KeyI') toggleWindow('inventory'); if(e.code==='KeyG') toggleWindow('guide');
  if(e.code==='Enter'){toggleWindow('chat');setTimeout(()=>document.getElementById('chatinput').focus(),0);}
  if(e.code==='ShiftLeft'||e.code==='ShiftRight') running=true;
});
window.addEventListener('keyup',e=>{keys[e.code]=false;if(e.code.startsWith('Shift'))running=false;});

// ---------- Управление: ПК и телефон ----------
const keys={}, joy={x:0,y:0}; let running=false;
let yaw=0,pitch=0.18,lookPointer=null,lastLookX=0,lastLookY=0;
const stick=document.getElementById('stick'), nub=document.getElementById('nub'), lookArea=document.getElementById('lookArea');
stick.addEventListener('pointerdown',e=>{ e.preventDefault(); stick.setPointerCapture(e.pointerId); });
stick.addEventListener('pointermove',e=>{
  if(!stick.hasPointerCapture(e.pointerId)) return;
  const r=stick.getBoundingClientRect(), dx=e.clientX-(r.left+r.width/2), dy=e.clientY-(r.top+r.height/2);
  const len=Math.min(46,Math.hypot(dx,dy)), a=Math.atan2(dy,dx);
  joy.x=Math.cos(a)*len/46; joy.y=Math.sin(a)*len/46;
  nub.style.transform=`translate(${joy.x*38}px,${joy.y*38}px)`;
});
function releaseStick(){joy.x=0;joy.y=0;nub.style.transform='translate(0,0)';}
stick.addEventListener('pointerup',releaseStick);stick.addEventListener('pointercancel',releaseStick);stick.addEventListener('lostpointercapture',releaseStick);
lookArea.addEventListener('pointerdown',e=>{e.preventDefault();lookPointer=e.pointerId;lastLookX=e.clientX;lastLookY=e.clientY;lookArea.setPointerCapture(e.pointerId);});
lookArea.addEventListener('pointermove',e=>{
  if(lookPointer!==e.pointerId)return;
  const dx=e.clientX-lastLookX,dy=e.clientY-lastLookY; lastLookX=e.clientX;lastLookY=e.clientY;
  yaw+=dx*0.0052; pitch=Math.max(-0.12,Math.min(0.72,pitch+dy*0.0032));
});
function stopLook(e){if(lookPointer===e.pointerId)lookPointer=null;}
lookArea.addEventListener('pointerup',stopLook);lookArea.addEventListener('pointercancel',stopLook);lookArea.addEventListener('lostpointercapture',()=>lookPointer=null);
let mouseDown=false,lastMouseX=0,lastMouseY=0;
renderer.domElement.addEventListener('pointerdown',e=>{ if(e.pointerType==='mouse' && e.button===2){mouseDown=true;lastMouseX=e.clientX;lastMouseY=e.clientY;} });
window.addEventListener('pointerup',()=>mouseDown=false);
renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());
window.addEventListener('mousemove',e=>{
  if(document.pointerLockElement===renderer.domElement){yaw+=e.movementX*0.003;pitch=Math.max(-0.12,Math.min(0.72,pitch+e.movementY*0.002));}
  else if(mouseDown){yaw+=(e.clientX-lastMouseX)*0.005;pitch=Math.max(-0.12,Math.min(0.72,pitch+(e.clientY-lastMouseY)*0.003));lastMouseX=e.clientX;lastMouseY=e.clientY;}
});
renderer.domElement.addEventListener('click',()=>{if(matchMedia('(pointer:fine)').matches && !document.pointerLockElement) renderer.domElement.requestPointerLock?.();});
document.getElementById('interactBtn').addEventListener('click',interact);
document.getElementById('attackBtn').addEventListener('click',attack);
const runBtn=document.getElementById('runBtn');runBtn.addEventListener('pointerdown',e=>{e.preventDefault();running=true;});['pointerup','pointercancel','lostpointercapture'].forEach(ev=>runBtn.addEventListener(ev,()=>running=false));

// ---------- Интерактивная карта острова ----------
const mapCanvas=document.getElementById('worldMap');
const mapCtx=mapCanvas.getContext('2d');
const mapPlaces=[
  {x:0,z:0,name:'Пристань',emoji:'🔥',color:'#ffb65c'},
  {x:42,z:-52,name:'Сосновый хребет',emoji:'🌲',color:'#7fe0a0'},
  {x:-86,z:38,name:'Старый рудник',emoji:'⛏️',color:'#d3c4a5'},
  {x:-69,z:-73,name:'Руины обсерватории',emoji:'🏛️',color:'#d1b8ff'},
  {x:96,z:-91,name:'Маяк',emoji:'✦',color:'#8de7ff'},
  {x:91,z:48,name:'Пустошь эх',emoji:'☠️',color:'#ff7777'}
];
function mapPoint(x,z){return {x:(x+155)/310*mapCanvas.width,y:(z+155)/310*mapCanvas.height};}
function drawMap(){
  if(!document.getElementById('map').classList.contains('open'))return;
  const c=mapCtx,w=mapCanvas.width,h=mapCanvas.height;c.clearRect(0,0,w,h);
  const bg=c.createLinearGradient(0,0,w,h);bg.addColorStop(0,'#173f48');bg.addColorStop(1,'#102a34');c.fillStyle=bg;c.fillRect(0,0,w,h);
  // Coastline / island silhouette
  c.beginPath();c.moveTo(80,75);c.lineTo(510,48);c.lineTo(660,170);c.lineTo(640,480);c.lineTo(490,570);c.lineTo(150,550);c.lineTo(42,390);c.closePath();c.fillStyle='#456b4b';c.fill();c.strokeStyle='#a6d6b0';c.lineWidth=8;c.stroke();
  // Roads
  c.lineCap='round';c.lineJoin='round';c.strokeStyle='#c6ae83';c.lineWidth=17;c.beginPath();let a=mapPoint(0,0),b=mapPoint(-86,38),d=mapPoint(-69,-73),e=mapPoint(96,-91),f=mapPoint(91,48),g=mapPoint(42,-52);c.moveTo(a.x,a.y);c.lineTo(g.x,g.y);c.lineTo(e.x,e.y);c.moveTo(a.x,a.y);c.lineTo(f.x,f.y);c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.moveTo(a.x,a.y);c.lineTo(d.x,d.y);c.stroke();
  // Grid
  c.strokeStyle='#d5f2ff18';c.lineWidth=1;for(let i=1;i<10;i++){c.beginPath();c.moveTo(i*w/10,0);c.lineTo(i*w/10,h);c.stroke();c.beginPath();c.moveTo(0,i*h/10);c.lineTo(w,i*h/10);c.stroke();}
  mapPlaces.forEach(p=>{const q=mapPoint(p.x,p.z);c.beginPath();c.arc(q.x,q.y,17,0,Math.PI*2);c.fillStyle=p.color;c.fill();c.strokeStyle='#08131c';c.lineWidth=4;c.stroke();c.font='bold 22px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#08131c';c.fillText(p.emoji,q.x,q.y+1);c.font='bold 17px system-ui';c.fillStyle='#f2f7ff';c.textAlign='left';c.fillText(p.name,q.x+23,q.y+5);});
  // Player marker and heading
  const me=mapPoint(player.position.x,player.position.z);c.save();c.translate(me.x,me.y);c.rotate(player.rotation.y);c.beginPath();c.moveTo(0,-22);c.lineTo(15,15);c.lineTo(0,9);c.lineTo(-15,15);c.closePath();c.fillStyle='#50caff';c.fill();c.strokeStyle='#fff';c.lineWidth=4;c.stroke();c.restore();
  c.fillStyle='#e9f7ff';c.font='bold 18px system-ui';c.textAlign='left';c.fillText('N ↑',18,28);
}
mapCanvas.addEventListener('click',e=>{const r=mapCanvas.getBoundingClientRect();const x=(e.clientX-r.left)/r.width*mapCanvas.width,z=(e.clientY-r.top)/r.height*mapCanvas.height;const wx=x/mapCanvas.width*310-155,wz=z/mapCanvas.height*310-155;const nearest=mapPlaces.map(p=>({...p,d:Math.hypot(p.x-wx,p.z-wz)})).sort((a,b)=>a.d-b.d)[0];toast(nearest.d<28?`${nearest.name}: ${nearest.name==='Пустошь эх'?'опасно, здесь бродит Страж.':'Отметка на карте острова.'}`:'Неизведанная часть острова.');});

// ---------- Игровой цикл ----------
let lastFrame=performance.now(),lastSend=0,elapsed=0,lastMapDraw=0;
function getZone(x,z){
  if(Math.hypot(x-96,z+91)<28)return 'Маяк';
  if(x>62&&z>20)return 'Пустошь эх';
  if(x<-65&&z>18)return 'Старый рудник';
  if(x<-50&&z<-48)return 'Руины обсерватории';
  if(x>20&&z<-20)return 'Сосновый хребет';
  if(Math.hypot(x,z)<38)return 'Пристань';
  return 'Дикий остров';
}
function animate(now){
  requestAnimationFrame(animate);
  const dt=Math.min(0.05,(now-lastFrame)/1000); lastFrame=now; elapsed+=dt;
  const forward=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0)-joy.y;
  // Камера смотрит на остров с южной стороны: инвертируем горизонтальную ось, чтобы вправо на экране означало вправо для игрока.
  const sideways=(keys.KeyA||keys.ArrowLeft?1:0)-(keys.KeyD||keys.ArrowRight?1:0)-joy.x;
  const len=Math.hypot(forward,sideways); let f=forward,s=sideways;
  if(len>1){f/=len;s/=len;}
  const speed=running?9.2:5.1;
  const dx=(Math.sin(yaw)*f+Math.cos(yaw)*s)*speed*dt;
  const dz=(Math.cos(yaw)*f-Math.sin(yaw)*s)*speed*dt;
  player.position.x=THREE.MathUtils.clamp(player.position.x+dx,-148,148);
  player.position.z=THREE.MathUtils.clamp(player.position.z+dz,-148,148);
  if(Math.hypot(dx,dz)>0.001) player.rotation.y=Math.atan2(dx,dz);
  // Плавное следование камеры
  const cameraTarget=new THREE.Vector3(player.position.x-Math.sin(yaw)*8.2,4.0+pitch*5.0,player.position.z-Math.cos(yaw)*8.2);
  camera.position.lerp(cameraTarget,1-Math.pow(0.001,dt));
  camera.lookAt(player.position.x,1.35,player.position.z);
  // Плавное движение остальных игроков
  for(const remote of remotePlayers.values()){
    remote.model.position.lerp(remote.target,1-Math.pow(0.008,dt));
    remote.model.rotation.y=THREE.MathUtils.lerp(remote.model.rotation.y,remote.rot,1-Math.pow(0.01,dt));
  }
  for(const g of enemyMeshes.values()){
    g.position.x=THREE.MathUtils.lerp(g.position.x,g.userData.targetX,1-Math.pow(0.025,dt));
    g.position.z=THREE.MathUtils.lerp(g.position.z,g.userData.targetZ,1-Math.pow(0.025,dt));
    g.rotation.y=Math.atan2(player.position.x-g.position.x,player.position.z-g.position.z);
  }
  if(player.userData.attackUntil && now>player.userData.attackUntil){player.userData.sword.visible=false;player.userData.attackUntil=0;}
  guideMarker.rotation.z+=dt*1.2; fireLight.intensity=3.5+Math.sin(now*0.009)*0.7;
  fireFlames.forEach((flame,i)=>{flame.scale.y=0.8+Math.sin(now*0.012+i)*0.25;flame.rotation.z=Math.sin(now*0.01+i)*0.12;});
  beacon.intensity=2+Math.sin(now*0.002)*0.65;
  document.getElementById('zoneLabel').textContent=`Сектор: ${getZone(player.position.x,player.position.z)}`;
  if(now-lastMapDraw>220){drawMap();lastMapDraw=now;}
  if(now-lastSend>90){socket.emit('move',{x:player.position.x,z:player.position.z,rot:player.rotation.y});lastSend=now;}
  renderer.render(scene,camera);
}
updateQuest();
requestAnimationFrame(animate);
window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio||1,matchMedia('(pointer:coarse)').matches?1.6:2));});
