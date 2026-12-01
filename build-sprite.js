// Builds the ring sprite used by the hero from the sharp frames in source/ring_hd/. The playback order is source/ring_hd/order.json
// (or the file names, sorted, if there is no order.json).
// Each frame is a 1125x2000 transparent image of the ring; consecutive identical frames are merged. Every ring is cropped
// around its own centre into a CELL_W x CELL_H cell (at SCALE of the source size) and the cells are packed into one
// sheet. Output: assets/ring_sprite.webp and assets/ring_sprite.json.
// Run:  node build-sprite.js        (set FFMPEG=path\to\ffmpeg.exe if it is not on PATH)
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const FF = process.env.FFMPEG || 'ffmpeg';
const ROOT = __dirname, DIR = path.join(ROOT, 'source', 'ring_hd'), TMP = path.join(ROOT, '.sprite-tmp');
// Rings are cropped around their centre at full resolution (SRC_W x SRC_H), then scaled by SCALE into the cell. 0.7 keeps the
// sheet under 4096 px in both directions (a common GPU texture limit) while staying sharper than the on-screen size.
const SRC_W = 820, SRC_H = 990, SCALE = 0.7, CELL_W = Math.round(SRC_W * SCALE), CELL_H = Math.round(SRC_H * SCALE), COLS = 7, PAD = 120, BBOX_THR = 40, W = 1125, H = 2000;
fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
const run = args => execFileSync(FF, ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 30 });
const manifest = path.join(DIR, 'order.json');
const files = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')).order : fs.readdirSync(DIR).filter(f => /\.webp$/i.test(f)).sort();
const frames = [];   // unique consecutive frames
for (const f of files) {
  const buf = fs.readFileSync(path.join(DIR, f)), hash = crypto.createHash('sha1').update(buf).digest('hex');
  if (frames.length && frames[frames.length - 1].hash === hash) { frames[frames.length - 1].dupes++; continue; }
  frames.push({ file: f, hash, dupes: 0 });
}
const ROWS = Math.ceil(frames.length / COLS);
frames.forEach((fr, i) => {
  const px = run(['-i', path.join(DIR, fr.file), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']);
  let a = 1e9, b = -1, c = 1e9, d = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 4 + 3] > BBOX_THR) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }
  fr.bb = { w: b - a + 1, h: d - c + 1, cx: (a + b) / 2, cy: (c + d) / 2 };
  if (fr.bb.w > SRC_W - 8 || fr.bb.h > SRC_H - 8) throw new Error(`${fr.file}: ring ${fr.bb.w}x${fr.bb.h} does not fit the ${SRC_W}x${SRC_H} crop`);
  const X = Math.round(fr.bb.cx) + PAD - SRC_W / 2, Y = Math.round(fr.bb.cy) + PAD - SRC_H / 2;
  run(['-i', path.join(DIR, fr.file), '-vf', `format=rgba,pad=${W + 2 * PAD}:${H + 2 * PAD}:${PAD}:${PAD}:color=black@0,crop=${SRC_W}:${SRC_H}:${X}:${Y},format=gbrap,premultiply=inplace=1,scale=${CELL_W}:${CELL_H}:flags=lanczos,unpremultiply=inplace=1,format=rgba`, '-frames:v', '1', path.join(TMP, String(i).padStart(2, '0') + '.png')]);
});
for (let i = frames.length; i < COLS * ROWS; i++) run(['-f', 'lavfi', '-i', `color=c=black@0:s=${CELL_W}x${CELL_H},format=rgba`, '-frames:v', '1', path.join(TMP, String(i).padStart(2, '0') + '.png')]);
const sheetPng = path.join(TMP, 'sheet.png'), out = path.join(ROOT, 'assets', 'ring_sprite.webp');
run(['-framerate', '1', '-i', path.join(TMP, '%02d.png'), '-vf', `tile=${COLS}x${ROWS}:padding=0:margin=0:color=black@0`, '-frames:v', '1', sheetPng]);
run(['-i', sheetPng, '-c:v', 'libwebp', '-quality', '90', '-compression_level', '6', out]);
console.log(frames.length + ' unique frames (' + files.length + ' files), sheet ' + COLS * CELL_W + 'x' + ROWS * CELL_H + ', ' + fs.statSync(out).size + ' bytes');
frames.forEach((f, i) => console.log(i, f.file, f.bb.w + 'x' + f.bb.h, f.dupes ? '(+' + f.dupes + ' identical)' : ''));
fs.writeFileSync(path.join(ROOT, 'assets', 'ring_sprite.json'), JSON.stringify({ cellW: CELL_W, cellH: CELL_H, cols: COLS, rows: ROWS, frames: frames.length, srcRing: frames.map(f => [f.bb.w, f.bb.h]) }));
fs.rmSync(TMP, { recursive: true, force: true });
