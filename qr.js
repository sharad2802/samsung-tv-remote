#!/usr/bin/env node
/* Prints scannable QR codes in the terminal: node qr.js <url> [<url> ...] */
const QRCode = require('qrcode');

/* two module rows per text line; light modules are white, so any terminal theme scans */
function draw(text) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const n = modules.size, q = 2, side = n + q * 2;
  const dark = (x, y) => x >= q && y >= q && x < side - q && y < side - q && modules.get(x - q, y - q);
  const rows = [];
  for (let y = 0; y < side; y += 2) {
    let row = '';
    for (let x = 0; x < side; x++) row += `\x1b[${dark(x, y) ? 30 : 97};${dark(x, y + 1) ? 40 : 107}m▀`;
    rows.push(row + '\x1b[0m');
  }
  return { rows, width: side };
}

const blocks = process.argv.slice(2).map((url) => ({ url, ...draw(url) }));
const lines = Math.max(...blocks.map((b) => b.rows.length));
const gap = '    ';
for (let i = 0; i < lines; i++) console.log(blocks.map((b) => b.rows[i] || ' '.repeat(b.width)).join(gap));
console.log(blocks.map((b) => b.url.padEnd(b.width) + gap).join('').trimEnd());
