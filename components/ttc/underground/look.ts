// Materials, textures and small geometry helpers for the Underground scene's realistic look.
// Photo textures are CC0 from ambientCG (docs/3d-assets.md); everything else is drawn here.
// Station styling follows public descriptions of TTC stations (tinted glass tiles, names
// painted across the tiles, a name trim near the ceiling) without TTC logos, typefaces or
// liveries.
import * as THREE from "three";
import { pointAt } from "@/lib/underground.js";

export type Quality = "high" | "low";
export const FONT = '"Jost Variable", "Jost", system-ui, -apple-system, sans-serif';

// The font's stylesheet (and so its files) is fetched only when going underground.
export async function loadFont() {
  try {
    await import("@fontsource-variable/jost");
    await Promise.all([document.fonts.load(`700 96px "Jost Variable"`), document.fonts.load(`600 40px "Jost Variable"`)]);
  } catch {}
}

type Maps = { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture };
export type Kit = { wall: Maps; floor: Maps; tunnel: Maps; ballast: Maps };

// The four CC0 texture sets, or null if any fails to load (the scene then uses flat colours).
export async function loadKit(renderer: THREE.WebGLRenderer): Promise<Kit | null> {
  const loader = new THREE.TextureLoader();
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const one = async (name: string, kind: string) => {
    const t = await loader.loadAsync(`/textures/underground/${name}-${kind}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    if (kind === "color") t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const set = async (name: string): Promise<Maps> => {
    const [map, normalMap, roughnessMap] = await Promise.all(["color", "normal", "rough"].map((k) => one(name, k)));
    return { map, normalMap, roughnessMap };
  };
  try {
    const [wall, floor, tunnel, ballast] = await Promise.all(["wall", "floor", "tunnel", "ballast"].map(set));
    return { wall, floor, tunnel, ballast };
  } catch {
    return null;
  }
}

// Muted glass-tile tints and darker trims, chosen per station from its key so every station
// keeps its own scheme. A generic palette, not the TTC's actual station colours.
const TINTS = ["#c9e0b0", "#f0d98c", "#a9c8e8", "#e8b9a8", "#d6d0c2", "#b9dccf", "#e6c3d6", "#f2e6b8", "#a8d0c8", "#d9c49c"];
const TRIMS = ["#3f5245", "#34465e", "#6b4b3e", "#55554c", "#2f3e4f", "#6b5d2e", "#4d3f5e", "#2e4d48", "#5e3b3b", "#3b4a2e"];
export function stationScheme(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const a = Math.abs(h) % TINTS.length;
  const b = Math.abs(h >> 8) % TRIMS.length;
  return { tile: TINTS[a], trim: TRIMS[b] };
}

function canvasTexture(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// A station's name painted across the tiles: transparent canvas, letters only.
export function nameDecal(name: string, colour: string) {
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  const font = `700 150px ${FONT}`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(name).width) + 80;
  c.width = Math.min(4096, w);
  c.height = 220;
  ctx.font = font;
  ctx.fillStyle = colour;
  ctx.textBaseline = "middle";
  ctx.fillText(name, 40, 116, c.width - 80);
  return { texture: canvasTexture(c), aspect: c.width / c.height };
}

// The trim strip near the ceiling: the name repeated on the trim colour. `repeat` metres each.
export function trimStrip(name: string, bg: string, fg: string) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 64);
  ctx.fillStyle = fg;
  ctx.font = `600 40px ${FONT}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillText(name, 512, 34, 900);
  const t = canvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// Tactile warning strip: raised dots on safety yellow.
export function tactile() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#d9b52a";
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      ctx.fillStyle = "#f0cf47";
      ctx.beginPath();
      ctx.arc(16 + i * 32, 16 + j * 32, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.beginPath();
      ctx.arc(18 + i * 32, 18 + j * 32, 9, 0, Math.PI * 2);
      ctx.fill();
    }
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// One car's side (22.6 m × 3.65 m): brushed body, a line-colour band, four double doors with
// windows and windows between. `glow` is the matching emissive mask (lit interior only).
export function carSide(colour: string) {
  const W = 1024,
    H = 166;
  const draw = (glow: boolean) => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d")!;
    if (!glow) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#c9ced4");
      g.addColorStop(0.5, "#aeb4bb");
      g.addColorStop(1, "#8f959c");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = colour;
      ctx.fillRect(0, 112, W, 12);
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.fillRect(0, 150, W, 16);
    } else {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
    }
    const lit = glow ? "#ffe2a8" : "#e9dcb9";
    for (const x of [90, 330, 570, 810]) {
      if (!glow) {
        ctx.fillStyle = "#6f767e";
        ctx.fillRect(x - 2, 22, 128, 124);
        ctx.fillStyle = "#9aa1a8";
        ctx.fillRect(x, 24, 61, 120);
        ctx.fillRect(x + 63, 24, 61, 120);
      }
      ctx.fillStyle = lit;
      ctx.fillRect(x + 10, 34, 42, 46);
      ctx.fillRect(x + 72, 34, 42, 46);
    }
    for (const x of [20, 236, 476, 716, 948]) {
      ctx.fillStyle = glow ? lit : "#1c2026";
      ctx.fillRect(x, 32, x === 20 || x === 948 ? 56 : 84, 54);
      if (!glow) {
        ctx.fillStyle = lit;
        ctx.fillRect(x + 4, 36, (x === 20 || x === 948 ? 56 : 84) - 8, 46);
      }
    }
    return canvasTexture(c, !glow);
  };
  return { map: draw(false), glow: draw(true) };
}

// The cab end of a train: windscreen, a destination band in the line colour and headlights
// (front) or red tail lights (rear). `glow` lights the lamps and band.
export function cabFace(colour: string, front: boolean) {
  const S = 256;
  const draw = (glow: boolean) => {
    const c = document.createElement("canvas");
    c.width = S;
    c.height = S;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = glow ? "#000" : "#b7bdc4";
    ctx.fillRect(0, 0, S, S);
    if (!glow) {
      ctx.fillStyle = "#14181d";
      ctx.beginPath();
      ctx.roundRect(28, 40, 200, 96, 14);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fillRect(40, 48, 70, 80);
    }
    ctx.fillStyle = colour;
    ctx.fillRect(60, 14, 136, 20);
    const lamp = front ? "#fff6e0" : "#ff2a1a";
    ctx.fillStyle = glow ? lamp : front ? "#f3f0e6" : "#7a1712";
    for (const x of [44, 212]) {
      ctx.beginPath();
      ctx.arc(x, 186, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!glow) {
      ctx.fillStyle = "#2a2f36";
      ctx.fillRect(0, 226, S, 30);
    }
    return canvasTexture(c, !glow);
  };
  return { map: draw(false), glow: draw(true) };
}

// Box-style UVs in metres: each face maps its two in-plane axes, divided by `scale`.
export function worldUV(g: THREE.BufferGeometry, scale = 1) {
  const pos = g.getAttribute("position");
  const nrm = g.getAttribute("normal");
  const uv = g.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nrm.getX(i)),
      ay = Math.abs(nrm.getY(i)),
      az = Math.abs(nrm.getZ(i));
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    if (ax >= ay && ax >= az) uv.setXY(i, z / scale, y / scale);
    else if (ay >= az) uv.setXY(i, x / scale, z / scale);
    else uv.setXY(i, x / scale, y / scale);
  }
  uv.needsUpdate = true;
  return g;
}

// Stretches a geometry's UVs (TubeGeometry runs 0..1 along and around).
export function scaleUV(g: THREE.BufferGeometry, su: number, sv: number) {
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  uv.needsUpdate = true;
  return g;
}

type Measured = { pts: number[][]; cum: number[]; length: number };

// A flat strip along a measured line over the given distance ranges, between lateral offsets
// `from` and `to` (metres to the right of travel), at height y. UVs in metres / scale.
export function ribbon(geo: Measured, ranges: [number, number][], y: number, from: number, to: number, step = 6, scale = 2) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const [a, b] of ranges) {
    if (b - a < 1) continue;
    const n = Math.max(1, Math.ceil((b - a) / step));
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const d = a + ((b - a) * i) / n;
      const p = pointAt(geo, d);
      const rx = -Math.sin(p.heading),
        rz = Math.cos(p.heading);
      pos.push(p.x + rx * from, y, p.z + rz * from, p.x + rx * to, y, p.z + rz * to);
      uv.push(from / scale, d / scale, to / scale, d / scale);
      if (i < n) {
        const k = base + i * 2;
        idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Strips face up whichever way they were wound.
  const n = g.getAttribute("normal");
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}

// A vertical strip along a measured line at lateral offset `off`, from y0 up to y1, facing
// away from the line when `out` is 1 (rail sides, kerbs).
export function wallStrip(geo: Measured, ranges: [number, number][], off: number, y0: number, y1: number, step = 6) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const [a, b] of ranges) {
    if (b - a < 1) continue;
    const n = Math.max(1, Math.ceil((b - a) / step));
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const d = a + ((b - a) * i) / n;
      const p = pointAt(geo, d);
      const x = p.x - Math.sin(p.heading) * off,
        z = p.z + Math.cos(p.heading) * off;
      pos.push(x, y0, z, x, y1, z);
      uv.push(d, 0, d, 1);
      if (i < n) {
        const k = base + i * 2;
        idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Distance ranges of the line outside station halls (stops ± half).
export function between(stops: number[], length: number, half: number): [number, number][] {
  const out: [number, number][] = [];
  let a = 0;
  for (const s of stops) {
    if (s - half > a) out.push([a, s - half]);
    a = Math.max(a, s + half);
  }
  if (length > a) out.push([a, length]);
  return out;
}
