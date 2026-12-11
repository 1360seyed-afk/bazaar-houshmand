/* صحنهٔ سه‌بعدی مینیمال حجره در بازار سنتی (سبک بازار ميدان امام اصفهان):
   سر در فروشگاه با تابلوی «حجره …»، ردیف طاق‌های بازار، خریدارانی که رد می‌شوند،
   و مشتریِ ایستادهٔ پشت در که درخواستش را در باکس ابری بیان می‌کند.
   همهٔ اجسام ساده و کم‌وجه‌اند؛ رنگ‌ها از داشبورد (جدول homepage_config) می‌آیند.
   اگر WebGL یا three.js در دسترس نباشد، صحنه خالی می‌ماند و صفحه کار می‌کند. */

import { photoTexture } from './scene.js';

const DEFAULT_PALETTE = {
  sign: 'حجره', sky: '#f4e8d4', wall: '#d9a86c', wood: '#8a5a2b',
  accent: '#0f5c4d', lantern: '#ffd98a', ground: '#d8c3a0',
  persons: ['#2f4858', '#7d5ba6', '#0f5c4d']
};

export function mountBazaarScene(host, options = {}) {
  if (!host) return null;
  const opts = {
    signText: '', customers: [], onCustomerTap: null, palette: null, ...options
  };
  const controller = { alive: true, teardown: null, dispose() {}, setCustomers() {} };
  build(host, controller, opts).catch(() => { /* صحنه اختیاری است */ });
  return controller;
}

async function build(host, controller, opts) {
  let THREE;
  try {
    THREE = await import('../vendor/three.module.min.js');
  } catch {
    return;
  }
  if (!controller.alive || !host.isConnected) return;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
  } catch {
    return;
  }
  const palette = { ...DEFAULT_PALETTE, ...(opts.palette || {}) };
  const canvas = renderer.domElement;
  let width = host.clientWidth || 320;
  let height = host.clientHeight || 260;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(palette.sky);
  scene.fog = new THREE.Fog(palette.sky, 9, 24);

  const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 60);
  const fit = () => {
    const aspect = camera.aspect;
    camera.position.set(0, 1.6, Math.max(6.2, 2.45 / (Math.tan(21 * Math.PI / 180) * aspect)));
    camera.lookAt(0, 1.45, -1.5);
  };
  fit();

  scene.add(new THREE.HemisphereLight(0xffffff, palette.ground, 1.05));
  const key = new THREE.DirectionalLight(0xfff3e0, 1.5);
  key.position.set(3.5, 5, 4.5);
  scene.add(key);

  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...extra });
  const disposables = [];

  /* ---------- زمین و بازار ---------- */
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), mat(palette.ground, { roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground); disposables.push(ground.geometry, ground.material);
  const rug = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.02, 3.4), mat(palette.wall));
  rug.position.set(0, 0.012, -1.6);
  scene.add(rug); disposables.push(rug.geometry, rug.material);

  /* ردیف طاق‌های دو طرف بازار */
  const stone = mat('#e8d9bd', { roughness: 0.95 });
  for (let i = -1; i <= 3; i += 1) {
    const z = -1.4 + i * 2.4;
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.1, 12), stone);
      pillar.position.set(side * 2.3, 1.55, z);
      scene.add(pillar); disposables.push(pillar.geometry);
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.1, 8, 22, Math.PI), stone);
      arch.position.set(side * 2.3, 3.1, z);
      scene.add(arch); disposables.push(arch.geometry);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.18, 0.3), mat(palette.wood));
    beam.position.set(0, 3.35, z);
    scene.add(beam); disposables.push(beam.geometry, beam.material);
  }

  /* ---------- حجره: دکان، کالاها، تابلو و چراغ ---------- */
  const shopWall = mat(palette.wall);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.2), shopWall);
  back.position.set(0, 1.6, -3.6);
  scene.add(back); disposables.push(back.geometry, back.material);
  for (const side of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 3.2), mat(palette.wood, { roughness: 0.9 }));
    sideWall.rotation.y = -side * Math.PI / 2;
    sideWall.position.set(side * 1.7, 1.6, -2.65);
    scene.add(sideWall); disposables.push(sideWall.geometry, sideWall.material);
  }

  const woodMat = mat(palette.wood);
  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.85, 0.55), woodMat);
  counter.position.set(0, 0.425, -2.0);
  scene.add(counter); disposables.push(counter.geometry, counter.material);
  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.08, 0.72), mat('#a8763e'));
  counterTop.position.set(0, 0.89, -2.0);
  scene.add(counterTop); disposables.push(counterTop.geometry, counterTop.material);

  /* کالاهای روی دکان: جعبه، کوزه و گونی */
  const goods = [];
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.4), mat('#b98d54'));
  crate.position.set(-0.75, 1.11, -2.05); goods.push(crate);
  const crate2 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.3, 0.36), mat('#c99a5f'));
  crate2.position.set(-0.25, 1.09, -2.08); goods.push(crate2);
  for (let i = 0; i < 3; i += 1) {
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.3, 14), mat(palette.accent, { roughness: 0.5 }));
    jar.position.set(0.35 + i * 0.32, 1.09, -2.05); goods.push(jar);
  }
  for (let i = 0; i < 2; i += 1) {
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), mat('#e3cfa4', { roughness: 1 }));
    sack.scale.set(1, 0.78, 0.9);
    sack.position.set(1.05 + i * 0.38, 1.05, -2.02); goods.push(sack);
  }
  for (const item of goods) { scene.add(item); disposables.push(item.geometry, item.material); }

  /* قفسهٔ کوچک روی دیوار پشت دکان */
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.06, 0.36), woodMat);
  shelf.position.set(0, 1.85, -3.35);
  scene.add(shelf); disposables.push(shelf.geometry, shelf.material);
  const shelfItems = [];
  for (let i = 0; i < 4; i += 1) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.26), mat(i % 2 ? '#c9a06a' : '#8fae9f'));
    box.position.set(-0.75 + i * 0.5, 2.03, -3.35); shelfItems.push(box);
  }
  for (const item of shelfItems) { scene.add(item); disposables.push(item.geometry, item.material); }

  /* پیش‌زمینه: صندوق‌های چیده‌شده و گلیم لوله‌شده تا کادر پایین خالی نماند */
  const stackA = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.45), mat('#b98d54'));
  stackA.position.set(-1.95, 0.225, 1.75);
  const stackB = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.36, 0.4), mat('#c99a5f'));
  stackB.position.set(-1.85, 0.63, 1.7);
  stackB.rotation.y = 0.18;
  const rugRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1.15, 16), mat('#a24b3f', { roughness: 0.9 }));
  rugRoll.rotation.z = Math.PI / 2;
  rugRoll.position.set(1.85, 0.17, 1.8);
  for (const item of [stackA, stackB, rugRoll]) { scene.add(item); disposables.push(item.geometry, item.material); }

  /* چراغ آویزان داخل حجره */
  const lampMat = new THREE.MeshStandardMaterial({ color: palette.lantern, emissive: palette.lantern, emissiveIntensity: 0.9, roughness: 0.4 });
  const lamp = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.24, 16), lampMat);
  lamp.position.set(0, 2.42, -2.15);
  scene.add(lamp); disposables.push(lamp.geometry, lamp.material);
  const lampGlow = new THREE.PointLight(palette.lantern, 9, 7, 2);
  lampGlow.position.set(0, 2.3, -2.2);
  scene.add(lampGlow);

  /* تابلوی «حجره …» بالای سر در */
  const signText = opts.signText && String(opts.signText).trim() ? opts.signText.trim() : 'بازار هوشمند';
  const signTexture = signCanvas(THREE, signText, palette);
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.15, 0.55),
    new THREE.MeshBasicMaterial({ map: signTexture })
  );
  sign.position.set(0, 2.68, -1.42);
  scene.add(sign); disposables.push(sign.geometry, sign.material, signTexture);
  for (const side of [-0.85, 0.85]) {
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.34, 6), mat('#5b4326'));
    chain.position.set(side, 3.08, -1.42);
    scene.add(chain); disposables.push(chain.geometry, chain.material);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.14, 0.24), woodMat);
  lintel.position.set(0, 2.42, -1.28);
  scene.add(lintel); disposables.push(lintel.geometry, lintel.material);

  /* پوستر کالای همین فروشنده روی دیوار پشت حجره: عکس کالا، یا نام کالا اگر عکسی نباشد */
  const poster = opts.poster || null;
  if (poster && (poster.photo || poster.title)) {
    const posterMat = new THREE.MeshBasicMaterial({ color: palette.lantern });
    const posterGeometry = poster.photo ? new THREE.PlaneGeometry(0.8, 0.8) : new THREE.PlaneGeometry(1.1, 0.28);
    const posterMesh = new THREE.Mesh(posterGeometry, posterMat);
    posterMesh.position.set(1.2, 1.55, -3.56);
    scene.add(posterMesh); disposables.push(posterGeometry, posterMat);
    const texturePromise = poster.photo
      ? photoTexture(THREE, poster.photo)
      : Promise.resolve(signCanvas(THREE, poster.title, palette));
    texturePromise.then((texture) => {
      if (!controller.alive) { texture.dispose(); return; }
      posterMat.map = texture;
      posterMat.color.set(0xffffff);
      posterMat.needsUpdate = true;
      disposables.push(texture);
    }).catch(() => {});
  }

  /* ---------- آدم‌ها ---------- */
  const persons = Array.isArray(palette.persons) && palette.persons.length ? palette.persons : DEFAULT_PALETTE.persons;

  function makePerson(shirt) {
    const person = new THREE.Group();
    const pants = mat('#3c4650');
    const body = mat(shirt);
    const skin = mat('#c99b6a', { roughness: 0.7 });
    const legs = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.5, 4, 10), pants);
    legs.position.y = 0.45;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.55, 4, 12), body);
    torso.position.y = 1.06;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), skin);
    head.position.y = 1.56;
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.18, 14), mat('#20262b'));
    hat.position.y = 1.74;
    person.add(legs, torso, head, hat);
    disposables.push(legs.geometry, pants, torso.geometry, body, head.geometry, skin, hat.geometry);
    return person;
  }

  /* خریدارانی که از جلوی حجره رد می‌شوند */
  const walkers = [];
  for (let i = 0; i < 3; i += 1) {
    const walker = {
      node: makePerson(persons[i % persons.length]),
      x: -4 + i * 3 + Math.random(),
      dir: i % 2 === 0 ? 1 : -1,
      speed: 0.32 + i * 0.08,
      z: 1.05 + (i % 2) * 0.6,
      phase: i * 2.1
    };
    walker.node.rotation.y = walker.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    walker.node.position.set(walker.x, 0, walker.z);
    scene.add(walker.node);
    walkers.push(walker);
  }

  /* مشتری‌های ایستادهٔ پشت در با باکس ابری درخواست */
  const doorSpots = [
    { x: 0.95, z: -0.72 }, { x: 0.1, z: -0.52 }, { x: -0.8, z: -0.62 }
  ];
  let customers = [];
  const renderCustomers = () => {
    for (const customer of customers) {
      scene.remove(customer.person);
      customer.bubble.remove();
    }
    customers = [];
    if (!controller.alive || !host.isConnected) return;
    opts.customers.slice(0, 3).forEach((data, index) => {
      const spot = doorSpots[index % doorSpots.length];
      const person = makePerson(persons[(index + 1) % persons.length]);
      person.position.set(spot.x, 0, spot.z);
      person.rotation.y = Math.PI; // روبه‌روی دکان
      scene.add(person);

      const bubble = document.createElement('button');
      bubble.type = 'button';
      bubble.className = 'bazaar-bubble';
      bubble.innerHTML = `<strong>${data.title || 'درخواست خرید'}</strong>`
        + `${data.line ? `<span>${data.line}</span>` : ''}`
        + `${data.buyer ? `<small>${data.buyer}</small>` : ''}`
        + '<em>پاسخ و ادامهٔ فروش ←</em>';
      bubble.addEventListener('click', () => {
        if (opts.onCustomerTap) opts.onCustomerTap(data.id || index);
      });
      host.appendChild(bubble);

      customers.push({ person, bubble, anchor: new THREE.Vector3(spot.x, 2.15, spot.z) });
    });
  };
  renderCustomers();
  controller.setCustomers = (list) => {
    opts.customers = Array.isArray(list) ? list : [];
    renderCustomers();
  };

  /* ---------- انیمیشن ---------- */
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const anchor = new THREE.Vector3();
  let time = 0;
  let last = performance.now();
  let frame = 0;

  function paint(delta) {
    time += delta;
    if (!still) {
      camera.position.x = Math.sin(time * 0.22) * 0.35;
      camera.position.y = 1.6 + Math.sin(time * 0.17) * 0.05;
      camera.lookAt(0, 1.45, -1.5);
      for (const walker of walkers) {
        walker.x += walker.dir * walker.speed * delta;
        if (walker.x > 4.7) walker.dir = -1;
        if (walker.x < -4.7) walker.dir = 1;
        walker.node.position.x = walker.x;
        walker.node.position.y = Math.abs(Math.sin(time * 5 + walker.phase)) * 0.05;
        walker.node.rotation.y = walker.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        walker.node.rotation.z = Math.sin(time * 5 + walker.phase) * 0.05;
      }
      for (const customer of customers) {
        customer.person.rotation.z = Math.sin(time * 1.4 + customer.anchor.x) * 0.03;
      }
      lampGlow.intensity = 8.5 + Math.sin(time * 2.4) * 0.6;
    }
    for (const customer of customers) {
      anchor.copy(customer.anchor).project(camera);
      const x = (anchor.x * 0.5 + 0.5) * width;
      const y = (-anchor.y * 0.5 + 0.5) * height;
      customer.bubble.style.left = `${Math.round(x)}px`;
      customer.bubble.style.top = `${Math.round(y)}px`;
      customer.bubble.style.opacity = anchor.z < 1 ? '1' : '0';
    }
    renderer.render(scene, camera);
  }

  function loop() {
    const now = performance.now();
    const delta = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!document.hidden) paint(delta);
    frame = requestAnimationFrame(loop);
  }

  const observer = new ResizeObserver(() => {
    width = host.clientWidth || width;
    height = host.clientHeight || height;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    fit();
  });
  observer.observe(host);

  controller.dispose = () => {
    controller.alive = false;
    cancelAnimationFrame(frame);
    observer.disconnect();
    for (const customer of customers) customer.bubble.remove();
    customers = [];
    for (const item of disposables) if (item?.dispose) item.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };

  paint(0);
  frame = requestAnimationFrame(loop);
}

/* تابلوی حجره: پس‌زمینهٔ سبز تیره، قاب طلایی و متن فارسی */
function signCanvas(THREE, text, palette) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 260;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = palette.accent || '#0f5c4d';
  ctx.fillRect(0, 0, 1024, 260);
  ctx.strokeStyle = palette.lantern || '#ffd98a';
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, 1024 - 36, 260 - 36);
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = palette.lantern || '#ffd98a';
  let size = 104;
  ctx.font = `bold ${size}px Tahoma, "Segoe UI", Arial, sans-serif`;
  while (ctx.measureText(text).width > 1024 - 90 && size > 40) {
    size -= 6;
    ctx.font = `bold ${size}px Tahoma, "Segoe UI", Arial, sans-serif`;
  }
  ctx.fillText(text, 512, 134);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}