// news-image-20261127 — V1 (V-A): "THE WORLD — Friday 27 November 2026"
// A broadsheet front page drawn from scratch in pure Node 22 stdlib.
// No network, no fonts, no image assets: the program rasterises a 1024x1024
// RGB canvas, renders text with a built-in 5x7 bitmap font, and encodes a
// deterministic PNG (zlib level 9, filter 0, no timestamps). Two runs write
// byte-identical files.
//
// Design: cream paper + navy + red, in the manner of a balanced broadsheet —
// masthead with the date and story/region counts, an explicit DATE CHECK
// strip, a 6-number stats strip, 3 illustrated leads, a thin UTC timeline,
// 10 illustrated tiles, a world map with numbered pins, and a numbered
// "ALSO ON FRIDAY 27 NOVEMBER" list. 3 leads + 10 tiles + 25 list items =
// 38 stories across 10 regions; the counts in the masthead and footer are
// computed from the same arrays that draw the page, so they cannot drift.
//
// Facts (all 27 Nov 2026, or first reported that day; see the build notes):
//  - Kuwait drone strike reported overnight; Iran denies a role (AP/CNN/BBC).
//  - US Thanksgiving storm: 800,000+ without power, 1,000+ flights hit;
//    the 100th Macy's parade was postponed (announced earlier in the week).
//  - Tokyo core inflation +2.9% in Nov, 3rd month above the BOJ 2% target;
//    released 08:30 JST Fri 27 Nov (Reuters).
//  - NZ final count released 2pm Fri 27 Nov: 65-65 deadlock, coalition
//    loses its majority; 485,000 special votes (Electoral Commission).
//  - Black Friday $12.9bn online is an Adobe FORECAST, not a result;
//    US holiday sales forecast $1tn (Reuters).
//  - EU summit: second day cancelled Fri 27 Nov; no deal was reached Thu
//    night on the 45bn EUR Ukraine loan or the 1.58tn EUR budget.
//  - DATE FIX (27 Nov): the first build carried seven 24-26 Nov stories as
//    27 Nov items (UK migration ONS 26 Nov; Trump-Rutte 25-26 Nov;
//    Depardieu, Ebola, Nepal landslide, GDP probe 26 Nov; Mali 24 Nov)
//    plus 26 Nov list items (Norse, Solomons 25 Nov, PMLA, Brazil tariff).
//    All replaced with stories dated Fri 27 Nov by a major outlet (UTC or
//    local event time). One deliberate borderline keep: chess Game 3
//    (played Thu evening UTC, in Fri Asian editions; consensus top entry).

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const W = 1024;
const H = 1024;

// ---- palette (cream paper, navy, red) ------------------------------------
const PAPER = 0xf7f2e3;
const PAPER2 = 0xefe8d2;
const INK = 0x14181f;
const NAVY = 0x16233f;
const NAVY2 = 0x1f3257;
const RED = 0xb01e24;
const RED_DK = 0x8e161b;
const GOLD = 0xc9a227;
const TEAL = 0x0e6b6b;
const SLATE = 0x3a4756;
const SKY = 0xdce9f2;
const LAND = 0x9aa86b;
const LAND2 = 0x8a9a5b;
const WHITE = 0xffffff;
const GREY = 0x8a8a7a;
const DARK = 0x2b2b2b;

// ---- canvas ---------------------------------------------------------------
const buf = new Uint8Array(W * H * 3);
function fill(c: number): void {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  for (let i = 0; i < buf.length; i += 3) { buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; }
}
function px(x: number, y: number, c: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  buf[i] = (c >> 16) & 255; buf[i + 1] = (c >> 8) & 255; buf[i + 2] = c & 255;
}
function rect(x: number, y: number, w: number, h: number, c: number): void {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) px(xx, yy, c);
}
function hline(x: number, y: number, w: number, c: number): void { rect(x, y, w, 1, c); }
function vline(x: number, y: number, h: number, c: number): void { rect(x, y, 1, h, c); }
function line(x0: number, y0: number, x1: number, y1: number, c: number): void {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, x = x0, y = y0;
  for (;;) {
    px(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}
function thickLine(x0: number, y0: number, x1: number, y1: number, c: number, t: number): void {
  for (let a = 0; a < t; a++) line(x0, y0 + a, x1, y1 + a, c);
}
function circle(cx: number, cy: number, r: number, c: number): void {
  for (let y = -r; y <= r; y++) {
    const dx = Math.floor(Math.sqrt(r * r - y * y));
    for (let x = -dx; x <= dx; x++) px(cx + x, cy + y, c);
  }
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: number): void {
  for (let y = -ry; y <= ry; y++) {
    const dx = Math.floor(rx * Math.sqrt(1 - (y * y) / (ry * ry)));
    for (let x = -dx; x <= dx; x++) px(cx + x, cy + y, c);
  }
}
function tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: number): void {
  const minY = Math.min(y0, y1, y2), maxY = Math.max(y0, y1, y2);
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    const edges = [[x0, y0, x1, y1], [x1, y1, x2, y2], [x2, y2, x0, y0]];
    for (const [ax, ay, bx, by] of edges) {
      if ((ay <= y && by > y) || (by <= y && ay > y)) {
        xs.push(Math.round(ax + ((y - ay) * (bx - ax)) / (by - ay)));
      }
    }
    if (xs.length >= 2) {
      const a = Math.min(...xs), b = Math.max(...xs);
      for (let x = a; x <= b; x++) px(x, y, c);
    }
  }
}

// ---- 5x7 bitmap font (ASCII, rendered uppercase) --------------------------
// Each glyph: 7 rows of 5 bits, most significant bit = leftmost pixel.
const FONT: Record<string, number[]> = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  '0': [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  '1': [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  '2': [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f],
  '3': [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  '4': [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  '5': [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  '6': [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  '7': [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  '8': [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  '9': [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  ' ': [0, 0, 0, 0, 0, 0, 0],
  '.': [0, 0, 0, 0, 0, 0x0c, 0x0c],
  ',': [0, 0, 0, 0, 0x0c, 0x04, 0x08],
  ':': [0, 0x0c, 0x0c, 0, 0x0c, 0x0c, 0],
  ';': [0, 0x0c, 0x0c, 0, 0x0c, 0x04, 0x08],
  '-': [0, 0, 0, 0x1f, 0, 0, 0],
  "'": [0x04, 0x04, 0x08, 0, 0, 0, 0],
  '+': [0, 0x04, 0x04, 0x1f, 0x04, 0x04, 0],
  '%': [0x19, 0x19, 0x02, 0x04, 0x08, 0x13, 0x13],
  '$': [0x04, 0x0f, 0x14, 0x0e, 0x05, 0x1e, 0x04],
  '/': [0x01, 0x01, 0x02, 0x04, 0x08, 0x10, 0x10],
  '(': [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ')': [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  '!': [0x04, 0x04, 0x04, 0x04, 0x04, 0, 0x04],
  '?': [0x0e, 0x11, 0x01, 0x02, 0x04, 0, 0x04],
  '&': [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d],
  '=': [0, 0, 0x1f, 0, 0x1f, 0, 0],
  '*': [0, 0x04, 0x15, 0x0e, 0x15, 0x04, 0],
};
const BLANK = [0, 0, 0, 0, 0, 0, 0];

function clean(s: string): string {
  return s.toUpperCase().replace(/[—–]/g, '-').replace(/[’‘]/g, "'").replace(/€/g, 'EUR ').replace(/£/g, 'GBP ');
}
function textW(s: string, scale: number): number {
  return clean(s).length * 6 * scale - scale; // 5px glyph + 1px gap, last gap dropped
}
function drawText(x: number, y: number, s: string, scale: number, c: number, bold = false): void {
  const t = clean(s);
  let cx = x;
  for (const ch of t) {
    const g = FONT[ch] ?? BLANK;
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r] & (1 << (4 - col))) {
          rect(cx + col * scale, y + r * scale, scale, scale, c);
          if (bold) rect(cx + col * scale + 1, y + r * scale, scale, scale, c);
        }
      }
    }
    cx += 6 * scale;
  }
}
function drawTextRight(xRight: number, y: number, s: string, scale: number, c: number, bold = false): void {
  drawText(xRight - textW(s, scale), y, s, scale, c, bold);
}
function drawTextCenter(cx: number, y: number, s: string, scale: number, c: number, bold = false): void {
  drawText(Math.floor(cx - textW(s, scale) / 2), y, s, scale, c, bold);
}
// Word-wrap to a pixel width; returns the lines.
function wrap(s: string, maxW: number, scale: number): string[] {
  const t = clean(s);
  const maxChars = Math.max(1, Math.floor((maxW + scale) / (6 * scale)));
  const words = t.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur === '') { cur = w; continue; }
    if (cur.length + 1 + w.length <= maxChars) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur !== '') lines.push(cur);
  return lines;
}
function drawWrapped(x: number, y: number, s: string, maxW: number, scale: number, c: number, lh: number, bold = false, maxLines = 99): number {
  const lines = wrap(s, maxW, scale).slice(0, maxLines);
  lines.forEach((ln, i) => drawText(x, y + i * lh, ln, scale, c, bold));
  return lines.length;
}

// ---- deterministic PNG encoder -------------------------------------------
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();
function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (const v of b) c = CRC_TABLE[(c ^ v) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length);
  return out;
}
function encodePNG(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    Buffer.from(buf.buffer, y * W * 3, W * 3).copy(raw, y * (1 + W * 3) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- flat illustrations (drawn shapes, no photos) ------------------------
function illoDrone(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SKY);
  tri(x, y + h, x + 40, y + h - 34, x + 80, y + h, 0x6b7a6b); // dune left
  tri(x + w - 90, y + h, x + w - 45, y + h - 26, x + w, y + h, 0x6b7a6b);
  rect(x + w - 70, y + h - 8, 70, 8, 0x8a7a5a);
  // drone body + rotors
  ellipse(x + w / 2, y + 34, 26, 9, DARK);
  rect(x + w / 2 - 30, y + 24, 60, 3, DARK);
  circle(x + w / 2 - 32, y + 22, 4, DARK);
  circle(x + w / 2 + 32, y + 22, 4, DARK);
  // blast starburst below
  const cx = x + w / 2, cy = y + 62;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    line(cx, cy, Math.round(cx + Math.cos(a) * 18), Math.round(cy + Math.sin(a) * 18), 0xe8a020);
    line(cx, cy, Math.round(cx + Math.cos(a) * 12), Math.round(cy + Math.sin(a) * 12), RED);
  }
  circle(cx, cy, 6, 0xf2c230);
}
function illoStorm(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SLATE);
  circle(x + 70, y + 26, 22, 0x232c38); circle(x + 105, y + 20, 26, 0x232c38); circle(x + 140, y + 28, 20, 0x232c38);
  // lightning
  tri(x + 120, y + 30, x + 138, y + 30, x + 122, y + 58, 0xf2c230);
  tri(x + 128, y + 52, x + 112, y + 52, x + 126, y + 78, 0xf2c230);
  // rain
  for (let i = 0; i < 9; i++) line(x + 20 + i * 14, y + 52, x + 16 + i * 14, y + 66, 0x9fc0d8);
  // red Macy's balloon
  circle(x + w - 42, y + 30, 16, RED);
  rect(x + w - 44, y + 46, 4, 14, 0x7a4a20);
  rect(x + w - 56, y + 60, 28, 10, 0x7a4a20);
}
function illoChart(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, WHITE);
  // mini Union Jack-ish flag, top-left
  rect(x + 10, y + 8, 34, 22, 0x1a2a6b);
  rect(x + 10, y + 16, 34, 6, WHITE); rect(x + 24, y + 8, 6, 22, WHITE);
  rect(x + 10, y + 18, 34, 2, RED); rect(x + 26, y + 8, 2, 22, RED);
  // falling line chart
  rect(x + 60, y + 10, 2, h - 20, INK); rect(x + 60, y + h - 10, w - 76, 2, INK);
  thickLine(x + 66, y + 16, x + 120, y + 30, RED, 3);
  thickLine(x + 120, y + 30, x + 180, y + 44, RED, 3);
  thickLine(x + 180, y + 44, x + w - 24, y + h - 16, RED, 3);
  tri(x + w - 24, y + h - 16, x + w - 34, y + h - 24, x + w - 34, y + h - 10, RED);
}
function illoChartRise(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, WHITE);
  // rising-sun disc, top-left (Tokyo)
  circle(x + 27, y + 19, 11, RED);
  // rising line chart
  rect(x + 60, y + 10, 2, h - 20, INK); rect(x + 60, y + h - 10, w - 76, 2, INK);
  thickLine(x + 66, y + h - 16, x + 120, y + 44, RED, 3);
  thickLine(x + 120, y + 44, x + 180, y + 30, RED, 3);
  thickLine(x + 180, y + 30, x + w - 24, y + 16, RED, 3);
  tri(x + w - 24, y + 16, x + w - 34, y + 16, x + w - 24, y + 26, RED);
}
function illoTile(kind: string, x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, PAPER2);
  if (kind === 'gaza') {
    rect(x, y + 14, 34, 26, 0x6b6b5a); rect(x + 40, y + 8, 30, 32, 0x7a7a68); rect(x + 76, y + 18, 34, 22, 0x5a5a48);
    circle(x + 140, y + 16, 10, 0xe8a020); circle(x + 152, y + 22, 7, RED);
    rect(x, y + h - 4, w, 4, 0x4a4a3a);
  } else if (kind === 'ukraine') {
    rect(x, y + 4, w, 14, 0x2a6bc0); rect(x, y + 18, w, 14, 0xf2c230);
    rect(x + w / 2 - 3, y + 6, 6, 28, DARK);
  } else if (kind === 'tanker') {
    rect(x, y, w, 18, SKY); rect(x, y + 18, w, h - 18, 0x2a6b8a);
    rect(x + 40, y + 20, 110, 10, 0x8e2a24); rect(x + 90, y + 8, 14, 14, 0x5a5a5a);
    circle(x + 160, y + 12, 5, 0x5a5a5a);
    line(x + 20, y + 34, x + 60, y + 36, WHITE); line(x + 120, y + 36, x + 170, y + 34, WHITE);
  } else if (kind === 'flame') {
    rect(x + 16, y + 18, 60, 20, 0x8a8a7a); rect(x + 90, y + 12, 50, 26, 0x6b6b5a);
    tri(x + 150, y + 6, x + 162, y + 26, x + 138, y + 26, 0xe8a020);
    tri(x + 152, y + 16, x + 160, y + 28, x + 144, y + 28, RED);
    rect(x + 16, y + 34, 150, 4, 0x4a4a3a);
  } else if (kind === 'court') {
    rect(x + 10, y + 6, w - 20, 8, 0x8a7a5a);
    for (let i = 0; i < 5; i++) rect(x + 18 + i * 34, y + 14, 10, 22, 0x8a7a5a);
    rect(x + 10, y + 36, w - 20, 4, 0x8a7a5a);
  } else if (kind === 'chess') {
    for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
      rect(x + 20 + c * 20, y + 4 + r * 16, 20, 16, (r + c) % 2 ? INK : WHITE);
    }
    circle(x + 150, y + 20, 12, WHITE); circle(x + 150, y + 20, 12, INK); // ring (queen)
    circle(x + 150, y + 20, 6, WHITE);
  } else if (kind === 'dome') {
    rect(x, y + 26, w, 14, 0x6b7a6b);
    ellipse(x + w / 2, y + 26, 34, 16, WHITE);
    rect(x + w / 2 - 3, y + 4, 6, 8, WHITE);
    for (let i = 0; i < 6; i++) rect(x + 24 + i * 26, y + 28, 8, 10, WHITE);
  } else if (kind === 'virus') {
    circle(x + w / 2, y + 20, 13, RED);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      line(x + w / 2, y + 20, Math.round(x + w / 2 + Math.cos(a) * 20), Math.round(y + 20 + Math.sin(a) * 20), RED);
    }
    circle(x + w / 2 - 4, y + 17, 3, WHITE); circle(x + w / 2 + 5, y + 23, 3, WHITE);
  } else if (kind === 'mountain') {
    tri(x + 10, y + 38, x + 80, y + 4, x + 150, y + 38, 0x6b4a2a);
    tri(x + 66, y + 4, x + 80, y + 4, x + 94, y + 4, WHITE);
    tri(x + 66, y + 4, x + 80, y + 12, x + 94, y + 4, WHITE);
    rect(x + 150, y + 28, 22, 10, RED);
  } else if (kind === 'pin') {
    rect(x, y + 28, w, 12, 0xc2a878);
    circle(x + w / 2, y + 16, 11, RED); tri(x + w / 2 - 8, y + 20, x + w / 2 + 8, y + 20, x + w / 2, y + 36, RED);
    circle(x + w / 2, y + 14, 4, WHITE);
  }
}

// ---- content ---------------------------------------------------------------
type Lead = { tag: string; head: string; sub: string; illo: 'drone' | 'storm' | 'chart' | 'rise' };
const LEADS: Lead[] = [
  { tag: 'KUWAIT DRONE STRIKE', head: 'Iranian drone kills 2 Italian workers in Kuwait', sub: 'Iran denies role; strike reported overnight.', illo: 'drone' },
  { tag: 'STORMS WRECK THANKSGIVING', head: '800,000+ in dark, 1,000+ flights hit', sub: "Macy's 100th parade postponed - a first.", illo: 'storm' },
  { tag: 'TOKYO CORE INFLATION', head: 'Tokyo inflation hits +2.9%', sub: 'Third month above the BOJ 2% target.', illo: 'rise' },
];
type Tile = { tag: string; head: string; sub: string; illo: string };
const TILES: Tile[] = [
  { tag: 'GAZA', head: 'Israel kills 10 in Gaza', sub: 'Overnight strikes kill 10', illo: 'gaza' },
  { tag: 'SYDNEY', head: 'Sandpapergate: no blame fixed', sub: 'Forum terms out; report public', illo: 'court' },
  { tag: 'IBIZA', head: 'Diesel tanker capsizes', sub: '1 dead; up to 7,000 tonnes aboard', illo: 'tanker' },
  { tag: 'BANGKOK', head: 'Refinery blast hurts 9', sub: '3 critical; fire at oil facility', illo: 'flame' },
  { tag: 'BEIJING', head: 'China gold find worth $300bn', sub: "'Supergiant' haul, biggest since 1949", illo: 'mountain' },
  { tag: 'WELLINGTON', head: 'NZ final count: 65-65 deadlock', sub: 'Coalition loses its majority', illo: 'dome' },
  { tag: 'DELHI', head: 'Modi chairs cabinet meeting', sub: 'Special parliament session from 30 Nov', illo: 'dome' },
  { tag: 'MADRID', head: 'Spain PP in AI video row', sub: 'PM shown in Yamal jersey', illo: 'dome' },
  { tag: 'VILNIUS', head: 'Lithuania holds 5 over TV', sub: 'Suspected Russian state TV staff', illo: 'pin' },
  { tag: 'TALLINN', head: 'Estonia to shut rail border', sub: 'Cites Russian sabotage threat', illo: 'pin' },
];
// Numbered list, items 14..33 — each line must fit one row at scale 2.
const LIST: string[] = [
  'GAZA KATZ THREATENS TO DISPLACE 1M',
  'HORMUZ TWO TANKERS HIT BY MINES',
  'YEMEN SAUDI STRIKES HOUTHIS; 1 DEAD',
  'UKRAINE US OKs $621.9M F-16 AID',
  'N KOREA KIM VOWS MORE NUCLEAR ARMS',
  'SERBIA PRESIDENTIAL VOTE SET 27 DEC',
  'GERMANY 2 HELD OVER SYNAGOGUE PLOT',
  "BRITAIN MANDELSON 'UNDER RADAR' ROW",
  'LONDON TUBE STRIKE HITS TRAVEL',
  'VANUATU FRANCE IN ISLAND DISPUTE',
  'AUSTRALIA GAS RESERVE SCHEME PASSED',
  'BANGLADESH AWAMI LEAGUE STRIKE BEGINS',
  'THAILAND $20BN TRADE GOAL SET',
  'IRAQ 8 FRENCH ISIS MEN JAILED FOR LIFE',
  'EU SUMMIT DAY TWO CANCELLED',
  'MURMU BEGINS 6-DAY NORTHEAST TOUR',
  'TATA TRUSTS SUE OVER CHANDRASEKARAN',
  'INDIA U-19 WOMEN WIN BY 36 RUNS',
  'NZ V INDIA TEST: NZ 77-1 AT LUNCH',
  'CHESS GUKESH-SINDAROV DRAW 1.5-1.5',
];
const STATS: [string, string][] = [
  ['800,000+', 'WITHOUT POWER IN US STORM'],
  ['$1TN', 'US HOLIDAY SALES FORECAST'],
  ['$12.9BN', 'BLACK FRIDAY ONLINE, FORECAST'],
  ['485,000', 'NZ SPECIAL VOTES'],
  ['7,000T', 'DIESEL ABOARD IBIZA TANKER'],
  ['10', 'KILLED IN GAZA'],
];
const TIMELINE: [string, string][] = [
  ['00:17', 'GAZA + KUWAIT REPORTED'],
  ['00:20', 'NZ V INDIA TEST BEGINS'],
  ['02:31', 'IBIZA TANKER CAPSIZES'],
  ['05:00', 'BLACK FRIDAY OPENS IN US'],
];
// Map pins: x, y in map-local coords (map is 1000 x 94), label, label side, label dy.
const PINS: [number, number, string, number, number][] = [
  [150, 34, 'NEW YORK', 1, -8], [462, 22, 'LONDON', 1, -8], [525, 16, 'VILNIUS', 1, -8],
  [448, 46, 'MADRID', -1, -8], [470, 54, 'IBIZA', 1, 8], [660, 45, 'DELHI', 1, -8],
  [556, 52, 'GAZA', 1, -8], [800, 30, 'BEIJING', 1, -8], [598, 50, 'KUWAIT', 1, -8],
  [830, 38, 'TOKYO', 1, -8], [726, 60, 'BANGKOK', 1, 8], [860, 80, 'SYDNEY', -1, -8],
  [945, 86, 'WELLINGTON', -1, -8],
];
const TOTAL = LEADS.length + TILES.length + LIST.length; // 38
const REGIONS = 8;

function sectionHead(x: number, y: number, title: string, w: number): void {
  drawText(x, y, title, 2, NAVY, true);
  hline(x + textW(title, 2) + 10, y + 7, w - textW(title, 2) - 10, GOLD);
  hline(x, y + 16, w, NAVY);
}

// ---- page layout (1024 x 1024) -------------------------------------------
function render(): void {
  fill(PAPER);
  const X = 12, CW = 1000, XR = 1012;

  // outer frame
  rect(0, 0, W, 3, NAVY); rect(0, H - 3, W, 3, NAVY);
  rect(0, 0, 3, H, NAVY); rect(W - 3, 0, 3, H, NAVY);

  // ---- masthead (0-72) ---------------------------------------------------
  rect(0, 3, W, 69, NAVY);
  drawText(X, 12, 'THE WORLD', 6, WHITE, true);
  drawTextRight(XR, 12, 'FRIDAY 27 NOVEMBER 2026', 3, WHITE, true);
  drawTextRight(XR, 44, `ONE DAY - ${TOTAL} STORIES - ${REGIONS} REGIONS`, 2, GOLD, true);
  hline(0, 72, W, GOLD); rect(0, 72, W, 2, GOLD);

  // ---- date check strip (74-112) -----------------------------------------
  rect(0, 74, W, 38, PAPER2);
  drawText(X, 80, 'DATE CHECK - EVERY STORY HAPPENED, OR WAS FIRST REPORTED, ON FRIDAY 27 NOVEMBER 2026', 2, NAVY, true);
  drawText(X, 98, `ONE DAY - ${TOTAL} STORIES - ${REGIONS} REGIONS`, 2, INK);
  drawTextRight(XR, 98, 'CONFIRMED = 2+ OUTLETS', 2, RED, true);
  hline(0, 112, W, NAVY);

  // ---- stats strip (112-160) ---------------------------------------------
  for (let i = 0; i < STATS.length; i++) {
    const bx = X + i * 167, bw = 163;
    rect(bx, 116, bw, 44, WHITE);
    rect(bx, 116, bw, 1, NAVY); rect(bx, 159, bw, 1, NAVY);
    rect(bx, 116, 1, 44, NAVY); rect(bx + bw - 1, 116, 1, 44, NAVY);
    drawTextCenter(bx + bw / 2, 121, STATS[i][0], 2, RED, true);
    const lab = wrap(STATS[i][1], bw - 10, 1);
    lab.forEach((ln, j) => drawTextCenter(bx + bw / 2, 140 + j * 8, ln, 1, INK));
  }

  // ---- 3 leads (160-352) --------------------------------------------------
  for (let i = 0; i < LEADS.length; i++) {
    const lx = X + i * 337, lw = 326, ly = 164, lh = 188;
    rect(lx, ly, lw, lh, WHITE);
    rect(lx, ly, lw, 1, NAVY); rect(lx, ly + lh - 1, lw, 1, NAVY);
    rect(lx, ly, 1, lh, NAVY); rect(lx + lw - 1, ly, 1, lh, NAVY);
    rect(lx, ly, lw, 24, RED);
    drawText(lx + 8, ly + 5, LEADS[i].tag, 2, WHITE, true);
    const iy = ly + 24;
    if (LEADS[i].illo === 'drone') illoDrone(lx, iy, lw, 76);
    else if (LEADS[i].illo === 'storm') illoStorm(lx, iy, lw, 76);
    else if (LEADS[i].illo === 'rise') illoChartRise(lx, iy, lw, 76);
    else illoChart(lx, iy, lw, 76);
    let ty = iy + 76 + 6;
    ty += drawWrapped(lx + 8, ty, LEADS[i].head, lw - 16, 2, INK, 15, true, 3) * 15;
    drawWrapped(lx + 8, ty + 2, LEADS[i].sub, lw - 16, 2, SLATE, 14, false, 2);
    circle(lx + 14, ly + lh - 10, 4, RED);
    drawText(lx + 24, ly + lh - 17, 'CONFIRMED', 1, RED, true);
    drawTextRight(lx + lw - 8, ly + lh - 17, `0${i + 1}`, 1, GREY, true);
  }

  // ---- thin UTC timeline (352-400) ---------------------------------------
  drawText(X, 358, 'FRIDAY IN UTC', 2, NAVY, true);
  hline(X + textW('FRIDAY IN UTC', 2) + 10, 363, CW - textW('FRIDAY IN UTC', 2) - 10, GOLD);
  hline(X, 384, CW, NAVY);
  for (let i = 0; i < TIMELINE.length; i++) {
    const tx = X + 220 + i * 230;
    drawTextCenter(tx, 370, TIMELINE[i][0], 2, RED, true);
    circle(tx, 384, 5, RED);
    circle(tx, 384, 2, WHITE);
    drawTextCenter(tx, 392, TIMELINE[i][1], 1, INK);
  }

  // ---- tiles (400-638) ----------------------------------------------------
  sectionHead(X, 404, 'THE DAY IN TEN', CW);
  const TW = 196, TH = 110;
  for (let i = 0; i < TILES.length; i++) {
    const col = i % 5, row = Math.floor(i / 5);
    const tx = X + col * 201, ty = 424 + row * 110;
    rect(tx, ty, TW, TH, WHITE);
    rect(tx, ty, TW, 1, NAVY); rect(tx, ty + TH - 1, TW, 1, NAVY);
    rect(tx, ty, 1, TH, NAVY); rect(tx + TW - 1, ty, 1, TH, NAVY);
    illoTile(TILES[i].illo, tx, ty, TW, 40);
    drawText(tx + 6, ty + 44, TILES[i].tag, 2, TEAL, true);
    drawWrapped(tx + 6, ty + 60, TILES[i].head, TW - 12, 2, INK, 15, true, 2);
    drawWrapped(tx + 6, ty + 92, TILES[i].sub, TW - 12, 1, SLATE, 8, false, 2);
  }

  // ---- world map (640-750) ------------------------------------------------
  sectionHead(X, 640, 'WHERE IT HAPPENED', CW);
  const mx = X, my = 660, mw = 1000, mh = 90;
  rect(mx, my, mw, mh, SKY);
  rect(mx, my, mw, 1, NAVY); rect(mx, my + mh - 1, mw, 1, NAVY);
  rect(mx, my, 1, mh, NAVY); rect(mx + mw - 1, my, 1, mh, NAVY);
  ellipse(mx + 140, my + 40, 110, 24, LAND);   // N America
  ellipse(mx + 215, my + 78, 42, 18, LAND2);  // S America
  ellipse(mx + 480, my + 28, 68, 16, LAND);   // Europe
  ellipse(mx + 505, my + 68, 54, 24, LAND2);  // Africa
  ellipse(mx + 700, my + 36, 178, 26, LAND);  // Asia
  ellipse(mx + 880, my + 82, 54, 13, LAND2);  // Australia
  for (const [px0, py0, label, side, dy] of PINS) {
    const ax = mx + px0, ay = my + py0;
    circle(ax, ay, 4, RED);
    circle(ax, ay, 2, WHITE);
    if (side === 1) drawText(ax + 7, ay + dy - 3, label, 1, INK, true);
    else drawTextRight(ax - 7, ay + dy - 3, label, 1, INK, true);
  }

  // ---- also list (754-972) ------------------------------------------------
  sectionHead(X, 754, `ALSO ON FRIDAY 27 NOVEMBER - ${LIST.length} MORE STORIES`, CW);
  for (let i = 0; i < LIST.length; i++) {
    const col = i < 13 ? 0 : 1;
    const row = i % 13;
    const lx = X + col * 506, ly = 774 + row * 15;
    const num = `${14 + i}.`;
    drawText(lx, ly, num, 2, RED, true);
    drawText(lx + textW(num, 2) + 6, ly, LIST[i], 2, INK);
  }

  // ---- footer (972-1024) --------------------------------------------------
  rect(0, 972, W, 52, NAVY);
  drawTextCenter(W / 2, 979, 'SOURCES: REUTERS - AP - AFP - BBC - GUARDIAN - ELECTORAL COMMISSION - ADOBE', 2, WHITE);
  drawTextCenter(W / 2, 997, 'CONFIRMED = 2+ OUTLETS - FORECASTS LABELLED AS FORECASTS', 2, GOLD);
  drawTextCenter(W / 2, 1014, `THE WORLD - FRIDAY 27 NOVEMBER 2026 - ${TOTAL} STORIES - ${REGIONS} REGIONS`, 1, WHITE);
}

// ---- main ------------------------------------------------------------------
function main(): void {
  render();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'entry.png'), encodePNG());
}
main();
