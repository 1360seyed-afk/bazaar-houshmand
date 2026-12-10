/* کالای سه‌بعدی صفحهٔ خانه: مکعبی که عکس واقعی کالا روی وجوهش است،
   آرام می‌چرخد، با کشیدن نشانگر می‌چرخد و با زدن روی آن صفحهٔ معامله باز می‌شود. */

import { buildCover } from './content.js';

let active = null;

const faNumber = (n) => new Intl.NumberFormat('fa-IR').format(Number(n) || 0);
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function dispose() {
  if (!active) return;
  cancelAnimationFrame(active.frame);
  clearInterval(active.timer);
  active.observer?.disconnect();
  active.renderer.dispose();
  active = null;
}

export function unmountShowcase() {
  dispose();
}

export async function mountShowcase(listings, onPick) {
  const host = document.getElementById('showcase3d');
  if (!host) return;
  const items = (listings || []).filter((item) => item.photo || item.cover || item.title).slice(0, 4);
  if (!items.length) return;
  if (active && active.host === host) return;
  dispose();

  let THREE;
  try {
    THREE = await import('../vendor/three.module.min.js');
  } catch {
    return;
  }

  host.innerHTML = '<div class="showcase-stage" id="showcaseStage"></div><p class="showcase-caption" id="showcaseCaption"></p>';
  const stage = host.querySelector('#showcaseStage');
  const caption = host.querySelector('#showcaseCaption');

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  } catch {
    return;
  }
  const width = stage.clientWidth || 320;
  const height = stage.clientHeight || 210;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 40);
  camera.position.set(0, 0, 4.6);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x0b2a23, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(2.4, 3, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xbfe9dc, 1.1);
  rim.position.set(-3, 1, -3);
  scene.add(rim);

  const loader = new THREE.TextureLoader();
  const loaded = await Promise.all(items.map((item) => new Promise((resolve) => {
    loader.load(
      item.photo || item.cover || buildCover(item, true),
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        const image = texture.image;
        if (image?.width && image?.height) {
          const aspect = image.width / image.height;
          texture.center.set(0.5, 0.5);
          if (aspect > 1) texture.repeat.set(1 / aspect, 1);
          else texture.repeat.set(1, aspect);
        }
        resolve(texture);
      },
      undefined,
      () => resolve(null)
    );
  })));

  const group = new THREE.Group();
  group.rotation.x = 0.16;
  scene.add(group);
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.85, 1.85, 1.85),
    Array.from({ length: 6 }, () => new THREE.MeshStandardMaterial({ color: 0x147d68, roughness: 0.55 }))
  );
  group.add(mesh);

  let index = 0;
  function paint() {
    const texture = loaded[index];
    mesh.material.forEach((material) => {
      material.map = texture || null;
      material.color.set(texture ? 0xffffff : 0x147d68);
      material.needsUpdate = true;
    });
    const item = items[index];
    caption.innerHTML = `<strong>${escapeHtml(item.title)}</strong><span>${faNumber(item.price)} تومان · ${escapeHtml(item.category || '')}</span>`;
  }
  paint();

  const clock = new THREE.Clock();
  let dragX = null;
  renderer.domElement.addEventListener('pointerdown', (event) => { dragX = event.clientX; });
  renderer.domElement.addEventListener('pointermove', (event) => {
    if (dragX === null) return;
    group.rotation.y += (event.clientX - dragX) * 0.01;
    dragX = event.clientX;
  });
  renderer.domElement.addEventListener('pointerup', () => { dragX = null; });
  renderer.domElement.addEventListener('pointerleave', () => { dragX = null; });

  function loop() {
    const delta = Math.min(clock.getDelta(), 0.05);
    if (dragX === null) group.rotation.y += delta * 0.45;
    group.position.y = Math.sin(clock.getElapsedTime() * 0.9) * 0.05;
    renderer.render(scene, camera);
    if (active) active.frame = requestAnimationFrame(loop);
  }

  active = {
    host,
    renderer,
    frame: 0,
    timer: setInterval(() => {
      if (!active) return;
      if (document.getElementById('modalBackdrop')?.hidden === false) return;
      index = (index + 1) % items.length;
      paint();
    }, 4500),
    observer: new ResizeObserver(() => {
      if (!active) return;
      const nextWidth = stage.clientWidth || width;
      const nextHeight = stage.clientHeight || height;
      renderer.setSize(nextWidth, nextHeight);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
    })
  };
  active.observer.observe(stage);

  renderer.domElement.addEventListener('click', () => {
    if (dragX !== null) return;
    onPick?.(items[index]);
  });
  renderer.domElement.style.cursor = 'pointer';

  loop();
}
