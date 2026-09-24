// 家具・遊具パーツ定義
// 各パーツは原点＝床面中央、単位はメートル。build(color) が THREE.Group を返す。
import * as THREE from 'three';

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.0, ...opts });
}

function add(g, geo, color, x, y, z, opts) {
  const m = new THREE.Mesh(geo, color instanceof THREE.Material ? color : mat(color, opts));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  g.add(m);
  return m;
}
const box = (g, w, h, d, x, y, z, c, o) => add(g, new THREE.BoxGeometry(w, h, d), c, x, y, z, o);
const cyl = (g, rt, rb, h, x, y, z, c, seg = 24) => add(g, new THREE.CylinderGeometry(rt, rb, h, seg), c, x, y, z);
const sph = (g, r, x, y, z, c) => add(g, new THREE.SphereGeometry(r, 20, 14), c, x, y, z);

const WOOD = 0xd9b98c;
const WOOD_D = 0xb08a5a;

// 開いた棚（側板・天板・底板・中板・背板）
function openShelf(g, w, d, h, rows, c, t = 0.018) {
  box(g, t, h, d, -w / 2 + t / 2, h / 2, 0, c);
  box(g, t, h, d, w / 2 - t / 2, h / 2, 0, c);
  box(g, w, t, d, 0, h - t / 2, 0, c);
  box(g, w, t, d, 0, 0.04, 0, c);
  box(g, w, h, t, 0, h / 2, -d / 2 + t / 2, c);
  for (let i = 1; i < rows; i++) box(g, w - 2 * t, t, d - t, 0, 0.04 + (h - 0.04) * i / rows, t / 2, c);
}

export const PARTS = [
  // ── テーブル・椅子 ──
  {
    id: 'table_rect', name: '子ども用テーブル', cat: 'テーブル・椅子', color: 0xf2e0c0, size: [1.2, 0.6, 0.46],
    build(c) {
      const g = new THREE.Group();
      box(g, 1.2, 0.03, 0.6, 0, 0.445, 0, c);
      for (const [x, z] of [[-0.55, -0.25], [0.55, -0.25], [-0.55, 0.25], [0.55, 0.25]]) cyl(g, 0.02, 0.02, 0.43, x, 0.215, z, 0x999999, 12);
      return g;
    },
  },
  {
    id: 'table_round', name: '丸テーブル', cat: 'テーブル・椅子', color: 0xf2e0c0, size: [0.9, 0.9, 0.46],
    build(c) {
      const g = new THREE.Group();
      cyl(g, 0.45, 0.45, 0.03, 0, 0.445, 0, c, 40);
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + Math.PI / 4;
        cyl(g, 0.02, 0.02, 0.43, Math.cos(a) * 0.3, 0.215, Math.sin(a) * 0.3, 0x999999, 12);
      }
      return g;
    },
  },
  {
    id: 'chair', name: '子ども用椅子', cat: 'テーブル・椅子', color: 0x6fb3e0, size: [0.32, 0.32, 0.55],
    build(c) {
      const g = new THREE.Group();
      box(g, 0.32, 0.025, 0.3, 0, 0.26, 0, c);
      box(g, 0.32, 0.2, 0.02, 0, 0.44, -0.14, c);
      for (const [x, z] of [[-0.14, -0.13], [0.14, -0.13], [-0.14, 0.13], [0.14, 0.13]]) cyl(g, 0.012, 0.012, 0.25, x, 0.125, z, 0x888888, 10);
      for (const x of [-0.14, 0.14]) cyl(g, 0.012, 0.012, 0.2, x, 0.36, -0.14, 0x888888, 10);
      return g;
    },
  },
  {
    id: 'teacher_desk', name: '保育者用机', cat: 'テーブル・椅子', color: WOOD, size: [1.2, 0.6, 0.7],
    build(c) {
      const g = new THREE.Group();
      box(g, 1.2, 0.03, 0.6, 0, 0.685, 0, c);
      box(g, 0.4, 0.65, 0.56, 0.38, 0.335, 0, c);
      for (const [x, z] of [[-0.56, -0.26], [-0.56, 0.26]]) box(g, 0.04, 0.67, 0.04, x, 0.335, z, 0x888888);
      for (let i = 0; i < 3; i++) box(g, 0.1, 0.015, 0.01, 0.38, 0.12 + i * 0.2, 0.285, 0x666666);
      return g;
    },
  },
  {
    id: 'bench', name: 'ベンチ', cat: 'テーブル・椅子', color: WOOD, size: [1.2, 0.3, 0.26],
    build(c) {
      const g = new THREE.Group();
      box(g, 1.2, 0.03, 0.3, 0, 0.245, 0, c);
      for (const x of [-0.52, 0.52]) box(g, 0.03, 0.23, 0.26, x, 0.115, 0, c);
      return g;
    },
  },

  // ── 収納 ──
  {
    id: 'shelf_low', name: '低い棚（オープン）', cat: '収納', color: WOOD, size: [0.9, 0.35, 0.8],
    build(c) {
      const g = new THREE.Group();
      openShelf(g, 0.9, 0.35, 0.8, 2, c);
      const colors = [0xe76f51, 0xf4a261, 0x2a9d8f, 0x457b9d];
      for (let i = 0; i < 3; i++) box(g, 0.24, 0.18, 0.26, -0.28 + i * 0.28, 0.14, 0.02, colors[i]);
      for (let i = 0; i < 2; i++) box(g, 0.3, 0.2, 0.26, -0.18 + i * 0.36, 0.53, 0.02, colors[i + 2]);
      return g;
    },
  },
  {
    id: 'shelf_tall', name: '高い棚（保育者用）', cat: '収納', color: WOOD, size: [0.9, 0.4, 1.8],
    build(c) {
      const g = new THREE.Group();
      openShelf(g, 0.9, 0.4, 1.8, 5, c);
      return g;
    },
  },
  {
    id: 'locker', name: '個人ロッカー', cat: '収納', color: WOOD, size: [1.8, 0.4, 1.2],
    build(c) {
      const g = new THREE.Group();
      const w = 1.8, d = 0.4, h = 1.2, cols = 5, rows = 3, t = 0.02;
      box(g, w, h, t, 0, h / 2, -d / 2 + t / 2, c);
      for (let i = 0; i <= cols; i++) box(g, t, h, d, -w / 2 + t / 2 + (w - t) * i / cols, h / 2, 0, c);
      for (let j = 0; j <= rows; j++) box(g, w, t, d, 0, t / 2 + (h - t) * j / rows, 0, c);
      // 名札とフック
      const tags = [0xff8fa3, 0x8ecae6, 0xffd166, 0x90be6d, 0xcdb4db];
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const x = -w / 2 + (w / cols) * (i + 0.5), y = (h / rows) * (j + 1) - 0.05;
        box(g, 0.12, 0.04, 0.005, x, y, d / 2 + 0.003, tags[(i + j) % tags.length]);
      }
      return g;
    },
  },
  {
    id: 'bookrack', name: '絵本ラック', cat: '収納', color: WOOD, size: [0.9, 0.35, 0.9],
    build(c) {
      const g = new THREE.Group();
      box(g, 0.02, 0.9, 0.35, -0.44, 0.45, 0, c);
      box(g, 0.02, 0.9, 0.35, 0.44, 0.45, 0, c);
      box(g, 0.88, 0.9, 0.02, 0, 0.45, -0.165, c);
      const books = [0xe63946, 0x2a9d8f, 0xf4a261, 0x457b9d, 0xffb703, 0x8338ec];
      for (let r = 0; r < 3; r++) {
        const y = 0.12 + r * 0.28, z = 0.12 - r * 0.1;
        box(g, 0.86, 0.02, 0.06, 0, y, z + 0.03, c);
        box(g, 0.86, 0.06, 0.015, 0, y + 0.03, z + 0.06, c);
        for (let b = 0; b < 3; b++) {
          const bk = box(g, 0.24, 0.26, 0.012, -0.28 + b * 0.28, y + 0.14, z + 0.04, books[(r * 3 + b) % books.length]);
          bk.rotation.x = -0.25;
        }
      }
      return g;
    },
  },
  {
    id: 'toybox', name: 'おもちゃ箱', cat: '収納', color: 0xf4a261, size: [0.6, 0.4, 0.4],
    build(c) {
      const g = new THREE.Group();
      box(g, 0.6, 0.02, 0.4, 0, 0.01, 0, c);
      box(g, 0.6, 0.38, 0.02, 0, 0.2, 0.19, c);
      box(g, 0.6, 0.38, 0.02, 0, 0.2, -0.19, c);
      box(g, 0.02, 0.38, 0.4, 0.29, 0.2, 0, c);
      box(g, 0.02, 0.38, 0.4, -0.29, 0.2, 0, c);
      sph(g, 0.08, -0.12, 0.36, 0, 0xe63946);
      sph(g, 0.07, 0.12, 0.35, 0.05, 0x219ebc);
      return g;
    },
  },

  // ── 遊び・コーナー ──
  {
    id: 'kitchen', name: 'ままごとキッチン', cat: '遊び', color: 0xfaf3e0, size: [0.8, 0.35, 0.85],
    build(c) {
      const g = new THREE.Group();
      box(g, 0.8, 0.55, 0.35, 0, 0.275, 0, c);
      box(g, 0.8, 0.03, 0.37, 0, 0.565, 0, 0xe9c46a);
      box(g, 0.8, 0.3, 0.02, 0, 0.72, -0.165, c);
      cyl(g, 0.06, 0.06, 0.01, -0.28, 0.585, 0.02, 0x333333);
      cyl(g, 0.06, 0.06, 0.01, -0.12, 0.585, 0.02, 0x333333);
      box(g, 0.25, 0.02, 0.2, 0.2, 0.575, 0.02, 0x9fb8c8);
      cyl(g, 0.01, 0.01, 0.12, 0.2, 0.64, -0.12, 0xaaaaaa, 8);
      box(g, 0.3, 0.3, 0.005, -0.2, 0.28, 0.178, 0xe76f51);
      box(g, 0.3, 0.3, 0.005, 0.2, 0.28, 0.178, 0x2a9d8f);
      return g;
    },
  },
  {
    id: 'blocks', name: '積み木', cat: '遊び', color: 0xe9c46a, size: [0.6, 0.6, 0.3],
    build(c) {
      const g = new THREE.Group();
      const cs = [c, 0xe63946, 0x2a9d8f, 0x457b9d, 0xf4a261];
      const items = [[-0.15, 0, 0.1], [0.05, 0, -0.1], [0.2, 0, 0.12], [-0.05, 1, 0.0], [0.1, 1, 0.05], [0.02, 2, 0.02]];
      items.forEach(([x, lvl, z], i) => {
        const b = box(g, 0.12, 0.1, 0.12, x, 0.05 + lvl * 0.1, z, cs[i % cs.length]);
        b.rotation.y = i * 0.4;
      });
      add(g, new THREE.ConeGeometry(0.06, 0.12, 4), 0xe63946, 0.02, 0.36, 0.02).rotation.y = Math.PI / 4;
      return g;
    },
  },
  {
    id: 'slide', name: '室内すべり台', cat: '遊び', color: 0xffb703, size: [1.8, 0.6, 0.9],
    build(c) {
      const g = new THREE.Group();
      // 階段部
      for (let i = 0; i < 4; i++) box(g, 0.25, 0.2 + i * 0.2, 0.55, -0.75 + i * 0.12 + 0.06, (0.2 + i * 0.2) / 2, 0, 0x8ecae6);
      box(g, 0.45, 0.8, 0.55, -0.2, 0.4, 0, 0x8ecae6);
      // スロープ
      const s = box(g, 1.1, 0.04, 0.5, 0.45, 0.42, 0, c);
      s.rotation.z = -Math.atan2(0.75, 1.0);
      for (const z of [-0.26, 0.26]) {
        const r = box(g, 1.1, 0.1, 0.03, 0.45, 0.47, z, c);
        r.rotation.z = s.rotation.z;
      }
      // 手すり
      for (const z of [-0.26, 0.26]) box(g, 0.45, 0.04, 0.03, -0.2, 1.05, z, 0xe63946);
      for (const [x, z] of [[-0.4, -0.26], [-0.4, 0.26], [0.0, -0.26], [0.0, 0.26]]) cyl(g, 0.015, 0.015, 0.25, x, 0.93, z, 0xe63946, 8);
      return g;
    },
  },
  {
    id: 'piano', name: 'ピアノ', cat: '遊び', color: 0x1a1a1a, size: [1.5, 0.6, 1.25],
    build(c) {
      const g = new THREE.Group();
      const p = mat(c, { roughness: 0.25, metalness: 0.1 });
      box(g, 1.5, 1.25, 0.35, 0, 0.625, -0.12, p);
      box(g, 1.5, 0.1, 0.3, 0, 0.72, 0.15, p);
      box(g, 1.3, 0.03, 0.16, 0, 0.785, 0.2, 0xfafafa);
      for (let i = 0; i < 18; i++) if (i % 7 !== 2 && i % 7 !== 6) box(g, 0.035, 0.02, 0.09, -0.61 + i * 0.072 + 0.036, 0.805, 0.16, 0x111111);
      box(g, 0.08, 0.65, 0.3, -0.71, 0.325, 0.15, p);
      box(g, 0.08, 0.65, 0.3, 0.71, 0.325, 0.15, p);
      return g;
    },
  },
  {
    id: 'whiteboard', name: 'ホワイトボード', cat: '遊び', color: 0xfafafa, size: [1.2, 0.5, 1.6],
    build(c) {
      const g = new THREE.Group();
      box(g, 1.2, 0.8, 0.03, 0, 1.15, 0, c);
      box(g, 1.24, 0.84, 0.02, 0, 1.15, -0.02, 0xaaaaaa);
      for (const x of [-0.55, 0.55]) {
        box(g, 0.04, 1.55, 0.04, x, 0.775, -0.04, 0xaaaaaa);
        box(g, 0.04, 0.03, 0.5, x, 0.05, -0.04, 0xaaaaaa);
      }
      return g;
    },
  },
  {
    id: 'ballpool', name: 'ボールプール', cat: '遊び', color: 0x8ecae6, size: [1.2, 1.2, 0.4],
    build(c) {
      const g = new THREE.Group();
      const outer = new THREE.CylinderGeometry(0.6, 0.6, 0.4, 32, 1, true);
      add(g, outer, c, 0, 0.2, 0, { side: THREE.DoubleSide });
      add(g, new THREE.TorusGeometry(0.6, 0.05, 10, 32), c, 0, 0.4, 0).rotation.x = Math.PI / 2;
      const bc = [0xe63946, 0xffb703, 0x2a9d8f, 0x457b9d, 0xffffff];
      for (let i = 0; i < 60; i++) {
        const r = Math.sqrt(Math.random()) * 0.5, a = Math.random() * Math.PI * 2;
        sph(g, 0.04, Math.cos(a) * r, 0.2 + Math.random() * 0.12, Math.sin(a) * r, bc[i % bc.length]);
      }
      return g;
    },
  },

  // ── 床・生活 ──
  {
    id: 'mat_rect', name: 'マット（四角）', cat: '床・生活', color: 0x90be6d, size: [1.8, 1.8, 0.02],
    build(c) {
      const g = new THREE.Group();
      box(g, 1.8, 0.02, 1.8, 0, 0.01, 0, c).castShadow = false;
      return g;
    },
  },
  {
    id: 'rug_round', name: 'ラグ（円形）', cat: '床・生活', color: 0xffc8dd, size: [2.0, 2.0, 0.015],
    build(c) {
      const g = new THREE.Group();
      cyl(g, 1.0, 1.0, 0.015, 0, 0.008, 0, c, 48).castShadow = false;
      return g;
    },
  },
  {
    id: 'futon', name: '午睡用コット', cat: '床・生活', color: 0xa2d2ff, size: [1.3, 0.55, 0.12],
    build(c) {
      const g = new THREE.Group();
      box(g, 1.3, 0.02, 0.55, 0, 0.11, 0, c);
      for (const [x, z] of [[-0.6, -0.24], [0.6, -0.24], [-0.6, 0.24], [0.6, 0.24]]) box(g, 0.04, 0.1, 0.04, x, 0.05, z, 0x666666);
      box(g, 0.25, 0.05, 0.4, -0.48, 0.145, 0, 0xffffff);
      return g;
    },
  },
  {
    id: 'babybed', name: 'ベビーベッド', cat: '床・生活', color: 0xf5ebe0, size: [1.2, 0.7, 0.95],
    build(c) {
      const g = new THREE.Group();
      box(g, 1.14, 0.08, 0.64, 0, 0.45, 0, 0xffffff);
      for (const [x, z] of [[-0.58, -0.33], [0.58, -0.33], [-0.58, 0.33], [0.58, 0.33]]) box(g, 0.05, 0.95, 0.05, x, 0.475, z, c);
      for (const z of [-0.33, 0.33]) {
        box(g, 1.16, 0.04, 0.03, 0, 0.93, z, c);
        box(g, 1.16, 0.04, 0.03, 0, 0.42, z, c);
        for (let i = 1; i < 12; i++) cyl(g, 0.01, 0.01, 0.5, -0.58 + i * 0.097, 0.67, z, c, 6);
      }
      for (const x of [-0.58, 0.58]) {
        box(g, 0.03, 0.04, 0.66, x, 0.93, 0, c);
        for (let i = 1; i < 7; i++) cyl(g, 0.01, 0.01, 0.5, x, 0.67, -0.33 + i * 0.094, c, 6);
      }
      return g;
    },
  },
  {
    id: 'sofa', name: '子ども用ソファ', cat: '床・生活', color: 0xe76f51, size: [1.0, 0.5, 0.5],
    build(c) {
      const g = new THREE.Group();
      box(g, 1.0, 0.2, 0.5, 0, 0.1, 0, c);
      box(g, 0.9, 0.08, 0.4, 0, 0.24, 0.04, c);
      box(g, 1.0, 0.3, 0.12, 0, 0.35, -0.19, c);
      for (const x of [-0.46, 0.46]) box(g, 0.08, 0.2, 0.5, x, 0.3, 0, c);
      return g;
    },
  },
  {
    id: 'partition', name: 'パーテーション', cat: '床・生活', color: WOOD, size: [1.2, 0.3, 0.9],
    build(c) {
      const g = new THREE.Group();
      box(g, 1.2, 0.9, 0.025, 0, 0.47, 0, c);
      box(g, 1.0, 0.25, 0.028, 0, 0.72, 0, 0xfefae0);
      for (const x of [-0.55, 0.55]) box(g, 0.06, 0.04, 0.3, x, 0.02, 0, WOOD_D);
      return g;
    },
  },
  {
    id: 'plant', name: '観葉植物', cat: '床・生活', color: 0x6a994e, size: [0.4, 0.4, 1.0],
    build(c) {
      const g = new THREE.Group();
      cyl(g, 0.16, 0.12, 0.3, 0, 0.15, 0, 0xbc6c25);
      cyl(g, 0.02, 0.02, 0.4, 0, 0.45, 0, 0x6f4e37, 8);
      sph(g, 0.22, 0, 0.75, 0, c);
      sph(g, 0.15, 0.12, 0.62, 0.05, c);
      sph(g, 0.14, -0.1, 0.65, -0.06, c);
      return g;
    },
  },
  {
    id: 'sink', name: '子ども用手洗い場', cat: '床・生活', color: 0xffffff, size: [1.2, 0.45, 0.9],
    build(c) {
      const g = new THREE.Group();
      box(g, 1.2, 0.55, 0.45, 0, 0.275, 0, 0xcdb4db);
      box(g, 1.2, 0.04, 0.47, 0, 0.57, 0, c);
      for (const x of [-0.3, 0.3]) {
        box(g, 0.36, 0.02, 0.28, x, 0.595, 0.02, 0xd0e7f0);
        cyl(g, 0.012, 0.012, 0.15, x, 0.66, -0.16, 0xbbbbbb, 8);
        box(g, 0.012, 0.012, 0.08, x, 0.73, -0.12, 0xbbbbbb);
      }
      box(g, 1.0, 0.35, 0.01, 0, 0.9, -0.22, 0xe0f0f8, { roughness: 0.1, metalness: 0.5 });
      return g;
    },
  },
];

export const PART_MAP = Object.fromEntries(PARTS.map(p => [p.id, p]));
