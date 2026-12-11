/* صحنهٔ سه‌بعدی «اتم» از react-three-next (مجوز MIT) با عکس‌های واقعی کالاها:
   سه مدار بیضوی، کرهٔ مرکزی و عکس‌هایی که روی مدارها می‌چرخند.
   کرهٔ مرکزی با نشانگر رنگش عوض می‌شود و کلیکش بازار را باز می‌کند؛
   هر عکس با نشانگر بزرگ می‌شود و کلیکش همان را باز می‌کند.
   اگر WebGL یا three.js در دسترس نباشد، جای صحنه خالی می‌ماند و بقیهٔ صفحه کار می‌کند. */

export const SAMPLE_IMAGES = [
  'assets/dates.jpg', 'assets/cartons.jpg', 'assets/chair.jpg', 'assets/sugar.jpg', 'assets/cups.png'
];

const BRAND = 0x147d68;
const HOT = 0xff69b4;
const RING = 0x6cc7ad;
const live = new Map();

export function unmountHeroScene(id) {
  live.get(id)?.dispose();
  live.delete(id);
}

export async function photoTexture(THREE, source) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = source;
  try {
    await image.decode();
    const scale = Math.max(512 / image.width, 512 / image.height);
    context.drawImage(image, (512 - image.width * scale) / 2, (512 - image.height * scale) / 2, image.width * scale, image.height * scale);
  } catch {
    context.fillStyle = '#0f5c4d';
    context.fillRect(0, 0, 512, 512);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function mountHeroScene(host, { images = SAMPLE_IMAGES, intro = false, onPick } = {}) {
  if (!host) return null;
  unmountHeroScene(host.id);
  const controller = {
    alive: true,
    growTarget: intro ? 0.55 : 1,
    teardown: null,
    expand() { controller.growTarget = 1; },
    dispose() {
      controller.alive = false;
      controller.teardown?.();
    }
  };
  live.set(host.id, controller);
  build(host, controller, images, onPick);
  return controller;
}

async function build(host, controller, images, onPick) {
  let THREE;
  try {
    THREE = await import('../vendor/three.module.min.js');
  } catch {
    return;
  }
  if (!controller.alive || !host.isConnected) return;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  } catch {
    return;
  }
  const canvas = renderer.domElement;
  const width = host.clientWidth || 320;
  const height = host.clientHeight || 320;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 60);
  const fit = () => {
    // نصف عرض دید حدود ۲٫۴ واحد می‌ماند تا مدارها و عکس‌ها داخل کادر باشند
    camera.position.set(0, 0, Math.max(6.2, 2.4 / (Math.tan(THREE.MathUtils.degToRad(20)) * camera.aspect)));
    camera.lookAt(0, 0, 0);
  };
  fit();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x0b2a23, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.8);
  key.position.set(4, 5, 6);
  scene.add(key);

  const root = new THREE.Group();
  root.scale.setScalar(0.62);
  scene.add(root);
  const orbit = new THREE.Group();
  root.add(orbit);

  const sphereMaterial = new THREE.MeshPhysicalMaterial({ color: BRAND, roughness: 0.5 });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.55, 48, 48), sphereMaterial);
  sphere.userData.index = -1;
  orbit.add(sphere);
  const baseColor = new THREE.Color(BRAND);
  const hotColor = new THREE.Color(HOT);

  const ringMaterial = new THREE.MeshStandardMaterial({ color: RING, roughness: 0.45 });
  const rings = [0, 1, -1].map((angle) => {
    const ring = new THREE.Group();
    ring.rotation.z = angle;
    orbit.add(ring);
    const points = Array.from({ length: 64 }, (_, i) => {
      const a = (i / 64) * Math.PI * 2;
      return new THREE.Vector3(3 * Math.cos(a), 1.15 * Math.sin(a), 0);
    });
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), 220, 0.05, 10, true);
    ring.add(new THREE.Mesh(tube, ringMaterial));
    return ring;
  });

  const pickables = [sphere];
  const cards = [];
  const pointer = new THREE.Vector2();
  const raycaster = new THREE.Raycaster();
  const tmp = new THREE.Vector3();
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let hovered = null;
  let grow = controller.growTarget;
  let time = 0;
  let frame = 0;
  let last = performance.now();

  function paint(delta) {
    time += delta;
    if (!still) orbit.rotation.set(Math.cos(time) * Math.PI / 8, Math.sin(time) * Math.PI / 8, -time / 4);
    grow += (controller.growTarget - grow) * 0.05;
    orbit.scale.setScalar(grow);
    sphereMaterial.color.lerp(hovered === sphere ? hotColor : baseColor, 0.12);
    root.updateMatrixWorld(true);
    cards.forEach((card) => {
      const data = card.userData;
      if (!still) data.u += delta * data.speed;
      tmp.set(3 * Math.cos(data.u), 1.15 * Math.sin(data.u), 0);
      data.ring.localToWorld(tmp);
      card.position.copy(tmp);
      card.quaternion.copy(camera.quaternion);
      data.scale += ((card === hovered ? 1.2 : 1) - data.scale) * 0.15;
      card.scale.setScalar(0.78 * grow * data.scale);
    });
    renderer.render(scene, camera);
  }

  function loop() {
    const now = performance.now();
    const delta = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!document.hidden) paint(delta);
    frame = requestAnimationFrame(loop);
  }

  const pick = (event) => {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects(pickables, false)[0]?.object || null;
  };
  canvas.addEventListener('pointermove', (event) => {
    hovered = pick(event);
    canvas.style.cursor = hovered ? 'pointer' : 'default';
  });
  canvas.addEventListener('pointerleave', () => {
    hovered = null;
    canvas.style.cursor = 'default';
  });
  canvas.addEventListener('click', (event) => {
    const hit = pick(event);
    if (hit) onPick?.(hit.userData.index);
  });

  const observer = new ResizeObserver(() => {
    const nextWidth = host.clientWidth || width;
    const nextHeight = host.clientHeight || height;
    renderer.setSize(nextWidth, nextHeight);
    camera.aspect = nextWidth / nextHeight;
    camera.updateProjectionMatrix();
    fit();
  });
  observer.observe(host);

  controller.teardown = () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };

  paint(0);
  frame = requestAnimationFrame(loop);

  const textures = await Promise.all(images.slice(0, 6).map((source) => photoTexture(THREE, source)));
  if (!controller.alive) return;
  textures.forEach((texture, i) => {
    const card = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56), new THREE.MeshBasicMaterial({ map: texture }));
    card.userData = { index: i, ring: rings[i % 3], u: (i / textures.length) * Math.PI * 2, speed: i % 2 ? -0.32 : 0.32, scale: 1 };
    scene.add(card);
    cards.push(card);
    pickables.push(card);
  });
}
