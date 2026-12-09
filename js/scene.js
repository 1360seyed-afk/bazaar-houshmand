/* صحنهٔ سه‌بعدی سبک صفحهٔ خانه: چند جعبهٔ بسته‌بندی که آرام می‌چرخند.
   three.js از پوشهٔ vendor بارگذاری می‌شود تا به CDN وابسته نباشیم.
   اگر WebGL در دسترس نباشد، همان پس‌زمینهٔ CSS می‌ماند. */

let renderer = null;
let hostElement = null;
let resizeScene = null;
let startScene = null;
let running = false;

export async function mountHeroScene() {
  const host = document.getElementById('hero3d');
  if (!host) return;

  if (renderer) {
    if (hostElement !== host) {
      host.appendChild(renderer.domElement);
      host.classList.add('loaded');
      hostElement = host;
      resizeScene();
      startScene();
    }
    return;
  }

  let THREE;
  try {
    THREE = await import('../vendor/three.module.min.js');
  } catch {
    return;
  }

  const width = host.clientWidth || 230;
  const height = host.clientHeight || 230;

  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  } catch {
    renderer = null;
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  host.appendChild(renderer.domElement);
  host.classList.add('loaded');
  hostElement = host;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 40);
  camera.position.set(0, 1.15, 5.8);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0xd8fff1, 0x072720, 1.6));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(3.2, 5, 4);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x9ff3d7, 1.4);
  rimLight.position.set(-4, 1.4, -3);
  scene.add(rimLight);

  const group = new THREE.Group();
  group.rotation.x = 0.18;
  group.scale.setScalar(0.78);
  scene.add(group);

  const crateMaterial = new THREE.MeshStandardMaterial({ color: 0x0a3f36, roughness: 0.45, metalness: 0.08 });
  const lightCrateMaterial = new THREE.MeshStandardMaterial({ color: 0xe9f6f1, roughness: 0.75 });
  const edgeMaterial = new THREE.LineBasicMaterial({ color: 0xc8ffe9, transparent: true, opacity: 0.85 });

  const crates = [
    { size: 1.6, position: [0, -0.25, 0], material: lightCrateMaterial, tilt: [0, 0, 0] },
    { size: 0.92, position: [-1.55, 0.72, 0.5], material: crateMaterial, tilt: [0.3, 0.6, 0.2] },
    { size: 0.72, position: [1.6, 0.5, -0.35], material: crateMaterial, tilt: [-0.2, 0.4, -0.3] },
    { size: 0.58, position: [1.15, -1.4, 0.5], material: lightCrateMaterial, tilt: [0.4, -0.5, 0.1] }
  ].map((item, index) => {
    const geometry = new THREE.BoxGeometry(item.size, item.size, item.size);
    const mesh = new THREE.Mesh(geometry, item.material);
    mesh.position.set(...item.position);
    mesh.rotation.set(...item.tilt);
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edgeMaterial));
    group.add(mesh);
    return { mesh, base: mesh.position.clone(), phase: index * 1.9 };
  });

  const clock = new THREE.Clock();

  function paint() {
    const time = clock.getElapsedTime();
    group.rotation.y = time * 0.34;
    crates.forEach((crate) => {
      crate.mesh.position.y = crate.base.y + Math.sin(time * 0.9 + crate.phase) * 0.09;
    });
    renderer.render(scene, camera);
  }

  function loop() {
    if (!running) return;
    if (document.body.contains(renderer.domElement) && !document.hidden) paint();
    requestAnimationFrame(loop);
  }

  startScene = () => {
    if (running) return;
    running = true;
    requestAnimationFrame(loop);
  };

  resizeScene = () => {
    if (!hostElement || !renderer) return;
    const nextWidth = hostElement.clientWidth || width;
    const nextHeight = hostElement.clientHeight || height;
    renderer.setSize(nextWidth, nextHeight);
    camera.aspect = nextWidth / nextHeight;
    camera.updateProjectionMatrix();
    if (!running) paint();
  };

  new ResizeObserver(() => resizeScene()).observe(host);

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) paint();
  else startScene();
}
