// スマホ用：ジャイロで見回す／二眼（Cardboard 型ゴーグル）表示
import * as THREE from 'three';
import { StereoEffect } from 'three/addons/effects/StereoEffect.js';

const Z = new THREE.Vector3(0, 0, 1);
const Y = new THREE.Vector3(0, 1, 0);
const Q_SCREEN = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // 端末の背面を向く
const euler = new THREE.Euler();
const q0 = new THREE.Quaternion();

export class MobileVR {
  constructor(renderer) {
    this.renderer = renderer;
    this.stereo = new StereoEffect(renderer);
    this.stereo.setEyeSeparation(0.064);
    this.active = false;
    this.useStereo = false;
    this.orient = null;       // 最新の deviceorientation
    this.yawOffset = null;    // 開始時の向きを合わせる補正
    this.walking = false;
    this.onOrient = e => { if (e.alpha != null) this.orient = e; };
  }

  static supported() {
    return 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches;
  }

  // ボタン操作の中で呼ぶ（iOS の許可ダイアログ・全画面のため）
  async start(stereo, startYaw) {
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      const r = await DeviceOrientationEvent.requestPermission().catch(() => 'denied');
      if (r !== 'granted') throw new Error('モーションセンサーの使用が許可されませんでした');
    }
    addEventListener('deviceorientation', this.onOrient);
    this.useStereo = stereo;
    this.startYaw = startYaw;
    this.yawOffset = null;
    this.active = true;
    if (stereo) {
      await document.documentElement.requestFullscreen?.().catch(() => {});
      await screen.orientation?.lock?.('landscape').catch(() => {});
    }
  }

  stop() {
    removeEventListener('deviceorientation', this.onOrient);
    this.active = false;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    screen.orientation?.unlock?.();
  }

  // camera の向きを端末の向きに合わせる。前方（水平）の単位ベクトルを返す
  update(camera) {
    const o = this.orient;
    if (o) {
      const a = THREE.MathUtils.degToRad(o.alpha), b = THREE.MathUtils.degToRad(o.beta), g = THREE.MathUtils.degToRad(o.gamma);
      const sa = THREE.MathUtils.degToRad(screen.orientation?.angle ?? window.orientation ?? 0);
      euler.set(b, a, -g, 'YXZ');
      camera.quaternion.setFromEuler(euler).multiply(Q_SCREEN).multiply(q0.setFromAxisAngle(Z, -sa));
      if (this.yawOffset === null) {
        const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
        this.yawOffset = this.startYaw - e.y;
      }
      camera.quaternion.premultiply(q0.setFromAxisAngle(Y, this.yawOffset));
    }
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    f.y = 0;
    return f.lengthSq() > 1e-6 ? f.normalize() : f;
  }

  render(scene, camera) {
    if (this.useStereo) this.stereo.render(scene, camera);
    else this.renderer.render(scene, camera);
  }

  setSize(w, h) { this.stereo.setSize(w, h); }
}
