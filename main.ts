// World's Worst Alarm Clock: Wake the Cat
// A tiny alarm clock stands on a giant orange cat's nose and hauls both
// eyelids upward with all its might. The cat sleeps on, blissfully.
// Pure Node stdlib rasterizer: SDF shapes at 2x, box-downsampled, own PNG.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const W = 1024;
const S = 2;
const N = W * S;
const buf = new Uint8ClampedArray(N * N * 4);

type Col = [number, number, number, number];
function hex(h: string, a = 1): Col {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a];
}
function blend(px: number, py: number, c: Col, cov: number): void {
  const a = c[3] * cov;
  if (a <= 0) return;
  const i = (py * N + px) * 4;
  buf[i] = c[0] * a + buf[i] * (1 - a);
  buf[i + 1] = c[1] * a + buf[i + 1] * (1 - a);
  buf[i + 2] = c[2] * a + buf[i + 2] * (1 - a);
  buf[i + 3] = 255;
}
// Fill every pixel whose signed distance (in 1024-space) is <= 0, AA edge.
function fill(x0: number, y0: number, x1: number, y1: number,
              sdf: (x: number, y: number) => number, c: Col): void {
  const ix0 = Math.max(0, Math.floor(x0 * S)), ix1 = Math.min(N - 1, Math.ceil(x1 * S));
  const iy0 = Math.max(0, Math.floor(y0 * S)), iy1 = Math.min(N - 1, Math.ceil(y1 * S));
  for (let py = iy0; py <= iy1; py++) {
    const y = (py + 0.5) / S;
    for (let px = ix0; px <= ix1; px++) {
      const d = sdf((px + 0.5) / S, y);
      if (d < 0.9) blend(px, py, c, Math.min(1, Math.max(0, 0.5 - d / 1.4)));
    }
  }
}
function ell(cx: number, cy: number, rx: number, ry: number, c: Col, rot = 0): void {
  const cs = Math.cos(rot), sn = Math.sin(rot), m = Math.min(rx, ry), R = Math.max(rx, ry) + 2;
  fill(cx - R, cy - R, cx + R, cy + R, (x, y) => {
    const dx = x - cx, dy = y - cy;
    const u = (dx * cs + dy * sn) / rx, v = (-dx * sn + dy * cs) / ry;
    return (Math.sqrt(u * u + v * v) - 1) * m;
  }, c);
}
function circ(cx: number, cy: number, r: number, c: Col): void { ell(cx, cy, r, r, c); }
function cap(x1: number, y1: number, x2: number, y2: number, w: number, c: Col): void {
  const r = w / 2, dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy || 1;
  fill(Math.min(x1, x2) - r - 2, Math.min(y1, y2) - r - 2,
       Math.max(x1, x2) + r + 2, Math.max(y1, y2) + r + 2, (x, y) => {
    let t = ((x - x1) * dx + (y - y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const ex = x - (x1 + dx * t), ey = y - (y1 + dy * t);
    return Math.sqrt(ex * ex + ey * ey) - r;
  }, c);
}
function poly(pts: Array<[number, number]>, c: Col): void {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  fill(x0 - 2, y0 - 2, x1 + 2, y1 + 2, (x, y) => {
    let inside = false, best = 1e18;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [ax, ay] = pts[j], [bx, by] = pts[i];
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
      let t = ((x - ax) * dx + (y - ay) * dy) / l2;
      t = Math.max(0, Math.min(1, t));
      const ex = x - (ax + dx * t), ey = y - (ay + dy * t);
      best = Math.min(best, ex * ex + ey * ey);
    }
    return (inside ? -1 : 1) * Math.sqrt(best);
  }, c);
}
// Stroke a sampled path with round joints.
function stroke(pts: Array<[number, number]>, w: number, c: Col): void {
  for (let i = 0; i + 1 < pts.length; i++) cap(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w, c);
}
function bez(p0: [number, number], p1: [number, number], p2: [number, number],
             p3: [number, number], w: number, c: Col, steps = 28): void {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    pts.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  stroke(pts, w, c);
}
function arc(cx: number, cy: number, r: number, a0: number, a1: number, w: number, c: Col): void {
  const pts: Array<[number, number]> = [];
  const steps = Math.max(8, Math.floor(Math.abs(a1 - a0) * r / 6));
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  stroke(pts, w, c);
}
// Deterministic seeded generator for fur strokes and blanket dots.
let seed = 987654321;
function rnd(): number {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

// ---------- palette ----------
const INK = hex("#3a2417");
const ORANGE = hex("#f59a3c");
const ORANGE_D = hex("#d97a24");
const ORANGE_XD = hex("#b85c14");
const ORANGE_L = hex("#ffb45e");
const CREAM = hex("#fff1d6");
const PINK = hex("#f2789a");
const PINK_D = hex("#d94f78");
const RED = hex("#d93a2b");
const RED_D = hex("#a8231a");
const GOLD = hex("#f4b942");
const GOLD_D = hex("#c98a1e");
const STEEL = hex("#5b6672");
const WHITE = hex("#ffffff");

// ---------- background: night bedroom ----------
for (let py = 0; py < N; py++) {
  const t = py / N;
  const r = 24 + 30 * t, g = 52 + 44 * t, b = 92 + 40 * t;
  for (let px = 0; px < N; px++) {
    const dx = px / N - 0.5, dy = py / N - 0.46;
    const v = 1 - 0.34 * Math.min(1, (dx * dx + dy * dy) * 2.4);
    const i = (py * N + px) * 4;
    buf[i] = r * v; buf[i + 1] = g * v; buf[i + 2] = b * v; buf[i + 3] = 255;
  }
}
// soft bokeh / sleepy stars (plain dots, no symbols)
for (let i = 0; i < 90; i++) {
  const x = rnd() * 1024, y = rnd() * 560, r = 2 + rnd() * 7;
  circ(x, y, r, hex("#cfe6ff", 0.10 + rnd() * 0.22));
}
// pillow behind the head
ell(512, 640, 560, 430, hex("#f3e3c2"));
ell(512, 622, 560, 430, hex("#fbeed2"));
for (let i = 0; i < 46; i++) { // pillow stitching dots near the rim
  const a = (i / 46) * Math.PI * 2;
  circ(512 + 512 * Math.cos(a), 630 + 388 * Math.sin(a), 5, hex("#dfc491", 0.55));
}
// blanket across the bottom
poly([[-20, 880], [1044, 880], [1044, 1044], [-20, 1044]], hex("#4b5fa5"));
bez([-20, 884], [260, 836], [760, 836], [1044, 884], 46, hex("#5d72bd"));
for (let i = 0; i < 130; i++) {
  circ(rnd() * 1024, 900 + rnd() * 130, 4 + rnd() * 8, hex("#8fa3dd", 0.35));
}

// ---------- the cat: a face that fills the frame ----------
// ears
poly([[150, 330], [196, 66], [392, 196], [360, 360]], ORANGE);
poly([[874, 330], [828, 66], [632, 196], [664, 360]], ORANGE);
poly([[206, 300], [232, 132], [344, 212], [322, 320]], hex("#f6a8a0"));
poly([[818, 300], [792, 132], [680, 212], [702, 320]], hex("#f6a8a0"));
cap(196, 70, 150, 330, 16, ORANGE_D); cap(828, 70, 874, 330, 16, ORANGE_D);
// ear tufts
for (const s of [-1, 1]) {
  for (let i = 0; i < 5; i++) {
    const bx = 512 + s * (300 - i * 16), by = 150 + i * 26;
    cap(bx, by, bx + s * (34 + rnd() * 26), by - 18 - rnd() * 22, 7, hex("#ffd9a8", 0.8));
  }
}
// head
ell(512, 580, 478, 452, ORANGE);
ell(512, 548, 452, 424, ORANGE_L);
ell(512, 512, 420, 388, hex("#ffab4a"));
// cheek shading + blush
ell(150, 700, 150, 190, hex("#e8892e", 0.55), 0.4);
ell(874, 700, 150, 190, hex("#e8892e", 0.55), -0.4);
ell(238, 668, 86, 52, hex("#ff8f7a", 0.42), 0.25);
ell(786, 668, 86, 52, hex("#ff8f7a", 0.42), -0.25);
// forehead stripes
for (const [x, len, tilt] of [[512, 104, 0], [420, 84, -0.22], [604, 84, 0.22], [334, 60, -0.45], [690, 60, 0.45]] as const) {
  cap(x, 176, x + tilt * 80, 176 + len, 26, hex("#d97a24", 0.62));
  cap(x, 184, x + tilt * 70, 176 + len - 14, 13, hex("#c4651a", 0.55));
}
// cheek stripes, kept soft and out at the rim
for (const s of [-1, 1]) {
  for (let i = 0; i < 3; i++) {
    const y = 566 + i * 62;
    bez([512 + s * 458, y], [512 + s * 404, y + 8], [512 + s * 362, y + 4], [512 + s * 326, y - 6], 16 - i * 2, hex("#d97a24", 0.45));
  }
}
// fur texture: short seeded strokes, denser near the rim
for (let i = 0; i < 620; i++) {
  const a = rnd() * Math.PI * 2, rr = 0.55 + rnd() * 0.45;
  const x = 512 + 452 * rr * Math.cos(a), y = 552 + 420 * rr * Math.sin(a);
  if (y > 900) continue;
  const len = 14 + rnd() * 30, dir = a + Math.PI / 2 + (rnd() - 0.5) * 0.9;
  const light = rnd() > 0.5;
  cap(x, y, x + len * Math.cos(dir), y + len * Math.sin(dir), 4.5,
      light ? hex("#ffc47e", 0.20) : hex("#d97a24", 0.17));
}
// muzzle + chin
ell(512, 748, 252, 158, CREAM);
ell(512, 726, 226, 134, hex("#fff7e4"));
ell(512, 856, 120, 62, hex("#fff7e4", 0.9));

// ---------- closed blissful eyes, eyelids hauled upward ----------
// Eye line endpoints and the peak each tiny hand is dragging up.
const eyeL: Array<[number, number]> = [[202, 478], [332, 352], [462, 478]];
const eyeR: Array<[number, number]> = [[562, 478], [692, 352], [822, 478]];
for (const eye of [eyeL, eyeR]) {
  const cx = (eye[0][0] + eye[2][0]) / 2;
  // stretched eyelid skin: a pale rubbery tent hauled up to the grip,
  // while the eye underneath stays serenely shut
  // bowed-in sides so the tent reads as stretched skin, not a lampshade
  const sagL: [number, number] = [(eye[0][0] + eye[1][0]) / 2 + 16, (eye[0][1] + eye[1][1]) / 2];
  const sagR: [number, number] = [(eye[2][0] + eye[1][0]) / 2 - 16, (eye[2][1] + eye[1][1]) / 2];
  poly([eye[0], sagL, eye[1], sagR, eye[2], [cx, 512]], hex("#ffdcae"));
  poly([eye[0], sagL, eye[1], [cx, 512]], hex("#ffcf96", 0.85));
  bez(eye[0], sagL, sagL, eye[1], 9, hex("#c4651a", 0.85));
  bez(eye[2], sagR, sagR, eye[1], 9, hex("#c4651a", 0.85));
  // a faint fur stripe stretched across the skin
  bez([cx - 74, 452], [cx - 30, 420], [cx + 30, 420], [cx + 74, 452], 13, hex("#f0a04e", 0.5));
  // crease lines radiating from the grip down the stretched skin
  for (const t of [0.28, 0.5, 0.72]) {
    const x = eye[0][0] + (eye[2][0] - eye[0][0]) * t;
    cap(eye[1][0], eye[1][1] + 16, x, 490, 5, hex("#e09a4e", 0.5));
  }
  // the closed eye itself: a blissful downward arc at the tent's base
  bez(eye[0], [cx - 70, 528], [cx + 70, 528], eye[2], 18, INK);
  // sleepy lashes at the outer corner
  const s = eye === eyeL ? -1 : 1, ox = s < 0 ? eye[0][0] : eye[2][0];
  for (let i = 0; i < 3; i++) cap(ox, 478, ox + s * (24 + i * 7), 494 + i * 13, 8, INK);
}

// ---------- nose, mouth, whiskers ----------
ell(512, 694, 86, 54, hex("#e85d84"));
poly([[438, 676], [586, 676], [512, 752]], PINK);
ell(512, 682, 74, 34, hex("#ff8fab"));
ell(478, 672, 26, 12, hex("#ffc2d1", 0.9), -0.3);
cap(512, 742, 512, 776, 9, hex("#c4651a"));
bez([512, 776], [470, 818], [408, 820], [384, 784], 13, INK);   // smile, left
bez([512, 776], [554, 818], [616, 820], [640, 784], 13, INK);   // smile, right
ell(512, 806, 34, 24, hex("#f2789a"));                          // tiny tongue blep
cap(512, 792, 512, 818, 6, hex("#d94f78"));
for (const s of [-1, 1]) {
  const rows: Array<[number, number, number]> = [[664, 946, 606], [704, 962, 700], [744, 930, 796]];
  for (const [y0, xEnd, yEnd] of rows) {
    bez([512 + s * 168, y0], [512 + s * 310, y0 - 26], [512 + s * 392, (y0 + yEnd) / 2 - 8],
        [512 + s * (xEnd - 512), yEnd], 7, hex("#ffffff", 0.92));
  }
  // whisker dots on the muzzle
  for (let i = 0; i < 6; i++) circ(512 + s * (96 + (i % 3) * 34), 688 + Math.floor(i / 3) * 30, 4, hex("#d9b57e", 0.8));
}
// paws draped over the blanket
for (const s of [-1, 1]) {
  const cx = 512 + s * 356;
  ell(cx, 952, 128, 84, ORANGE);
  ell(cx, 936, 112, 70, ORANGE_L);
  for (let i = -1; i <= 1; i++) {
    ell(cx + i * 58, 918, 24, 30, hex("#f6a8a0"));
    cap(cx + i * 58 - 26, 884, cx + i * 58 - 26, 940, 7, hex("#d97a24", 0.7));
  }
  ell(cx, 972, 44, 30, hex("#f6a8a0"));
}

// ---------- the tiny alarm clock, standing on the nose ----------
// contact shadow + skid marks where its feet slip on the nose
ell(512, 668, 150, 34, hex("#b85c14", 0.35));
for (const s of [-1, 1]) {
  arc(512 + s * 96, 676, 44, Math.PI * 1.05, Math.PI * 1.75, 6, hex("#ffffff", 0.5));
}
// legs braced wide, feet planted on the muzzle beside the nose
cap(472, 576, 408, 652, 28, STEEL);
cap(552, 576, 616, 652, 28, STEEL);
ell(398, 666, 58, 26, RED_D, -0.18);
ell(626, 666, 58, 26, RED_D, 0.18);
ell(398, 656, 58, 22, RED, -0.18);
ell(626, 656, 58, 22, RED, 0.18);
ell(372, 646, 24, 11, hex("#ff8a70", 0.9), -0.18);
ell(652, 646, 24, 11, hex("#ff8a70", 0.9), 0.18);
// bells, shaking: stems, domes, ringing arcs (kept clear of the grips)
cap(458, 392, 430, 332, 17, STEEL);
cap(566, 392, 594, 332, 17, STEEL);
ell(420, 318, 56, 40, GOLD_D, -0.6);
ell(604, 318, 56, 40, GOLD_D, 0.6);
ell(415, 307, 49, 33, GOLD, -0.6);
ell(609, 307, 49, 33, GOLD, 0.6);
ell(398, 293, 22, 11, hex("#ffe1a0", 0.95), -0.6);
ell(626, 293, 22, 11, hex("#ffe1a0", 0.95), 0.6);
for (const s of [-1, 1]) {
  const bx = 512 + s * 100;
  arc(bx, 310, 84, s < 0 ? Math.PI * 0.98 : Math.PI * -0.48, s < 0 ? Math.PI * 1.48 : Math.PI * 0.02, 10, hex("#fff3d6", 0.95));
  arc(bx, 310, 112, s < 0 ? Math.PI * 1.05 : Math.PI * -0.4, s < 0 ? Math.PI * 1.41 : Math.PI * -0.04, 8, hex("#fff3d6", 0.55));
}
// handle between the bells
arc(512, 392, 74, Math.PI * 1.08, Math.PI * 1.92, 15, STEEL);
// body
circ(512, 492, 138, RED_D);
circ(512, 492, 130, RED);
arc(512, 492, 130, Math.PI * 1.05, Math.PI * 1.55, 16, hex("#ff7a5c", 0.9));
circ(512, 492, 108, hex("#f7e3ba"));
circ(512, 492, 102, CREAM);
// tick dots only — no digits anywhere
for (let i = 0; i < 12; i++) {
  const a = (i / 12) * Math.PI * 2;
  circ(512 + 88 * Math.cos(a), 492 + 88 * Math.sin(a), i % 3 === 0 ? 8 : 5, hex("#8a6a45"));
}
// hands pointing almost at wake-up time, hub in the middle
cap(512, 492, 512, 420, 11, INK);
cap(512, 492, 566, 526, 13, INK);
// strained face: bulging eyes rolled up toward the eyelids
for (const s of [-1, 1]) {
  ell(512 + s * 44, 452, 30, 36, WHITE);
  ell(512 + s * 44, 452, 30, 36, hex("#000000", 0));
  arc(512 + s * 44, 452, 33, 0, Math.PI * 2, 6, hex("#8a6a45", 0.65));
  circ(512 + s * 56, 432, 13, INK);
  circ(512 + s * 60, 427, 5, WHITE);
  // furrowed brow, angled down toward the middle
  cap(512 + s * 80, 404, 512 + s * 22, 424, 14, INK);
  // strain wrinkles on the cheeks
  arc(512 + s * 78, 512, 26, s < 0 ? Math.PI * 0.6 : Math.PI * -0.1, s < 0 ? Math.PI * 1.1 : Math.PI * 0.4, 6, hex("#d9b57e"));
}
// shouting mouth, wide open
ell(512, 550, 42, 36, hex("#7c1d12"));
ell(512, 562, 32, 22, hex("#c0392b"));
ell(512, 572, 24, 13, PINK);
arc(512, 550, 42, Math.PI * 0.08, Math.PI * 0.92, 7, hex("#a8231a"));
circ(512, 492, 13, RED_D);
circ(512, 492, 8, GOLD);
// arms over everything: straight, trembling lines from shoulders to grips
cap(402, 526, 340, 366, 36, RED_D);
cap(622, 526, 684, 366, 36, RED_D);
cap(402, 526, 340, 366, 23, RED);
cap(622, 526, 684, 366, 23, RED);
circ(402, 526, 21, RED_D); circ(622, 526, 21, RED_D); // shoulder joints
circ(402, 526, 14, RED); circ(622, 526, 14, RED);
for (const s of [-1, 1]) {
  for (let i = 0; i < 3; i++) {
    const x = 512 + s * (122 + i * 30), y = 462 - i * 34;
    cap(x, y - 18, x + s * 22, y - 38, 7, hex("#ffffff", 0.85));
  }
}
// sweat drops flying off the body sides
for (const [x, y, s] of [[352, 540, -1], [672, 540, 1], [322, 622, -1], [702, 622, 1]] as const) {
  poly([[x, y - 30], [x + 17, y + 12], [x - 17, y + 12]], hex("#7fd4ff"));
  circ(x, y + 10, 17, hex("#7fd4ff"));
  circ(x - 5, y + 4, 6, hex("#dff6ff"));
  cap(x - s * 34, y, x - s * 56, y - 8, 6, hex("#7fd4ff", 0.7));
}
// hands gripping the eyelid peaks, fingers curled over the skin
for (const [gx, gy] of [[332, 352], [692, 352]] as const) {
  circ(gx, gy, 31, hex("#e8b478"));
  circ(gx, gy - 4, 27, hex("#ffd9a8"));
  for (let i = -1; i <= 1; i++) {
    arc(gx + i * 16, gy + 8, 13, Math.PI * 0.05, Math.PI * 0.95, 10, hex("#d99a58"));
    circ(gx + i * 16, gy + 20, 7, hex("#ffd9a8"));
  }
  // effort starburst at each grip
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (1.08 + i * 0.21);
    cap(gx + 40 * Math.cos(a), gy + 40 * Math.sin(a), gx + 62 * Math.cos(a), gy + 62 * Math.sin(a), 8, hex("#ffd166"));
  }
}

// ---------- downsample 2x and encode PNG ----------
const out = new Uint8Array(W * W * 4);
for (let y = 0; y < W; y++) {
  for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    for (let ch = 0; ch < 4; ch++) {
      out[o + ch] = (buf[(2 * y * N + 2 * x) * 4 + ch] + buf[(2 * y * N + 2 * x + 1) * 4 + ch] +
                     buf[((2 * y + 1) * N + 2 * x) * 4 + ch] + buf[((2 * y + 1) * N + 2 * x + 1) * 4 + ch]) >> 2;
    }
  }
}
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function chunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), Buffer.from(data)]);
  let crc = 0xffffffff;
  for (const byte of body) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  const tail = Buffer.alloc(4); tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([len, body, tail]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4);
ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
const raw = Buffer.alloc(W * (W * 4 + 1));
for (let y = 0; y < W; y++) {
  raw[y * (W * 4 + 1)] = 0;
  raw.set(out.subarray(y * W * 4, (y + 1) * W * 4), y * (W * 4 + 1) + 1);
}
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", new Uint8Array(0)),
]);
const dir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "entry.png"), png);
console.log(`entry.png ${W}x${W} ${png.length} bytes`);
