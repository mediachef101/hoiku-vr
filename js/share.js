// 配置を URL（# のあと）に入れて共有する。サーバーには何も送らない・保存しない
import qrcode from 'qrcode-generator';

const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

// 先頭 1 文字は形式：z＝圧縮あり、j＝圧縮なし（古いブラウザ用）
export async function encodeLayout(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  if ('CompressionStream' in window) return 'z' + b64url(await pipe(bytes, new CompressionStream('deflate-raw')));
  return 'j' + b64url(bytes);
}

export async function decodeLayout(code) {
  let bytes = unb64url(code.slice(1));
  if (code[0] === 'z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  else if (code[0] !== 'j') throw new Error('形式が違います');
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (data.app !== 'hoiku-vr') throw new Error('保育環境VRの配置ではありません');
  return data;
}

export const shareUrl = code => location.origin + location.pathname + '#d=' + code;

export function hashCode() {
  const m = location.hash.match(/^#d=([A-Za-z0-9_-]+)$/);
  return m ? m[1] : null;
}

export function drawQr(canvas, text) {
  const qr = qrcode(0, 'L');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount(), cell = Math.max(2, Math.floor(400 / (n + 8))), size = (n + 8) * cell;
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + 4) * cell, (r + 4) * cell, cell, cell);
}
