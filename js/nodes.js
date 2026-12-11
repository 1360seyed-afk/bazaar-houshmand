/* شبکهٔ سه‌بعدی کالاها در صفحهٔ بازار: سه کارت بزرگ، یکی در جلو و دو در کنار.
   متن‌ها زیر کارت‌ها با HTML نوشته می‌شوند تا در موبایل خوانا باشند.
   با لمس کارت کنار، کالای بعدی یا قبلی می‌آید و دکمهٔ معامله برای کالای جلو است. */

import { buildCover } from './content.js';

let active = null;
let mountRequest = 0;

const faNumber = (n) => new Intl.NumberFormat('fa-IR').format(Number(n) || 0);
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function dispose() {
  if (!active) return;
  cancelAnimationFrame(active.frame);
  if (active.observer) active.observer.disconnect();
  if (active.onResize) window.removeEventListener('resize', active.onResize);
  active.renderer.dispose();
  active = null;
}

async function textureFor(THREE, item) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 420;
  const context = canvas.getContext('2d');
  const cover = new Image();
  const source = item.photo || buildCover(item, true);
  // عکس‌های Supabase از دامنهٔ دیگری می‌آیند؛ بدون CORS، بوم آلوده می‌شود و WebGL بافت را نمی‌پذیرد.
  cover.crossOrigin = 'anonymous';
  cover.src = source;
  try {
    // اگر عکسی دیر کرد یا نیامد، کارت رنگی می‌ماند و گالری از حالت «در حال آماده‌سازی» بیرون می‌آید.
    await Promise.race([
      cover.decode(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000))
    ]);
    const scale = Math.max(512 / cover.width, 420 / cover.height);
    context.drawImage(
      cover,
      (512 - cover.width * scale) / 2,
      (420 - cover.height * scale) / 2,
      cover.width * scale,
      cover.height * scale
    );
  } catch {
    context.fillStyle = '#0f5c4d';
    context.fillRect(0, 0, 512, 420);
  }
  if (item.sample) {
    context.fillStyle = '#fff4e8';
    if (context.roundRect) {
      context.beginPath();
      context.roundRect(22, 22, 86, 40, 12);
      context.fill();
    } else {
      context.fillRect(22, 22, 86, 40);
    }
    context.fillStyle = '#8a4c12';
    context.font = 'bold 24px Tahoma, Arial';
    context.textAlign = 'center';
    context.fillText('نمونه', 65, 51);
  }
  return new THREE.CanvasTexture(canvas);
}

export function unmountMarketNodes() {
  mountRequest += 1;
  dispose();
}

export async function mountMarketNodes(listings, onDeal) {
  const request = ++mountRequest;
  dispose();
  const host = document.getElementById('marketNodes');
  if (!host) return;

  const items = (listings || []).slice(0, 8);
  if (!items.length) {
    host.innerHTML = '<div class="empty-state node-empty">برای این فیلتر کالایی پیدا نشد؛ نوع عرضه یا دسته‌بندی دیگری را انتخاب کن.</div>';
    return;
  }

  let THREE;
  try {
    THREE = await import('../vendor/three.module.min.js');
  } catch {
    if (request === mountRequest) host.innerHTML = '<div class="empty-state node-empty">نمای سه‌بعدی در این مرورگر در دسترس نیست؛ فهرست کالاها پایین صفحه قابل استفاده است.</div>';
    return;
  }
  if (request !== mountRequest) return;

  host.innerHTML = `<div class="node-stage" id="nodeStage"><span class="node-loading" role="status">در حال آماده‌سازی عکس‌های کالا…</span></div>
    <div class="node-bar">
      <button class="node-arrow" type="button" data-node="-1" aria-label="کالای قبلی" disabled>‹</button>
      <div class="node-caption" id="nodeCaption"></div>
      <button class="node-arrow" type="button" data-node="1" aria-label="کالای بعدی" disabled>›</button>
    </div>
    <button class="btn btn-primary btn-small node-deal" type="button" data-node-deal disabled>پیشنهاد قیمت برای این کالا</button>`;

  const stage = host.querySelector('#nodeStage');
  const caption = host.querySelector('#nodeCaption');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  } catch {
    if (request === mountRequest) host.innerHTML = '<div class="empty-state node-empty">نمای سه‌بعدی در این مرورگر در دسترس نیست؛ فهرست کالاها پایین صفحه قابل استفاده است.</div>';
    return;
  }
  const width = stage.clientWidth || 340;
  const height = stage.clientHeight || 210;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  stage.appendChild(renderer.domElement);
  active = { renderer, frame: 0 };

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 60);
  const fitCamera = () => {
    const visibleHalfWidth = 3.35;
    camera.position.z = visibleHalfWidth / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
  };
  camera.position.set(0, 0.1, 8.8);
  fitCamera();
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0xdffff3, 0x07231d, 1.3));
  const key = new THREE.DirectionalLight(0xffffff, 1.7);
  key.position.set(2, 3, 4);
  scene.add(key);

  const textures = await Promise.all(items.map((item) => textureFor(THREE, item)));
  if (request !== mountRequest || active?.renderer !== renderer) {
    textures.forEach((texture) => texture.dispose());
    return;
  }

  stage.querySelector('.node-loading')?.remove();

  const slots = [-1, 0, 1].map((slot) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 2.15),
      new THREE.MeshBasicMaterial({ transparent: true })
    );
    mesh.position.set(slot * 2.45, 0, -1.4);
    mesh.scale.setScalar(slot === 0 ? 1 : 0.72);
    mesh.userData.slot = slot;
    scene.add(mesh);
    return {
      mesh,
      slot,
      targetX: slot * 2.28,
      targetZ: -Math.abs(slot) * 0.6,
      targetScale: slot === 0 ? 1 : 0.72
    };
  });

  let index = items.length > 2 ? 1 : 0;

  function paintCaption() {
    const item = items[index];
    caption.innerHTML = `<strong>${escapeHtml(item.title)}</strong><span>${faNumber(item.price)} تومان · ${escapeHtml(item.city)}${item.sample ? ' · نمونه' : ''}</span>`;
  }

  function sync() {
    slots.forEach((slot) => {
      const item = items[index + slot.slot];
      slot.mesh.visible = Boolean(item);
      if (item) {
        slot.mesh.material.map = textures[index + slot.slot];
        slot.mesh.material.needsUpdate = true;
      }
    });
    paintCaption();
  }

  function move(step) {
    index = Math.min(items.length - 1, Math.max(0, index + step));
    sync();
  }

  stage.insertAdjacentHTML('beforeend', `<div class="node-hits">
    <button type="button" tabindex="-1" data-node-hit="-1" aria-label="کالای قبلی"></button>
    <button type="button" tabindex="-1" data-node-hit="0" aria-label="پیشنهاد قیمت برای این کالا"></button>
    <button type="button" tabindex="-1" data-node-hit="1" aria-label="کالای بعدی"></button>
  </div>`);
  stage.querySelectorAll('[data-node-hit]').forEach((button) => {
    button.addEventListener('click', () => {
      const slot = Number(button.dataset.nodeHit);
      if (slot === 0) onDeal?.(items[index]);
      else move(slot);
      button.blur();
    });
  });

  host.querySelectorAll('[data-node]').forEach((button) => {
    button.addEventListener('click', () => move(Number(button.dataset.node)));
  });
  host.querySelector('[data-node-deal]').addEventListener('click', () => onDeal?.(items[index]));

  sync();
  host.querySelectorAll('[data-node], [data-node-deal]').forEach((button) => { button.disabled = false; });

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clock = new THREE.Clock();

  function paint() {
    if (!active || active.renderer !== renderer) return;
    const time = clock.getElapsedTime();
    slots.forEach((slot, position) => {
      slot.mesh.position.x += (slot.targetX - slot.mesh.position.x) * 0.12;
      slot.mesh.position.z += (slot.targetZ - slot.mesh.position.z) * 0.12;
      const scale = slot.targetScale + (still ? 0 : Math.sin(time * 0.9 + position) * 0.012);
      slot.mesh.scale.setScalar(slot.mesh.scale.x + (scale - slot.mesh.scale.x) * 0.12);
      slot.mesh.rotation.y = slot.slot * -0.16;
      slot.mesh.position.y = still ? 0 : Math.sin(time * 0.8 + position * 1.4) * 0.04;
    });
    renderer.render(scene, camera);
    active.frame = requestAnimationFrame(paint);
  }

  const onResize = () => {
    if (!active || active.renderer !== renderer) return;
    const nextWidth = stage.clientWidth || width;
    const nextHeight = stage.clientHeight || height;
    renderer.setSize(nextWidth, nextHeight);
    camera.aspect = nextWidth / nextHeight;
    camera.updateProjectionMatrix();
    fitCamera();
    renderer.render(scene, camera);
  };

  Object.assign(active, { onResize, observer: new ResizeObserver(onResize) });
  window.addEventListener('resize', onResize);
  active.observer.observe(stage);

  renderer.render(scene, camera);
  if (!still) paint();
}
