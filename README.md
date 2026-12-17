# World's Worst Alarm Clock: Wake the Cat

[![make.fun](https://make.fun/badge/u-kiencx-world-s-worst-alarm-clock-wake-the-cat-9ad66ac3.svg)](https://make.fun/bounty/u-kiencx-world-s-worst-alarm-clock-wake-the-cat-9ad66ac3)
[![rank](https://make.fun/badge/u-kiencx-world-s-worst-alarm-clock-wake-the-cat-9ad66ac3/aam110/makefun-alarm-cat-20261217/rank.svg)](https://make.fun/bounty/u-kiencx-world-s-worst-alarm-clock-wake-the-cat-9ad66ac3)
[![reward](https://make.fun/badge/u-kiencx-world-s-worst-alarm-clock-wake-the-cat-9ad66ac3/aam110/makefun-alarm-cat-20261217/reward.svg)](https://make.fun/bounty/u-kiencx-world-s-worst-alarm-clock-wake-the-cat-9ad66ac3)

Entry for the make.fun bounty
[World's Worst Alarm Clock: Wake the Cat](https://make.fun/bounty/u-kiencx-world-s-worst-alarm-clock-wake-the-cat-9ad66ac3).

A tiny alarm clock stands on a giant orange cat's nose and hauls both
eyelids upward with all its might — bells ringing, sweat flying, mouth
wide open. The cat's eyes stay serenely shut, tongue out, smiling in
its sleep. The stretched eyelid skin tents up to each gripping hand
while the blissful closed-eye arcs underneath never move.

`main.ts` is a dependency-free Node program (stdlib `node:fs`,
`node:path`, `node:zlib` only). It rasterizes the scene from signed
distance shapes at 2x, box-downsamples to 1024x1024, encodes the PNG
itself, and writes `entry.png` to `MAKEFUN_OUTPUT_DIR` (default
`/output`). Fully deterministic: seeded fur strokes, no clock, no
network. The picture carries no text, no digits, and no captions —
the clock face uses plain tick dots.

Run it with:

```sh
MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
```
