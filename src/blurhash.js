// BlurHash (blurha.sh) placeholders: a picture's few colours, from the hash the server keeps for it
// (ImageBlurHashes), decoded to a small bitmap that is shown, stretched, until the picture loads.
// Written from the format's description: a size byte, the AC maximum, a DC colour, then AC
// colours, in base 83.
const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';
const VALUE = Object.fromEntries([...CHARS].map((c, i) => [c, i]));
const base83 = s => [...s].reduce((v, c) => v * 83 + (VALUE[c] ?? 0), 0);
const toLinear = v => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
const toSrgb = v => {
  const x = Math.min(1, Math.max(0, v));
  return Math.round((x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055) * 255);
};
const signedSquare = v => Math.sign(v) * v * v;

// the hash's colours at width × height: [r, g, b] rows, top first; null if it isn't one
function decode(hash, width, height) {
  if (typeof hash !== 'string' || hash.length < 6) return null;
  const size = base83(hash[0]);
  const nx = (size % 9) + 1, ny = Math.floor(size / 9) + 1;
  if (hash.length !== 4 + 2 * nx * ny) return null;
  const max = (base83(hash[1]) + 1) / 166;
  const colors = [];
  const dc = base83(hash.slice(2, 6));
  colors.push([toLinear(dc >> 16), toLinear((dc >> 8) & 255), toLinear(dc & 255)]);
  for (let i = 1; i < nx * ny; i++) {
    const v = base83(hash.slice(4 + i * 2, 6 + i * 2));
    colors.push([Math.floor(v / 361), Math.floor(v / 19) % 19, v % 19].map(q => signedSquare((q - 9) / 9) * max));
  }
  const cosX = [], cosY = [];
  for (let x = 0; x < width; x++) for (let i = 0; i < nx; i++) cosX[x * nx + i] = Math.cos((Math.PI * x * i) / width);
  for (let y = 0; y < height; y++) for (let j = 0; j < ny; j++) cosY[y * ny + j] = Math.cos((Math.PI * y * j) / height);
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = [];
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0;
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const f = cosX[x * nx + i] * cosY[y * ny + j], c = colors[i + j * nx];
          r += c[0] * f; g += c[1] * f; b += c[2] * f;
        }
      }
      row.push([toSrgb(r), toSrgb(g), toSrgb(b)]);
    }
    rows.push(row);
  }
  return rows;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return s;
}

// rows of [r, g, b] as a 24-bit BMP (bottom row first, rows padded to 4 bytes)
function bmp(rows) {
  const h = rows.length, w = rows[0].length, stride = (w * 3 + 3) & ~3;
  const size = 54 + stride * h;
  const b = new Uint8Array(size);
  const u32 = (at, v) => { b[at] = v & 255; b[at + 1] = (v >> 8) & 255; b[at + 2] = (v >> 16) & 255; b[at + 3] = (v >>> 24) & 255; };
  b[0] = 0x42; b[1] = 0x4d; u32(2, size); u32(10, 54);
  u32(14, 40); u32(18, w); u32(22, h); b[26] = 1; b[28] = 24; u32(34, stride * h);
  for (let y = 0; y < h; y++) {
    const at = 54 + (h - 1 - y) * stride;
    rows[y].forEach(([r, g, bl], x) => { b[at + x * 3] = bl; b[at + x * 3 + 1] = g; b[at + x * 3 + 2] = r; });
  }
  return b;
}

const made = new Map(); // hash -> data: URI (the latest few hundred)
// a data: URI of the hash's picture, or null
export function blurhashUri(hash, width = 24, height = 24) {
  const key = `${hash}:${width}x${height}`;
  if (made.has(key)) return made.get(key);
  const rows = decode(hash, width, height);
  const uri = rows ? `data:image/bmp;base64,${base64(bmp(rows))}` : null;
  made.set(key, uri);
  if (made.size > 400) made.delete(made.keys().next().value);
  return uri;
}
