/* کالاهای صفحهٔ خانه: هر کالا یک کادر رنگی با مکعبی که عکس واقعی کالا روی وجه‌هایش است.
   الگوی «Dog» و «Duck» از react-three-next (مجوز MIT): مکعب آرام می‌چرخد، با کشیدن می‌چرخد و کمی ادامه می‌دهد،
   با نشانگر می‌درخشد و با زدن کوتاه، معامله باز می‌شود. */

import { photoTexture } from './scene.js';
import { buildCover } from './content.js';

const COLORS = {
  'بسته‌بندی': '#d4f0e6',
  'مواد غذایی': '#fbe6cc',
  'تجهیزات': '#d7e9f1',
  'مواد اولیه': '#f3ebc4',
  'سایر': '#e3e9e6'
};
const GLOW = 0xff69b4;

let generation = 0;
let disposers = [];

export function viewColor(category) {
  return COLORS[category] || COLORS['سایر'];
}

export function unmountShowcase() {
  generation += 1;
  disposers.forEach((dispose) => dispose());
  disposers = [];
}

export async function mountShowcase(listings, onPick) {
  unmountShowcase();
  const run = generation;
  const hosts = [...document.querySelectorAll('[data-view-box]')];
  if (!hosts.length) return;
  let THREE;
  try {
    THREE = await import('../vendor/three.module.min.js');
  } catch {
    return;
  }
  for (const host of hosts) {
    if (run !== generation) return;
    const item = (listings || []).find((x) => x.id === host.dataset.viewBox);
    if (!item) continue;
    const dispose = await mountPanel(THREE, host, item, onPick, run);
    if (dispose) disposers.push(dispose);
  }
}

async function mountPanel(THREE, host, item, onPick, run) {
  const texture = await photoTexture(THREE, item.photo || item.cover || buildCover(item, true));
  if (run !== generation || !host.isConnected) {
    texture.dispose();
    return null;
  }
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  } catch {
    texture.dispose();
    return null;
  }
  const width = host.clientWidth || 320;
  const height = host.clientHeight || 240;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  const canvas = renderer.domElement;
  host.appendChild(canvas);
  host.querySelector('.view-photo')?.remove();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 40);
  const fit = () => {
    // کادر باید حدود ۲٫۴ واحد عرض و ارتفاع را ببیند تا مکعب و چرخشش جا شود
    camera.position.set(0, 0, Math.max(3.9, 1.5 / (Math.tan(THREE.MathUtils.degToRad(20)) * camera.aspect)));
    camera.lookAt(0, 0, 0);
  };
  fit();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x0b2a23, 2));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(3, 4, 5);
  scene.add(key);

  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 });
  material.emissive.set(GLOW);
  material.emissiveIntensity = 0;
  const cube = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), material);
  scene.add(cube);

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const state = { dragging: false, hovering: false, glow: 0, spin: still ? 0 : 0.5, velocity: 0, lastX: 0, travel: 0 };
  let time = 0;
  let frame = 0;
  let last = performance.now();

  function paint(delta) {
    time += delta;
    if (!state.dragging) {
      cube.rotation.y += delta * state.spin + state.velocity;
      state.velocity *= 0.92;
    }
    state.glow += ((state.hovering ? 1 : 0) - state.glow) * 0.12;
    material.emissiveIntensity = state.glow * 0.35;
    cube.scale.setScalar(1 + state.glow * 0.1);
    cube.position.y = still ? 0 : Math.sin(time * 2.2) * 0.06;
    renderer.render(scene, camera);
  }

  canvas.style.cursor = 'pointer';
  canvas.addEventListener('pointerenter', () => { state.hovering = true; });
  canvas.addEventListener('pointerleave', () => { state.hovering = false; });
  canvas.addEventListener('pointerdown', (event) => {
    state.dragging = true;
    state.lastX = event.clientX;
    state.travel = 0;
    state.velocity = 0;
    canvas.setPointerCapture?.(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!state.dragging) return;
    const dx = event.clientX - state.lastX;
    state.lastX = event.clientX;
    state.travel += Math.abs(dx);
    cube.rotation.y += dx * 0.012;
    state.velocity = dx * 0.012;
  });
  const release = (event) => {
    if (!state.dragging) return;
    state.dragging = false;
    if (event.type === 'pointerup' && state.travel < 6) onPick?.(item);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  function loop() {
    const now = performance.now();
    const delta = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!document.hidden) paint(delta);
    frame = requestAnimationFrame(loop);
  }

  const observer = new ResizeObserver(() => {
    const nextWidth = host.clientWidth || width;
    const nextHeight = host.clientHeight || height;
    renderer.setSize(nextWidth, nextHeight);
    camera.aspect = nextWidth / nextHeight;
    camera.updateProjectionMatrix();
    fit();
  });
  observer.observe(host);

  paint(0);
  frame = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    renderer.dispose();
    renderer.forceContextLoss();
    texture.dispose();
    canvas.remove();
  };
}
