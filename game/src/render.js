// Canvas presentation of the voxel world. Every solid block contributes only the faces the camera
// can actually see: faces buried against an opaque neighbour are skipped, faces pointing away are
// skipped, and the rest are collected, sorted far to near and painted as textured quads. Textures
// are small procedural tiles per block type, shaded per face. Distance fog fades far blocks into
// the sky colour.
import {
  AIR,
  BLOCK_NAME,
  COBBLE,
  CAMERA,
  DIRT,
  FLOWER_POT,
  GABEN,
  GLASS,
  GRASS,
  GRAVEL,
  LEAVES,
  MAGIC,
  MANTLE,
  MARK,
  PARTICLE,
  PLANK,
  RENDER,
  RUNE_COLOR,
  STONE,
  VIEW,
  WOOD,
  WOOL_BLACK,
  WOOL_WHITE,
} from './config.js';

const TEX = 16;
const VARIANTS = 4;
const TOP = 0;
const BOTTOM = 1;
const NEAR = CAMERA.near;

const FACES = [
  { n: [0, 1, 0], corners: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]] },
  { n: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, -1], corners: [[1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]] },
  { n: [0, 0, 1], corners: [[0, 1, 1], [1, 1, 1], [1, 0, 1], [0, 0, 1]] },
  { n: [-1, 0, 0], corners: [[0, 1, 0], [0, 1, 1], [0, 0, 1], [0, 0, 0]] },
  { n: [1, 0, 0], corners: [[1, 1, 1], [1, 1, 0], [1, 0, 0], [1, 0, 1]] },
];

const UVS = [[0, 0], [TEX, 0], [TEX, TEX], [0, TEX]];
const BOX_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

// Per-block base colours; faces are shaded by brightnessFor.
const BLOCK_COLOR = {
  [GRASS]: '#5c7d3a',
  [DIRT]: '#8b6340',
  [STONE]: '#7a7a7a',
  [COBBLE]: '#858580',
  [GRAVEL]: '#8a837a',
  [WOOD]: '#6e4a26',
  [PLANK]: '#a37a4a',
  [GLASS]: '#c4e4f0',
  [WOOL_WHITE]: '#e6e6e4',
  [WOOL_BLACK]: '#2a2a2e',
  [LEAVES]: '#4a7a30',
  [FLOWER_POT]: '#a4553a',
};

function clamp01(v) { return Math.min(1, Math.max(0, v)); }

function brightnessFor(face) {
  if (face === TOP) return 1;
  if (face === BOTTOM) return 0.56;
  return 0.8;
}

function variantAt(kind, x, y, z) {
  if (kind === GLASS || kind === FLOWER_POT || kind === WOOL_WHITE || kind === WOOL_BLACK) return 0;
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2246822519) ^ kind;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return Math.floor((((h ^ (h >>> 16)) >>> 0) / 4294967296) * VARIANTS) % VARIANTS;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  ctx.imageSmoothingEnabled = false;

  const textures = new Map();

  function textureFor(kind, face, variant) {
    const key = (kind * 6 + face) * VARIANTS + variant;
    let texture = textures.get(key);
    if (texture) return texture;
    texture = document.createElement('canvas');
    texture.width = TEX;
    texture.height = TEX;
    const g = texture.getContext('2d');
    const base = BLOCK_COLOR[kind] || '#888888';
    g.fillStyle = base;
    g.fillRect(0, 0, TEX, TEX);
    // A few darker and lighter specks so a tile reads as material, not a flat colour.
    for (let i = 0; i < 12; i += 1) {
      const px = (i * 37 + variant * 13) % TEX;
      const py = (i * 71 + variant * 19) % TEX;
      g.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.08)';
      g.fillRect(px, py, 1, 1);
    }
    const brightness = brightnessFor(face);
    if (brightness < 1) {
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = `rgba(0,0,0,${1 - brightness})`;
      g.fillRect(0, 0, TEX, TEX);
      g.globalCompositeOperation = 'source-over';
    }
    textures.set(key, texture);
    return texture;
  }

  function fogAt(dist2) {
    const distance = Math.sqrt(dist2);
    const t = clamp01((distance - RENDER.fogStart) / (RENDER.fogEnd - RENDER.fogStart));
    return t * t * (3 - 2 * t);
  }

  function drawSky() {
    const sky = ctx.createLinearGradient(0, 0, 0, VIEW.height);
    sky.addColorStop(0, RENDER.skyTop);
    sky.addColorStop(0.62, RENDER.skyMid);
    sky.addColorStop(1, RENDER.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    const sunX = VIEW.width * 0.78;
    const sunY = VIEW.height * 0.17;
    const glow = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 120);
    glow.addColorStop(0, 'rgba(255, 252, 226, 0.95)');
    glow.addColorStop(0.25, 'rgba(255, 244, 198, 0.45)');
    glow.addColorStop(1, 'rgba(255, 244, 198, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 120, sunY - 120, 240, 240);
    ctx.fillStyle = '#fffbe4';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 22, 0, Math.PI * 2);
    ctx.fill();
  }

  function clipNear(verts) {
    const out = [];
    for (let i = 0; i < verts.length; i += 1) {
      const a = verts[i];
      const b = verts[(i + 1) % verts.length];
      const aIn = a.z >= NEAR;
      const bIn = b.z >= NEAR;
      if (aIn) out.push(a);
      if (aIn !== bIn) {
        const t = (NEAR - a.z) / (b.z - a.z);
        out.push({
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: NEAR,
          u: a.u + (b.u - a.u) * t,
          v: a.v + (b.v - a.v) * t,
        });
      }
    }
    return out;
  }

  function drawTriangle(texture, a, b, c) {
    const du1 = b.u - a.u;
    const dv1 = b.v - a.v;
    const du2 = c.u - a.u;
    const dv2 = c.v - a.v;
    const detUV = du1 * dv2 - du2 * dv1;
    if (Math.abs(detUV) < 1e-9) return;
    const dx1 = b.x - a.x;
    const dy1 = b.y - a.y;
    const dx2 = c.x - a.x;
    const dy2 = c.y - a.y;
    const m11 = (dx1 * dv2 - dx2 * dv1) / detUV;
    const m21 = (du1 * dx2 - du2 * dx1) / detUV;
    const m12 = (dy1 * dv2 - dy2 * dv1) / detUV;
    const m22 = (du1 * dy2 - du2 * dy1) / detUV;
    const tx = a.x - m11 * a.u - m21 * a.v;
    const ty = a.y - m12 * a.u - m22 * a.v;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.closePath();
    ctx.clip();
    ctx.setTransform(m11, m12, m21, m22, tx, ty);
    ctx.drawImage(texture, 0, 0);
    ctx.restore();
  }

  function drawFace(record, camera) {
    const face = FACES[record.f];
    const verts = [];
    for (let i = 0; i < 4; i += 1) {
      const corner = face.corners[i];
      const v = camera.toCamera(record.x + corner[0], record.y + corner[1], record.z + corner[2]);
      verts.push({ x: v.x, y: v.y, z: v.z, u: UVS[i][0], v: UVS[i][1] });
    }
    const poly = clipNear(verts);
    if (poly.length < 3) return;

    const halfW = VIEW.width / 2;
    const halfH = VIEW.height / 2;
    const focal = camera.focal;
    const points = poly.map((p) => ({
      x: halfW + (p.x * focal) / p.z,
      y: halfH - (p.y * focal) / p.z,
      u: p.u,
      v: p.v,
    }));

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    if (maxX < -2 || minX > VIEW.width + 2 || maxY < -2 || minY > VIEW.height + 2) return;

    const texture = textureFor(record.kind, record.f, variantAt(record.kind, record.x, record.y, record.z));
    if (points.length === 4) {
      drawTriangle(texture, points[0], points[1], points[2]);
      drawTriangle(texture, points[0], points[2], points[3]);
    } else {
      for (let i = 1; i + 1 < points.length; i += 1) {
        drawTriangle(texture, points[0], points[i], points[i + 1]);
      }
    }

    const fog = fogAt(record.dist2);
    if (fog > 0.004) {
      ctx.globalAlpha = fog;
      ctx.fillStyle = RENDER.fog;
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function collectFaces(game) {
    const { world, camera } = game;
    const limit = RENDER.distance;
    const limit2 = limit * limit;
    const x0 = Math.max(0, Math.floor(camera.x - limit));
    const x1 = Math.min(world.width - 1, Math.floor(camera.x + limit));
    const z0 = Math.max(0, Math.floor(camera.z - limit));
    const z1 = Math.min(world.depth - 1, Math.floor(camera.z + limit));
    const faces = [];

    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) {
        for (let y = 0; y < world.height; y += 1) {
          const kind = world.get(x, y, z);
          if (kind === AIR) continue;

          for (let f = 0; f < 6; f += 1) {
            const face = FACES[f];
            const n = face.n;
            if (world.opaque(x + n[0], y + n[1], z + n[2])) continue;

            const cx = x + 0.5 + n[0] * 0.5;
            const cy = y + 0.5 + n[1] * 0.5;
            const cz = z + 0.5 + n[2] * 0.5;
            const dx = camera.x - cx;
            const dy = camera.y - cy;
            const dz = camera.z - cz;
            // Only faces whose outward side the camera is on.
            if (dx * n[0] + dy * n[1] + dz * n[2] <= 0) continue;

            const dist2 = dx * dx + dy * dy + dz * dz;
            if (dist2 > limit2) continue;

            faces.push({ x, y, z, f, kind, dist2 });
          }
        }
      }
    }

    faces.sort((a, b) => b.dist2 - a.dist2);
    return faces;
  }

  // ---------- HUD helpers ----------
  function label(text, x, y, size, color, align = 'center') {
    ctx.font = `bold ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function labelFit(text, x, y, size, color, maxWidth, align = 'center', minSize = 8) {
    let fitted = size;
    ctx.font = `bold ${fitted}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    while (fitted > minSize && ctx.measureText(text).width > maxWidth) {
      fitted -= 1;
      ctx.font = `bold ${fitted}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    }
    label(text, x, y, fitted, color, align);
  }

  function drawMantles(game) {
    if (!game.mantles) return;
    const camera = game.camera;
    const pulse = 0.5 + 0.5 * Math.sin(game.run.time * 2.4);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const mantle of game.mantles) {
      const segments = 36;
      for (const [radius, color, width, alpha] of [
        [MANTLE.radius, '#63f5d6', 2.4, 0.32 + 0.28 * pulse],
        [MANTLE.radius * 0.62, '#b78cff', 1.4, 0.2 + 0.16 * pulse],
      ]) {
        ctx.beginPath();
        let started = false;
        for (let i = 0; i <= segments; i += 1) {
          const angle = (i / segments) * Math.PI * 2;
          const v = camera.toCamera(mantle.x + Math.cos(angle) * radius, mantle.y + 0.04, mantle.z + Math.sin(angle) * radius);
          if (v.z < NEAR) { started = false; continue; }
          const px = VIEW.width / 2 + (v.x * camera.focal) / v.z;
          const py = VIEW.height / 2 - (v.y * camera.focal) / v.z;
          if (!started) { ctx.moveTo(px, py); started = true; }
          else ctx.lineTo(px, py);
        }
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawMarks(game) {
    if (!game.marks || game.marks.length === 0) return;
    const camera = game.camera;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const mark of game.marks) {
      const t = 1 - mark.life / mark.max;
      const radius = MARK.radius * (0.35 + 0.85 * t);
      const alpha = (1 - t) * 0.95;
      let ux, uy, uz, wx, wy, wz;
      const n = [mark.nx, mark.ny, mark.nz];
      if (Math.abs(n[1]) > 0.5) { ux = 1; uy = 0; uz = 0; wx = 0; wy = 0; wz = 1; }
      else if (Math.abs(n[0]) > 0.5) { ux = 0; uy = 0; uz = 1; wx = 0; wy = 1; wz = 0; }
      else { ux = 1; uy = 0; uz = 0; wx = 0; wy = 1; wz = 0; }
      const segments = 28;
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = mark.color;
      ctx.lineWidth = Math.max(1.2, MARK.width * (1 - 0.4 * t));
      ctx.beginPath();
      let drawing = false;
      for (let i = 0; i <= segments; i += 1) {
        const angle = (i / segments) * Math.PI * 2;
        const cos = Math.cos(angle) * radius;
        const sin = Math.sin(angle) * radius;
        const v = camera.toCamera(
          mark.x + ux * cos + wx * sin,
          mark.y + uy * cos + wy * sin,
          mark.z + uz * cos + wz * sin,
        );
        if (v.z < NEAR) { drawing = false; continue; }
        const sx = VIEW.width / 2 + (v.x * camera.focal) / v.z;
        const sy = VIEW.height / 2 - (v.y * camera.focal) / v.z;
        if (!drawing) { ctx.moveTo(sx, sy); drawing = true; }
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawParticles(game) {
    const camera = game.camera;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const particle of game.particles) {
      const v = camera.toCamera(particle.x, particle.y, particle.z);
      if (v.z < NEAR) continue;
      const px = VIEW.width / 2 + (v.x * camera.focal) / v.z;
      const py = VIEW.height / 2 - (v.y * camera.focal) / v.z;
      const size = Math.max(1, (camera.focal * PARTICLE.size) / v.z);
      ctx.globalAlpha = Math.min(1, Math.max(0, particle.life / particle.max) * 1.3);
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(px, py, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawGabens(game) {
    const camera = game.camera;
    ctx.save();
    for (const gaben of game.gabens.list) {
      const bob = Math.sin(gaben.phase) * 0.07;
      const v = camera.toCamera(gaben.x, gaben.y + bob, gaben.z);
      if (v.z < NEAR) continue;
      const px = VIEW.width / 2 + (v.x * camera.focal) / v.z;
      const py = VIEW.height / 2 - (v.y * camera.focal) / v.z;
      const size = Math.max(6, (camera.focal * GABEN.size) / v.z);
      const half = size / 2;
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(px, py, size * 0.15, px, py, size * 1.85);
      glow.addColorStop(0, 'rgba(150, 110, 255, 0.55)');
      glow.addColorStop(0.55, 'rgba(110, 70, 210, 0.24)');
      glow.addColorStop(1, 'rgba(80, 40, 170, 0)');
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(px, py, size * 1.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      const body = ctx.createLinearGradient(px - half, py - half, px + half, py + half);
      body.addColorStop(0, '#2b2145');
      body.addColorStop(0.55, '#191129');
      body.addColorStop(1, '#0c0814');
      ctx.fillStyle = body;
      ctx.fillRect(px - half, py - half, size, size);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(196, 168, 255, 0.95)';
      ctx.lineWidth = Math.max(1, size * 0.055);
      ctx.strokeRect(px - half, py - half, size, size);
      const eye = Math.max(1.5, size * 0.13);
      for (const side of [-1, 1]) {
        const ex = px + side * size * 0.17 - eye / 2;
        const ey = py - size * 0.06;
        ctx.fillStyle = '#f4efff';
        ctx.fillRect(ex, ey, eye, eye);
      }
    }
    ctx.restore();
  }

  function drawTargetBox(camera, hit) {
    const x0 = hit.x, y0 = hit.y, z0 = hit.z;
    const x1 = x0 + 1, y1 = y0 + 1, z1 = z0 + 1;
    const corners = [
      [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
      [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1],
    ];
    const paths = [];
    for (const [a, b] of BOX_EDGES) {
      const pa = corners[a], pb = corners[b];
      let va = camera.toCamera(pa[0], pa[1], pa[2]);
      let vb = camera.toCamera(pb[0], pb[1], pb[2]);
      if (va.z < NEAR && vb.z < NEAR) continue;
      if (va.z < NEAR) {
        const t = (NEAR - va.z) / (vb.z - va.z);
        va = { x: va.x + (vb.x - va.x) * t, y: va.y + (vb.y - va.y) * t, z: NEAR };
      } else if (vb.z < NEAR) {
        const t = (NEAR - vb.z) / (va.z - vb.z);
        vb = { x: vb.x + (va.x - vb.x) * t, y: vb.y + (va.y - vb.y) * t, z: NEAR };
      }
      const ax = VIEW.width / 2 + (va.x * camera.focal) / va.z;
      const ay = VIEW.height / 2 - (va.y * camera.focal) / va.z;
      const bx = VIEW.width / 2 + (vb.x * camera.focal) / vb.z;
      const by = VIEW.height / 2 - (vb.y * camera.focal) / vb.z;
      paths.push([ax, ay, bx, by]);
    }
    if (paths.length === 0) return;
    for (const [width, color] of [[3.5, 'rgba(10, 12, 16, 0.55)'], [1.8, 'rgba(255, 255, 255, 0.9)']]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (const [ax, ay, bx, by] of paths) {
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      }
      ctx.stroke();
    }
  }

  function drawCrosshair() {
    const cx = VIEW.width / 2;
    const cy = VIEW.height / 2;
    for (const [width, color] of [[3.5, 'rgba(12, 16, 22, 0.55)'], [1.6, 'rgba(255, 255, 255, 0.92)']]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(cx - 9, cy); ctx.lineTo(cx - 3, cy);
      ctx.moveTo(cx + 3, cy); ctx.lineTo(cx + 9, cy);
      ctx.moveTo(cx, cy - 9); ctx.lineTo(cx, cy - 3);
      ctx.moveTo(cx, cy + 3); ctx.lineTo(cx, cy + 9);
      ctx.stroke();
    }
  }

  function drawHotbar(game) {
    const slots = game.run.slots;
    const maxWidth = VIEW.width - 32;
    const baseSize = 48;
    const baseGap = 6;
    const baseWidth = slots.length * baseSize + (slots.length - 1) * baseGap;
    const scale = Math.min(1, maxWidth / baseWidth);
    const size = Math.max(28, Math.floor(baseSize * scale));
    const gap = Math.max(2, Math.floor(baseGap * scale));
    const width = slots.length * size + (slots.length - 1) * gap;
    const x0 = Math.round((VIEW.width - width) / 2);
    const y = VIEW.height - size - 14;

    for (let i = 0; i < slots.length; i += 1) {
      const x = x0 + i * (size + gap);
      const selected = i === game.run.selected;
      ctx.fillStyle = selected ? 'rgba(28, 22, 12, 0.92)' : 'rgba(8, 12, 18, 0.72)';
      ctx.fillRect(x, y, size, size);
      ctx.strokeStyle = selected ? '#f2c14e' : 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);

      const stack = slots[i];
      if (stack.kind !== AIR && stack.count > 0) {
        const pad = Math.max(4, Math.round((7 * size) / 48));
        ctx.drawImage(textureFor(stack.kind, 2, 0), x + pad, y + pad, size - pad * 2, size - pad * 2);
        label(String(stack.count), x + size - 5, y + size - 9, 11, 'rgba(10, 8, 6, 0.85)', 'right');
        label(String(stack.count), x + size - 6, y + size - 10, 11, '#f4f0e6', 'right');
      }
      label(String(i + 1), x + 5, y + 9, 9, 'rgba(255, 255, 255, 0.42)', 'left');
    }

    const stack = slots[game.run.selected];
    const name = stack && stack.kind !== AIR ? BLOCK_NAME[stack.kind] : 'Pocket empty';
    labelFit(name, VIEW.width / 2, y - 14, 13, 'rgba(255, 255, 255, 0.88)', VIEW.width - 32);
  }

  function drawLightHud(game) {
    const magic = game.magic;
    const x = 18, y = 24, w = 196, h = 16;
    ctx.fillStyle = 'rgba(6, 10, 16, 0.62)';
    ctx.fillRect(x - 8, y - 22, w + 16, 70);
    label('CAHAYA', x, y - 9, 10, 'rgba(190, 230, 255, 0.75)', 'left');
    label(String(Math.ceil(magic.light)), x + w, y - 9, 11, '#e8fbff', 'right');
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(x, y, w, h);
    const ratio = Math.max(0, Math.min(1, magic.light / MAGIC.lightMax));
    ctx.fillStyle = magic.dead ? '#5a626c' : '#63f5d6';
    ctx.fillRect(x, y, w * ratio, h);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    const ey = y + h + 15;
    label('ESENSI', x + 16, ey, 10, 'rgba(210, 190, 255, 0.8)', 'left');
    label(String(Math.floor(magic.essence)), x + w, ey, 13, '#e5d8ff', 'right');
  }

  function drawDraft(game) {
    const magic = game.magic;
    const cx = VIEW.width / 2;
    const baseY = VIEW.height - 118;
    const maxWidth = VIEW.width - 32;
    if (magic.messageTimer > 0) {
      labelFit(magic.message, cx, baseY - 30, 13, magic.flash > 0 ? '#ff8a5c' : '#d8e6ff', maxWidth);
    }
    if (magic.draft.length === 0) {
      // Keep the help text small and out of the centre of the view so it does not mask the world.
      labelFit('Q BALIK · Shift+W KUKUH · E SULAP · R JADI · klik menutup ejaan', VIEW.width - 16, 24, 10, 'rgba(210, 230, 255, 0.34)', VIEW.width - 32, 'right');
      return;
    }
    let size = 15, pad = 10, gap = 34, height = 28;
    let widths = [], total = 0;
    for (;;) {
      ctx.font = `bold ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      widths = magic.draft.map((name) => ctx.measureText(name).width + pad * 2);
      total = gap * (magic.draft.length - 1);
      for (const width of widths) total += width;
      if (total <= maxWidth || size <= 8) break;
      size -= 1;
      pad = Math.max(4, Math.round((10 * size) / 15));
      gap = Math.max(16, Math.round((34 * size) / 15));
      height = Math.max(20, Math.round((28 * size) / 15));
    }
    let x = Math.max(16, cx - total / 2);
    for (let i = 0; i < magic.draft.length; i += 1) {
      const name = magic.draft[i];
      const width = widths[i];
      const color = RUNE_COLOR[name] || '#ffffff';
      ctx.fillStyle = 'rgba(4, 8, 16, 0.92)';
      ctx.fillRect(x, baseY - height / 2, width, height);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 0.75, baseY - height / 2 + 0.75, width - 1.5, height - 1.5);
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 6;
      labelFit(name, x + width / 2, baseY, size, color, width - 6);
      ctx.restore();
      x += width;
      if (i < magic.draft.length - 1) {
        label('→', x + gap / 2, baseY, Math.max(10, size + 1), 'rgba(255, 255, 255, 0.45)');
        x += gap;
      }
    }
    labelFit(`− ${magic.draft.length * MAGIC.runeCost} CAHAYA`, cx, baseY + height / 2 + 14, 11, 'rgba(190, 230, 255, 0.78)', maxWidth);
  }

  function drawBlackout(game) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const pulse = 0.62 + 0.12 * Math.sin(game.run.time * 1.6);
    ctx.globalAlpha = pulse;
    label('GELAP TOTAL', VIEW.width / 2, VIEW.height / 2 - 18, 28, '#8fb4d6');
    label('CAHAYA HABIS', VIEW.width / 2, VIEW.height / 2 + 16, 13, '#6f8fae');
    ctx.globalAlpha = pulse * 0.75;
    label('diam dan tunggu cahaya kembali', VIEW.width / 2, VIEW.height / 2 + 42, 12, '#5c7896');
    ctx.globalAlpha = 1;
    const width = 180;
    const ratio = Math.max(0, Math.min(1, game.magic.light / MAGIC.reviveAt));
    if (ratio > 0) {
      ctx.fillStyle = 'rgba(120, 160, 200, 0.9)';
      ctx.fillRect(VIEW.width / 2 - width / 2, VIEW.height / 2 + 66, width * ratio, 2);
      ctx.strokeStyle = 'rgba(120, 160, 200, 0.28)';
      ctx.strokeRect(VIEW.width / 2 - width / 2, VIEW.height / 2 + 66, width, 2);
    }
  }

  function drawIntro() {
    ctx.fillStyle = 'rgba(6, 10, 18, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const cx = VIEW.width / 2;
    const cy = VIEW.height / 2;
    ctx.fillStyle = 'rgba(7, 12, 20, 0.72)';
    ctx.fillRect(cx - 300, cy - 150, 600, 300);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 299.5, cy - 149.5, 599, 299);
    label('VEINLIGHT', cx, cy - 104, 54, '#f2c14e');
    label('A runewright voxel mine: spell the stone, spend the light.', cx, cy - 54, 16, '#d8dce8');
    label('WASD walk   Space jump   Mouse look   1-5 pick a stack', cx, cy - 12, 14, '#9fb0c6');
    label('Runes: Q BALIK   Shift+W KUKUH   E SULAP   R JADI', cx, cy + 14, 14, '#9fb0c6');
    label('Compose 1-3 runes, then left click to dig or right click to build', cx, cy + 40, 13, '#7f93ab');
    label('Click to enter the mine', cx, cy + 92, 17, '#63f5d6');
  }

  function draw(game, showHud) {
    const camera = game.camera;
    drawSky();
    const faces = collectFaces(game);
    for (const record of faces) drawFace(record, camera);

    drawMantles(game);
    drawMarks(game);
    drawGabens(game);
    drawParticles(game);

    if (!showHud) {
      drawIntro();
      return;
    }
    if (game.magic.dead) {
      drawBlackout(game);
      return;
    }
    if (game.run.target) drawTargetBox(camera, game.run.target);
    drawCrosshair();
    drawHotbar(game);
    drawLightHud(game);
    drawDraft(game);
  }

  return { draw };
}
