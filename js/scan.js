// 実物スキャンの読み込み
//  - 家具・おもちゃ：3Dスキャナ（Einstar など）で作った .glb を部品として登録
//  - 部屋：フォトグラメトリ／3DGS（ガウシアンスプラット）を背景として表示
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { PARTS, PART_MAP } from './parts.js';

const gltfLoader = new GLTFLoader();
const draco = new DRACOLoader();
draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/libs/draco/gltf/');
gltfLoader.setDRACOLoader(draco);
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

const deg = THREE.MathUtils.degToRad;

// 読み込んだモデルを「原点＝床面の中央、単位 m」に揃えて部品定義にする
function registerModel(root, meta) {
  root.scale.setScalar(meta.scale ?? 1);
  root.rotation.set(deg(meta.rotX ?? 0), deg(meta.rotY ?? 0), deg(meta.rotZ ?? 0));
  const wrap = new THREE.Group();
  wrap.add(root);
  wrap.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(wrap);
  const c = bb.getCenter(new THREE.Vector3());
  root.position.set(-c.x, -bb.min.y, -c.z);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const s = bb.getSize(new THREE.Vector3());
  const def = {
    id: meta.id,
    name: meta.name,
    cat: meta.cat || 'スキャン',
    size: [s.x, s.z, s.y],
    scanned: true, // 形・色は実物のまま（色変更なし、ジオメトリは共有）
    build: () => wrap.clone(true),
  };
  const i = PARTS.findIndex(p => p.id === def.id);
  if (i >= 0) PARTS[i] = def; else PARTS.push(def);
  PART_MAP[def.id] = def;
  return def;
}

// models/models.json に書かれたスキャンモデルをまとめて読み込む
export async function loadModelCatalog(url = 'models/models.json') {
  let list;
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) return [];
    list = await r.json();
  } catch { return []; }
  const results = await Promise.allSettled(list.map(async m => {
    const gltf = await gltfLoader.loadAsync(m.file);
    return registerModel(gltf.scene, m);
  }));
  results.forEach((r, i) => { if (r.status === 'rejected') console.warn('モデルを読み込めません:', list[i].file, r.reason); });
  return results.filter(r => r.status === 'fulfilled').map(r => r.value);
}

// 手元の .glb ファイルを一時的に部品として追加（ページを再読込すると消える）
export async function loadModelFile(file, scale = 1) {
  const buf = await file.arrayBuffer();
  const gltf = await gltfLoader.parseAsync(buf, '');
  const base = file.name.replace(/\.[^.]+$/, '');
  return registerModel(gltf.scene, { id: 'file_' + base, name: base, cat: 'スキャン（一時）', scale });
}

// ───────── 部屋のスキャン（3DGS） ─────────
let sparkMod = null;
let spark = null;

async function ensureSpark(renderer, scene) {
  if (!sparkMod) sparkMod = await import('@sparkjsdev/spark');
  if (!spark) {
    spark = new sparkMod.SparkRenderer({ renderer });
    scene.add(spark);
  }
  return sparkMod;
}

// src: URL 文字列 または File。onProgress(0..1)
export async function loadSplat(renderer, scene, src, onProgress) {
  const { SplatMesh } = await ensureSpark(renderer, scene);
  const opts = { onProgress: e => e.total && onProgress?.(e.loaded / e.total) };
  if (typeof src === 'string') opts.url = src;
  else { opts.fileBytes = await src.arrayBuffer(); opts.fileName = src.name; }
  const mesh = new SplatMesh(opts);
  await mesh.initialized;
  return mesh;
}

// 位置合わせ：pos [x,y,z] m、rotY °、scale、flip（上下反転。多くの 3DGS ファイルは Y 軸が下向き）
export function applySplatTransform(mesh, t) {
  mesh.position.set(...t.pos);
  mesh.quaternion.setFromEuler(new THREE.Euler(t.flip ? Math.PI : 0, deg(t.rotY), 0, 'YXZ'));
  mesh.scale.setScalar(t.scale);
}

export async function loadRoomCatalog(url = 'scans/rooms.json') {
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    return r.ok ? await r.json() : [];
  } catch { return []; }
}
