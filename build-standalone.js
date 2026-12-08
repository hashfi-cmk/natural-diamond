// Rebuilds index.standalone.html from index.html by inlining every 'assets/...' image or clip as a data URI.
// Run:  node build-standalone.js
const fs = require('fs'), path = require('path');
const mime = { '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4' };
let html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
html = html.replace(/'(assets\/[^']+)'/g, (m, p) =>
  "'data:" + mime[path.extname(p)] + ';base64,' + fs.readFileSync(path.join(__dirname, p)).toString('base64') + "'");
fs.writeFileSync(path.join(__dirname, 'index.standalone.html'), html);
console.log('wrote index.standalone.html', (html.length / 1048576).toFixed(2) + ' MB');
