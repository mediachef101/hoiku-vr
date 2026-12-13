import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { PARTS, PART_MAP } from './parts.js';
import { buildRoom, DEFAULT_ROOM } from './room.js';
import { EYE_PRESETS, EYE_MAP } from './eye.js';
import { loadModelCatalog, loadModelFile, loadSplat, applySplatTransform, loadRoomCatalog } from './scan.js';
import { MobileVR } from './mobilevr.js';
import { encodeLayout, decodeLayout, shareUrl, hashCode, drawQr } from './share.js';

const $ = id => document.getElementById(id);
const STORAGE_KEY = 'hoiku-vr-layout';
const deg = THREE.MathUtils.degToRad;

// ───────── シーン基本 ─────────
const view = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true;
view.appendChild(renderer.domElement);
const vrButton = VRButton.createButton(renderer, { optionalFeatures: ['local-floor'] });
view.appendChild(vrButton);
// VR 非対応（スマホなど）ではボタンを出さない
(navigator.xr?.isSessionSupported('immersive-vr') ?? Promise.resolve(false)).then(ok => { if (!ok) vrButton.hidden = true; }, () => { vrButton.hidden = true; });

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcfe6f5);

const rig = new THREE.Group();
scene.add(rig);
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 200);
rig.add(camera);

scene.add(new THREE.HemisphereLight(0xffffff, 0xd8c8b0, 1.4));
const sun = new THREE.DirectionalLight(0xfff4e0, 1.6);
sun.position.set(4, 8, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 40 });
sun.shadow.bias = -0.0005;
scene.add(sun);
const roomLight = new THREE.PointLight(0xfff8ee, 6, 0, 1.2);
scene.add(roomLight);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.02;
controls.minDistance = 1;
controls.maxDistance = 30;

// ───────── 状態 ─────────
let roomCfg = { ...DEFAULT_ROOM };
let room = null;
let grid = null;
const items = [];          // { uid, type, x, z, rot, color, obj }
let selected = null;
let selBox = null;
let uidSeq = 1;
let mode = 'orbit';        // 'orbit' | 'walk'
const walk = { yaw: 0, pitch: 0, eye: 1.5, keys: new Set(), joy: { x: 0, y: 0 } };

// ───────── 部屋 ─────────
function rebuildRoom() {
  if (room) scene.remove(room.root);
  room = buildRoom(roomCfg);
  scene.add(room.root);
  roomLight.position.set(0, roomCfg.height - 0.3, 0);
  if (grid) scene.remove(grid);
  const n = Math.ceil(Math.max(roomCfg.width, roomCfg.depth) / 0.5);
  grid = new THREE.GridHelper(n * 0.5, n, 0x2a7a5f, 0x7aa899);
  grid.position.y = 0.003;
  grid.material.transparent = true;
  grid.material.opacity = 0.45;
  grid.visible = $('gridToggle').checked;
  scene.add(grid);
  $('roomArea').textContent = (roomCfg.width * roomCfg.depth).toFixed(1) + ' ㎡';
  items.forEach(clampItem);
  items.forEach(applyTransform);
  updateSelBox();
  updateRoomVisibility();
}

function syncRoomInputs() {
  $('roomW').value = roomCfg.width;
  $('roomD').value = roomCfg.depth;
  $('roomH').value = roomCfg.height;
  $('floorColor').value = roomCfg.floorColor;
  $('wallColor').value = roomCfg.wallColor;
  $('windowWall').value = roomCfg.windowWall;
  $('doorWall').value = roomCfg.doorWall;
}

for (const [id, key, num] of [['roomW', 'width', 1], ['roomD', 'depth', 1], ['roomH', 'height', 1], ['floorColor', 'floorColor'], ['wallColor', 'wallColor'], ['windowWall', 'windowWall'], ['doorWall', 'doorWall']]) {
  $(id).addEventListener('change', () => {
    let v = $(id).value;
    if (num) { v = parseFloat(v); if (!(v > 0)) return; v = THREE.MathUtils.clamp(v, +$(id).min, +$(id).max); }
    roomCfg[key] = v;
    rebuildRoom();
    autosave();
  });
}

// ───────── 部品 ─────────
function hex(c) { return '#' + new THREE.Color(c).getHexString(); }

function footprint(it) {
  const [w, d] = PART_MAP[it.type].size;
  const r = deg(it.rot), c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
  return [c * w / 2 + s * d / 2, s * w / 2 + c * d / 2];
}

function clampItem(it) {
  const [ex, ez] = footprint(it);
  const mx = Math.max(0, roomCfg.width / 2 - ex), mz = Math.max(0, roomCfg.depth / 2 - ez);
  it.x = THREE.MathUtils.clamp(it.x, -mx, mx);
  it.z = THREE.MathUtils.clamp(it.z, -mz, mz);
}

function applyTransform(it) {
  it.obj.position.set(it.x, 0, it.z);
  it.obj.rotation.y = deg(it.rot);
}

function addItem(type, opts = {}) {
  const def = PART_MAP[type];
  if (!def) return null;
  const it = { uid: uidSeq++, type, x: opts.x ?? 0, z: opts.z ?? 0, rot: opts.rot ?? 0, color: opts.color ?? (def.scanned ? null : hex(def.color)) };
  it.obj = def.build(it.color ? new THREE.Color(it.color).getHex() : 0);
  it.obj.userData.item = it;
  scene.add(it.obj);
  clampItem(it);
  applyTransform(it);
  items.push(it);
  return it;
}

function removeItem(it) {
  scene.remove(it.obj);
  // スキャンモデルはジオメトリを複数の部品で共有しているので破棄しない
  if (!PART_MAP[it.type].scanned) it.obj.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); });
  items.splice(items.indexOf(it), 1);
  if (selected === it) select(null);
}

function recolor(it, color) {
  if (PART_MAP[it.type].scanned) return;
  it.color = color;
  scene.remove(it.obj);
  it.obj = PART_MAP[it.type].build(new THREE.Color(color).getHex());
  it.obj.userData.item = it;
  scene.add(it.obj);
  applyTransform(it);
  updateSelBox();
}

function buildPalette() {
  const pal = $('palette');
  pal.replaceChildren();
  const cats = [...new Set(PARTS.map(p => p.cat))];
  for (const cat of cats) {
    const h = document.createElement('div');
    h.className = 'cat';
    h.textContent = cat;
    pal.appendChild(h);
    const wrap = document.createElement('div');
    wrap.className = 'parts';
    for (const p of PARTS.filter(p => p.cat === cat)) {
      const b = document.createElement('button');
      b.innerHTML = `${p.name}<small>${p.size.map(v => Math.round(v * 100)).join('×')}cm</small>`;
      b.title = '部屋に追加';
      b.onclick = () => {
        const it = addItem(p.id, newItemSpot());
        select(it);
        autosave();
        if (isPhone()) { // スマホ：一覧を閉じて、置いた家具をすぐ動かせるようにする
          closeSheet();
          setEditable(true);
          showHud(`${p.name}を置きました。ドラッグで動かせます`, 3500);
        }
      };
      wrap.appendChild(b);
    }
    pal.appendChild(wrap);
  }
}

// 新しい部品を置く場所：俯瞰なら画面中央、目線なら 1.5m 先（正面をこちらに向ける）
function newItemSpot() {
  if (mode === 'orbit') return { x: controls.target.x, z: controls.target.z };
  return { x: camera.position.x - Math.sin(walk.yaw) * 1.5, z: camera.position.z - Math.cos(walk.yaw) * 1.5, rot: THREE.MathUtils.radToDeg(walk.yaw) };
}

// ───────── 選択 ─────────
function select(it) {
  selected = it;
  $('selSection').hidden = !it;
  $('selBar').hidden = !it;
  updateSelBox();
  if (!it) return;
  const def = PART_MAP[it.type];
  $('selName').textContent = `${def.name}（${def.size.map(v => Math.round(v * 100)).join('×')}cm）`;
  $('selBarName').textContent = def.name;
  updateSelInputs();
}

function updateSelInputs() {
  if (!selected) return;
  $('selX').value = selected.x.toFixed(2);
  $('selZ').value = selected.z.toFixed(2);
  $('selRot').value = Math.round(((selected.rot % 360) + 360) % 360);
  const scanned = PART_MAP[selected.type].scanned;
  $('selColor').parentElement.hidden = scanned;
  if (!scanned) $('selColor').value = selected.color;
}

function updateSelBox() {
  if (selBox) { scene.remove(selBox); selBox.geometry.dispose(); selBox = null; }
  if (!selected) return;
  selBox = new THREE.BoxHelper(selected.obj, 0xff6b00);
  scene.add(selBox);
}

function changed(it) {
  clampItem(it);
  applyTransform(it);
  selBox?.update();
  updateSelInputs();
}

$('selX').onchange = () => { if (selected) { selected.x = +$('selX').value; changed(selected); autosave(); } };
$('selZ').onchange = () => { if (selected) { selected.z = +$('selZ').value; changed(selected); autosave(); } };
$('selRot').onchange = () => { if (selected) { selected.rot = +$('selRot').value; changed(selected); autosave(); } };
$('selColor').oninput = () => { if (selected) { recolor(selected, $('selColor').value); autosave(); } };
$('rotL').onclick = () => rotateSel(90);
$('rotR').onclick = () => rotateSel(-90);
$('dup').onclick = () => {
  if (!selected) return;
  const s = selected;
  select(addItem(s.type, { x: s.x + 0.3, z: s.z + 0.3, rot: s.rot, color: s.color }));
  autosave();
};
$('del').onclick = () => { if (selected) { removeItem(selected); autosave(); } };

function rotateSel(d) {
  if (!selected) return;
  selected.rot = (selected.rot + d + 360) % 360;
  changed(selected);
  autosave();
}

// ───────── マウス操作 ─────────
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const drag = { item: null, offset: new THREE.Vector3(), look: false, sx: 0, sy: 0, moved: false, lastX: 0, lastY: 0 };

function setRay(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
}

function pickItem() {
  const hits = ray.intersectObjects(items.map(i => i.obj), true);
  for (const h of hits) {
    let o = h.object;
    while (o && !o.userData.item) o = o.parent;
    if (o) return o.userData.item;
  }
  return null;
}

function floorPoint(out) { return ray.ray.intersectPlane(floorPlane, out); }

const snapV = v => $('snap').checked ? Math.round(v / 0.05) * 0.05 : v;

// 家具を動かせるかどうか。スマホは見回すときに家具に触れやすいので、最初は固定にする
let editable = !matchMedia('(pointer: coarse)').matches;
function setEditable(v) {
  editable = v;
  $('editToggle').textContent = v ? '✋ 家具を動かせます' : '🔒 家具は固定中';
  $('editToggle').classList.toggle('on', v);
}
$('editToggle').onclick = () => {
  setEditable(!editable);
  showHud(editable ? '家具をドラッグで動かせます' : '家具は固定。触っても動きません');
};
setEditable(editable);

renderer.domElement.addEventListener('pointerdown', e => {
  if (mvr.active) { mvr.walking = true; return; }
  if (e.button !== 0) return;
  setRay(e);
  drag.sx = drag.lastX = e.clientX;
  drag.sy = drag.lastY = e.clientY;
  drag.moved = false;
  const it = editable ? pickItem() : null;
  if (it) {
    select(it);
    const p = floorPoint(new THREE.Vector3());
    if (p) {
      drag.item = it;
      drag.offset.set(it.x - p.x, 0, it.z - p.z);
      controls.enabled = false;
      renderer.domElement.setPointerCapture(e.pointerId);
    }
  } else if (mode === 'walk') {
    drag.look = true;
    renderer.domElement.setPointerCapture(e.pointerId);
  }
}, { capture: true });

renderer.domElement.addEventListener('pointermove', e => {
  if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) drag.moved = true;
  if (drag.item) {
    setRay(e);
    const p = floorPoint(new THREE.Vector3());
    if (!p) return;
    drag.item.x = snapV(p.x + drag.offset.x);
    drag.item.z = snapV(p.z + drag.offset.z);
    changed(drag.item);
  } else if (drag.look) {
    walk.yaw -= (e.clientX - drag.lastX) * 0.004;
    walk.pitch = THREE.MathUtils.clamp(walk.pitch - (e.clientY - drag.lastY) * 0.004, -1.3, 1.3);
  }
  drag.lastX = e.clientX;
  drag.lastY = e.clientY;
});

renderer.domElement.addEventListener('pointerup', e => {
  if (mvr.active) { mvr.walking = false; return; }
  if (e.button !== 0) return;
  if (drag.item) autosave();
  else if (!drag.moved) { setRay(e); const t = pickItem(); if (!editable && t) select(t); else if (!t) select(null); }
  drag.item = null;
  drag.look = false;
  controls.enabled = mode === 'orbit';
});

addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  const k = e.key.toLowerCase();
  if (k === 'q') rotateSel(15);
  else if (k === 'e') rotateSel(-15);
  else if (k === 'delete' || k === 'backspace') { if (selected) { removeItem(selected); autosave(); } }
  else if (k === 'escape') select(null);
  else walk.keys.add(k);
});
addEventListener('keyup', e => walk.keys.delete(e.key.toLowerCase()));

// ───────── 視点 ─────────
function setOrbit(pos, target) {
  mode = 'orbit';
  controls.enabled = true;
  camera.position.copy(pos);
  controls.target.copy(target);
  controls.update();
  $('joy').hidden = true;
}

function setWalk(eye) {
  mode = 'walk';
  controls.enabled = false;
  walk.eye = eye;
  const x = THREE.MathUtils.clamp(camera.position.x, -roomCfg.width / 2 + 0.3, roomCfg.width / 2 - 0.3);
  const z = THREE.MathUtils.clamp(camera.position.z, -roomCfg.depth / 2 + 0.3, roomCfg.depth / 2 - 0.3);
  if (Math.abs(x) > roomCfg.width / 2 - 0.5 || Math.abs(z) > roomCfg.depth / 2 - 0.5 || camera.position.y > roomCfg.height) {
    camera.position.set(0, eye, roomCfg.depth / 2 - 0.6);
    walk.yaw = 0;
  } else {
    camera.position.set(x, eye, z);
  }
  walk.pitch = 0;
  $('joy').hidden = !matchMedia('(pointer: coarse)').matches;
}

// 目の高さを変える（目線モードでなければ目線モードに入る）
function setEye(eye, label) {
  if (mode !== 'walk') setWalk(eye);
  walk.eye = eye;
  camera.position.y = eye;
  $('eyeRange').value = eye;
  $('eyeOut').textContent = Math.round(eye * 100) + ' cm';
  showHud(`${label ? label + '　' : ''}目の高さ ${Math.round(eye * 100)}cm`);
}

// パネルのボタンとスマホ用のチップは同じ data-view / data-eye を持つので、まとめて切り替える
function markActive(b) {
  const key = b ? (b.dataset.view ? 'v' + b.dataset.view : 'e' + b.dataset.eye) : null;
  document.querySelectorAll('[data-view],[data-eye]').forEach(x => {
    const on = (x.dataset.view ? 'v' + x.dataset.view : 'e' + x.dataset.eye) === key;
    x.classList.toggle('active', on);
    if (on && x.parentElement.id === 'eyeChips') x.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  });
}

document.querySelectorAll('#panel [data-view]').forEach(b => b.onclick = () => {
  markActive(b);
  walk.preset = null;
  // 縦長の画面（スマホ）では部屋全体が入るように少し離れる
  const v = b.dataset.view, M = Math.max(roomCfg.width, roomCfg.depth) * Math.max(1, 0.9 / camera.aspect);
  if (v === 'top') setOrbit(new THREE.Vector3(0, M * 1.35, 0.01), new THREE.Vector3(0, 0, 0));
  if (v === 'iso') setOrbit(new THREE.Vector3(M * 0.55, M * 0.8, M * 0.85), new THREE.Vector3(0, 0, 0));
});

for (const p of EYE_PRESETS) {
  const b = document.createElement('button');
  b.dataset.eye = p.id;
  b.innerHTML = `${p.name}<small>${Math.round(p.eye * 100)}cm</small>`;
  b.onclick = () => { markActive(b); walk.preset = p.id; setEye(p.eye, p.name); };
  $('eyeButtons').appendChild(b);
  $('vrEye').add(new Option(`${p.name} ${Math.round(p.eye * 100)}cm`, p.id));
}

// ───────── スマホ用の画面（下のバー・シート・選択中の家具） ─────────
const isPhone = () => matchMedia('(max-width: 700px)').matches;

for (const [kind, id, label] of [['view', 'iso', '俯瞰'], ['view', 'top', '真上'], ...EYE_PRESETS.map(p => ['eye', p.id, p.short])]) {
  const c = document.createElement('button');
  c.dataset[kind] = id;
  c.textContent = label;
  c.onclick = () => document.querySelector(`#panel [data-${kind}="${id}"]`).click();
  $('eyeChips').appendChild(c);
}

function openSheet(kind) {
  document.body.dataset.sheet = kind;
  $('sheetTitle').textContent = kind === 'parts' ? '家具を置く' : 'メニュー';
  $('panel').scrollTop = 0;
}
function closeSheet() { delete document.body.dataset.sheet; }
$('mParts').onclick = () => openSheet('parts');
$('mMenu').onclick = () => openSheet('menu');
$('sheetClose').onclick = closeSheet;
$('sheetBack').onclick = closeSheet;

$('selBar').onclick = e => {
  const act = e.target.closest('button')?.dataset.act;
  if (act === 'close') select(null);
  else if (act) $(act).click();
};
$('eyeRange').oninput = () => { markActive(null); walk.preset = null; setEye(+$('eyeRange').value); };

$('gridToggle').onchange = () => { grid.visible = $('gridToggle').checked; };

// 画面上のメッセージ（VR 中は目の前にも出す）
let hudTimer = null;
function showHud(text, ms = 2500) {
  $('hud').textContent = text;
  $('hud').hidden = false;
  drawVrHud(text);
  clearTimeout(hudTimer);
  if (ms) hudTimer = setTimeout(() => { $('hud').hidden = true; vrHud.visible = false; }, ms);
}

// 床の上を水平に移動（fwd は水平の前方単位ベクトル、f 前後・s 左右 は -1..1）
function moveOnFloor(fwd, f, s, dt, speed = 1.4) {
  const p = camera.position;
  p.x += (fwd.x * f - fwd.z * s) * speed * dt;
  p.z += (fwd.z * f + fwd.x * s) * speed * dt;
  p.x = THREE.MathUtils.clamp(p.x, -roomCfg.width / 2 + 0.2, roomCfg.width / 2 - 0.2);
  p.z = THREE.MathUtils.clamp(p.z, -roomCfg.depth / 2 + 0.2, roomCfg.depth / 2 - 0.2);
}

function keyAxes() {
  const k = walk.keys;
  let f = -walk.joy.y, s = walk.joy.x;
  if (k.has('w') || k.has('arrowup')) f += 1;
  if (k.has('s') || k.has('arrowdown')) f -= 1;
  if (k.has('d') || k.has('arrowright')) s += 1;
  if (k.has('a') || k.has('arrowleft')) s -= 1;
  return [THREE.MathUtils.clamp(f, -1, 1), THREE.MathUtils.clamp(s, -1, 1)];
}

function updateWalk(dt) {
  camera.rotation.set(walk.pitch, walk.yaw, 0, 'YXZ');
  const [f, s] = keyAxes();
  if (f || s) moveOnFloor(new THREE.Vector3(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw)), f, s, dt);
}

// 俯瞰時はカメラ側の壁と天井を隠す
const tmp = new THREE.Vector3();
function updateWallVisibility() {
  const inside = mode === 'walk' || renderer.xr.isPresenting;
  camera.getWorldPosition(tmp);
  for (const w of room.walls) {
    w.visible = inside || tmp.clone().sub(w.userData.center).dot(w.userData.normal) > 0;
  }
  room.ceiling.visible = inside;
}

// ───────── スマホ用スティック（目線モード） ─────────
{
  const joy = $('joy'), knob = $('joyKnob');
  let id = null;
  const move = e => {
    const r = joy.getBoundingClientRect();
    let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    walk.joy.x = x; walk.joy.y = y;
    knob.style.transform = `translate(${x * 32}px, ${y * 32}px)`;
  };
  const end = e => {
    if (e.pointerId !== id) return;
    id = null;
    walk.joy.x = walk.joy.y = 0;
    knob.style.transform = '';
  };
  joy.addEventListener('pointerdown', e => { id = e.pointerId; joy.setPointerCapture(id); move(e); });
  joy.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
  joy.addEventListener('pointerup', end);
  joy.addEventListener('pointercancel', end);
}

// ───────── スマホVR（ジャイロ／ゴーグル） ─────────
const mvr = new MobileVR(renderer);
$('mobileRow').hidden = !MobileVR.supported();
$('mGyro').hidden = !MobileVR.supported();
$('mGyro').onclick = () => startMobile(false);

async function startMobile(stereo) {
  if (mode !== 'walk') document.querySelector('[data-eye="age3"]').click();
  try { await mvr.start(stereo, walk.yaw); } catch (e) { alert(e.message); return; }
  document.body.classList.add('mvr');
  document.body.classList.toggle('mvr-stereo', stereo);
  $('mvrExit').hidden = false;
  select(null);
  showHud(stereo ? '画面を押している間、見ている方向へ進みます' : 'スマホを動かして見回す／画面を押して前進', 4000);
}

function stopMobile() {
  mvr.stop();
  document.body.classList.remove('mvr', 'mvr-stereo');
  $('mvrExit').hidden = true;
  const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
  walk.yaw = e.y;
  walk.pitch = 0;
}

$('mvrGyro').onclick = () => startMobile(false);
$('mvrStereo').onclick = () => startMobile(true);
$('mvrExit').onclick = stopMobile;

function updateMobile(dt) {
  const fwd = mvr.update(camera);
  let [f, s] = keyAxes();
  if (mvr.walking) f = 1;
  if (f || s) moveOnFloor(fwd, f, s, dt, 1.0);
}

// ───────── VR（Meta Quest など） ─────────
// 右：スティック＝30°ずつ回転、A/B＝目の高さ切替、トリガー＝部品をつかむ／床を指して瞬間移動、グリップ＝45°回転
//     部品をつかんでいる間：スティック左右＝回転、B＝削除
// 左：スティック＝移動、Y＝追加する部品を選ぶ、X＝目の前に置く
const xr = { controllers: [], turnReady: true, grab: null, aim: null, calib: 0, partIdx: 0 };
const controllerModels = new XRControllerModelFactory();

const teleMarker = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.24, 40), new THREE.MeshBasicMaterial({ color: 0x19a0ff, side: THREE.DoubleSide }));
teleMarker.rotation.x = -Math.PI / 2;
teleMarker.visible = false;
scene.add(teleMarker);

// VR 用の文字表示（視界の少し下）
const vrHudCanvas = document.createElement('canvas');
vrHudCanvas.width = 1024; vrHudCanvas.height = 128;
const vrHudTex = new THREE.CanvasTexture(vrHudCanvas);
vrHudTex.colorSpace = THREE.SRGBColorSpace;
const vrHud = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.1), new THREE.MeshBasicMaterial({ map: vrHudTex, transparent: true, depthTest: false }));
vrHud.position.set(0, -0.22, -1);
vrHud.renderOrder = 999;
vrHud.visible = false;
camera.add(vrHud);

function drawVrHud(text) {
  const g = vrHudCanvas.getContext('2d');
  g.clearRect(0, 0, 1024, 128);
  g.fillStyle = 'rgba(20,40,35,0.8)';
  g.beginPath(); g.roundRect(0, 8, 1024, 112, 40); g.fill();
  g.fillStyle = '#fff';
  g.font = 'bold 52px "Hiragino Sans","Yu Gothic UI","Meiryo",sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 512, 66, 980);
  vrHudTex.needsUpdate = true;
  vrHud.visible = renderer.xr.isPresenting;
}

function setupController(i) {
  const c = renderer.xr.getController(i);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xff8800 }));
  line.scale.z = 5;
  c.add(line);
  c.userData.prev = [];
  c.addEventListener('selectstart', () => {
    xrRay(c);
    const it = pickItem();
    if (it) {
      select(it);
      const p = floorPoint(new THREE.Vector3());
      xr.grab = { item: it, ctrl: c, offset: p ? new THREE.Vector3(it.x - p.x, 0, it.z - p.z) : new THREE.Vector3() };
    } else {
      xr.aim = c;
    }
  });
  c.addEventListener('selectend', () => {
    if (xr.grab?.ctrl === c) { autosave(); xr.grab = null; }
    if (xr.aim === c) {
      if (teleMarker.visible) teleportTo(teleMarker.position);
      teleMarker.visible = false;
      xr.aim = null;
    }
  });
  c.addEventListener('squeezestart', () => { if (selected) rotateSel(-45); });
  c.addEventListener('connected', e => { c.userData.handedness = e.data.handedness; c.userData.gamepad = e.data.gamepad; });
  c.addEventListener('disconnected', () => { c.userData.gamepad = null; });
  rig.add(c);
  const grip = renderer.xr.getControllerGrip(i);
  grip.add(controllerModels.createControllerModel(grip));
  rig.add(grip);
  xr.controllers.push(c);
}
setupController(0);
setupController(1);

const tmpMat = new THREE.Matrix4();
function xrRay(c) {
  tmpMat.identity().extractRotation(c.matrixWorld);
  ray.ray.origin.setFromMatrixPosition(c.matrixWorld);
  ray.ray.direction.set(0, 0, -1).applyMatrix4(tmpMat);
}

function headPos() { return camera.getWorldPosition(new THREE.Vector3()); }
function headFwd() {
  const f = camera.getWorldDirection(new THREE.Vector3());
  f.y = 0;
  return f.normalize();
}

function teleportTo(p) {
  const h = headPos();
  rig.position.x += p.x - h.x;
  rig.position.z += p.z - h.z;
}

// 選んだ目の高さに頭が来るように、床（rig）の高さを合わせる
function calibrateEye() {
  const v = $('vrEye').value;
  rig.position.y = v === 'real' ? 0 : EYE_MAP[v].eye - camera.position.y;
}

function onVrEyeChange() {
  const v = $('vrEye').value;
  if (!renderer.xr.isPresenting) return;
  calibrateEye();
  showHud(v === 'real' ? '実際の身長' : `${EYE_MAP[v].name}　目の高さ ${Math.round(EYE_MAP[v].eye * 100)}cm`);
}
$('vrEye').onchange = onVrEyeChange;

function cycleEye(d) {
  const s = $('vrEye'), n = s.options.length;
  s.selectedIndex = (s.selectedIndex + d + n) % n;
  onVrEyeChange();
}

// ボタンが「押された瞬間」かどうか
function edges(c) {
  const gp = c.userData.gamepad, out = [];
  for (let i = 0; i < 6; i++) {
    const now = !!gp?.buttons[i]?.pressed;
    out[i] = now && !c.userData.prev[i];
    c.userData.prev[i] = now;
  }
  return out;
}

renderer.xr.addEventListener('sessionstart', () => {
  // 現在の位置・目の高さから VR 開始
  const p = mode === 'walk' ? camera.position : new THREE.Vector3(0, 0, roomCfg.depth / 2 - 0.8);
  xr.saved = { pos: camera.position.clone(), quat: camera.quaternion.clone() };
  rig.position.set(p.x, 0, p.z);
  rig.rotation.set(0, mode === 'walk' ? walk.yaw : 0, 0);
  if (mode === 'walk' && walk.preset) $('vrEye').value = walk.preset;
  xr.calib = 45; // 頭の位置が取れるまで数フレーム合わせ続ける
  select(null);
  setTimeout(() => showHud('A/B：目の高さ　Y/X：部品を選ぶ・置く', 5000), 800);
});
renderer.xr.addEventListener('sessionend', () => {
  rig.position.set(0, 0, 0);
  rig.rotation.set(0, 0, 0);
  camera.position.copy(xr.saved.pos);
  camera.quaternion.copy(xr.saved.quat);
  vrHud.visible = false;
  teleMarker.visible = false;
  xr.grab = xr.aim = null;
  if (mode === 'orbit') controls.update();
});

const UP = new THREE.Vector3(0, 1, 0);
function updateXR(dt) {
  if (xr.calib > 0) { xr.calib--; calibrateEye(); }

  for (const c of xr.controllers) {
    const gp = c.userData.gamepad;
    if (!gp) continue;
    const e = edges(c);
    const ax = gp.axes[2] ?? 0, ay = gp.axes[3] ?? 0;
    if (c.userData.handedness === 'left') {
      if (Math.abs(ax) > 0.15 || Math.abs(ay) > 0.15) {
        const fwd = headFwd();
        const right = new THREE.Vector3().crossVectors(fwd, UP);
        rig.position.addScaledVector(fwd, -ay * 1.5 * dt).addScaledVector(right, ax * 1.5 * dt);
      }
      if (e[5]) { // Y：追加する部品を選ぶ
        xr.partIdx = (xr.partIdx + 1) % PARTS.length;
        showHud(`追加：${PARTS[xr.partIdx].name}（Xで置く）`, 4000);
      }
      if (e[4]) { // X：目の前に置く
        const h = headPos(), f = headFwd();
        const it = addItem(PARTS[xr.partIdx].id, { x: h.x + f.x * 1.2, z: h.z + f.z * 1.2, rot: THREE.MathUtils.radToDeg(Math.atan2(-f.x, -f.z)) });
        select(it);
        autosave();
        showHud(`${PARTS[xr.partIdx].name}を置きました`);
      }
    } else if (xr.grab) {
      if (Math.abs(ax) > 0.2) { // つかんでいる部品を回す
        const g = xr.grab.item;
        g.rot = ((g.rot - ax * 90 * dt) % 360 + 360) % 360;
        changed(g);
      }
      if (e[5]) { // B：削除
        removeItem(xr.grab.item);
        xr.grab = null;
        autosave();
        showHud('削除しました');
      }
    } else {
      if (Math.abs(ax) > 0.7 && xr.turnReady) {
        const ang = -Math.sign(ax) * Math.PI / 6;
        const head = headPos();
        head.y = rig.position.y;
        rig.position.sub(head).applyAxisAngle(UP, ang).add(head);
        rig.rotation.y += ang;
        xr.turnReady = false;
      } else if (Math.abs(ax) < 0.3) xr.turnReady = true;
      if (e[4]) cycleEye(1);
      if (e[5]) cycleEye(-1);
    }
  }

  if (xr.grab) {
    xrRay(xr.grab.ctrl);
    const p = floorPoint(new THREE.Vector3());
    if (p) { xr.grab.item.x = snapV(p.x + xr.grab.offset.x); xr.grab.item.z = snapV(p.z + xr.grab.offset.z); changed(xr.grab.item); }
  }
  if (xr.aim) {
    xrRay(xr.aim);
    const p = floorPoint(new THREE.Vector3());
    teleMarker.visible = !!p && p.distanceTo(ray.ray.origin) < 12;
    if (p) {
      p.x = THREE.MathUtils.clamp(p.x, -roomCfg.width / 2 + 0.25, roomCfg.width / 2 - 0.25);
      p.z = THREE.MathUtils.clamp(p.z, -roomCfg.depth / 2 + 0.25, roomCfg.depth / 2 - 0.25);
      teleMarker.position.set(p.x, 0.01, p.z);
    }
  }
}

// ───────── 実写スキャンの部屋（3DGS） ─────────
const scan = { mesh: null, src: null, catalog: [] };

function updateRoomVisibility() {
  if (room) room.root.visible = !scan.mesh || $('scanShowRoom').checked;
}

function syncScanInputs() {
  const t = roomCfg.scan;
  if (!t) return;
  $('scanX').value = t.pos[0]; $('scanY').value = t.pos[1]; $('scanZ').value = t.pos[2];
  $('scanRot').value = t.rotY; $('scanScale').value = t.scale; $('scanFlip').checked = t.flip;
}

function removeScan() {
  if (scan.mesh) { scene.remove(scan.mesh); scan.mesh.dispose?.(); }
  scan.mesh = scan.src = null;
  roomCfg.scan = null;
  $('scanAlign').hidden = true;
  $('scanStatus').textContent = '';
  $('scanSel').value = '';
  updateRoomVisibility();
}

// src：URL 文字列 または File。t：位置合わせ
async function openScan(src, name, t) {
  const st = $('scanStatus');
  st.textContent = '読み込み中…';
  let mesh;
  try {
    mesh = await loadSplat(renderer, scene, src, r => { st.textContent = `読み込み中 ${Math.round(r * 100)}%`; });
  } catch (e) {
    console.error(e);
    st.textContent = '読み込めませんでした';
    return;
  }
  const first = !scan.mesh;
  if (scan.mesh) { scene.remove(scan.mesh); scan.mesh.dispose?.(); }
  scan.mesh = mesh;
  scan.src = typeof src === 'string' ? src : null;
  scene.add(mesh);
  roomCfg.scan = { src: scan.src, name, pos: [...(t.pos ?? [0, 0, 0])], rotY: t.rotY ?? 0, scale: t.scale ?? 1, flip: t.flip ?? true };
  applySplatTransform(mesh, roomCfg.scan);
  syncScanInputs();
  $('scanAlign').hidden = false;
  st.textContent = name;
  if (first && !$('gridToggle').checked) { $('gridToggle').checked = true; grid.visible = true; }
  updateRoomVisibility();
  autosave();
}

// レイアウトの読込後、保存されていたスキャン部屋を開き直す
function syncScan() {
  const want = roomCfg.scan;
  if (!want) { if (scan.mesh) removeScan(); return; }
  if (want.src && want.src === scan.src && scan.mesh) { applySplatTransform(scan.mesh, want); syncScanInputs(); return; }
  if (want.src) {
    const i = scan.catalog.findIndex(r => r.file === want.src);
    $('scanSel').value = i >= 0 ? String(i) : '';
    openScan(want.src, want.name, want);
    return;
  }
  // 手元のファイルから開いた部屋は自動では開けない
  if (scan.mesh && !scan.src) { applySplatTransform(scan.mesh, want); syncScanInputs(); return; }
  roomCfg.scan = null;
  $('scanStatus').textContent = `前回の部屋（${want.name}）は「ファイルから開く」で開き直してください`;
}

$('scanSel').onchange = () => {
  const v = $('scanSel').value;
  if (v === '') { removeScan(); autosave(); return; }
  if (v === '__file') return;
  const r = scan.catalog[+v];
  openScan(r.file, r.name, r);
};
$('scanFileBtn').onclick = () => $('scanFile').click();
$('scanFile').onchange = () => {
  const f = $('scanFile').files[0];
  if (!f) return;
  let o = $('scanSel').querySelector('option[value="__file"]');
  if (!o) { o = new Option('', '__file'); $('scanSel').add(o); }
  o.textContent = 'ファイル：' + f.name;
  $('scanSel').value = '__file';
  const prev = roomCfg.scan && !roomCfg.scan.src && roomCfg.scan.name === f.name ? roomCfg.scan : {};
  openScan(f, f.name, prev);
  $('scanFile').value = '';
};
for (const id of ['scanX', 'scanY', 'scanZ', 'scanRot', 'scanScale', 'scanFlip']) {
  $(id).addEventListener(id === 'scanFlip' ? 'change' : 'input', () => {
    const t = roomCfg.scan;
    if (!t || !scan.mesh) return;
    t.pos = [+$('scanX').value || 0, +$('scanY').value || 0, +$('scanZ').value || 0];
    t.rotY = +$('scanRot').value || 0;
    t.scale = Math.max(0.01, +$('scanScale').value || 1);
    t.flip = $('scanFlip').checked;
    applySplatTransform(scan.mesh, t);
    autosave();
  });
}
$('scanShowRoom').onchange = updateRoomVisibility;

// ───────── スキャンした家具（.glb） ─────────
$('glbBtn').onclick = () => $('glbFile').click();
$('glbFile').onchange = async () => {
  const f = $('glbFile').files[0];
  if (!f) return;
  try {
    const def = await loadModelFile(f, +$('glbUnit').value);
    buildPalette();
    select(addItem(def.id, newItemSpot()));
    autosave();
  } catch (e) {
    alert('読み込めませんでした: ' + e.message);
  }
  $('glbFile').value = '';
};

// ───────── 保存・読込 ─────────
function serialize() {
  return { app: 'hoiku-vr', version: 1, room: roomCfg, items: items.map(({ type, x, z, rot, color }) => ({ type, x: +x.toFixed(3), z: +z.toFixed(3), rot: +(+rot).toFixed(1), color })) };
}

function deserialize(data) {
  [...items].forEach(removeItem);
  roomCfg = { ...DEFAULT_ROOM, ...(data.room || {}) };
  syncRoomInputs();
  rebuildRoom();
  for (const d of data.items || []) if (!addItem(d.type, d)) console.warn('部品が見つかりません:', d.type);
  syncScan();
}

function autosave() {
  if (viewingShared) return; // 人の配置を見ている間は自分の保存を上書きしない
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(serialize())); } catch { /* 保存不可の環境では無視 */ }
}

function download(name, url) {
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
}

const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
$('save').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(serialize(), null, 1)], { type: 'application/json' }));
  download(`保育室_${stamp()}.json`, url);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('load').onclick = () => $('fileInput').click();
$('fileInput').onchange = async () => {
  const f = $('fileInput').files[0];
  if (!f) return;
  try { deserialize(JSON.parse(await f.text())); autosave(); } catch (err) { alert('読み込めませんでした: ' + err.message); }
  $('fileInput').value = '';
};
$('shot').onclick = () => {
  const hb = selBox?.visible;
  if (selBox) selBox.visible = false;
  renderer.render(scene, camera);
  download(`保育室_${stamp()}.png`, renderer.domElement.toDataURL('image/png'));
  if (selBox) selBox.visible = hb;
};
// ───────── 共有リンク ─────────
let viewingShared = false;
const TITLE_KEY = 'hoiku-vr-title';

function myLayout() {
  try { const s = localStorage.getItem(STORAGE_KEY); if (s) return JSON.parse(s); } catch { /* 無視 */ }
  return SAMPLE;
}

// リンク（QRコード）を短くするため、初期値と同じ項目は省く。読込時は初期値で補われる
function compactLayout(data) {
  const room = Object.fromEntries(Object.entries(data.room).filter(([k, v]) => v != null && v !== DEFAULT_ROOM[k]));
  const its = data.items.map(({ type, x, z, rot, color }) => {
    const o = { type, x: +x.toFixed(2), z: +z.toFixed(2) };
    if (rot) o.rot = rot;
    const def = PART_MAP[type];
    if (color && !(def && !def.scanned && color === hex(def.color))) o.color = color;
    return o;
  });
  return { app: data.app, version: data.version, ...(data.title ? { title: data.title } : {}), room, items: its };
}

async function makeShareLink() {
  const title = $('shareTitle').value.trim();
  try { localStorage.setItem(TITLE_KEY, title); } catch { /* 無視 */ }
  const url = shareUrl(await encodeLayout(compactLayout({ ...serialize(), title })));
  $('shareUrl').value = url;
  drawQr($('shareQr'), url);
  return url;
}

async function openShareDialog() {
  closeSheet();
  try { $('shareTitle').value = localStorage.getItem(TITLE_KEY) || ''; } catch { /* 無視 */ }
  $('shareNative').hidden = !navigator.share;
  $('shareDlg').showModal();
  await makeShareLink();
}
let titleTimer = null;
$('shareTitle').oninput = () => { clearTimeout(titleTimer); titleTimer = setTimeout(makeShareLink, 300); };
$('shareBtn').onclick = openShareDialog;
$('mShare').onclick = openShareDialog;
$('shareClose').onclick = () => $('shareDlg').close();
$('shareCopy').onclick = async () => {
  const url = await makeShareLink();
  try { await navigator.clipboard.writeText(url); } catch { $('shareUrl').select(); document.execCommand('copy'); }
  $('shareCopy').textContent = 'コピーしました ✓';
  setTimeout(() => { $('shareCopy').textContent = 'リンクをコピー'; }, 2000);
};
$('shareNative').onclick = async () => {
  const url = await makeShareLink();
  navigator.share({ title: $('shareTitle').value || '保育環境VR', url }).catch(() => {});
};

// URL に配置が入っていれば、それを表示する（自分の保存はそのまま）
async function openSharedFromHash() {
  const code = hashCode();
  if (!code) return false;
  let data;
  try { data = await decodeLayout(code); } catch (e) {
    alert('共有リンクを読み込めませんでした（リンクが途中で切れていないか確認してください）');
    return false;
  }
  viewingShared = true;
  document.body.classList.add('viewing-shared');
  $('sharedName').textContent = `共有された配置${data.title ? '：' + data.title : ''}（変更は保存されません）`;
  $('sharedBar').hidden = false;
  fitSharedBar();
  select(null);
  deserialize(data);
  return true;
}

// お知らせの帯の高さに合わせて、その下のボタンをずらす（スマホでは帯が2行になる）
function fitSharedBar() {
  document.body.style.setProperty('--sb', $('sharedBar').offsetHeight + 18 + 'px');
}
addEventListener('resize', () => { if (viewingShared) fitSharedBar(); });

function leaveShared() {
  viewingShared = false;
  document.body.classList.remove('viewing-shared');
  $('sharedBar').hidden = true;
  history.replaceState(null, '', location.pathname + location.search);
}

$('sharedAdopt').onclick = () => {
  if (!confirm('この配置を自分の配置として保存します。今の自分の配置は置き換わります。よろしいですか？')) return;
  leaveShared();
  autosave();
  showHud('自分の配置として保存しました');
};
$('sharedBack').onclick = () => {
  leaveShared();
  select(null);
  deserialize(myLayout());
  showHud('自分の配置に戻りました');
};
// 別の共有リンクを同じタブに貼ったとき（# より後だけ変わるとページは読み直されない）
addEventListener('hashchange', () => { if (hashCode()) openSharedFromHash(); });

$('clear').onclick = () => { if (confirm('配置した部品をすべて消しますか？')) { [...items].forEach(removeItem); autosave(); } };
$('sample').onclick = () => { if (!items.length || confirm('現在の配置をサンプルに置き換えますか？')) { deserialize(SAMPLE); autosave(); } };

// 3歳児クラス想定（8m×6m）のサンプル配置
const SAMPLE = {
  room: { ...DEFAULT_ROOM },
  items: [
    { type: 'locker', x: -2.6, z: -2.8, rot: 0 },
    { type: 'shelf_low', x: -0.9, z: -2.82, rot: 0 },
    { type: 'whiteboard', x: 0.9, z: -2.7, rot: 0 },
    { type: 'piano', x: -3.62, z: -0.9, rot: 90 },
    { type: 'bookrack', x: -3.82, z: 1.3, rot: 90 },
    { type: 'rug_round', x: -2.6, z: 1.5, rot: 0 },
    { type: 'sofa', x: -2.6, z: 2.7, rot: 180 },
    { type: 'plant', x: -3.75, z: 2.75, rot: 0 },
    { type: 'table_rect', x: 0.4, z: -0.6, rot: 0 },
    { type: 'table_rect', x: 0.4, z: 1.0, rot: 0 },
    ...[-0.6, 1.0].flatMap(tz => [-0.3, 0.3].flatMap(dx => [
      { type: 'chair', x: 0.4 + dx, z: tz - 0.48, rot: 0 },
      { type: 'chair', x: 0.4 + dx, z: tz + 0.48, rot: 180 },
    ])),
    { type: 'partition', x: 2.0, z: 1.2, rot: 90 },
    { type: 'mat_rect', x: 3.05, z: 1.4, rot: 0 },
    { type: 'kitchen', x: 3.8, z: 2.2, rot: -90 },
    { type: 'shelf_low', x: 3.8, z: 0.9, rot: -90 },
    { type: 'blocks', x: 2.9, z: 1.2, rot: 0 },
    { type: 'toybox', x: 2.5, z: 2.7, rot: 180 },
    { type: 'teacher_desk', x: 3.3, z: -1.2, rot: -90 },
    { type: 'shelf_tall', x: 3.78, z: -2.4, rot: -90 },
  ],
};

// ───────── 初期化・ループ ─────────
function resize() {
  const w = view.clientWidth, h = view.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(view);

// スキャンした家具と部屋の一覧を先に読み込む（保存された配置が使っているため）
const [scannedParts, roomScans] = await Promise.all([loadModelCatalog(), loadRoomCatalog()]);
scan.catalog = roomScans;
roomScans.forEach((r, i) => $('scanSel').add(new Option(r.name, String(i))));
if (scannedParts.length) console.info(`スキャンモデル ${scannedParts.length} 件を読み込みました`);
buildPalette();
syncRoomInputs();
if (!(await openSharedFromHash())) deserialize(myLayout());
document.querySelector('[data-view="iso"]').click();

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (renderer.xr.isPresenting) updateXR(dt);
  else if (mvr.active) updateMobile(dt);
  else if (mode === 'walk') updateWalk(dt);
  else controls.update();
  updateWallVisibility();
  if (mvr.active && !renderer.xr.isPresenting) mvr.render(scene, camera);
  else renderer.render(scene, camera);
});

// デバッグ用
window.hoiku = { scene, items, serialize, camera, rig };
