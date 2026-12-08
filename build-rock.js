// Builds the stone sprite for the "billions of years ago" pages from the rendered turn of the stone (transparent PNG frames, BATU-_00001.png ...).
// The turn is not even: the first frames barely move while the last ones jump (the stone swings from its front to its back). So the sheet keeps
// frames spaced evenly by how much the picture changes (STEP), not evenly in time: the page then plays them at a steady apparent speed.
// Every kept frame is cropped to one shared box (the union of all stones) and packed into one sheet.
// Output: assets/story/rock_sprite.webp and assets/story/rock_sprite.json
// Run:  node build-rock.js "C:\path\to\frames"        (set FFMPEG=path\to\ffmpeg.exe if it is not on PATH)
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const FF = process.env.FFMPEG || 'ffmpeg', DIR = process.argv[2];
if (!DIR) throw new Error('usage: node build-rock.js <frames folder>');
const N = 1440, THR = 40, CELL_W = +(process.env.CELL||400), COLS = +(process.env.COLS||9), M = 10, STEP = +(process.env.STEP||11), S = 96;
const TMP = path.join(__dirname, '.rock-tmp'); fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
const run = args => execFileSync(FF, ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 30 });
const files = fs.readdirSync(DIR).filter(f => /\.png$/i.test(f)).sort();
let a = 1e9, b = -1, c = 1e9, d = -1; const small = [];
for (const f of files) {
  const px = run(['-i', path.join(DIR, f), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (px[(y * N + x) * 4 + 3] > THR) { if (x < a) a = x; if (x > b) b = x; if (y < c) c = y; if (y > d) d = y; }
  small.push(run(['-i', path.join(DIR, f), '-vf', `scale=${S}:${S},format=rgba`, '-f', 'rawvideo', '-']));
}
const dist = (p, q) => { let s = 0; for (let i = 0; i < p.length; i += 4) { const A = p[i + 3] / 255, B = q[i + 3] / 255; s += Math.abs(p[i] * A - q[i] * B) + Math.abs(p[i + 1] * A - q[i + 1] * B) + Math.abs(p[i + 2] * A - q[i + 2] * B); } return s / (S * S); };
const cum = [0]; for (let i = 1; i < files.length; i++) cum.push(cum[i - 1] + dist(small[i - 1], small[i]));
const keep = [0]; let acc = 0;
for (let i = 1; i < files.length; i++) { acc += dist(small[i - 1], small[i]); if (acc >= STEP || i === files.length - 1) { keep.push(i); acc = 0; } }
a = Math.max(0, a - M); c = Math.max(0, c - M); b = Math.min(N - 1, b + M); d = Math.min(N - 1, d + M);
const cw = b - a + 1, ch = d - c + 1, CELL_H = Math.round(CELL_W * ch / cw), ROWS = Math.ceil(keep.length / COLS);
console.log('union box', a, c, cw + 'x' + ch, 'cell', CELL_W + 'x' + CELL_H, 'keeping', keep.length, 'of', files.length);
keep.forEach((k, i) => run(['-i', path.join(DIR, files[k]), '-vf', `format=gbrap,crop=${cw}:${ch}:${a}:${c},premultiply=inplace=1,scale=${CELL_W}:${CELL_H}:flags=lanczos,unpremultiply=inplace=1,format=rgba`, '-frames:v', '1', path.join(TMP, String(i).padStart(3, '0') + '.png')]));
for (let i = keep.length; i < COLS * ROWS; i++) run(['-f', 'lavfi', '-i', `color=c=black@0:s=${CELL_W}x${CELL_H},format=rgba`, '-frames:v', '1', path.join(TMP, String(i).padStart(3, '0') + '.png')]);
const sheet = path.join(TMP, 'sheet.png'), out = path.join(__dirname, 'assets', 'story', 'rock_sprite.webp');
run(['-framerate', '1', '-i', path.join(TMP, '%03d.png'), '-vf', `tile=${COLS}x${ROWS}:padding=0:margin=0:color=black@0`, '-frames:v', '1', sheet]);
run(['-i', sheet, '-c:v', 'libwebp', '-quality', process.env.Q || '72', '-compression_level', '6', out]);
// where each kept frame sits along the path of the turn (0..1). The page plays by this, so the stone turns at a steady apparent speed even where the source frames are unevenly spaced; the closing jump from the last frame back to the first (turn is a loop) is counted as at most CLOSE units so it does not hog the time
const CLOSE = 14, last = files.length - 1, total = cum[last] + Math.min(CLOSE, dist(small[last], small[0]));
const p = keep.map(k => +(cum[k] / total).toFixed(5));
fs.writeFileSync(path.join(__dirname, 'assets', 'story', 'rock_sprite.json'), JSON.stringify({ p, cellW: CELL_W, cellH: CELL_H, cols: COLS, rows: ROWS, frames: keep.length, srcW: cw, srcH: ch, from: keep.map(k => k + 1) }));
fs.rmSync(TMP, { recursive: true, force: true });
console.log(keep.length + ' frames, sheet ' + COLS * CELL_W + 'x' + ROWS * CELL_H + ', ' + fs.statSync(out).size + ' bytes');
