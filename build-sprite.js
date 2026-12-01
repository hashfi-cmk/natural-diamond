// Builds the HD ring sprite sheets used by the hero.
//   source/ring_intro_sheet.webp  2000x544  (2 rows x 10): top-down -> front pose, 20 frames
//   source/ring_spin_sheet.webp   2000x1100 (4 rows x 10): the 40-frame spin
//   source/ring_topdown_sharp.webp / ring_front_sharp.webp: sharp stills that replace frame 0 and frame 20
// Every ring is re-centred in its cell, upscaled HD x with Lanczos (premultiplied alpha, so no halos) and
// lightly sharpened. Output: assets/ring_a.webp (frames 0-19), assets/ring_b.webp (frames 20-59).
// Run:  node build-sprite.js        (set FFMPEG=path\to\ffmpeg if it is not on PATH)
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const FF = process.env.FFMPEG || 'ffmpeg';
const ROOT = __dirname, SRC = f => path.join(ROOT, 'source', f), TMP = path.join(ROOT, '.sprite-tmp');
const HD = 4, CROP_W = 110, CROP_H = 140, PAD = 24, CELL_W = CROP_W * HD, CELL_H = CROP_H * HD;
const ALPHA_CUT = 20, BBOX_THR = 40, SHARPEN = '5:5:0.9:5:5:0.0';
fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
const run = args => execFileSync(FF, ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 28 });
const dims = f => { const o = execFileSync(FF.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1'), ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).toString().trim().split(','); return [+o[0], +o[1]]; };
const rgba = f => run(['-i', f, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']);
function bboxOf(buf, W, x0, y0, x1, y1) {
  let a = 1e9, b = -1, c = 1e9, d = -1;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (buf[(y * W + x) * 4 + 3] > BBOX_THR) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }
  return { x0: a, x1: b, y0: c, y1: d, w: b - a + 1, h: d - c + 1, cx: (a + b) / 2, cy: (c + d) / 2 };
}
const frames = [];   // {sheet, n, bbox}
function sliceSheet(file, rows, cols, tag) {
  const [W, H] = dims(file), buf = rgba(file), cw = W / cols, ch = H / rows;
  // transparent margin so edge rings can be cropped centred; faint (alpha <= ALPHA_CUT) pixels are removed
  const padded = path.join(TMP, tag + '_padded.png');
  run(['-i', file, '-vf', `format=rgba,lutrgb=a='if(lt(val,${ALPHA_CUT}),0,val)',pad=${W + 2 * PAD}:${H + 2 * PAD}:${PAD}:${PAD}:color=black@0`, padded]);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const bb = bboxOf(buf, W, Math.round(c * cw), Math.round(r * ch), Math.round((c + 1) * cw), Math.round((r + 1) * ch));
    frames.push({ tag, padded, bb, idx: frames.length });
  }
}
sliceSheet(SRC('ring_intro_sheet.webp'), 2, 10, 'a');
sliceSheet(SRC('ring_spin_sheet.webp'), 4, 10, 'b');
const FDIR = path.join(TMP, 'frames'); fs.mkdirSync(FDIR);
const name = i => path.join(FDIR, String(i).padStart(2, '0') + '.png');
// HD frames from the sheets
for (const f of frames) {
  const X = Math.round(f.bb.cx) + PAD - CROP_W / 2, Y = Math.round(f.bb.cy) + PAD - CROP_H / 2;
  run(['-i', f.padded, '-vf', `crop=${CROP_W}:${CROP_H}:${X}:${Y},format=gbrap,premultiply=inplace=1,scale=${CELL_W}:${CELL_H}:flags=lanczos,unsharp=${SHARPEN},unpremultiply=inplace=1,format=rgba`, '-frames:v', '1', name(f.idx)]);
}
// sharp stills replace frame 0 (top-down) and frame 20 (first spin frame): scaled so the ring matches the sprite's size
const FA = frames[0], FB = frames[20];
for (const [file, fr] of [[SRC('ring_topdown_sharp.webp'), FA], [SRC('ring_front_sharp.webp'), FB]]) {
  const [W, H] = dims(file), bb = bboxOf(rgba(file), W, 0, 0, W, H), s = (fr.bb.w * HD) / bb.w;   // output px per still px
  const cw = CELL_W / s, chh = CELL_H / s, X = Math.round(bb.cx - cw / 2), Y = Math.round(bb.cy - chh / 2);
  console.log(`anchor ${path.basename(file)}: ring ${bb.w}x${bb.h} -> x${s.toFixed(3)}; sprite ring ${fr.bb.w}x${fr.bb.h} (x${HD} = ${fr.bb.w * HD}x${fr.bb.h * HD}), still gives ${Math.round(bb.w * s)}x${Math.round(bb.h * s)}`);
  run(['-i', file, '-vf', `crop=${Math.round(cw)}:${Math.round(chh)}:${X}:${Y},format=gbrap,premultiply=inplace=1,scale=${CELL_W}:${CELL_H}:flags=lanczos,unpremultiply=inplace=1,format=rgba`, '-frames:v', '1', name(fr.idx)]);
}
// pack: frames 0-19 -> ring_a, 20-59 -> ring_b
function pack(from, count, rows, out) {
  const dir = path.join(TMP, 'pack_' + path.basename(out, '.webp')); fs.mkdirSync(dir);
  for (let i = 0; i < count; i++) fs.copyFileSync(name(from + i), path.join(dir, String(i).padStart(2, '0') + '.png'));
  const sheetPng = path.join(TMP, path.basename(out, '.webp') + '.png');
  run(['-framerate', '1', '-i', path.join(dir, '%02d.png'), '-vf', `tile=10x${rows}:padding=0:margin=0:color=black@0`, '-frames:v', '1', sheetPng]);
  run(['-i', sheetPng, '-c:v', 'libwebp', '-quality', '88', '-compression_level', '6', out]);
  console.log('wrote', path.relative(ROOT, out), fs.statSync(out).size, 'bytes');
}
pack(0, 20, 2, path.join(ROOT, 'assets', 'ring_a.webp'));
pack(20, 40, 4, path.join(ROOT, 'assets', 'ring_b.webp'));
fs.writeFileSync(path.join(ROOT, 'assets', 'ring_sprite.json'), JSON.stringify({ hd: HD, cellW: CELL_W, cellH: CELL_H, cols: 10, a: { frames: 20, rows: 2 }, b: { frames: 40, rows: 4 }, srcRing: frames.map(f => [f.bb.w, f.bb.h]) }));
fs.rmSync(TMP, { recursive: true, force: true });
console.log('done: cell', CELL_W + 'x' + CELL_H);
