// 部屋（床・壁・窓・ドア・天井）の生成
import * as THREE from 'three';

export const DEFAULT_ROOM = {
  width: 8.0,       // 東西 (m)
  depth: 6.0,       // 南北 (m)
  height: 2.7,      // 天井高 (m)
  floorColor: '#d9b98c',
  wallColor: '#fbf7ee',
  windowWall: 'south',
  doorWall: 'north',
};

function floorTexture(hex) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 512;
  const ctx = cv.getContext('2d');
  const base = new THREE.Color(hex);
  const rows = 8;
  for (let r = 0; r < rows; r++) {
    let x = -(r % 2) * 128;
    while (x < 512) {
      const len = 256;
      const k = 0.9 + Math.random() * 0.15;
      ctx.fillStyle = `rgb(${base.r * 255 * k | 0},${base.g * 255 * k | 0},${base.b * 255 * k | 0})`;
      ctx.fillRect(x, r * 64, len, 64);
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, r * 64, len, 64);
      x += len;
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 開口部を抜いた壁を短冊状の箱で組み立てる（ローカル座標：長さ方向 x、内向き法線 +z）
function buildWallMesh(g, length, height, thick, openings, material) {
  const xs = new Set([-length / 2, length / 2]);
  for (const o of openings) { xs.add(o.x0); xs.add(o.x1); }
  const sorted = [...xs].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i], b = sorted[i + 1];
    if (b - a < 1e-4) continue;
    const mid = (a + b) / 2;
    const cuts = openings.filter(o => o.x0 <= mid && mid <= o.x1).sort((p, q) => p.y0 - q.y0);
    let y = 0;
    const solids = [];
    for (const o of cuts) { if (o.y0 > y) solids.push([y, o.y0]); y = Math.max(y, o.y1); }
    if (y < height) solids.push([y, height]);
    for (const [y0, y1] of solids) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(b - a, y1 - y0, thick), material);
      m.position.set(mid, (y0 + y1) / 2, -thick / 2);
      m.receiveShadow = true;
      m.castShadow = true;
      g.add(m);
    }
  }
}

function addWindow(g, o) {
  const w = o.x1 - o.x0, h = o.y1 - o.y0, cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2;
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xcfcfcf, roughness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.18, roughness: 0.05 });
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glass);
  pane.position.set(cx, cy, -0.06);
  g.add(pane);
  const t = 0.04;
  for (const [fw, fh, fx, fy] of [[w, t, cx, o.y0], [w, t, cx, o.y1], [t, h, o.x0, cy], [t, h, o.x1, cy], [t, h, cx, cy]]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, 0.06), frameMat);
    f.position.set(fx, fy, -0.06);
    g.add(f);
  }
}

function addDoor(g, o) {
  const w = o.x1 - o.x0, h = o.y1 - o.y0, cx = (o.x0 + o.x1) / 2;
  const door = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.04), new THREE.MeshStandardMaterial({ color: 0xc8a27a, roughness: 0.7 }));
  door.position.set(cx, h / 2, -0.1);
  door.receiveShadow = true;
  g.add(door);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.5, 0.5), new THREE.MeshStandardMaterial({ color: 0xcfe8ff, roughness: 0.1 }));
  win.position.set(cx, 1.35, -0.079);
  g.add(win);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), new THREE.MeshStandardMaterial({ color: 0x999999, metalness: 0.6, roughness: 0.3 }));
  knob.position.set(o.x1 - 0.12, 0.9, -0.07);
  g.add(knob);
}

export function buildRoom(cfg) {
  const { width: W, depth: D, height: H } = cfg;
  const root = new THREE.Group();
  root.name = 'room';

  // 床
  const tex = floorTexture(cfg.floorColor);
  tex.repeat.set(W / 2, D / 2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.name = 'floor';
  root.add(floor);

  // 屋外の地面
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0xb7c9a8, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  root.add(ground);

  const wallMat = new THREE.MeshStandardMaterial({ color: cfg.wallColor, roughness: 0.9 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x9c7b58, roughness: 0.8 });
  const thick = 0.12;

  // 各壁：位置・回転・長さ。ローカル +z が室内向き
  const defs = {
    north: { len: W, pos: [0, 0, -D / 2], rotY: 0, normal: [0, 0, 1] },
    south: { len: W, pos: [0, 0, D / 2], rotY: Math.PI, normal: [0, 0, -1] },
    west: { len: D, pos: [-W / 2, 0, 0], rotY: Math.PI / 2, normal: [1, 0, 0] },
    east: { len: D, pos: [W / 2, 0, 0], rotY: -Math.PI / 2, normal: [-1, 0, 0] },
  };

  const walls = [];
  for (const [key, d] of Object.entries(defs)) {
    const g = new THREE.Group();
    g.name = 'wall_' + key;
    const openings = [];
    const windows = [], doors = [];
    if (cfg.windowWall === key) {
      const n = Math.max(1, Math.floor((d.len - 1.0) / 1.8));
      const ww = 1.5, gap = (d.len - n * ww) / (n + 1);
      for (let i = 0; i < n; i++) {
        const x0 = -d.len / 2 + gap + i * (ww + gap);
        const o = { x0, x1: x0 + ww, y0: 0.8, y1: Math.min(2.3, H - 0.2) };
        openings.push(o); windows.push(o);
      }
    }
    if (cfg.doorWall === key) {
      const o = { x0: d.len / 2 - 1.3, x1: d.len / 2 - 0.4, y0: 0, y1: Math.min(2.0, H - 0.1) };
      // 窓と重なる場合は窓を削る
      for (let i = windows.length - 1; i >= 0; i--) if (windows[i].x1 > o.x0 - 0.1) { openings.splice(openings.indexOf(windows[i]), 1); windows.splice(i, 1); }
      openings.push(o); doors.push(o);
    }
    buildWallMesh(g, d.len + thick * 2, H, thick, openings.map(o => ({ ...o })), wallMat);
    windows.forEach(o => addWindow(g, o));
    doors.forEach(o => addDoor(g, o));
    // 幅木
    const base = new THREE.Mesh(new THREE.BoxGeometry(d.len, 0.08, 0.015), baseMat);
    base.position.set(0, 0.04, 0.008);
    if (!doors.length) g.add(base);
    g.position.set(...d.pos);
    g.rotation.y = d.rotY;
    g.userData.normal = new THREE.Vector3(...d.normal);
    g.userData.center = new THREE.Vector3(d.pos[0], H / 2, d.pos[2]);
    root.add(g);
    walls.push(g);
  }

  // 天井と照明パネル
  const ceiling = new THREE.Group();
  const cm = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }));
  cm.rotation.x = Math.PI / 2;
  cm.position.y = H;
  ceiling.add(cm);
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff8e8, emissiveIntensity: 1 });
  for (let x = -W / 2 + 1.5; x < W / 2 - 0.5; x += 2.5) for (let z = -D / 2 + 1.5; z < D / 2 - 0.5; z += 2.5) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.03, 0.3), lightMat);
    p.position.set(x, H - 0.015, z);
    ceiling.add(p);
  }
  root.add(ceiling);

  return { root, floor, walls, ceiling };
}
