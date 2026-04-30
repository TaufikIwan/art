import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

// -----------------------------------------------------------------------------
// Constants & curated aesthetic palettes
// -----------------------------------------------------------------------------

const VOXEL = 1; // unit size for one cube
const DEFAULT_GRID = 24;
const STORAGE_KEY = "voxel-atelier:scene-v1";

const PALETTE = [
  "#f6f4ee", "#dad5c7", "#a8a193", "#5d5b54",
  "#1c1b18", "#f4a261", "#e76f51", "#b54a3b",
  "#e9c46a", "#a3b18a", "#588157", "#2f4f4f",
  "#92c5de", "#4f7e9b", "#3a5a78", "#7c5295",
];

const BACKGROUNDS = [
  { id: "paper", label: "Paper", top: "#fbf8f1", bottom: "#ece5d4", fog: "#efe9d9" },
  { id: "dawn",  label: "Dawn",  top: "#f6e7d8", bottom: "#d9b9a3", fog: "#e8d2bd" },
  { id: "mist",  label: "Mist",  top: "#e6efee", bottom: "#bcd0d0", fog: "#d3dedd" },
  { id: "ink",   label: "Ink",   top: "#26252a", bottom: "#0d0c10", fog: "#16151a" },
];

const KEYS = {
  build: "build",
  erase: "erase",
  paint: "paint",
  picker: "picker",
};

// -----------------------------------------------------------------------------
// State
// -----------------------------------------------------------------------------

const state = {
  tool: KEYS.build,
  color: PALETTE[5],
  gridSize: DEFAULT_GRID,
  showGrid: true,
  showShadows: true,
  bg: BACKGROUNDS[0],
  voxels: new Map(),     // "x,y,z" -> { mesh, color }
  history: [],           // stack of action arrays
  future: [],            // redo stack
  pointerCell: null,
  orbiting: false,
};

// -----------------------------------------------------------------------------
// DOM
// -----------------------------------------------------------------------------

const dom = {
  canvas: document.getElementById("scene"),
  loading: document.getElementById("loading"),
  hint: document.getElementById("hint"),
  palette: document.getElementById("palette"),
  customColor: document.getElementById("customColor"),
  gridSize: document.getElementById("gridSize"),
  gridOut: document.getElementById("gridOut"),
  showGrid: document.getElementById("showGrid"),
  showShadows: document.getElementById("showShadows"),
  backgrounds: document.getElementById("backgrounds"),
  statCount: document.getElementById("statCount"),
  statTool: document.getElementById("statTool"),
  statHex: document.getElementById("statHex"),
  statSwatch: document.getElementById("statSwatch"),
  statCell: document.getElementById("statCell"),
  undoBtn: document.getElementById("undoBtn"),
  redoBtn: document.getElementById("redoBtn"),
  clearBtn: document.getElementById("clearBtn"),
  saveBtn: document.getElementById("saveBtn"),
  loadBtn: document.getElementById("loadBtn"),
  loadInput: document.getElementById("loadInput"),
  exportBtn: document.getElementById("exportBtn"),
  toolButtons: Array.from(document.querySelectorAll(".tool")),
};

// -----------------------------------------------------------------------------
// Three.js scene
// -----------------------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({
  canvas: dom.canvas,
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(state.bg.fog, 38, 110);

const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(22, 18, 26);

const controls = new OrbitControls(camera, dom.canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.set(0, 2, 0);
controls.maxPolarAngle = Math.PI / 2 - 0.05;
controls.minDistance = 8;
controls.maxDistance = 80;
controls.mouseButtons = {
  LEFT: null,
  MIDDLE: THREE.MOUSE.DOLLY,
  RIGHT: THREE.MOUSE.ROTATE,
};
controls.touches = {
  ONE: THREE.TOUCH.ROTATE,
  TWO: THREE.TOUCH.DOLLY_PAN,
};
controls.addEventListener("start", () => {
  state.orbiting = true;
  dom.canvas.classList.add("orbiting");
});
controls.addEventListener("end", () => {
  state.orbiting = false;
  dom.canvas.classList.remove("orbiting");
});

// Lights
const ambient = new THREE.AmbientLight(0xffffff, 0.55);
scene.add(ambient);

const hemi = new THREE.HemisphereLight(0xfff5e2, 0xc7c0ad, 0.4);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff2dc, 1.15);
sun.position.set(20, 32, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 90;
sun.shadow.camera.left = -32;
sun.shadow.camera.right = 32;
sun.shadow.camera.top = 32;
sun.shadow.camera.bottom = -32;
sun.shadow.bias = -0.0008;
sun.shadow.radius = 4;
scene.add(sun);

// Ground (invisible plane that catches raycasts and shadows)
const groundGeometry = new THREE.PlaneGeometry(2000, 2000);
const groundMaterial = new THREE.ShadowMaterial({ opacity: 0.18 });
const ground = new THREE.Mesh(groundGeometry, groundMaterial);
ground.rotation.x = -Math.PI / 2;
ground.position.y = 0;
ground.receiveShadow = true;
ground.userData.isGround = true;
scene.add(ground);

// Soft circular base disk for warmth
const baseGeometry = new THREE.CircleGeometry(80, 96);
const baseMaterial = new THREE.MeshBasicMaterial({
  color: 0xf2ecdd,
  transparent: true,
  opacity: 0.28,
});
const baseDisk = new THREE.Mesh(baseGeometry, baseMaterial);
baseDisk.rotation.x = -Math.PI / 2;
baseDisk.position.y = -0.001;
scene.add(baseDisk);

// Grid helper
let grid = makeGrid(state.gridSize);
scene.add(grid);

function makeGrid(size) {
  const g = new THREE.GridHelper(size * VOXEL, size, 0x1c1b18, 0x1c1b18);
  g.material.transparent = true;
  g.material.opacity = 0.12;
  g.position.set(0, 0.002, 0);
  return g;
}

function setGridSize(size) {
  state.gridSize = size;
  scene.remove(grid);
  grid.geometry.dispose();
  grid = makeGrid(size);
  grid.visible = state.showGrid;
  scene.add(grid);
  // Bound camera target
  controls.target.x = THREE.MathUtils.clamp(controls.target.x, -size / 2, size / 2);
  controls.target.z = THREE.MathUtils.clamp(controls.target.z, -size / 2, size / 2);
}

// Rollover ghost cube
const rolloverGeometry = new THREE.BoxGeometry(VOXEL, VOXEL, VOXEL);
const rolloverMaterial = new THREE.MeshBasicMaterial({
  color: 0x1c1b18,
  opacity: 0.18,
  transparent: true,
  depthWrite: false,
});
const rollover = new THREE.Mesh(rolloverGeometry, rolloverMaterial);
rollover.visible = false;
scene.add(rollover);

const rolloverEdges = new THREE.LineSegments(
  new THREE.EdgesGeometry(rolloverGeometry),
  new THREE.LineBasicMaterial({ color: 0x1c1b18, transparent: true, opacity: 0.55 })
);
rollover.add(rolloverEdges);

// Voxel geometry/material reuse
const voxelGeometry = new THREE.BoxGeometry(VOXEL, VOXEL, VOXEL);

function makeVoxelMaterial(hex) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex),
    roughness: 0.62,
    metalness: 0.04,
    flatShading: false,
  });
}

// -----------------------------------------------------------------------------
// Voxel operations
// -----------------------------------------------------------------------------

function keyOf(x, y, z) { return `${x},${y},${z}`; }
function parseKey(k) { return k.split(",").map(Number); }

function placeVoxel(x, y, z, color, { record = true } = {}) {
  const k = keyOf(x, y, z);
  if (state.voxels.has(k)) return null;
  const half = state.gridSize / 2;
  if (x < -half || x >= half || z < -half || z >= half || y < 0 || y > 200) return null;

  const mesh = new THREE.Mesh(voxelGeometry, makeVoxelMaterial(color));
  mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.cell = [x, y, z];
  scene.add(mesh);

  state.voxels.set(k, { mesh, color });
  if (record) recordHistory([{ type: "add", x, y, z, color }]);
  scheduleAutosave();
  updateStats();
  return mesh;
}

function removeVoxel(x, y, z, { record = true } = {}) {
  const k = keyOf(x, y, z);
  const v = state.voxels.get(k);
  if (!v) return false;
  scene.remove(v.mesh);
  v.mesh.material.dispose();
  state.voxels.delete(k);
  if (record) recordHistory([{ type: "remove", x, y, z, color: v.color }]);
  scheduleAutosave();
  updateStats();
  return true;
}

function paintVoxel(x, y, z, color, { record = true } = {}) {
  const k = keyOf(x, y, z);
  const v = state.voxels.get(k);
  if (!v) return false;
  if (v.color === color) return false;
  const previous = v.color;
  v.mesh.material.color.set(color);
  v.color = color;
  if (record) recordHistory([{ type: "paint", x, y, z, color, previous }]);
  scheduleAutosave();
  return true;
}

function clearAll({ record = true } = {}) {
  if (state.voxels.size === 0) return;
  const actions = [];
  for (const [k, v] of state.voxels) {
    const [x, y, z] = parseKey(k);
    actions.push({ type: "remove", x, y, z, color: v.color });
    scene.remove(v.mesh);
    v.mesh.material.dispose();
  }
  state.voxels.clear();
  if (record) recordHistory(actions);
  scheduleAutosave();
  updateStats();
}

// -----------------------------------------------------------------------------
// History (undo / redo)
// -----------------------------------------------------------------------------

function recordHistory(actions) {
  state.history.push(actions);
  if (state.history.length > 200) state.history.shift();
  state.future.length = 0;
  updateHistoryButtons();
}

function applyActions(actions, reverse = false) {
  const ordered = reverse ? [...actions].reverse() : actions;
  for (const a of ordered) {
    const op = reverse ? invertAction(a) : a;
    if (op.type === "add") {
      placeVoxel(op.x, op.y, op.z, op.color, { record: false });
    } else if (op.type === "remove") {
      removeVoxel(op.x, op.y, op.z, { record: false });
    } else if (op.type === "paint") {
      paintVoxel(op.x, op.y, op.z, op.color, { record: false });
    }
  }
}

function invertAction(a) {
  if (a.type === "add") return { type: "remove", x: a.x, y: a.y, z: a.z, color: a.color };
  if (a.type === "remove") return { type: "add", x: a.x, y: a.y, z: a.z, color: a.color };
  if (a.type === "paint") return { type: "paint", x: a.x, y: a.y, z: a.z, color: a.previous, previous: a.color };
  return a;
}

function undo() {
  const actions = state.history.pop();
  if (!actions) return;
  applyActions(actions, true);
  state.future.push(actions);
  updateHistoryButtons();
}

function redo() {
  const actions = state.future.pop();
  if (!actions) return;
  applyActions(actions, false);
  state.history.push(actions);
  updateHistoryButtons();
}

function updateHistoryButtons() {
  dom.undoBtn.disabled = state.history.length === 0;
  dom.redoBtn.disabled = state.future.length === 0;
}

// -----------------------------------------------------------------------------
// Raycasting & pointer handling
// -----------------------------------------------------------------------------

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

function pointerToCell(event) {
  const rect = dom.canvas.getBoundingClientRect();
  ndc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);
  const meshes = [...Array.from(state.voxels.values()).map((v) => v.mesh), ground];
  const hits = raycaster.intersectObjects(meshes, false);
  if (hits.length === 0) return null;
  const hit = hits[0];
  const half = state.gridSize / 2;

  if (hit.object.userData.isGround) {
    const x = Math.floor(hit.point.x);
    const z = Math.floor(hit.point.z);
    if (x < -half || x >= half || z < -half || z >= half) return null;
    return { mode: "ground", x, y: 0, z, hit };
  }

  const [vx, vy, vz] = hit.object.userData.cell;
  const normal = hit.face.normal;
  return {
    mode: "voxel",
    x: vx,
    y: vy,
    z: vz,
    nx: vx + Math.round(normal.x),
    ny: vy + Math.round(normal.y),
    nz: vz + Math.round(normal.z),
    hit,
  };
}

function updateRollover(event) {
  if (state.orbiting) {
    rollover.visible = false;
    dom.statCell.textContent = "—";
    return;
  }
  const cell = pointerToCell(event);
  if (!cell) {
    rollover.visible = false;
    dom.statCell.textContent = "—";
    state.pointerCell = null;
    return;
  }
  state.pointerCell = cell;
  let tx, ty, tz;
  if (state.tool === KEYS.build) {
    if (cell.mode === "ground") { tx = cell.x; ty = 0; tz = cell.z; }
    else { tx = cell.nx; ty = cell.ny; tz = cell.nz; }
  } else {
    if (cell.mode === "ground") { rollover.visible = false; dom.statCell.textContent = `${cell.x}, 0, ${cell.z}`; return; }
    tx = cell.x; ty = cell.y; tz = cell.z;
  }
  const half = state.gridSize / 2;
  if (tx < -half || tx >= half || tz < -half || tz >= half || ty < 0 || ty > 200) {
    rollover.visible = false;
    dom.statCell.textContent = "—";
    return;
  }
  rollover.position.set(tx + 0.5, ty + 0.5, tz + 0.5);
  rollover.visible = true;
  dom.statCell.textContent = `${tx}, ${ty}, ${tz}`;
}

function handleClick(event) {
  if (event.button !== 0) return;
  if (state.orbiting) return;
  const cell = pointerToCell(event);
  if (!cell) return;

  const erase = event.shiftKey || state.tool === KEYS.erase;

  if (erase) {
    if (cell.mode === "voxel") removeVoxel(cell.x, cell.y, cell.z);
    return;
  }

  if (state.tool === KEYS.build) {
    if (cell.mode === "ground") placeVoxel(cell.x, 0, cell.z, state.color);
    else placeVoxel(cell.nx, cell.ny, cell.nz, state.color);
    return;
  }

  if (state.tool === KEYS.paint) {
    if (cell.mode === "voxel") paintVoxel(cell.x, cell.y, cell.z, state.color);
    return;
  }

  if (state.tool === KEYS.picker) {
    if (cell.mode === "voxel") {
      const v = state.voxels.get(keyOf(cell.x, cell.y, cell.z));
      if (v) setColor(v.color);
    }
    return;
  }
}

// -----------------------------------------------------------------------------
// UI wiring
// -----------------------------------------------------------------------------

function buildPalette() {
  dom.palette.innerHTML = "";
  PALETTE.forEach((hex, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "swatch-btn";
    btn.style.setProperty("--c", hex);
    btn.dataset.color = hex;
    btn.title = `${hex}${idx < 9 ? ` (${idx + 1})` : ""}`;
    btn.setAttribute("role", "option");
    btn.setAttribute("aria-pressed", String(hex.toLowerCase() === state.color.toLowerCase()));
    btn.addEventListener("click", () => setColor(hex));
    dom.palette.appendChild(btn);
  });
}

function setColor(hex) {
  state.color = hex;
  dom.palette.querySelectorAll(".swatch-btn").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.color.toLowerCase() === hex.toLowerCase()))
  );
  dom.customColor.value = hex.length === 7 ? hex : dom.customColor.value;
  dom.statSwatch.style.background = hex;
  dom.statHex.textContent = hex.toUpperCase();
}

function setTool(tool) {
  state.tool = tool;
  dom.toolButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tool === tool)));
  dom.canvas.classList.remove("tool-build", "tool-erase", "tool-paint", "tool-picker");
  dom.canvas.classList.add(`tool-${tool}`);
  const labels = { build: "Build", erase: "Erase", paint: "Paint", picker: "Pick" };
  dom.statTool.textContent = labels[tool];
  const hints = {
    build: "Click an empty cell or another cube’s face to add a voxel.",
    erase: "Click a cube to remove it. Hold Shift in any tool to erase.",
    paint: "Click a cube to repaint it with the active color.",
    picker: "Click a cube to sample its color into the palette.",
  };
  dom.hint.textContent = `${labels[tool]} · ${hints[tool]}`;
}

function buildBackgrounds() {
  dom.backgrounds.innerHTML = "";
  BACKGROUNDS.forEach((bg) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bg-btn";
    btn.style.setProperty("--bg", `linear-gradient(180deg, ${bg.top}, ${bg.bottom})`);
    btn.title = bg.label;
    btn.setAttribute("aria-pressed", String(bg.id === state.bg.id));
    btn.addEventListener("click", () => setBackground(bg));
    dom.backgrounds.appendChild(btn);
  });
}

function setBackground(bg) {
  state.bg = bg;
  document.body.style.background = `linear-gradient(180deg, ${bg.top} 0%, ${bg.bottom} 100%)`;
  scene.fog.color.set(bg.fog);
  if (bg.id === "ink") {
    document.documentElement.style.setProperty("--paper", bg.bottom);
    ambient.intensity = 0.32;
    hemi.intensity = 0.28;
    sun.intensity = 0.95;
    baseDisk.material.color.set(0x1a191e);
    baseDisk.material.opacity = 0.55;
  } else {
    document.documentElement.style.setProperty("--paper", "#f7f5ef");
    ambient.intensity = 0.55;
    hemi.intensity = 0.4;
    sun.intensity = 1.15;
    baseDisk.material.color.set(0xf2ecdd);
    baseDisk.material.opacity = 0.28;
  }
  dom.backgrounds.querySelectorAll(".bg-btn").forEach((b, i) =>
    b.setAttribute("aria-pressed", String(BACKGROUNDS[i].id === bg.id))
  );
  scheduleAutosave();
}

function updateStats() {
  dom.statCount.textContent = String(state.voxels.size);
}

// -----------------------------------------------------------------------------
// Save / Load / Autosave
// -----------------------------------------------------------------------------

function serialize() {
  const voxels = [];
  for (const [k, v] of state.voxels) {
    const [x, y, z] = parseKey(k);
    voxels.push([x, y, z, v.color]);
  }
  return {
    version: 1,
    gridSize: state.gridSize,
    background: state.bg.id,
    voxels,
  };
}

function deserialize(data) {
  if (!data || !Array.isArray(data.voxels)) return false;
  clearAll({ record: false });
  if (typeof data.gridSize === "number") {
    setGridSize(data.gridSize);
    dom.gridSize.value = String(data.gridSize);
    dom.gridOut.value = String(data.gridSize);
  }
  if (typeof data.background === "string") {
    const bg = BACKGROUNDS.find((b) => b.id === data.background);
    if (bg) setBackground(bg);
  }
  for (const entry of data.voxels) {
    if (!Array.isArray(entry) || entry.length < 4) continue;
    const [x, y, z, color] = entry;
    placeVoxel(x | 0, y | 0, z | 0, String(color), { record: false });
  }
  state.history.length = 0;
  state.future.length = 0;
  updateHistoryButtons();
  return true;
}

let autosaveHandle = 0;
function scheduleAutosave() {
  clearTimeout(autosaveHandle);
  autosaveHandle = window.setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serialize()));
    } catch {
      /* storage unavailable - ignore */
    }
  }, 400);
}

function loadAutosave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    return deserialize(JSON.parse(raw));
  } catch {
    return false;
  }
}

function downloadJSON() {
  const blob = new Blob([JSON.stringify(serialize(), null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `voxel-atelier-${Date.now()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function exportPNG() {
  // Force a fresh frame so the buffer is up to date
  renderer.render(scene, camera);
  dom.canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `voxel-atelier-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, "image/png");
}

// -----------------------------------------------------------------------------
// Starter sculpture (only if nothing was autosaved)
// -----------------------------------------------------------------------------

function seedStarter() {
  // A small abstract pedestal to invite play
  const palette = ["#dad5c7", "#a3b18a", "#f4a261", "#e76f51", "#92c5de"];
  const blocks = [
    [0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
    [1, 0, 1], [-1, 0, -1], [1, 0, -1], [-1, 0, 1],
    [0, 1, 0], [1, 1, 0], [0, 1, 1],
    [0, 2, 0],
  ];
  blocks.forEach(([x, y, z], i) => {
    placeVoxel(x, y, z, palette[i % palette.length], { record: false });
  });
  state.history.length = 0;
  state.future.length = 0;
  updateHistoryButtons();
}

// -----------------------------------------------------------------------------
// Event listeners
// -----------------------------------------------------------------------------

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

dom.canvas.addEventListener("pointermove", updateRollover);
dom.canvas.addEventListener("pointerdown", (event) => {
  // Track press position so a small drag still counts as click but a real drag does not
  dom.canvas.dataset.pressX = String(event.clientX);
  dom.canvas.dataset.pressY = String(event.clientY);
});
dom.canvas.addEventListener("pointerup", (event) => {
  const px = Number(dom.canvas.dataset.pressX || 0);
  const py = Number(dom.canvas.dataset.pressY || 0);
  const moved = Math.hypot(event.clientX - px, event.clientY - py);
  if (moved > 4) return; // treat as drag
  handleClick(event);
});
dom.canvas.addEventListener("pointerleave", () => {
  rollover.visible = false;
  dom.statCell.textContent = "—";
});
dom.canvas.addEventListener("contextmenu", (e) => e.preventDefault());

dom.toolButtons.forEach((btn) => btn.addEventListener("click", () => setTool(btn.dataset.tool)));

dom.customColor.addEventListener("input", (e) => setColor(e.target.value));

dom.gridSize.addEventListener("input", (e) => {
  const value = Number(e.target.value);
  dom.gridOut.value = String(value);
  setGridSize(value);
  scheduleAutosave();
});

dom.showGrid.addEventListener("change", (e) => {
  state.showGrid = e.target.checked;
  grid.visible = state.showGrid;
});

dom.showShadows.addEventListener("change", (e) => {
  state.showShadows = e.target.checked;
  renderer.shadowMap.enabled = state.showShadows;
  sun.castShadow = state.showShadows;
  for (const v of state.voxels.values()) {
    v.mesh.castShadow = state.showShadows;
    v.mesh.receiveShadow = state.showShadows;
    v.mesh.material.needsUpdate = true;
  }
});

dom.undoBtn.addEventListener("click", undo);
dom.redoBtn.addEventListener("click", redo);
dom.clearBtn.addEventListener("click", () => {
  if (state.voxels.size === 0) return;
  if (window.confirm("Clear the entire scene?")) clearAll();
});
dom.saveBtn.addEventListener("click", downloadJSON);
dom.loadBtn.addEventListener("click", () => dom.loadInput.click());
dom.loadInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!deserialize(data)) throw new Error("invalid");
    dom.hint.textContent = `Loaded ${state.voxels.size} voxels from ${file.name}.`;
  } catch (err) {
    dom.hint.textContent = "That file does not look like a Voxel Atelier scene.";
    console.error(err);
  } finally {
    e.target.value = "";
  }
});
dom.exportBtn.addEventListener("click", exportPNG);

window.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement && event.target.type !== "color") return;
  const key = event.key.toLowerCase();
  if (key === "b") setTool(KEYS.build);
  else if (key === "e") setTool(KEYS.erase);
  else if (key === "p") setTool(KEYS.paint);
  else if (key === "i") setTool(KEYS.picker);
  else if ((event.ctrlKey || event.metaKey) && key === "z") {
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
  } else if (/^[1-9]$/.test(key)) {
    const idx = Number(key) - 1;
    if (PALETTE[idx]) setColor(PALETTE[idx]);
  }
});

// -----------------------------------------------------------------------------
// Boot
// -----------------------------------------------------------------------------

buildPalette();
buildBackgrounds();
setColor(state.color);
setTool(state.tool);
setBackground(state.bg);
dom.gridOut.value = String(state.gridSize);
updateHistoryButtons();
updateStats();

if (!loadAutosave()) {
  seedStarter();
}

// Render loop
function animate() {
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
animate();

// Reveal app once first frame is painted
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    dom.loading.classList.add("loading--hidden");
  });
});
