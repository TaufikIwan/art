const canvas = document.querySelector("#artCanvas");
const ctx = canvas.getContext("2d", { alpha: false });
const statusEl = document.querySelector("#artStatus");
const readoutEl = document.querySelector("#cursorReadout");

const controls = {
  model: () => document.querySelector("input[name='model']:checked").value,
  uniteDots: document.querySelector("#uniteDots"),
  showDots: document.querySelector("#showDots"),
  stickyGlue: document.querySelector("#stickyGlue"),
  symmetry: document.querySelector("#symmetry"),
  glueStrength: document.querySelector("#glueStrength"),
  connectDistance: document.querySelector("#connectDistance"),
  dotGravity: document.querySelector("#dotGravity"),
  detail: document.querySelector("#detail"),
  threadDensity: document.querySelector("#threadDensity"),
  grain: document.querySelector("#grain"),
  cursorInfluence: document.querySelector("#cursorInfluence"),
  seed: document.querySelector("#seed"),
  palette: document.querySelector("#palette"),
};

const outputs = {
  glueStrength: document.querySelector("#glueStrengthOut"),
  connectDistance: document.querySelector("#connectDistanceOut"),
  dotGravity: document.querySelector("#dotGravityOut"),
  detail: document.querySelector("#detailOut"),
  threadDensity: document.querySelector("#threadDensityOut"),
  grain: document.querySelector("#grainOut"),
  cursorInfluence: document.querySelector("#cursorInfluenceOut"),
};

const palettes = {
  graphite: {
    paper: "#fffdf8",
    paperShade: "#f0ede6",
    ink: "#151515",
    soft: "#a9a39a",
    accent: "#4f5d75",
    second: "#d0c8ba",
  },
  bone: {
    paper: "#fffefa",
    paperShade: "#efe7d4",
    ink: "#1c1811",
    soft: "#b1a07e",
    accent: "#a87322",
    second: "#ded2b8",
  },
  aqua: {
    paper: "#fbffff",
    paperShade: "#e9f6f4",
    ink: "#121d1d",
    soft: "#8aa5a3",
    accent: "#0096a8",
    second: "#cfe7e4",
  },
  rose: {
    paper: "#fffafb",
    paperShade: "#f4e8ea",
    ink: "#201518",
    soft: "#b3919a",
    accent: "#b84a62",
    second: "#ead1d8",
  },
  sumi: {
    paper: "#fbfaf7",
    paperShade: "#ece8df",
    ink: "#080808",
    soft: "#8c8980",
    accent: "#4d463d",
    second: "#d9d4c9",
  },
};

let dpr = 1;
let width = 1;
let height = 1;
let tick = 0;
let phase = 0;
let nodes = [];
let glue = [];
let particles = [];
let rng = seededRandom(hashString(controls.seed.value));
let pointer = {
  x: 0.5,
  y: 0.5,
  px: 0.5,
  py: 0.5,
  down: false,
  glue: 0,
};

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededRandom(seed) {
  return function random() {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomBetween(min, max) {
  return min + (max - min) * rng();
}

function state() {
  return {
    model: controls.model(),
    uniteDots: controls.uniteDots.checked,
    showDots: controls.showDots.checked,
    stickyGlue: controls.stickyGlue.checked,
    symmetry: controls.symmetry.checked,
    glueStrength: Number(controls.glueStrength.value) / 100,
    connectDistance: Number(controls.connectDistance.value),
    dotGravity: Number(controls.dotGravity.value) / 100,
    detail: Number(controls.detail.value) / 100,
    threadDensity: Number(controls.threadDensity.value) / 100,
    grain: Number(controls.grain.value) / 100,
    cursorInfluence: Number(controls.cursorInfluence.value) / 100,
    palette: palettes[controls.palette.value],
  };
}

function updateOutputs() {
  for (const [key, output] of Object.entries(outputs)) {
    output.value = controls[key].value;
  }
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  dpr = Math.min(2, window.devicePixelRatio || 1);
  width = Math.max(1, Math.floor(rect.width));
  height = Math.max(1, Math.floor(rect.height));
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!nodes.length) seedStarterNodes();
  rebuildParticles();
}

function seedStarterNodes() {
  nodes = [];
  const centerX = width / 2;
  const centerY = height / 2;
  const count = 10;
  for (let index = 0; index < count; index += 1) {
    const angle = (Math.PI * 2 * index) / count + randomBetween(-0.2, 0.2);
    const radius = Math.min(width, height) * randomBetween(0.13, 0.34);
    addNode(centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius, false);
  }
}

function addNode(x, y, mirror = true) {
  const node = {
    x,
    y,
    ox: x,
    oy: y,
    vx: 0,
    vy: 0,
    radius: randomBetween(4, 12),
    pulse: randomBetween(0, Math.PI * 2),
    weight: randomBetween(0.7, 1.8),
  };
  nodes.push(node);

  if (mirror && controls.symmetry.checked) {
    nodes.push({
      ...node,
      x: width - x,
      ox: width - x,
      pulse: node.pulse + Math.PI,
    });
  }
}

function eraseNodes(x, y) {
  nodes = nodes.filter((node) => Math.hypot(node.x - x, node.y - y) > 42);
}

function addGlue(x, y, force = 1) {
  glue.push({
    x,
    y,
    strength: force,
    life: 1,
    radius: randomBetween(62, 160),
  });
  if (glue.length > 280) glue.splice(0, glue.length - 280);
}

function rebuildParticles() {
  const count = Math.floor(280 + state().detail * 1120);
  particles = Array.from({ length: count }, () => ({
    x: randomBetween(0, width),
    y: randomBetween(0, height),
    px: randomBetween(0, width),
    py: randomBetween(0, height),
    vx: randomBetween(-0.4, 0.4),
    vy: randomBetween(-0.4, 0.4),
    spin: randomBetween(-1, 1),
    life: randomBetween(0.4, 1),
  }));
}

function resetComposition() {
  rng = seededRandom(hashString(`${controls.seed.value}-${controls.palette.value}`));
  phase = randomBetween(-Math.PI, Math.PI);
  tick = 0;
  glue = [];
  seedStarterNodes();
  rebuildParticles();
  drawPaper(true);
}

function randomizeComposition() {
  const words = ["alba", "silk", "quiet", "porcelain", "atlas", "needle", "halo", "bone", "spore", "orbit"];
  controls.seed.value = `${words[Math.floor(Math.random() * words.length)]}-${Math.floor(1000 + Math.random() * 9000)}`;
  controls.palette.selectedIndex = Math.floor(Math.random() * controls.palette.options.length);
  document.querySelectorAll("input[name='model']")[Math.floor(Math.random() * 6)].checked = true;
  controls.connectDistance.value = String(120 + Math.floor(Math.random() * 230));
  controls.glueStrength.value = String(35 + Math.floor(Math.random() * 65));
  controls.detail.value = String(48 + Math.floor(Math.random() * 52));
  updateOutputs();
  resetComposition();
}

function drawPaper(clear = false) {
  const s = state();
  ctx.globalCompositeOperation = "source-over";
  const gradient = ctx.createRadialGradient(width * 0.42, height * 0.38, 0, width * 0.5, height * 0.5, Math.max(width, height) * 0.86);
  gradient.addColorStop(0, s.palette.paper);
  gradient.addColorStop(0.72, s.palette.paper);
  gradient.addColorStop(1, s.palette.paperShade);
  ctx.fillStyle = clear ? gradient : `rgba(255, 253, 248, ${s.stickyGlue ? 0.055 : 0.17})`;
  ctx.fillRect(0, 0, width, height);

  if (s.grain <= 0) return;
  ctx.globalAlpha = s.grain * 0.1;
  ctx.fillStyle = s.palette.ink;
  const grains = Math.floor(70 + s.grain * 280);
  for (let index = 0; index < grains; index += 1) {
    ctx.fillRect(randomBetween(0, width), randomBetween(0, height), rng() * 1.2, rng() * 1.2);
  }
  ctx.globalAlpha = 1;
}

function updatePhysics(s) {
  for (const node of nodes) {
    let ax = (node.ox - node.x) * 0.0009;
    let ay = (node.oy - node.y) * 0.0009;
    const cursorDistance = Math.hypot(pointer.x * width - node.x, pointer.y * height - node.y) + 1;
    const cursorReach = Math.max(0, 1 - cursorDistance / 260) * s.cursorInfluence;
    ax += ((pointer.x * width - node.x) / cursorDistance) * cursorReach * s.dotGravity * 0.09;
    ay += ((pointer.y * height - node.y) / cursorDistance) * cursorReach * s.dotGravity * 0.09;

    for (const dotGlue of glue) {
      const distance = Math.hypot(dotGlue.x - node.x, dotGlue.y - node.y) + 1;
      const reach = Math.max(0, 1 - distance / dotGlue.radius) * dotGlue.life * s.glueStrength;
      ax += ((dotGlue.x - node.x) / distance) * reach * 0.18;
      ay += ((dotGlue.y - node.y) / distance) * reach * 0.18;
    }

    node.vx = (node.vx + ax) * 0.88;
    node.vy = (node.vy + ay) * 0.88;
    node.x += node.vx;
    node.y += node.vy;
  }

  glue = glue
    .map((dotGlue) => ({
      ...dotGlue,
      life: dotGlue.life * (s.stickyGlue ? 0.991 : 0.962),
      radius: dotGlue.radius * 0.998,
    }))
    .filter((dotGlue) => dotGlue.life > 0.03);
}

function drawGlue(s) {
  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  for (const dotGlue of glue) {
    const radius = dotGlue.radius * dotGlue.life;
    const gradient = ctx.createRadialGradient(dotGlue.x, dotGlue.y, 0, dotGlue.x, dotGlue.y, radius);
    gradient.addColorStop(0, colorWithAlpha(s.palette.accent, 0.11 * dotGlue.life));
    gradient.addColorStop(0.48, colorWithAlpha(s.palette.second, 0.08 * dotGlue.life));
    gradient.addColorStop(1, colorWithAlpha(s.palette.paper, 0));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(dotGlue.x, dotGlue.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawConnections(s) {
  if (!s.uniteDots) return;

  ctx.save();
  ctx.lineCap = "round";
  for (let a = 0; a < nodes.length; a += 1) {
    for (let b = a + 1; b < nodes.length; b += 1) {
      const first = nodes[a];
      const second = nodes[b];
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      if (distance > s.connectDistance) continue;

      const closeness = 1 - distance / s.connectDistance;
      const wobble = Math.sin(tick * 0.018 + first.pulse + second.pulse) * 8 * closeness;
      const midX = (first.x + second.x) / 2 + Math.sin(phase + a) * wobble;
      const midY = (first.y + second.y) / 2 + Math.cos(phase + b) * wobble;
      const layers = Math.max(1, Math.floor(1 + s.threadDensity * 5 * closeness));

      for (let layer = 0; layer < layers; layer += 1) {
        const offset = (layer - layers / 2) * (1.2 + closeness * 3);
        ctx.strokeStyle = colorWithAlpha(layer % 2 ? s.palette.accent : s.palette.ink, 0.05 + closeness * 0.18);
        ctx.lineWidth = 0.34 + closeness * 1.25;
        ctx.beginPath();
        ctx.moveTo(first.x, first.y);
        ctx.quadraticCurveTo(midX + offset, midY - offset, second.x, second.y);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function drawNodes(s) {
  if (!s.showDots) return;

  ctx.save();
  for (const node of nodes) {
    const pulse = Math.sin(tick * 0.04 + node.pulse) * 0.5 + 0.5;
    ctx.fillStyle = s.palette.paper;
    ctx.strokeStyle = colorWithAlpha(s.palette.ink, 0.55);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(node.x, node.y, node.radius + pulse * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = colorWithAlpha(s.palette.accent, 0.9);
    ctx.beginPath();
    ctx.arc(node.x, node.y, Math.max(1.6, node.radius * 0.22), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawModel(s) {
  if (s.model === "web") drawWebFibers(s);
  if (s.model === "constellation") drawConstellationNerves(s);
  if (s.model === "topography") drawTopography(s);
  if (s.model === "crystal") drawCrystalFracture(s);
  if (s.model === "calligraphy") drawCalligraphy(s);
  if (s.model === "swarm") drawSwarm(s);
}

function drawWebFibers(s) {
  ctx.save();
  ctx.strokeStyle = colorWithAlpha(s.palette.ink, 0.08);
  ctx.lineWidth = 0.45;
  const rings = Math.floor(8 + s.detail * 24);
  for (const node of nodes) {
    for (let ring = 1; ring < rings; ring += 1) {
      const radius = ring * (5 + s.threadDensity * 8) + Math.sin(tick * 0.012 + ring + node.pulse) * 5;
      ctx.beginPath();
      for (let step = 0; step <= 80; step += 1) {
        const angle = (Math.PI * 2 * step) / 80;
        const warp = Math.sin(angle * 5 + phase + node.pulse) * 4 * s.threadDensity;
        const x = node.x + Math.cos(angle) * (radius + warp);
        const y = node.y + Math.sin(angle) * (radius + warp);
        if (step === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawConstellationNerves(s) {
  ctx.save();
  for (const particle of particles.slice(0, Math.floor(particles.length * 0.55))) {
    const nearest = nearestNode(particle.x, particle.y);
    if (!nearest) continue;
    const distance = Math.hypot(nearest.x - particle.x, nearest.y - particle.y) + 1;
    const angle = Math.atan2(nearest.y - particle.y, nearest.x - particle.x) + Math.sin(tick * 0.01 + particle.spin) * 0.8;
    particle.px = particle.x;
    particle.py = particle.y;
    particle.vx = (particle.vx + Math.cos(angle) * 0.11 * s.detail) * 0.94;
    particle.vy = (particle.vy + Math.sin(angle) * 0.11 * s.detail) * 0.94;
    particle.x += particle.vx;
    particle.y += particle.vy;
    if (distance < 12 || particle.x < 0 || particle.x > width || particle.y < 0 || particle.y > height) {
      particle.x = randomBetween(0, width);
      particle.y = randomBetween(0, height);
    }
    ctx.strokeStyle = colorWithAlpha(s.palette.accent, 0.08);
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(particle.px, particle.py);
    ctx.lineTo(particle.x, particle.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTopography(s) {
  ctx.save();
  ctx.strokeStyle = colorWithAlpha(s.palette.ink, 0.09);
  ctx.lineWidth = 0.55;
  const spacing = 18 - s.detail * 8;
  const lines = Math.ceil(height / Math.max(6, spacing));
  for (let line = 0; line < lines; line += 1) {
    const y = line * spacing;
    ctx.beginPath();
    for (let x = -20; x <= width + 20; x += 10) {
      let lift = 0;
      for (const node of nodes) {
        const distance = Math.hypot(node.x - x, node.y - y);
        lift += Math.sin(distance * 0.035 - tick * 0.01 + node.pulse) * Math.max(0, 44 - distance * 0.08);
      }
      const py = y + lift * 0.32;
      if (x === -20) ctx.moveTo(x, py);
      else ctx.lineTo(x, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawCrystalFracture(s) {
  ctx.save();
  for (const node of nodes) {
    const sides = 5 + Math.floor((node.weight * 5) % 7);
    for (let ring = 0; ring < 5 + s.detail * 8; ring += 1) {
      const radius = node.radius * (3 + ring * 1.7);
      ctx.strokeStyle = colorWithAlpha(ring % 2 ? s.palette.accent : s.palette.ink, 0.055);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      for (let side = 0; side <= sides; side += 1) {
        const angle = (Math.PI * 2 * side) / sides + node.pulse + ring * 0.17;
        const x = node.x + Math.cos(angle) * radius * (0.75 + rng() * 0.28);
        const y = node.y + Math.sin(angle) * radius * (0.75 + rng() * 0.28);
        if (side === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawCalligraphy(s) {
  ctx.save();
  ctx.lineCap = "round";
  const strokes = Math.floor(32 + s.detail * 150);
  for (let index = 0; index < strokes; index += 1) {
    const node = nodes[index % Math.max(1, nodes.length)];
    if (!node) continue;
    const angle = phase + index * 1.618 + Math.sin(tick * 0.01 + index);
    const length = randomBetween(12, 120) * s.threadDensity;
    const startX = node.x + Math.cos(angle + Math.PI / 2) * randomBetween(20, 180);
    const startY = node.y + Math.sin(angle + Math.PI / 2) * randomBetween(20, 180);
    ctx.strokeStyle = colorWithAlpha(index % 5 === 0 ? s.palette.accent : s.palette.ink, 0.03 + rng() * 0.08);
    ctx.lineWidth = randomBetween(0.25, 2.3);
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.bezierCurveTo(
      startX + Math.cos(angle) * length * 0.33,
      startY + Math.sin(angle) * length * 0.33,
      startX + Math.cos(angle + 0.7) * length * 0.68,
      startY + Math.sin(angle + 0.7) * length * 0.68,
      startX + Math.cos(angle) * length,
      startY + Math.sin(angle) * length,
    );
    ctx.stroke();
  }
  ctx.restore();
}

function drawSwarm(s) {
  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  for (const particle of particles) {
    const target = nearestNode(particle.x, particle.y);
    const glueTarget = glue.length ? glue[Math.floor((particle.spin * 9999 + tick + glue.length) % glue.length)] : null;
    const tx = glueTarget ? glueTarget.x : target?.x || width / 2;
    const ty = glueTarget ? glueTarget.y : target?.y || height / 2;
    const angle = Math.atan2(ty - particle.y, tx - particle.x) + Math.sin(tick * 0.02 + particle.spin * 7) * 1.3;
    particle.px = particle.x;
    particle.py = particle.y;
    particle.vx = (particle.vx + Math.cos(angle) * 0.08) * 0.965;
    particle.vy = (particle.vy + Math.sin(angle) * 0.08) * 0.965;
    particle.x += particle.vx;
    particle.y += particle.vy;
    if (particle.x < -20 || particle.x > width + 20 || particle.y < -20 || particle.y > height + 20) {
      particle.x = randomBetween(0, width);
      particle.y = randomBetween(0, height);
    }
    ctx.strokeStyle = colorWithAlpha(s.palette.accent, 0.045);
    ctx.lineWidth = 0.38;
    ctx.beginPath();
    ctx.moveTo(particle.px, particle.py);
    ctx.lineTo(particle.x, particle.y);
    ctx.stroke();
  }
  ctx.restore();
}

function nearestNode(x, y) {
  let best = null;
  let bestDistance = Infinity;
  for (const node of nodes) {
    const distance = Math.hypot(node.x - x, node.y - y);
    if (distance < bestDistance) {
      best = node;
      bestDistance = distance;
    }
  }
  return best;
}

function colorWithAlpha(hex, alpha) {
  const value = hex.replace("#", "");
  const bigint = Number.parseInt(value, 16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function render() {
  requestAnimationFrame(render);
  const s = state();
  tick += 1;
  phase += 0.004 + s.threadDensity * 0.01;
  pointer.glue *= pointer.down ? 0.96 : 0.9;
  updatePhysics(s);
  drawPaper(false);
  drawGlue(s);
  drawModel(s);
  drawConnections(s);
  drawNodes(s);
  updateStatus(s);
}

function updateStatus(s) {
  statusEl.textContent = `${s.model.replaceAll("-", " ")} · ${nodes.length} nodes · seed ${controls.seed.value}`;
  readoutEl.textContent = `x ${pointer.x.toFixed(2)} · y ${pointer.y.toFixed(2)} · glue ${Math.round(pointer.glue * 100)}%`;
}

function setPointer(event) {
  const rect = canvas.getBoundingClientRect();
  pointer.px = pointer.x;
  pointer.py = pointer.y;
  pointer.x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  pointer.y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
}

function handlePointerAction(event, placeNode) {
  setPointer(event);
  const x = pointer.x * width;
  const y = pointer.y * height;
  if (event.shiftKey) {
    eraseNodes(x, y);
    return;
  }
  pointer.glue = Math.min(1, pointer.glue + 0.18);
  addGlue(x, y, pointer.glue);
  if (placeNode) addNode(x, y);
}

function exportPng() {
  const link = document.createElement("a");
  link.download = `white-web-atelier-${controls.seed.value.replace(/[^a-z0-9-]/gi, "_")}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

canvas.addEventListener("pointerdown", (event) => {
  pointer.down = true;
  canvas.setPointerCapture(event.pointerId);
  handlePointerAction(event, true);
});

canvas.addEventListener("pointermove", (event) => {
  setPointer(event);
  if (pointer.down) handlePointerAction(event, false);
});

canvas.addEventListener("pointerup", (event) => {
  pointer.down = false;
  canvas.releasePointerCapture(event.pointerId);
});

canvas.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    phase += Math.sign(event.deltaY) * 0.45;
    addGlue(pointer.x * width, pointer.y * height, 1);
  },
  { passive: false },
);

document.querySelector("#newComposition").addEventListener("click", randomizeComposition);
document.querySelector("#exportArt").addEventListener("click", exportPng);
document.querySelector("#clearNodes").addEventListener("click", () => {
  nodes = [];
  glue = [];
  drawPaper(true);
});

for (const element of document.querySelectorAll("input, select")) {
  element.addEventListener("input", () => {
    updateOutputs();
    if (element === controls.seed || element === controls.palette) resetComposition();
    if (element === controls.detail) rebuildParticles();
  });
}

window.addEventListener("keydown", (event) => {
  if (event.key.toLowerCase() === "r") randomizeComposition();
  if (event.key.toLowerCase() === "c") {
    nodes = [];
    glue = [];
  }
  if (event.key.toLowerCase() === "e") exportPng();
});

window.addEventListener("resize", resize);

updateOutputs();
resize();
resetComposition();
render();
