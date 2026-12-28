// Original Quoridor geometric board, wall & dual-pawn emblem icon.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const pad = n * 0.14;
  const inner = n - pad * 2;
  const cell = inner / 3;
  const groove = n * 0.032;

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let color = 0x38574a; // deep pine green backdrop
      const inBoard = x >= pad && x < n - pad && y >= pad && y < n - pad;
      if (inBoard) {
        const bx = x - pad;
        const by = y - pad;
        color = 0x5d432c; // dark wood groove
        const gx = bx % cell;
        const gy = by % cell;
        if (gx >= groove && gx < cell - groove && gy >= groove && gy < cell - groove) {
          color = 0xf0e4cd; // warm maple tile
        }
        // Horizontal wooden fence bar across middle groove
        const barY = cell;
        if (Math.abs(by - barY) <= groove * 1.45 && bx >= groove && bx <= cell * 2 - groove) {
          color = 0xc97b2b; // amber fence
        }
        // Vertical wooden fence bar on right groove
        const barX = cell * 2;
        if (Math.abs(bx - barX) <= groove * 1.45 && by >= cell + groove && by <= inner - groove) {
          color = 0xc97b2b;
        }
        // Top-right pawn (dark slate)
        const d1 = Math.hypot(bx - cell * 2.5, by - cell * 0.5);
        if (d1 <= cell * 0.27) color = 0x2a2f35;
        else if (d1 <= cell * 0.31) color = 0xd8c3a5;
        // Bottom-left pawn (warm crimson/coral)
        const d2 = Math.hypot(bx - cell * 0.5, by - cell * 2.5);
        if (d2 <= cell * 0.27) color = 0xc0392b;
        else if (d2 <= cell * 0.31) color = 0xf4f1e8;
      }
      data.writeUIntBE(color, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
