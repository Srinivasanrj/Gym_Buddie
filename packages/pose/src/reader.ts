// Finds and reads short printed text in a picture, with PaddleOCR's two small models. No camera or browser code here:
// the models are passed in, so the same steps run in the browser and in tests.
export type Picture = { data: Uint8ClampedArray | Uint8Array; width: number; height: number }; // RGBA
export type Tensor = { data: Float32Array; dims: number[] };
export type Models = { find: (input: Tensor) => Promise<Tensor>; read: (input: Tensor) => Promise<Tensor>; letters: string[] };
export type Text = { text: string; sure: number }; // sure: 0 to 1
type Box = { x: number; y: number; w: number; h: number; angle: number }; // centre and size in the picture, angle in radians, w >= h

const LONGEST = 640, INK = 0.3, BOX_SCORE = 0.5, GROW = 1.7, MOST = 5, LINE = 48, GOOD = 0.9;

// One colour at any point, blended from its four neighbours. Channels are blue, green, red, as the models expect.
function sample(p: Picture, x: number, y: number, c: number) {
  const x0 = Math.max(0, Math.min(p.width - 1, Math.floor(x))), y0 = Math.max(0, Math.min(p.height - 1, Math.floor(y))), x1 = Math.min(p.width - 1, x0 + 1), y1 = Math.min(p.height - 1, y0 + 1);
  const fx = Math.max(0, Math.min(1, x - x0)), fy = Math.max(0, Math.min(1, y - y0)), at = (u: number, v: number) => p.data[(v * p.width + u) * 4 + 2 - c];
  return (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy;
}

export function findInput(p: Picture): Tensor {
  const scale = Math.min(1, LONGEST / Math.max(p.width, p.height)), w = Math.max(32, Math.round((p.width * scale) / 32) * 32), h = Math.max(32, Math.round((p.height * scale) / 32) * 32);
  const data = new Float32Array(3 * w * h), mean = [0.485, 0.456, 0.406], sd = [0.229, 0.224, 0.225];
  for (let c = 0; c < 3; c++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[(c * h + y) * w + x] = (sample(p, ((x + 0.5) * p.width) / w - 0.5, ((y + 0.5) * p.height) / h - 0.5, c) / 255 - mean[c]) / sd[c];
  return { data, dims: [1, 3, h, w] };
}

// Turns the first model's map of "ink" into boxes, surest first.
export function boxes({ data, dims }: Tensor, p: Picture): Box[] {
  const h = dims.at(-2)!, w = dims.at(-1)!, seen = new Uint8Array(w * h), out: (Box & { score: number })[] = [], sx = p.width / w, sy = p.height / h;
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || data[start] < INK) continue;
    const todo = [start], edge: [number, number][] = [];
    let sum = 0, n = 0;
    seen[start] = 1;
    while (todo.length) {
      const i = todo.pop()!, x = i % w, y = (i - x) / w;
      sum += data[i]; n++;
      let inside = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const u = x + dx, v = y + dy, j = v * w + u;
        if (u < 0 || v < 0 || u >= w || v >= h || data[j] < INK) continue;
        inside++;
        if (!seen[j]) { seen[j] = 1; todo.push(j); }
      }
      if (inside < 4) edge.push([(x + 0.5) * sx, (y + 0.5) * sy]);
    }
    if (n < 12 || sum / n < BOX_SCORE) continue;
    let best: Box | null = null;
    for (let deg = 0; deg < 90; deg += 3) {
      const a = (deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const [x, y] of edge) { const u = x * cos + y * sin, v = y * cos - x * sin; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      const bw = u1 - u0 + sx, bh = v1 - v0 + sy, u = (u0 + u1) / 2, v = (v0 + v1) / 2;
      if (!best || bw * bh < best.w * best.h * 0.98) best = { x: u * cos - v * sin, y: u * sin + v * cos, w: bw, h: bh, angle: a };
    }
    // The model marks only the middle of the letters, so every box is made larger.
    const b = best!, grow = (b.w * b.h * GROW) / (b.w + b.h);
    b.w += grow; b.h += grow;
    out.push(b.w >= b.h ? { ...b, score: sum } : { ...b, w: b.h, h: b.w, angle: b.angle + Math.PI / 2, score: sum });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, MOST);
}

// Cuts out one box, turned so that the text is level.
export function readInput(p: Picture, b: Box, turned: number): Tensor {
  const a = b.angle + turned, side = Math.abs(Math.cos(turned)) < 0.5, bw = side ? b.h : b.w, bh = side ? b.w : b.h;
  const w = Math.max(LINE, Math.min(480, Math.round((LINE * bw) / bh))), full = Math.max(w, 160), data = new Float32Array(3 * LINE * full), cos = Math.cos(a), sin = Math.sin(a);
  for (let c = 0; c < 3; c++) for (let y = 0; y < LINE; y++) for (let x = 0; x < w; x++) {
    const u = ((x + 0.5) / w - 0.5) * bw, v = ((y + 0.5) / LINE - 0.5) * bh;
    data[(c * LINE + y) * full + x] = sample(p, b.x + u * cos - v * sin, b.y + u * sin + v * cos, c) / 127.5 - 1;
  }
  return { data, dims: [1, 3, LINE, full] };
}

export function letters({ data, dims }: Tensor, alphabet: string[]): Text {
  const steps = dims[1], n = dims[2];
  let text = '', total = 0, count = 0, last = 0;
  for (let t = 0; t < steps; t++) {
    let best = 0;
    for (let i = 1; i < n; i++) if (data[t * n + i] > data[t * n + best]) best = i;
    if (best && best !== last) { text += alphabet[best - 1] ?? ' '; total += data[t * n + best]; count++; }
    last = best;
  }
  return { text: text.trim(), sure: count ? total / count : 0 };
}

// Dumbbells lie at any angle, so text that does not read well is also tried the other ways round.
export async function readPicture(p: Picture, m: Models): Promise<Text[]> {
  const out: Text[] = [];
  for (const b of boxes(await m.find(findInput(p)), p)) {
    // The way that is nearest to upright comes first. Long text is never tried sideways.
    const tilt = (turn: number) => Math.abs(Math.atan2(Math.sin(b.angle + turn), Math.cos(b.angle + turn)));
    const turns = [0, 1, 2, 3].filter((q) => q % 2 === 0 || b.w < b.h * 2).map((q) => (q * Math.PI) / 2).sort((x, y) => tilt(x) - tilt(y));
    let best: Text = { text: '', sure: 0 };
    for (const turn of turns) {
      const r = letters(await m.read(readInput(p, b, turn)), m.letters);
      if (r.text && r.sure > best.sure) best = r;
      if (best.sure >= GOOD) break;
    }
    if (best.text) out.push(best);
  }
  return out;
}
