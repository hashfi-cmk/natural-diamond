// Builds the kimberlite stone sprite (rough stone turning into a crystal) from a green-screen video.
// The green background is keyed out to real alpha, the corner watermark is painted over before keying, every STEP-th frame is kept,
// cropped to one shared box (the union of all stones) and packed into one sheet.
// Output: assets/story/kim_sprite.webp and assets/story/kim_sprite.json
// Run:  node build-kimberlite.js "C:\path\to\video.mp4"        (set FFMPEG=path\to\ffmpeg.exe if it is not on PATH)
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const FF = process.env.FFMPEG || 'ffmpeg', VID = process.argv[2];
if (!VID) throw new Error('usage: node build-kimberlite.js <video>');
const N = 1440, THR = 40, STEP = +(process.env.STEP || 2), CELL_W = +(process.env.CELL || 380), COLS = +(process.env.COLS || 10), M = 8;
const GREEN = '0x00fd26', SIM = process.env.SIM || '0.18', BLEND = process.env.BLEND || '0.07';
const TMP = path.join(__dirname, '.kim-tmp'); fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
const run = args => execFileSync(FF, ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 30 });
// 1. key every kept frame (watermark box painted green first; mild despill removes the green edge)
run(['-i', VID, '-vf', `select='not(mod(n\,${STEP}))',drawbox=x=1150:y=1340:w=290:h=100:color=${GREEN}:t=fill,colorkey=${GREEN}:${SIM}:${BLEND},despill=type=green:mix=0.5:expand=0.0,format=rgba`, '-fps_mode', 'vfr', path.join(TMP, 'f%03d.png')]);
const files = fs.readdirSync(TMP).filter(f => /^f\d+\.png$/.test(f)).sort();
// 2. union box of all stones
let a = 1e9, b = -1, c = 1e9, d = -1;
for (const f of files) {
  const px = run(['-i', path.join(TMP, f), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (px[(y * N + x) * 4 + 3] > THR) { if (x < a) a = x; if (x > b) b = x; if (y < c) c = y; if (y > d) d = y; }
}
a = Math.max(0, a - M); c = Math.max(0, c - M); b = Math.min(N - 1, b + M); d = Math.min(N - 1, d + M);
const cw = b - a + 1, ch = d - c + 1, CELL_H = Math.round(CELL_W * ch / cw), ROWS = Math.ceil(files.length / COLS);
console.log('union box', a, c, cw + 'x' + ch, 'cell', CELL_W + 'x' + CELL_H, 'frames', files.length);
// 3. crop, scale (premultiplied, so edges stay clean) and pack
const sheet = path.join(TMP, 'sheet.png'), out = path.join(__dirname, 'assets', 'story', 'kim_sprite.webp');
run(['-framerate', '1', '-i', path.join(TMP, 'f%03d.png'), '-vf', `format=gbrap,crop=${cw}:${ch}:${a}:${c},premultiply=inplace=1,scale=${CELL_W}:${CELL_H}:flags=lanczos,unpremultiply=inplace=1,format=rgba,tile=${COLS}x${ROWS}:padding=0:margin=0:color=black@0`, '-frames:v', '1', sheet]);
run(['-i', sheet, '-c:v', 'libwebp', '-quality', process.env.Q || '78', '-compression_level', '6', out]);
fs.writeFileSync(path.join(__dirname, 'assets', 'story', 'kim_sprite.json'), JSON.stringify({ cellW: CELL_W, cellH: CELL_H, cols: COLS, rows: ROWS, frames: files.length, srcW: cw, srcH: ch }));
fs.rmSync(TMP, { recursive: true, force: true });
console.log(files.length + ' frames, sheet ' + COLS * CELL_W + 'x' + ROWS * CELL_H + ', ' + fs.statSync(out).size + ' bytes');
