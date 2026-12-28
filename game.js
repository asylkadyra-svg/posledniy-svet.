import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { io } from 'https://cdn.socket.io/4.7.5/socket.io.esm.min.js';

// ---------- Сцена и рендер ----------
const scene = new THREE.Scene();
const worldColliders=[];
const cameraBlockers=[];
const cameraCollisionRay=new THREE.Raycaster();
scene.background = new THREE.Color(0xc7b18f);
scene.fog = new THREE.Fog(0xc7b18f, 48, 190);
const camera = new THREE.PerspectiveCamera(66, innerWidth / innerHeight, 0.1, 500);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, matchMedia('(pointer:coarse)').matches ? 1.6 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
document.body.insertBefore(renderer.domElement, document.body.firstChild);

const hemi = new THREE.HemisphereLight(0xd8f1ff, 0x40503a, 1.85);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe4bd, 2.65);
const sunDisc=new THREE.Mesh(new THREE.SphereGeometry(6.5,20,16),new THREE.MeshBasicMaterial({color:0xffd58a,fog:false}));scene.add(sunDisc);
sun.position.set(-45, 75, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -145; sun.shadow.camera.right = 145;
sun.shadow.camera.top = 145; sun.shadow.camera.bottom = -145;
scene.add(sun);
const fillLight = new THREE.DirectionalLight(0x8dbbdc, 0.65);
fillLight.position.set(45, 25, -55); scene.add(fillLight);
// Звёздное небо: звёзды появляются плавно в ночной фазе суток.
const starPositions = new Float32Array(420 * 3);
for (let i = 0; i < 420; i++) {
  const a = Math.random() * Math.PI * 2, y = 45 + Math.random() * 150, r = 210;
  starPositions[i * 3] = Math.cos(a) * r;
  starPositions[i * 3 + 1] = y;
  starPositions[i * 3 + 2] = Math.sin(a) * r;
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xd9edff, size: 1.15, transparent: true, opacity: 0, sizeAttenuation: false }));
scene.add(stars);
const nightMoon = addNightMoon();
function addNightMoon() {
  const moon = new THREE.Mesh(new THREE.SphereGeometry(5.2, 20, 16), new THREE.MeshBasicMaterial({ color: 0xe0edff, transparent: true, opacity: 0 }));
  moon.position.set(-115, 92, -145); scene.add(moon); return moon;
}


const material = (color, roughness = 0.9, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
const mats = {
  grass: material(0x4f9142), darkGrass: material(0x3c7134), path: material(0xb49a78),
  wood: material(0x67492f), woodLight: material(0x987047), stone: material(0x68736f),
  roof: material(0x493b34), water: material(0x286d85, 0.28, { metalness: 0.12 }),
  crystal: material(0x60d9eb, 0.24, { emissive: 0x145c6a, metalness: 0.38 }),
  bark: material(0x60432e), leaves: material(0x2a573e), leaves2: material(0x376a49)
};

// Процедурная текстура травы: добавляет мелкую фактуру без загрузки тяжёлых картинок.
const grassCanvas=document.createElement('canvas');grassCanvas.width=256;grassCanvas.height=256;
const grassCtx=grassCanvas.getContext('2d');grassCtx.fillStyle='#5d9948';grassCtx.fillRect(0,0,256,256);
let grassSeed=9182;for(let i=0;i<5200;i++){grassSeed=(grassSeed*16807)%2147483647;const x=grassSeed%256;grassSeed=(grassSeed*16807)%2147483647;const y=grassSeed%256;const v=grassSeed%3;grassCtx.fillStyle=['rgba(220,239,159,.22)','rgba(24,67,25,.18)','rgba(245,228,172,.14)'][v];grassCtx.fillRect(x,y,1+(grassSeed%3),1);}
const grassTexture=new THREE.CanvasTexture(grassCanvas);grassTexture.wrapS=grassTexture.wrapT=THREE.RepeatWrapping;grassTexture.repeat.set(28,28);grassTexture.anisotropy=8;mats.grass.map=grassTexture;mats.grass.color.set(0xffffff);mats.grass.needsUpdate=true;

function addMesh(geometry, mat, x, y, z, parent = scene) {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
}
function makeBox(x, y, z, sx, sy, sz, color, parent = scene) {
  return addMesh(new THREE.BoxGeometry(sx, sy, sz), typeof color === 'number' ? material(color) : color, x, y, z, parent);
}

// ---------- Большой остров и ориентиры ----------
const ground = addMesh(new THREE.PlaneGeometry(420, 420), mats.grass, 0, -0.15, 0);
ground.rotation.x = -Math.PI / 2;
// Вода вокруг берега. Земля заканчивается резкой линией, а водная плоскость расположена ниже.
const water = addMesh(new THREE.PlaneGeometry(660, 660), mats.water, 0, -0.42, 0);
water.rotation.x = -Math.PI / 2;
// Холмы
for (const h of [
  [-112, 1.5, -92, 26, 4, 22], [-94, 2.2, -108, 23, 5, 18], [105, 2, -98, 30, 4, 24],
  [115, 3, 65, 28, 6, 30], [-118, 1.7, 82, 25, 4, 23], [60, 1.1, 100, 34, 3, 24]
]) {
  const hill = addMesh(new THREE.SphereGeometry(1, 16, 10), material(0x82905b), h[0], h[1], h[2]);
  hill.scale.set(h[3], h[4], h[5]); cameraBlockers.push(hill); addCollider(h[0],h[2],Math.min(h[3],h[5])*.58, h[1]+h[4]);
}
// Дополнительные мягкие холмы и скальные гряды формируют силуэт большого острова.
for (const h of [
  [-145,1.8,-25,34,5,25],[-132,2.2,118,30,6,34],[142,2.6,-35,32,7,28],
  [138,2.0,125,38,5,30],[-45,1.2,145,42,3.8,25],[42,1.4,154,38,4.2,26],
  [-150,2.4,-145,38,6,32],[145,2.2,-150,40,5,30],[-15,1.1,-150,48,3.5,24]
]) { const hill=addMesh(new THREE.SphereGeometry(1,18,12),material(0x89945e),h[0],h[1],h[2]); hill.scale.set(h[3],h[4],h[5]); cameraBlockers.push(hill); addCollider(h[0],h[2],Math.min(h[3],h[5])*.58,h[1]+h[4]); }
// Дороги между ключевыми зонами
function pathSegment(x, z, width, length, angle = 0) {
  const p = addMesh(new THREE.PlaneGeometry(width, length), mats.path, x, -0.045, z);
  p.rotation.x = -Math.PI / 2; p.rotation.z = angle; return p;
}
pathSegment(1, -29, 8, 92, -0.1);
pathSegment(20, -68, 7, 68, 0.58);
pathSegment(-43, -25, 6, 78, -0.75);
pathSegment(46, 22, 6, 72, 0.8);

function addCollider(x,z,r,height=2.0){worldColliders.push({x,z,r,height});}
function tree(x, z, scale = 1, colorIndex = 0) {
  addCollider(x,z,0.72*scale,4.8*scale);
  const g = new THREE.Group(); scene.add(g); g.position.set(x, 0, z); g.scale.setScalar(scale); cameraBlockers.push(g);
  addMesh(new THREE.CylinderGeometry(0.18, 0.29, 2.5, 7), mats.bark, 0, 1.25, 0, g);
  for (let i = 0; i < 3; i++) {
    addMesh(new THREE.ConeGeometry(1.45 - i * 0.2, 2.65, 7), colorIndex ? mats.leaves2 : mats.leaves, 0, 2.45 + i * 0.72, 0, g);
  }
  return g;
}
// Лесные массивы — оставляем свободные площадки у лагеря и построек.
let seed = 8731;
function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
for (let i = 0; i < 360; i++) {
  const x = (rand() - 0.5) * 380, z = (rand() - 0.5) * 380;
  const nearCamp = Math.hypot(x + 4, z - 4) < 24;
  const nearTown = Math.hypot(x + 13, z + 8) < 17;
  const nearLighthouse = Math.hypot(x - 93, z + 86) < 16;
  if (!nearCamp && !nearTown && !nearLighthouse) tree(x, z, 0.68 + rand() * 0.72, rand() > 0.5 ? 1 : 0);
}
// Камни и обломки
for (let i = 0; i < 120; i++) {
  const x = (rand() - 0.5) * 380, z = (rand() - 0.5) * 380;
  if (Math.hypot(x + 4, z - 4) < 15) continue;
  const r = 0.45 + rand() * 1.8;
  const rock = addMesh(new THREE.DodecahedronGeometry(r, 0), mats.stone, x, r * 0.45, z); cameraBlockers.push(rock);
  addCollider(x,z,r*.55,Math.max(0.35,r*1.25));
  rock.scale.y = 0.55 + rand() * 0.5; rock.rotation.set(rand(), rand(), rand());
}

// Небольшие пучки травы и полевые цветы — много деталей при небольшом числе draw calls.
const tuftGeometry=new THREE.ConeGeometry(0.12,0.52,4);const tuftMaterial=new THREE.MeshStandardMaterial({color:0x83a85d,roughness:1});
const tufts=new THREE.InstancedMesh(tuftGeometry,tuftMaterial,720);const tuftDummy=new THREE.Object3D();let tuftCount=0;
for(let i=0;i<720;i++){const x=(rand()-.5)*390,z=(rand()-.5)*390;if(Math.hypot(x+4,z-4)<22)continue;tuftDummy.position.set(x,0.16,z);tuftDummy.rotation.set(0,rand()*Math.PI,0);const sc=.35+rand()*.8;tuftDummy.scale.set(sc,sc,sc);tuftDummy.updateMatrix();tufts.setMatrixAt(tuftCount++,tuftDummy.matrix);}
tufts.count=tuftCount;tufts.instanceMatrix.needsUpdate=true;scene.add(tufts);

// Детали окружения: кусты, цветы, каменная окантовка троп и фонари.
const bushGeo=new THREE.DodecahedronGeometry(0.62,1), bushMat=new THREE.MeshStandardMaterial({color:0x3f7045,roughness:1});
const bushes=new THREE.InstancedMesh(bushGeo,bushMat,210), bushDummy=new THREE.Object3D();
for(let i=0;i<210;i++){let x=(rand()-.5)*390,z=(rand()-.5)*390;if(Math.hypot(x+4,z-4)<19||Math.hypot(x+13,z+8)<14) {i--;continue;} bushDummy.position.set(x,.42,z);bushDummy.rotation.set(rand(),rand()*6,rand());const sc=.55+rand()*.9;bushDummy.scale.set(sc*.95,sc*.7,sc);bushDummy.updateMatrix();bushes.setMatrixAt(i,bushDummy.matrix);}
bushes.castShadow=true;bushes.receiveShadow=true;scene.add(bushes);
const flowerGeo=new THREE.SphereGeometry(.13,7,6), flowerMats=[0xffc2a1,0xf8e58d,0xc8b5ff].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:.85}));
for(let k=0;k<flowerMats.length;k++){
  const flowers=new THREE.InstancedMesh(flowerGeo,flowerMats[k],48), dummy=new THREE.Object3D();
  for(let i=0;i<48;i++){const x=(rand()-.5)*380,z=(rand()-.5)*380;if(Math.hypot(x+4,z-4)<20){i--;continue;}dummy.position.set(x,.36,z);dummy.scale.set(.8,.8,.8);dummy.rotation.y=rand()*6;dummy.updateMatrix();flowers.setMatrixAt(i,dummy.matrix);}
  scene.add(flowers);
}
const pathStoneGeo=new THREE.DodecahedronGeometry(.34,0),pathStoneMat=new THREE.MeshStandardMaterial({color:0xb3a18a,roughness:1});
const pathStones=new THREE.InstancedMesh(pathStoneGeo,pathStoneMat,190), stoneDummy=new THREE.Object3D();
for(let i=0;i<190;i++){
  const segment=i%4, t=rand(), side=(rand()-.5)*7.8;let x,z;
  if(segment===0){x=side+1;z=-75+t*92;}else if(segment===1){x=1+t*39;z=-68+t*50+side;}else if(segment===2){x=-8-t*78;z=-6+t*42+side;}else{x=16+t*53;z=10+t*31+side;}
  stoneDummy.position.set(x,.12,z);stoneDummy.rotation.set(rand(),rand(),rand());stoneDummy.scale.set(1+rand(),.45+rand()*.3,1+rand());stoneDummy.updateMatrix();pathStones.setMatrixAt(i,stoneDummy.matrix);
}
scene.add(pathStones);

function addLantern(x,z){
  const g=new THREE.Group();scene.add(g);g.position.set(x,0,z);
  addMesh(new THREE.CylinderGeometry(.09,.13,2.5,7),mats.wood,0,1.25,0,g);
  addMesh(new THREE.BoxGeometry(.58,.12,.58),mats.woodLight,0,2.48,0,g);
  addMesh(new THREE.BoxGeometry(.37,.48,.37),new THREE.MeshStandardMaterial({color:0xffd68a,emissive:0xb76a24,emissiveIntensity:.45}),0,2.17,0,g);
  const light=new THREE.PointLight(0xffb65c,0.65,8);light.position.set(0,2.15,0);g.add(light);return light;
}
const lanternLights=[addLantern(-5,10),addLantern(12,-4),addLantern(-20,-5),addLantern(8,-22),addLantern(38,-48),addLantern(-45,35),addLantern(112,-118),addLantern(-112,-104)];
// Декоративные костровые факелы у дорог и городских ворот.
const torchLights=[];
for(const [tx,tz] of [[-8,-24],[18,-32],[42,-55],[-48,24],[-112,-100],[112,-115],[-125,88],[110,108]]){
 const tg=new THREE.Group();scene.add(tg);tg.position.set(tx,0,tz);
 addMesh(new THREE.CylinderGeometry(.09,.15,2.1,7),mats.wood,0,1.05,0,tg);
 addMesh(new THREE.SphereGeometry(.25,8,8),new THREE.MeshBasicMaterial({color:0xffa13b}),0,2.22,0,tg);
 const fl=new THREE.PointLight(0xffa64a,1.1,12);fl.position.set(0,2.1,0);tg.add(fl);torchLights.push(fl);
}

function cabin(x, z, size = 7, color = 0x806246) {
  addCollider(x,z,size*0.48,6.6);
  const g = new THREE.Group(); scene.add(g); g.position.set(x, 0, z); cameraBlockers.push(g);
  makeBox(0, 2, 0, size, 4, size * 0.78, color, g);
  const roof = addMesh(new THREE.ConeGeometry(size * 0.76, 2.65, 4), mats.roof, 0, 5.15, 0, g);
  roof.rotation.y = Math.PI / 4;
  makeBox(0, 1.15, size * 0.4, size * 0.22, 2.3, 0.16, 0x3a2b24, g);
  makeBox(-size * 0.27, 2.55, size * 0.395, 1.15, 0.9, 0.12, 0x8bc2ce, g);
  makeBox(size * 0.27, 2.55, size * 0.395, 1.15, 0.9, 0.12, 0x8bc2ce, g);
  // Рамы окон, ступени, балки и труба делают дома визуально менее пустыми.
  for(const wx of [-size*.27,size*.27]){
    makeBox(wx,2.55,size*.405,1.32,1.06,.10,0x4b3828,g);
    makeBox(wx,2.55,size*.465,.08,1.0,.035,0xd1b183,g);
    makeBox(wx,2.55,size*.465,1.25,.07,.035,0xd1b183,g);
  }
  makeBox(0,.22,size*.48,size*.34,.38,.72,0x8a6946,g);
  makeBox(size*.31,5.8,-size*.2,.65,1.65,.65,0x625447,g);
  makeBox(0,3.9,-size*.395,size*.78,.16,.12,0xb99566,g);
  return g;
}
cabin(-8, -6, 8, 0x79634b); cabin(12, -15, 7, 0x73583e); cabin(-22, 17, 9, 0x806347);
// Новые поселения и ориентиры: домики, сторожевые башни, фермы, мосты и руины.
for (const [x,z,size,col] of [
  [-112,-112,9,0x98704d],[-92,-125,7,0x9d7954],[-132,-82,8,0x876044],
  [112,-126,9,0x9a704c],[132,-102,7,0x8d6548],[126,-58,8,0x9a7951],
  [-126,92,9,0x96724d],[-102,124,8,0x8e6948],[-65,145,7,0x98724d],
  [112,112,9,0x8d6748],[140,82,8,0x98734e],[62,142,7,0x9b7954],
  [35,-132,8,0x8a684b],[-35,-132,7,0x99734d]
]) cabin(x,z,size,col);
function watchTower(x,z){
  addCollider(x,z,2.8,8.4);
  const g=new THREE.Group();scene.add(g);g.position.set(x,0,z);cameraBlockers.push(g);
  makeBox(0,2.5,0,1.0,5,1.0,0x60452f,g);makeBox(0,4.8,0,4.4,.42,4.4,0x775337,g);
  for(const [dx,dz] of [[-1.8,-1.8],[1.8,-1.8],[-1.8,1.8],[1.8,1.8]])makeBox(dx,5.65,dz,.28,1.35,.28,0x68482f,g);
  makeBox(0,6.35,0,4.5,.22,4.5,0x9a7047,g);
  const roof=addMesh(new THREE.ConeGeometry(3.1,2.0,4),mats.roof,0,7.35,0,g);roof.rotation.y=Math.PI/4;
}
watchTower(-145,15);watchTower(150,-12);watchTower(28,150);watchTower(-22,-148);
// Небольшая мельница на южном холме.
const mill=new THREE.Group();scene.add(mill);mill.position.set(72,0,145);
addMesh(new THREE.CylinderGeometry(1.4,2.2,7,8),material(0xd5bd91),0,3.5,0,mill);
addMesh(new THREE.ConeGeometry(2.5,2.2,8),mats.roof,0,8.1,0,mill);
const millHub=new THREE.Group();millHub.position.set(0,6.4,2.1);mill.add(millHub);
for(let i=0;i<4;i++){const blade=makeBox(0,1.8,0,.42,3.8,.16,0xd9c49a,millHub);blade.rotation.z=i*Math.PI/2;}
// Деревянные мосты через ручьи и каменные переходы.
for(const [x,z,rot] of [[-52,86,.35],[58,-84,-.5],[118,34,.2],[-118,-35,-.3]]){
 const bridge=new THREE.Group();scene.add(bridge);bridge.position.set(x,0,z);bridge.rotation.y=rot;
 makeBox(0,.35,0,12,.55,3.6,0x8e6845,bridge);
 for(let i=0;i<7;i++){makeBox(-5.1+i*1.7,.68,-1.55,.18,.7,.18,0x60452f,bridge);makeBox(-5.1+i*1.7,.68,1.55,.18,.7,.18,0x60452f,bridge);}
 makeBox(0,1.1,-1.55,12,.16,.16,0xb18a5d,bridge);makeBox(0,1.1,1.55,12,.16,.16,0xb18a5d,bridge);
}
// Заборы, грядки и небольшие хозяйственные постройки вокруг поселений.
for(const [cx,cz] of [[-112,-112],[112,-126],[-126,92],[112,112],[35,-132]]){
 for(let i=0;i<6;i++){makeBox(cx-7+i*2.8,.55,cz+7, .14,1.1,.14,0x68482f);makeBox(cx-7+i*2.8,.85,cz+7, .16,.12,.16,0xc09a68);}
 makeBox(cx, .18, cz+11, 8,.36,2.2,0x735b3b);
}

// Верстак, ящики, бочки и заборчики лагеря
addCollider(6,5,1.5,1.45); addCollider(-12,4,1.1,1.15);
makeBox(6, 0.7, 5, 2.8, 1.4, 1.2, 0x765333);
makeBox(-12, 0.55, 4, 1.5, 1.1, 1.5, 0x8b673e);
for (let i = 0; i < 6; i++) {
  addCollider(-18+i*1.6,-13,0.55,1.2);
  const barrel = addMesh(new THREE.CylinderGeometry(0.42, 0.48, 1.15, 10), mats.wood, -18 + i * 1.6, 0.58, -13);
  barrel.rotation.z = (i % 2) * 0.08;
}
// Костёр лагеря
addCollider(0,0,2.6,0.72);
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
  addCollider(-69+Math.cos(a)*10,-73+Math.sin(a)*10,1.25,7);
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
addCollider(96,-91,4.2,22);
const lighthouse = new THREE.Group(); scene.add(lighthouse); lighthouse.position.set(96, 0, -91); cameraBlockers.push(lighthouse);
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
  addCollider(x,z,0.5,2.5);
  const post = addMesh(new THREE.CylinderGeometry(0.12, 0.15, 2.5, 7), mats.wood, x, 1.25, z);
  const board = makeBox(x, 2.1, z, 2.8, 0.65, 0.18, 0x745333);
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 64;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#f1dcb7'; ctx.font = 'bold 28px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(txt, 128, 42);
  const tex = new THREE.CanvasTexture(canvas); const label = addMesh(new THREE.PlaneGeometry(2.55, 0.57), new THREE.MeshBasicMaterial({ map: tex, transparent: true }), x, 2.1, z + 0.105);
  return [post, board, label];
}

sign(9, -2, 'МАЯК'); sign(-18, 5, 'РУДНИК'); sign(5, 12, 'ЛЕС');
// Новые игровые точки: торговые площади, вход в подземелье и конюшни.
function marketStall(x,z){const g=new THREE.Group();scene.add(g);g.position.set(x,0,z);cameraBlockers.push(g);addMesh(new THREE.CylinderGeometry(.12,.16,3,7),mats.wood,-2,1.5,0,g);addMesh(new THREE.CylinderGeometry(.12,.16,3,7),mats.wood,2,1.5,0,g);makeBox(0,2.65,0,5,.22,2.4,0x8a6846,g);const awning=makeBox(0,3.15,0,5,.18,2.5,0xb75d46,g);awning.rotation.z=.04;addCollider(x,z,2.2,3.3);}
marketStall(-112,-103);marketStall(112,-116);marketStall(112,105);
// Каменная арка подземелья с подсвеченным входом.
const dungeon=new THREE.Group();scene.add(dungeon);dungeon.position.set(-70,-.05,-73);
addMesh(new THREE.TorusGeometry(5.2,.75,8,16,Math.PI),material(0x514c48),0,4.1,0,dungeon).rotation.z=Math.PI;
const dungeonGlow=new THREE.PointLight(0x69c9e8,1.8,18);dungeonGlow.position.set(0,2,0);dungeon.add(dungeonGlow);
// Каменные шипы и скрытая боковая камера как первые детали подземелья.
for(let i=0;i<7;i++){const spike=addMesh(new THREE.ConeGeometry(.42,1.6,5),material(0x777d82),-4.2+i*1.4,.78,-4.8);spike.rotation.x=Math.PI;}
const secretRoom=new THREE.Group();scene.add(secretRoom);secretRoom.position.set(-82,0,-88);makeBox(0,.2,0,8,.4,8,0x4d5154,secretRoom);for(const [sx,sz] of [[-3,-3],[3,-3],[-3,3],[3,3]])addMesh(new THREE.CylinderGeometry(.28,.38,3,7),material(0x777b78),sx,1.5,sz,secretRoom);addMesh(new THREE.OctahedronGeometry(.8),mats.crystal,0,1.6,0,secretRoom);
// Небольшая конюшня и блочная лошадь как визуальная точка интереса.
const stable=new THREE.Group();scene.add(stable);stable.position.set(70,0,135);makeBox(0,1.8,0,10,3.6,7,0x76583d,stable);makeBox(0,3.9,0,11,.35,8,0x59402f,stable);addCollider(70,135,5.5,4.2);
const horse=new THREE.Group();scene.add(horse);horse.position.set(74,0,130);
const horseMat=material(0x80502f),horseLight=material(0xb67b47),horseDark=material(0x30231d),horseMane=material(0x241c19);
addMesh(new THREE.BoxGeometry(1.25,.82,2.05),horseMat,0,1.22,0,horse);
addMesh(new THREE.BoxGeometry(.72,.76,.72),horseMat,0,1.75,.82,horse);
addMesh(new THREE.BoxGeometry(.58,.42,.78),horseLight,0,1.68,1.38,horse);
addMesh(new THREE.BoxGeometry(.14,.13,.12),horseDark,-.18,1.75,1.77,horse);addMesh(new THREE.BoxGeometry(.14,.13,.12),horseDark,.18,1.75,1.77,horse);
addMesh(new THREE.BoxGeometry(.22,.24,.68),horseMane,0,2.05,.78,horse);addMesh(new THREE.BoxGeometry(.18,.18,.78),horseMane,0,1.15,-1.18,horse);
addMesh(new THREE.BoxGeometry(.92,.20,.92),material(0x493024),0,1.72,-.08,horse);
addMesh(new THREE.BoxGeometry(1.05,.12,.20),material(0xc39a58),0,1.65,.65,horse);
const horseLegs=[];for(const [lx,lz] of [[-.43,-.68],[.43,-.68],[-.43,.68],[.43,.68]]){const leg=new THREE.Group();leg.position.set(lx,.92,lz);horse.add(leg);addMesh(new THREE.BoxGeometry(.23,.88,.25),horseMat,0,-.44,0,leg);addMesh(new THREE.BoxGeometry(.27,.20,.32),horseDark,0,-.84,.035,leg);horseLegs.push(leg);}
horse.userData.legs=horseLegs;horse.userData.walkPhase=0;


// Непроходимая граница острова: глубокая трещина с тёмным дном и отвесными скалами.
// Игрок физически останавливается до обрыва, поэтому перепрыгнуть за край нельзя.
const ravineMat=material(0x171b20,1), cliffMat=material(0x514b43), cliffTopMat=material(0x8a806b);
function boundaryRavine(axis,sign){
 const g=new THREE.Group();scene.add(g);
 if(axis==='x'){g.position.set(sign*174,-7,0);const pit=addMesh(new THREE.PlaneGeometry(22,360),ravineMat,0,0,0,g);pit.rotation.x=-Math.PI/2;
   makeBox(-11,4,0,2,22,360,cliffMat,g);makeBox(11,4,0,2,22,360,cliffMat,g);
   for(let i=0;i<38;i++){const z=-176+i*9.3;for(const side of [-1,1]){const rock=addMesh(new THREE.DodecahedronGeometry(2.2+rand()*2.4,0),i%3?cliffMat:cliffTopMat,side*(10+rand()*2),9+rand()*3,z+(rand()-.5)*3,g);rock.scale.y=1.2+rand();}}
 }else{g.position.set(0,-7,sign*174);const pit=addMesh(new THREE.PlaneGeometry(360,22),ravineMat,0,0,0,g);pit.rotation.x=-Math.PI/2;
   makeBox(0,4,-11,360,22,2,cliffMat,g);makeBox(0,4,11,360,22,2,cliffMat,g);
   for(let i=0;i<38;i++){const x=-176+i*9.3;for(const side of [-1,1]){const rock=addMesh(new THREE.DodecahedronGeometry(2.2+rand()*2.4,0),i%3?cliffMat:cliffTopMat,x+(rand()-.5)*3,9+rand()*3,side*(10+rand()*2),g);rock.scale.y=1.2+rand();}}
 }
}
boundaryRavine('x',-1);boundaryRavine('x',1);boundaryRavine('z',-1);boundaryRavine('z',1);
for(const [x,z,txt] of [[0,-158,'КРАЙ ОСТРОВА'],[0,158,'ОПАСНЫЙ ОБРЫВ'],[-158,0,'ГЛУБОКАЯ ТРЕЩИНА'],[158,0,'ГЛУБОКАЯ ТРЕЩИНА']]){
 const post=addMesh(new THREE.CylinderGeometry(.13,.16,2.6,7),mats.wood,x,1.3,z);
 const board=makeBox(x,2.25,z,4.8,.8,.22,0x5a392b);
 const cv=document.createElement('canvas');cv.width=512;cv.height=96;const cx=cv.getContext('2d');cx.fillStyle='#ffe1ad';cx.font='bold 34px sans-serif';cx.textAlign='center';cx.fillText(txt,256,62);
 addMesh(new THREE.PlaneGeometry(4.5,.72),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(cv),transparent:true}),x,2.25,z+.13);
}

// ---------- Игровой персонаж ----------
function makeLabel(text) {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 64;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = 'rgba(4,14,24,.78)'; ctx.roundRect(4, 4, 248, 56, 16); ctx.fill();
  ctx.fillStyle = '#eaf7ff'; ctx.font = 'bold 25px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(text, 128, 40);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }));
  sprite.scale.set(3.0, 0.75, 1); return sprite;
}
function makeCharacter(color = 0x315c79, name = '') {
  // Более выразительный блочный герой в духе приключенческих sandbox-RPG.
  const g = new THREE.Group();
  const skin = material(0xd6a47e), cloth = material(color), dark = material(0x243344), trim = material(0xd6b36b,0.55,{metalness:0.25});
  const torso = addMesh(new THREE.BoxGeometry(0.95,1.05,0.52), cloth, 0,1.23,0,g);
  const chest = addMesh(new THREE.BoxGeometry(0.62,0.28,0.055), trim, 0,1.42,0.29,g);
  const belt = addMesh(new THREE.BoxGeometry(0.98,0.14,0.55), dark, 0,0.72,0,g);
  const head = addMesh(new THREE.BoxGeometry(0.68,0.68,0.66), skin, 0,2.12,0.02,g);
  const hair = addMesh(new THREE.BoxGeometry(0.72,0.19,0.7), material(0x493328),0,2.48,0.01,g);
  const eyeMat = new THREE.MeshBasicMaterial({color:0x17212b});
  addMesh(new THREE.BoxGeometry(0.07,0.07,0.025),eyeMat,-0.16,2.18,0.355,g);
  addMesh(new THREE.BoxGeometry(0.07,0.07,0.025),eyeMat,0.16,2.18,0.355,g);
  const pack = addMesh(new THREE.BoxGeometry(0.58,0.72,0.3), mats.woodLight, 0,1.22,-0.39,g);
  addMesh(new THREE.BoxGeometry(0.34,0.12,0.33),trim,0,1.28,-0.57,g);
  const leftArm=new THREE.Group();leftArm.position.set(-0.57,1.63,0);g.add(leftArm);
  addMesh(new THREE.BoxGeometry(0.32,0.78,0.34),cloth,0,-0.34,0,leftArm);
  addMesh(new THREE.BoxGeometry(0.3,0.22,0.32),skin,0,-0.83,0,leftArm);
  const rightArm=new THREE.Group();rightArm.position.set(0.57,1.63,0);g.add(rightArm);
  addMesh(new THREE.BoxGeometry(0.32,0.78,0.34),cloth,0,-0.34,0,rightArm);
  addMesh(new THREE.BoxGeometry(0.3,0.22,0.32),skin,0,-0.83,0,rightArm);
  const leftLeg=new THREE.Group();leftLeg.position.set(-0.25,0.68,0);g.add(leftLeg);
  addMesh(new THREE.BoxGeometry(0.36,0.72,0.39),dark,0,-0.31,0,leftLeg);
  addMesh(new THREE.BoxGeometry(0.4,0.2,0.58),material(0x342d2b),0,-0.72,0.07,leftLeg);
  const rightLeg=new THREE.Group();rightLeg.position.set(0.25,0.68,0);g.add(rightLeg);
  addMesh(new THREE.BoxGeometry(0.36,0.72,0.39),dark,0,-0.31,0,rightLeg);
  addMesh(new THREE.BoxGeometry(0.4,0.2,0.58),material(0x342d2b),0,-0.72,0.07,rightLeg);
  const sword = new THREE.Group(); sword.position.set(0.17,-0.74,0.08); rightArm.add(sword);
  addMesh(new THREE.BoxGeometry(0.13,0.86,0.12), material(0xc8e2ec,0.22,{metalness:0.78}),0,-0.42,0,sword);
  addMesh(new THREE.BoxGeometry(0.38,0.12,0.17), mats.wood,0,-0.78,0,sword);
  addMesh(new THREE.BoxGeometry(0.18,0.25,0.18),trim,0,-0.03,0,sword);
  sword.visible = false;
  if (name) { const tag = makeLabel(name); tag.position.y = 3.18; g.add(tag); }
  g.userData = { body:torso, head, pack, sword, attackUntil:0, leftArm, rightArm, leftLeg, rightLeg, walkPhase:Math.random()*6, chest };
  return g;
}
const player = makeCharacter(0x315c79);
scene.add(player); player.position.set(3, 0, 7);
// Съёмная визуальная броня персонажа.
const armorMesh=new THREE.Group();player.add(armorMesh);
const armorMat=material(0x8a9aa2,.48,{metalness:.42});
addMesh(new THREE.BoxGeometry(1.02,.72,.62),armorMat,0,1.28,0,armorMesh);
addMesh(new THREE.BoxGeometry(.38,.22,.68),material(0xc6a66b,.45,{metalness:.3}),0,1.56,0,armorMesh);
for(const ax of [-.55,.55])addMesh(new THREE.BoxGeometry(.38,.42,.42),armorMat,ax,1.52,0,armorMesh);armorMesh.visible=false;
let armorEquipped=false;
document.getElementById('armorBtn').addEventListener('click',()=>{armorEquipped=!armorEquipped;armorMesh.visible=armorEquipped;document.getElementById('armorStatus').textContent=armorEquipped?'Походная броня':'Без брони';document.getElementById('armorBtn').textContent=armorEquipped?'Снять броню':'Надеть походную броню';sound('tap');});
const npc = makeCharacter(0xb58a43, 'Мирон · Гид'); scene.add(npc); npc.position.set(1, 0, -2);
npc.userData.sword.visible = false;
// Жители деревень: днём работают у рынка, вечером возвращаются к домам, ночью отдыхают.
const villagers=[];
for(const [name,color,homeX,homeZ,workX,workZ] of [
 ['Торговец Борис',0x9b6b43,-110,-112,-112,-103],['Лесоруб Ива',0x4d8b61,112,-126,120,-118],['Кузнец Радан',0x65768d,112,112,112,105],['Фермер Мира',0xb58a62,-126,92,-119,98]
]){const model=makeCharacter(color,name);scene.add(model);model.position.set(homeX,0,homeZ);villagers.push({model,home:new THREE.Vector3(homeX,0,homeZ),work:new THREE.Vector3(workX,0,workZ),phase:Math.random()*5});}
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
  const legs=[];
  for (const x of [-0.25,0.25]) for (const z of [-0.38,0.38]) { const leg=addMesh(new THREE.CylinderGeometry(0.09,0.11,0.58,6), fur, x, 0.35, z, g);legs.push(leg); }
  const tail=addMesh(new THREE.CylinderGeometry(.09,.15,.72,6),fur,0,.93,-.7,g);tail.rotation.x=-.8;
  // Полоска здоровья над зверем
  const barBg = addMesh(new THREE.PlaneGeometry(1.5,0.13), material(0x341c24), 0, 1.85, 0, g);
  const bar = addMesh(new THREE.PlaneGeometry(1.44,0.08), new THREE.MeshBasicMaterial({color:0xe35d60}), 0, 1.85, 0.01, g);
  g.userData = { id:data.id, hp:data.hp, maxHp:data.maxHp, bar, barBg, targetX:data.x, targetZ:data.z, alive:true, boss, legs, tail, walkPhase:Math.random()*5 };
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
let stamina = 100, sprintToggle = false, shiftSprint = false, staminaExhausted = false, mounted = false, audioEnabled = true, audioContext = null, lastFootstep = 0;
let verticalVelocity=0, onGround=true, jumpQueued=false;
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
  playerId=data.id; playerName=data.name; document.getElementById('playerName').textContent=playerName; document.getElementById('accountCurrentName').textContent=playerName;
  applyPlayers(data.players); updateCount(data.online);
  if (data.enemies) Object.values(data.enemies).forEach(e=>{ if(e.alive) createWolf(e); });
  if (data.collected) data.collected.forEach(id=>{ const g=resourceMeshes.get(id); if(g){scene.remove(g);resourceMeshes.delete(id);} });
});
socket.on('accountResult',result=>{
  const status=document.getElementById('accountStatus');status.textContent=result.message||'Готово.';
  status.style.color=result.ok?'#9de5ae':'#ffb0a5';
  if(result.ok&&result.account){playerName=result.account.name;document.getElementById('playerName').textContent=playerName;document.getElementById('accountCurrentName').textContent=playerName;}
  sound(result.ok?'success':'tap');
});
function accountCredentials(){return {username:document.getElementById('accountName').value,password:document.getElementById('accountPassword').value};}
document.getElementById('registerBtn').addEventListener('click',()=>socket.emit('registerAccount',accountCredentials()));
document.getElementById('loginBtn').addEventListener('click',()=>socket.emit('loginAccount',accountCredentials()));
document.getElementById('renameBtn').addEventListener('click',()=>socket.emit('changePlayerName',document.getElementById('renameInput').value));
document.getElementById('saveProgressBtn').addEventListener('click',()=>socket.emit('saveProgress'));
setInterval(()=>{if(socket.connected)socket.emit('saveProgress');},30000);
socket.on('playersState',applyPlayers);
socket.on('worldState',data=>{
  if(data.players) applyPlayers(data.players); updateCount(data.online);
  if(data.enemies) Object.values(data.enemies).forEach(e=>{ if(e.alive) updateEnemy(e); else updateEnemy({id:e.id,alive:false}); });
  if(data.collected) data.collected.forEach(id=>{ const g=resourceMeshes.get(id); if(g){scene.remove(g);resourceMeshes.delete(id);} });
});
socket.on('playerData',applyInventory);
socket.on('respawn',pos=>{ player.position.set(pos.x,0,pos.z); verticalVelocity=0;onGround=true;mounted=false;toast('Ты вернулся к лагерю.'); });
socket.on('resourceCollected',payload=>{
  sound('collect');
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
// Короткие синтезированные звуковые эффекты. Аудио запускается только после действия игрока.
function ensureAudio(){
  if(!audioEnabled)return null;
  try{if(!audioContext)audioContext=new (window.AudioContext||window.webkitAudioContext)();if(audioContext.state==='suspended')audioContext.resume();return audioContext;}catch(e){return null;}
}
function sound(type='tap'){
  const ctx=ensureAudio();if(!ctx)return;
  const now=ctx.currentTime, osc=ctx.createOscillator(), gain=ctx.createGain();
  const settings={tap:[520,0.055,'sine'],send:[680,0.1,'triangle'],collect:[880,0.18,'sine'],attack:[145,0.12,'sawtooth'],step:[95,0.035,'triangle'],success:[740,0.25,'sine'],night:[240,0.2,'sine'],jump:[310,0.11,'triangle']};
  const cfg=settings[type]||settings.tap;osc.type=cfg[2];osc.frequency.setValueAtTime(cfg[0],now);if(type==='collect'||type==='success')osc.frequency.exponentialRampToValueAtTime(cfg[0]*1.45,now+cfg[1]);
  gain.gain.setValueAtTime(type==='step'?0.025:0.055,now);gain.gain.exponentialRampToValueAtTime(0.001,now+cfg[1]);osc.connect(gain);gain.connect(ctx.destination);osc.start(now);osc.stop(now+cfg[1]);
}
function toggleSound(){audioEnabled=!audioEnabled;const label=audioEnabled?'ЗВУК: ВКЛ':'ЗВУК: ВЫКЛ';for(const id of ['soundBtn','mobileSoundBtn']){const b=document.getElementById(id);if(b)b.textContent=label;}if(audioEnabled){sound('success');toast('Звуки включены');}else toast('Звуки выключены');}
document.getElementById('soundBtn').addEventListener('click',toggleSound);
document.getElementById('mobileSoundBtn').addEventListener('click',toggleSound);

function addChatLine(data) {
  const log=document.getElementById('chatlog'); const line=document.createElement('div'); line.className='chatline';
  if (typeof data==='string') line.textContent=data;
  else { const who=document.createElement('b'); who.textContent=data.name+': '; line.append(who,document.createTextNode(data.message)); }
  log.appendChild(line); while(log.children.length>45) log.removeChild(log.firstChild); log.scrollTop=log.scrollHeight;
}
function toggleWindow(name) {
  const el=document.getElementById(name); const opening=!el.classList.contains('open');
  document.querySelectorAll('.window').forEach(w=>w.classList.remove('open'));
  if(opening){el.classList.add('open');document.getElementById('panelShade').classList.add('show');sound('tap');}
  else document.getElementById('panelShade').classList.remove('show');
  // Чат открывается в режиме чтения; экранная клавиатура появится только при касании поля ввода.
}
document.querySelectorAll('[data-window]').forEach(btn=>btn.addEventListener('click',()=>toggleWindow(btn.dataset.window)));
// Сворачивание панели задания и быстрых инструментов.
document.getElementById('questToggle').addEventListener('click',()=>{const p=document.getElementById('questPanel');p.classList.toggle('collapsed');document.getElementById('questToggle').textContent=p.classList.contains('collapsed')?'Развернуть':'Свернуть';});
for(const [buttonId,listId] of [['desktopToolsToggle','desktopToolsList'],['mobileToolsToggle','mobileToolsList']]){document.getElementById(buttonId).addEventListener('click',()=>{const list=document.getElementById(listId);list.classList.toggle('hidden');document.getElementById(buttonId).textContent=list.classList.contains('hidden')?'МЕНЮ ▸':'МЕНЮ ▾';});}
// Клиентская часть отряда: лидер принимает или отклоняет запросы приглашений от участников.
let latestOnline=[];let lastPartyState={party:null,approvals:[],invite:null,online:[]};
function renderParty(data={}){
 lastPartyState={...lastPartyState,...data};data=lastPartyState;
 const summary=document.getElementById('partySummary'),approval=document.getElementById('partyApprovalBox'),invite=document.getElementById('partyInviteBox'),online=document.getElementById('partyOnline');
 const p=data.party;summary.innerHTML='';approval.innerHTML='';invite.innerHTML='';
 if(p){const title=document.createElement('div');title.className='partyMember';title.textContent=`Отряд: ${p.members.length}/4 · Лидер: ${p.leaderName}${p.isLeader?' (ты)':''}`;summary.appendChild(title);for(const m of p.members){const row=document.createElement('div');row.className='partyRow';const name=document.createElement('span');name.textContent=m.name+(m.id===p.leader?' ★':'');name.className=m.id===p.leader?'partyLeader':'partyMember';row.appendChild(name);const lvl=document.createElement('span');lvl.textContent=`Ур. ${m.level}`;row.appendChild(lvl);summary.appendChild(row);}}else{summary.textContent='Ты пока не состоишь в отряде.';}
 for(const req of data.approvals||[]){const row=document.createElement('div');row.className='partyRow';const label=document.createElement('span');label.textContent=`${req.requesterName} просит пригласить ${req.targetName}`;row.appendChild(label);for(const [text,yes] of [['Разрешить',true],['Отклонить',false]]){const b=document.createElement('button');b.textContent=text;b.addEventListener('click',()=>socket.emit('partyApproveRequest',{targetId:req.targetId,approve:yes}));row.appendChild(b);}approval.appendChild(row);}
 if(data.invite){const row=document.createElement('div');row.className='partyRow';const label=document.createElement('span');label.textContent=`${data.invite.leaderName} приглашает тебя в отряд`;row.appendChild(label);const yes=document.createElement('button');yes.textContent='Вступить';yes.addEventListener('click',()=>socket.emit('partyAcceptInvite',{partyId:data.invite.partyId}));row.appendChild(yes);const no=document.createElement('button');no.textContent='Отказаться';no.addEventListener('click',()=>socket.emit('partyDeclineInvite'));row.appendChild(no);invite.appendChild(row);}
 online.innerHTML='';(data.online||latestOnline).filter(x=>x.id!==playerId).forEach(x=>{const row=document.createElement('div');row.className='partyRow';const label=document.createElement('span');label.textContent=`${x.name} · ур. ${x.level}`;row.appendChild(label);const b=document.createElement('button');b.textContent=p&&!p.isLeader?'Попросить лидера':'Пригласить';b.disabled=!!(p&&p.members.length>=4);b.addEventListener('click',()=>socket.emit('partyInviteRequest',{targetId:x.id}));row.appendChild(b);online.appendChild(row);});if(!online.children.length){const empty=document.createElement('div');empty.className='hint';empty.textContent='Пока нет других игроков онлайн.';online.appendChild(empty);}
}
socket.on('onlinePlayers',list=>{latestOnline=Array.isArray(list)?list:[];renderParty({online:latestOnline});});socket.on('partyState',renderParty);socket.on('partyInvite',data=>{renderParty({invite:data});toast(`Приглашение в отряд от ${data.leaderName}`);});socket.on('partyApprovalRequest',data=>{toast(`${data.requesterName} просит разрешить приглашение ${data.targetName}.`);});
document.getElementById('partyCreate').addEventListener('click',()=>socket.emit('partyCreate'));document.getElementById('partyLeave').addEventListener('click',()=>socket.emit('partyLeave'));

document.querySelectorAll('button').forEach(btn=>btn.addEventListener('pointerdown',()=>ensureAudio(),{passive:true}));
document.querySelectorAll('[data-close]').forEach(btn=>btn.addEventListener('click',()=>{document.getElementById(btn.dataset.close).classList.remove('open');document.getElementById('panelShade').classList.remove('show');}));
document.getElementById('panelShade').addEventListener('click',()=>{document.querySelectorAll('.window').forEach(w=>w.classList.remove('open'));document.getElementById('panelShade').classList.remove('show');});
const guidePages = [
  ['Добро пожаловать на остров Последний свет. Я Мирон, проводник. Здесь опасно, но ты не один: другие игроки находятся в том же мире.','Начало'],
  ['Двигайся левым джойстиком: вверх — вперёд, вправо — вправо. На ПК используй W, A, S, D. Поверни камеру свайпом вправо по правой половине экрана. Нажми Space на ПК или ПРЫЖОК на телефоне, чтобы перепрыгнуть низкое препятствие.','Движение, камера и прыжок'],
  ['Подойди ко мне у костра и нажми E. Затем ищи голубые кристаллы памяти. Подойди к кристаллу и нажми E, чтобы собрать его.','Первое задание'],
  ['Кнопка РЮКЗАК показывает ресурсы. Из дерева и кристаллов можно создавать зелья. Карта показывает лагеря, рудник, руины, лес и маяк.','Рюкзак и карта'],
  ['Кнопка УДАР или F атакует ближайшего врага. Нажми БЕГ один раз, затем двигайся — режим спринта включится. Выносливость восстанавливается, когда ты идёшь или стоишь. Игроков онлайн показывает число подключённых путников. Удачи!','Бой и мультиплеер']
];
let guidePage=0;
function showGuidePage(){const [t,label]=guidePages[guidePage];document.getElementById('guideText').textContent=t;document.getElementById('guideCount').textContent=`${label} · Шаг ${guidePage+1} из ${guidePages.length}`;document.getElementById('guideFill').style.width=`${(guidePage+1)/guidePages.length*100}%`;document.getElementById('guidePrev').disabled=guidePage===0;document.getElementById('guideNext').textContent=guidePage===guidePages.length-1?'Завершить':'Далее';}
document.getElementById('guidePrev').addEventListener('click',()=>{guidePage=Math.max(0,guidePage-1);showGuidePage();});
document.getElementById('guideNext').addEventListener('click',()=>{sound('tap');if(guidePage<guidePages.length-1){guidePage++;showGuidePage();}else{document.getElementById('guide').classList.remove('open');document.getElementById('panelShade').classList.remove('show');toast('Обучение завершено. Удачи в путешествии!');}});
document.getElementById('guideDone').addEventListener('click',()=>{document.getElementById('guide').classList.remove('open');document.getElementById('panelShade').classList.remove('show');});
showGuidePage();

document.getElementById('craftBtn').addEventListener('click',()=>socket.emit('craftPotion'));
document.getElementById('usePotionBtn').addEventListener('click',()=>socket.emit('usePotion'));
document.getElementById('chatform').addEventListener('submit',e=>{e.preventDefault();const input=document.getElementById('chatinput');const text=input.value.trim();if(text){socket.emit('chatMessage',text);input.value='';sound('send');input.focus({preventScroll:true});}});
async function enterFullscreen(){try{if(!document.fullscreenElement){const root=document.documentElement;if(root.requestFullscreen)await root.requestFullscreen({navigationUI:'hide'});else if(root.webkitRequestFullscreen)root.webkitRequestFullscreen();else{toast('Полный экран недоступен в этом браузере. Открой меню браузера и выбери «На весь экран».');return;}if(screen.orientation?.lock){try{await screen.orientation.lock('landscape');}catch(e){}}}else{await document.exitFullscreen();}}catch(e){toast('Браузер не разрешил полный экран. Попробуй меню браузера.');}}
document.addEventListener('fullscreenchange',()=>{const label=document.fullscreenElement?'⛶ ВЫЙТИ':'⛶ ЭКРАН';document.getElementById('mobileFullBtn').textContent=label;});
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
function openGuide(){document.querySelectorAll('.window').forEach(w=>w.classList.remove('open'));document.getElementById('guide').classList.add('open');document.getElementById('panelShade').classList.add('show');showGuidePage();sound('tap');}
function interact() {
  const horseDistance=Math.hypot(player.position.x-horse.position.x,player.position.z-horse.position.z);
  if(mounted){mounted=false;player.position.y=0;player.userData.leftLeg.rotation.x=0;player.userData.rightLeg.rotation.x=0;player.position.x+=1.7;toast('Ты спешился.');sound('tap');return;}
  if(horseDistance<4.5){mounted=true;player.position.y=.82;horse.position.set(player.position.x,0,player.position.z);toast('Ты сел в седло. Нажми E, чтобы слезть.');sound('success');return;}
  const d=player.position.distanceTo(npc.position);
  if(d<5){
    if(questStep===0){questStep=1;toast('Мирон: «Маяк снова подал сигнал. Найди три осколка памяти.»');updateQuest();}
    else if(questStep===2){questStep=3;toast('Глава 1 завершена! Дорога к маяку открыта.');updateQuest();sound('success');}
    openGuide();return;
  }
  const near=[...resourceMeshes.entries()].map(([id,g])=>({id,g,d:Math.hypot(player.position.x-g.position.x,player.position.z-g.position.z)})).filter(r=>r.d<4.4).sort((a,b)=>a.d-b.d)[0];
  if(near){socket.emit('collectResource',near.id);toast('Подбираем ресурс…');return;}
  toast('Подойди ближе к персонажу или ресурсу.');
}
function attack() {
  const nearest=[...enemyMeshes.entries()].map(([id,g])=>({id,g,d:Math.hypot(player.position.x-g.position.x,player.position.z-g.position.z)})).filter(e=>e.d<5.3).sort((a,b)=>a.d-b.d)[0];
  if(!nearest){toast('Враг слишком далеко. Подойди ближе.');return;}
  socket.emit('attackEnemy',nearest.id); player.userData.sword.visible=true; player.userData.attackUntil=performance.now()+440; sound('attack');
}
window.addEventListener('keydown',e=>{
  if (e.target instanceof HTMLInputElement) return;
  keys[e.code]=true;
  if(!e.repeat && e.code==='KeyE') interact(); if(!e.repeat && e.code==='KeyF') attack(); if(!e.repeat && e.code==='Space'){e.preventDefault();jumpQueued=true;}
  if(e.code==='KeyI') toggleWindow('inventory'); if(e.code==='KeyG') toggleWindow('guide');
  if(e.code==='Enter' && !matchMedia('(pointer:coarse)').matches){toggleWindow('chat');setTimeout(()=>document.getElementById('chatinput').focus({preventScroll:true}),80);}
  if(e.code==='ShiftLeft'||e.code==='ShiftRight') shiftSprint=true;
});
window.addEventListener('keyup',e=>{keys[e.code]=false;if(e.code.startsWith('Shift'))shiftSprint=false;});

// ---------- Управление: ПК и телефон ----------
const keys={}, joy={x:0,y:0};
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
lookArea.addEventListener('pointerdown',e=>{ensureAudio();e.preventDefault();lookPointer=e.pointerId;lastLookX=e.clientX;lastLookY=e.clientY;lookArea.setPointerCapture(e.pointerId);});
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
renderer.domElement.addEventListener('click',e=>{if(matchMedia('(pointer:fine)').matches){attack();if(!document.pointerLockElement) renderer.domElement.requestPointerLock?.();}});
document.getElementById('interactBtn').addEventListener('click',()=>{ensureAudio();interact();});
document.getElementById('attackBtn').addEventListener('click',()=>{ensureAudio();attack();});
document.getElementById('jumpBtn').addEventListener('click',()=>{ensureAudio();jumpQueued=true;sound('tap');});
const runBtn=document.getElementById('runBtn');
function refreshRunButton(){runBtn.textContent=sprintToggle?'БЕГ: ВКЛ':'БЕГ: ВЫКЛ';runBtn.classList.toggle('active',sprintToggle);runBtn.setAttribute('aria-pressed',String(sprintToggle));}
runBtn.addEventListener('click',e=>{e.preventDefault();sprintToggle=!sprintToggle;refreshRunButton();sound('tap');toast(sprintToggle?'Режим бега включён':'Режим бега выключен');});
refreshRunButton();
document.getElementById('desktopSprintBtn').addEventListener('click',()=>{sprintToggle=!sprintToggle;refreshRunButton();document.getElementById('desktopSprintBtn').classList.toggle('active',sprintToggle);sound('tap');});

// ---------- Интерактивная карта острова ----------
const mapCanvas=document.getElementById('worldMap');
const mapCtx=mapCanvas.getContext('2d');
const mapPlaces=[
  {x:0,z:0,name:'Пристань',emoji:'🔥',color:'#ffb65c'},
  {x:42,z:-52,name:'Сосновый хребет',emoji:'🌲',color:'#7fe0a0'},
  {x:-86,z:38,name:'Старый рудник',emoji:'⛏️',color:'#d3c4a5'},
  {x:-69,z:-73,name:'Руины обсерватории',emoji:'🏛️',color:'#d1b8ff'},
  {x:96,z:-91,name:'Маяк',emoji:'✦',color:'#8de7ff'},
  {x:91,z:48,name:'Пустошь эх',emoji:'☠️',color:'#ff7777'},
  {x:-112,z:-112,name:'Северная деревня',emoji:'🏘️',color:'#f4c27a'},
  {x:112,z:-126,name:'Восточная слобода',emoji:'🏡',color:'#e7b875'},
  {x:-126,z:92,name:'Старые фермы',emoji:'🌾',color:'#d8c56c'},
  {x:112,z:112,name:'Южный форпост',emoji:'🛡️',color:'#d9a16e'},
  {x:72,z:145,name:'Ветряная мельница',emoji:'⚙️',color:'#e9d2a0'},
  {x:0,z:174,name:'Край острова',emoji:'裂',color:'#ff7474'},
  {x:-70,z:-73,name:'Вход в подземелье',emoji:'⚒',color:'#b7a6ff'},
  {x:70,z:135,name:'Конюшня',emoji:'🐎',color:'#d5a46a'},
  {x:-112,z:-103,name:'Рынок',emoji:'⚑',color:'#f3c477'}
];
function mapPoint(x,z){return {x:(x+205)/410*mapCanvas.width,y:(z+205)/410*mapCanvas.height};}
function drawMap(){
  if(!document.getElementById('map').classList.contains('open'))return;
  const c=mapCtx,w=mapCanvas.width,h=mapCanvas.height;c.clearRect(0,0,w,h);
  const bg=c.createLinearGradient(0,0,w,h);bg.addColorStop(0,'#173f48');bg.addColorStop(1,'#102a34');c.fillStyle=bg;c.fillRect(0,0,w,h);
  // Coastline / island silhouette
  c.beginPath();c.moveTo(120,65);c.lineTo(590,48);c.lineTo(820,180);c.lineTo(850,470);c.lineTo(700,760);c.lineTo(380,850);c.lineTo(95,700);c.lineTo(35,360);c.closePath();c.fillStyle='#456b4b';c.fill();c.strokeStyle='#a6d6b0';c.lineWidth=8;c.stroke();
  // Лесные биомы, холмы, озёра и поля на карте.
  for(let i=0;i<95;i++){const x=70+((i*137)%730),y=55+((i*83)%770);c.beginPath();c.ellipse(x,y,12+(i%5)*4,8+(i%4)*3,(i%7)*.3,0,Math.PI*2);c.fillStyle=i%3===0?'#78975b55':i%3===1?'#9b895b44':'#3f704855';c.fill();}
  c.fillStyle='#397d8a';c.beginPath();c.ellipse(660,640,75,38,-.5,0,Math.PI*2);c.fill();
  // Roads
  c.lineCap='round';c.lineJoin='round';c.strokeStyle='#c6ae83';c.lineWidth=17;c.beginPath();let a=mapPoint(0,0),b=mapPoint(-86,38),d=mapPoint(-69,-73),e=mapPoint(96,-91),f=mapPoint(91,48),g=mapPoint(42,-52);c.moveTo(a.x,a.y);c.lineTo(g.x,g.y);c.lineTo(e.x,e.y);c.moveTo(a.x,a.y);c.lineTo(f.x,f.y);c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.moveTo(a.x,a.y);c.lineTo(d.x,d.y);let n=mapPoint(-112,-112),o=mapPoint(112,-126),q=mapPoint(-126,92),r=mapPoint(112,112),m=mapPoint(72,145);c.moveTo(a.x,a.y);c.lineTo(n.x,n.y);c.moveTo(a.x,a.y);c.lineTo(o.x,o.y);c.moveTo(a.x,a.y);c.lineTo(q.x,q.y);c.moveTo(a.x,a.y);c.lineTo(r.x,r.y);c.moveTo(r.x,r.y);c.lineTo(m.x,m.y);c.stroke();
  // Grid
  c.strokeStyle='#d5f2ff18';c.lineWidth=1;for(let i=1;i<10;i++){c.beginPath();c.moveTo(i*w/10,0);c.lineTo(i*w/10,h);c.stroke();c.beginPath();c.moveTo(0,i*h/10);c.lineTo(w,i*h/10);c.stroke();}
  mapPlaces.forEach(p=>{const q=mapPoint(p.x,p.z);c.beginPath();c.arc(q.x,q.y,17,0,Math.PI*2);c.fillStyle=p.color;c.fill();c.strokeStyle='#08131c';c.lineWidth=4;c.stroke();c.font='bold 22px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#08131c';c.fillText(p.emoji,q.x,q.y+1);c.font='bold 17px system-ui';c.fillStyle='#f2f7ff';c.textAlign='left';c.fillText(p.name,q.x+23,q.y+5);});
  // Player marker and heading
  const me=mapPoint(player.position.x,player.position.z);c.save();c.translate(me.x,me.y);c.rotate(player.rotation.y);c.beginPath();c.moveTo(0,-22);c.lineTo(15,15);c.lineTo(0,9);c.lineTo(-15,15);c.closePath();c.fillStyle='#50caff';c.fill();c.strokeStyle='#fff';c.lineWidth=4;c.stroke();c.restore();
  c.fillStyle='#e9f7ff';c.font='bold 18px system-ui';c.textAlign='left';c.fillText('N ↑',18,28);
}

// Мини-карта на HUD: позиция игрока и остальные подключённые путники.
const miniCanvas=document.getElementById('miniMap'),miniCtx=miniCanvas.getContext('2d');
function drawMiniMap(){
 const c=miniCtx,w=miniCanvas.width,h=miniCanvas.height,cx=w/2,cy=h/2,r=101;c.clearRect(0,0,w,h);c.save();c.beginPath();c.arc(cx,cy,r,0,Math.PI*2);c.clip();c.fillStyle='#32633d';c.fillRect(0,0,w,h);
 for(let i=0;i<55;i++){const x=(i*73)%w,y=(i*119)%h;c.fillStyle=i%2?'#8aa76a55':'#183f2b66';c.beginPath();c.arc(x,y,4+(i%5),0,Math.PI*2);c.fill();}
 c.strokeStyle='#c4a77b';c.lineWidth=7;c.lineCap='round';c.beginPath();c.moveTo(cx,cy);c.lineTo(cx-42,cy+40);c.moveTo(cx,cy);c.lineTo(cx+45,cy-45);c.moveTo(cx,cy);c.lineTo(cx+40,cy+42);c.stroke();
 const scale=r/180;for(const remote of remotePlayers.values()){const dx=(remote.target.x-player.position.x)*scale,dy=(remote.target.z-player.position.z)*scale;if(Math.hypot(dx,dy)<r-7){c.fillStyle='#7bd5ff';c.beginPath();c.arc(cx+dx,cy+dy,6,0,Math.PI*2);c.fill();c.strokeStyle='#fff';c.lineWidth=2;c.stroke();}}
 c.fillStyle='#ffe18c';c.beginPath();c.arc(cx,cy,7,0,Math.PI*2);c.fill();c.strokeStyle='#fff';c.lineWidth=2;c.stroke();c.restore();c.strokeStyle='#d4edc3';c.lineWidth=5;c.beginPath();c.arc(cx,cy,r,0,Math.PI*2);c.stroke();c.fillStyle='#f2f7ff';c.font='bold 16px system-ui';c.fillText('N',cx-5,16);
}
mapCanvas.addEventListener('click',e=>{const r=mapCanvas.getBoundingClientRect();const x=(e.clientX-r.left)/r.width*mapCanvas.width,z=(e.clientY-r.top)/r.height*mapCanvas.height;const wx=x/mapCanvas.width*410-205,wz=z/mapCanvas.height*410-205;const nearest=mapPlaces.map(p=>({...p,d:Math.hypot(p.x-wx,p.z-wz)})).sort((a,b)=>a.d-b.d)[0];toast(nearest.d<28?`${nearest.name}: ${nearest.name==='Пустошь эх'?'опасно, здесь бродит Страж.':'Отметка на карте острова.'}`:'Неизведанная часть острова.');});

// ---------- Игровой цикл ----------
let lastFrame=performance.now(),lastSend=0,elapsed=0,lastMapDraw=0,lastFootstepSound=0,lastCameraCheck=0;
const cachedCameraTarget=new THREE.Vector3();
const daySky=new THREE.Color(0xc4d2b0), duskSky=new THREE.Color(0xe6a071), nightSky=new THREE.Color(0x09172c);
const _sky=new THREE.Color();
function updateDayNight(dt,now){
  // Полный игровой день длится 12 минут: 24 игровых часа за 720 реальных секунд.
  const minutes=(9*60+elapsed*2)%1440, hour=Math.floor(minutes/60), minute=Math.floor(minutes%60);
  const h=minutes/60, daylight=Math.max(0,Math.sin((h-6)/12*Math.PI));
  
  const night=1-Math.min(1,daylight*1.05);
  if(h<5.5||h>=20.5){_sky.copy(nightSky);}
  else if(h<7.5){const dawn=THREE.MathUtils.smoothstep(h,5.5,7.5);_sky.copy(nightSky).lerp(duskSky,dawn).lerp(daySky,THREE.MathUtils.smoothstep(h,6.4,7.8));}
  else if(h>17.0){const sunset=THREE.MathUtils.smoothstep(h,17.0,20.5);_sky.copy(daySky).lerp(duskSky,sunset).lerp(nightSky,THREE.MathUtils.smoothstep(h,19.2,20.5));}
  else{_sky.copy(daySky);}
  scene.background.copy(_sky);scene.fog.color.copy(_sky);scene.fog.near=45;scene.fog.far=THREE.MathUtils.lerp(160,220,daylight);
  sun.intensity=0.18+2.7*daylight;sun.color.setHSL(0.10,0.48,0.58+0.18*daylight);sun.position.set(Math.cos((h-12)/24*Math.PI*2)*85,Math.max(8,Math.sin((h-6)/12*Math.PI)*95),Math.sin((h-12)/24*Math.PI*2)*85);sunDisc.position.copy(sun.position).multiplyScalar(1.75);sunDisc.visible=daylight>.08;sunDisc.material.opacity=daylight;sunDisc.material.transparent=true;
  fillLight.intensity=0.04+0.55*daylight;hemi.intensity=0.16+1.55*daylight;
  stars.material.opacity=THREE.MathUtils.smoothstep(night,0.35,0.85);stars.visible=stars.material.opacity>0.02;nightMoon.material.opacity=THREE.MathUtils.smoothstep(night,0.25,0.9);
  fireLight.intensity=(2.5+Math.sin(now*0.009)*0.7)*(0.8+night*0.7);torchLights.forEach((l,i)=>l.intensity=(0.35+night*1.2)*(0.85+Math.sin(now*.008+i)*.12));beacon.intensity=(1.2+night*2.4)+Math.sin(now*0.002)*0.35;
  document.getElementById('worldClock').textContent=`${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')} · ${h>=6&&h<18?'День':h>=18&&h<21?'Закат':'Ночь'}`;
}
function animateCharacter(model,dt,now,moving=false,attacking=false){
  const u=model.userData;if(!u.leftArm)return;
  u.walkPhase+=dt*(moving?10:2.2);
  const swing=moving?Math.sin(u.walkPhase)*0.58:Math.sin(now*0.0015)*0.025;
  u.leftLeg.rotation.x=swing;u.rightLeg.rotation.x=-swing;
  u.leftArm.rotation.x=-swing*0.7+(moving?0:Math.sin(now*.0013)*.045);u.rightArm.rotation.x=swing*0.7+(moving?0:Math.sin(now*.0013+1.2)*.045);
  const breathe=Math.sin(now*.0022+(model.idleSeed||0))*.018;
  u.body.position.y=1.23+(moving?Math.abs(Math.sin(u.walkPhase*2))*0.075:0)+breathe;
  u.body.rotation.z=moving?Math.sin(u.walkPhase)*.045:Math.sin(now*.0012)*.012;
  u.head.rotation.x=moving?Math.sin(u.walkPhase*.5)*.035:Math.sin(now*.0014)*.025;
  u.pack.rotation.x=moving?Math.sin(u.walkPhase*2)*.035:0;
  if(attacking){const progress=Math.max(0,Math.min(1,(u.attackUntil-now)/440));const slash=Math.sin((1-progress)*Math.PI);u.rightArm.rotation.x=-1.45+slash*1.65;u.rightArm.rotation.z=-.95+slash*.45;u.sword.visible=true;u.sword.rotation.z=-slash*.8;}
  else{u.rightArm.rotation.z=0;u.sword.rotation.z=0;u.leftArm.rotation.z=moving?0:Math.sin(now*.0015)*.025;}
}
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
  const sideways=-(keys.KeyA||keys.ArrowLeft?1:0)+(keys.KeyD||keys.ArrowRight?1:0)+joy.x;
  const len=Math.hypot(forward,sideways); let f=forward,s=sideways;
  if(len>1){f/=len;s/=len;}
  const moving=len>0.08;
  if(staminaExhausted && stamina>=28) staminaExhausted=false;
  const wantsSprint=!mounted&&(sprintToggle||shiftSprint)&&moving&&stamina>0.5&&!staminaExhausted;
  const speed=mounted?11.2:(wantsSprint?9.4:5.0);
  if(wantsSprint){stamina=Math.max(0,stamina-23*dt);if(stamina<=0.5){stamina=0;staminaExhausted=true;sprintToggle=false;shiftSprint=false;refreshRunButton();toast('Выносливость закончилась. Передохни до 28%.');}}
  else stamina=Math.min(100,stamina+18*dt);
  document.getElementById('staminaFill').style.width=`${stamina}%`;
  document.getElementById('staminaText').textContent=`Выносливость: ${Math.round(stamina)}%`;
  const dx=(Math.sin(yaw)*f+Math.cos(yaw)*s)*speed*dt;
  const dz=(Math.cos(yaw)*f-Math.sin(yaw)*s)*speed*dt;
  // Прыжок: Space на ПК или отдельная кнопка на телефоне.
  if(jumpQueued && onGround && !mounted){verticalVelocity=8.7;onGround=false;jumpQueued=false;sound('jump');}
  else if(jumpQueued && mounted){toast('Сначала слезь с лошади.');jumpQueued=false;}
  if(!onGround){player.position.y+=verticalVelocity*dt;verticalVelocity-=22*dt;if(player.position.y<=0){player.position.y=0;verticalVelocity=0;onGround=true;}}
  const nextX=THREE.MathUtils.clamp(player.position.x+dx,-160,160);
  const nextZ=THREE.MathUtils.clamp(player.position.z+dz,-160,160);
  // Предметы ниже 0.55 м можно спокойно переступать. Более высокие препятствия можно перепрыгнуть.
  const radius=0.62;
  const blocked=(x,z,feetY)=>worldColliders.some(o=>o.height>0.55 && Math.hypot(x-o.x,z-o.z)<o.r+radius && feetY<o.height-0.12);
  if(!blocked(nextX,player.position.z,player.position.y)) player.position.x=nextX;
  if(!blocked(player.position.x,nextZ,player.position.y)) player.position.z=nextZ;
  if(mounted){horse.position.x=player.position.x;horse.position.z=player.position.z;horse.rotation.y=player.rotation.y;player.position.y=.82;}
  if(Math.hypot(dx,dz)>0.001) player.rotation.y=Math.atan2(dx,dz);
  animateCharacter(player,dt,now,moving,player.userData.attackUntil>now);
  if(mounted){player.userData.leftLeg.rotation.x=-1.12;player.userData.rightLeg.rotation.x=-1.12;player.userData.leftArm.rotation.x=-0.48;player.userData.rightArm.rotation.x=-0.48;player.userData.body.rotation.x=-0.06;horse.userData.walkPhase+=dt*(moving?13:2);const hg=Math.sin(horse.userData.walkPhase)*0.42;horse.userData.legs.forEach((leg,i)=>leg.rotation.x=(i%2===0?hg:-hg));}
  else{player.userData.body.rotation.x=0;horse.userData.legs.forEach(leg=>leg.rotation.x=0);}
  if(moving&&now-lastFootstepSound>(wantsSprint?260:420)){sound('step');lastFootstepSound=now;}
  // Плавное следование камеры
  const cameraFocus=new THREE.Vector3(player.position.x,player.position.y+1.35+(mounted?0.45:0),player.position.z);
  const desiredCamera=new THREE.Vector3(player.position.x-Math.sin(yaw)*8.2,4.0+pitch*5.0+player.position.y,player.position.z-Math.cos(yaw)*8.2);
  // Проверяем столкновение камеры с миром не каждый кадр, чтобы не перегружать телефоны.
  if(now-lastCameraCheck>100 || !cachedCameraTarget.length()){
    const camDir=desiredCamera.clone().sub(cameraFocus);const camDistance=camDir.length();camDir.normalize();cameraCollisionRay.set(cameraFocus,camDir);cameraCollisionRay.far=camDistance;
    const camHits=cameraCollisionRay.intersectObjects(cameraBlockers,true);
    cachedCameraTarget.copy(desiredCamera);
    if(camHits.length)cachedCameraTarget.copy(cameraFocus).addScaledVector(camDir,Math.max(2.2,camHits[0].distance-.7));
    lastCameraCheck=now;
  }
  camera.position.lerp(cachedCameraTarget,1-Math.pow(0.001,dt));
  camera.lookAt(cameraFocus);
  // Плавное движение остальных игроков
  for(const remote of remotePlayers.values()){
    const before=remote.model.position.clone();
    remote.model.position.lerp(remote.target,1-Math.pow(0.008,dt));
    remote.model.rotation.y=THREE.MathUtils.lerp(remote.model.rotation.y,remote.rot,1-Math.pow(0.01,dt));
    animateCharacter(remote.model,dt,now,remote.model.position.distanceTo(before)>0.003,false);
  }
  for(const g of enemyMeshes.values()){
    g.position.x=THREE.MathUtils.lerp(g.position.x,g.userData.targetX,1-Math.pow(0.025,dt));
    g.position.z=THREE.MathUtils.lerp(g.position.z,g.userData.targetZ,1-Math.pow(0.025,dt));
    g.rotation.y=Math.atan2(player.position.x-g.position.x,player.position.z-g.position.z);
    g.userData.walkPhase+=dt*9;const gait=Math.sin(g.userData.walkPhase)*.32;
    g.userData.legs.forEach((leg,i)=>{leg.rotation.x=(i%2===0?gait:-gait);});
    g.userData.tail.rotation.z=Math.sin(now*.004+g.position.x)*.28;
    g.position.y=.035+Math.abs(Math.sin(g.userData.walkPhase*2))*.035;
  }
  if(player.userData.attackUntil && now>player.userData.attackUntil){player.userData.sword.visible=false;player.userData.attackUntil=0;}
  animateCharacter(npc,dt,now,false,false);
  const gameHour=((9*60+elapsed*2)%1440)/60, villagersResting=gameHour<6||gameHour>=21;
  for(const villager of villagers){const target=villagersResting?villager.home:villager.work;const before=villager.model.position.clone();villager.model.position.lerp(target,1-Math.pow(.08,dt));const walking=villager.model.position.distanceTo(target)>.18;animateCharacter(villager.model,dt,now,walking,false);if(walking)villager.model.rotation.y=Math.atan2(target.x-villager.model.position.x,target.z-villager.model.position.z);}
  updateDayNight(dt,now);
  guideMarker.rotation.z+=dt*1.2;
  millHub.rotation.z+=dt*.42;
  fireFlames.forEach((flame,i)=>{flame.scale.y=0.8+Math.sin(now*0.012+i)*0.25;flame.rotation.z=Math.sin(now*0.01+i)*0.12;});
  document.getElementById('zoneLabel').textContent=`Сектор: ${getZone(player.position.x,player.position.z)}`;
  if(now-lastMapDraw>220){drawMap();drawMiniMap();lastMapDraw=now;}
  if(now-lastSend>90){socket.emit('move',{x:player.position.x,z:player.position.z,rot:player.rotation.y});lastSend=now;}
  renderer.render(scene,camera);
}
updateQuest();
drawMiniMap();
requestAnimationFrame(animate);
window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio||1,matchMedia('(pointer:coarse)').matches?1.6:2));});
