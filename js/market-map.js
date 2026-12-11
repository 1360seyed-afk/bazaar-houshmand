/* نقشهٔ سه‌بعدی بازار: سه دالان با ۳۶ جای حجره. جای خالی سبز و چشمک‌زن است و با لمس،
   میزان عبور و اجارهٔ پیشنهادی آن نشان داده می‌شود. دوربین می‌تواند وارد هر دالان شود و
   در آن جلو و عقب برود؛ مشتری‌ها هم در دالان‌ها راه می‌روند.
   اگر WebGL یا three.js در دسترس نباشد، به‌جای نقشه پیام ساده نشان داده می‌شود. */

import { plotLabel, trafficLabel, rentLabel, faNumber } from './plots.js';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const trim = (text, size) => {
  const value = String(text || '').trim();
  return value.length > size ? `${value.slice(0, size - 1)}…` : value;
};

const ALLEY_GAP = 4.4;
const alleyX = (alley) => (alley - 2) * ALLEY_GAP;
const slotZ = (slot) => -5.5 + (slot - 1) * 2.1;
const plotPosition = (plot) => ({ x: alleyX(plot.alley) + (plot.side === 'left' ? -1.55 : 1.55), z: slotZ(plot.slot) });
const PERSON_COLORS = ['#2f4858', '#7d5ba6', '#0f5c4d', '#b34c47'];

export function mountMarketMap(host, { plots = [], stalls = [], myUserId = null, pickable = false, onPick } = {}) {
  if (!host) return null;
  host.innerHTML = `<div class="map-wrap">
      <div class="map-stage" id="mapStage"><span class="map-loading">نقشهٔ بازار در حال ساخت است…</span></div>
      <div class="map-tools" role="group" aria-label="جابه‌جایی در نقشه">
        <button type="button" class="map-btn" data-cam="overview">نمای کلی</button>
        <button type="button" class="map-btn" data-cam="alley:1">دالان ۱</button>
        <button type="button" class="map-btn" data-cam="alley:2">دالان ۲</button>
        <button type="button" class="map-btn" data-cam="alley:3">دالان ۳</button>
        <button type="button" class="map-btn" data-cam="walk:1" data-walk hidden>عقب</button>
        <button type="button" class="map-btn" data-cam="walk:-1" data-walk hidden>جلوتر</button>
      </div>
      <div class="map-plots" id="mapPlots" aria-label="فهرست جای‌ها"></div>
      <div class="map-info" id="mapInfo" aria-live="polite">یکی از جای‌های زیر یا روی نقشه را انتخاب کن تا میزان عبور و اجارهٔ پیشنهادی‌اش را ببینی.</div>
    </div>`;

  const stage = host.querySelector('#mapStage');
  const info = host.querySelector('#mapInfo');
  const view = { mode: 'overview', alley: 2, z: 0 };
  const controller = { alive: true, dispose() {} };

  function syncTools() {
    host.querySelectorAll('[data-walk]').forEach((button) => { button.hidden = view.mode !== 'alley'; });
  }
  host.querySelectorAll('[data-cam]').forEach((button) => {
    button.addEventListener('click', () => {
      const [kind, value] = button.dataset.cam.split(':');
      if (kind === 'overview') view.mode = 'overview';
      if (kind === 'alley') { view.mode = 'alley'; view.alley = Number(value); view.z = 5; }
      if (kind === 'walk' && view.mode === 'alley') view.z = Math.max(-8, Math.min(6, view.z + Number(value) * 2.2));
      syncTools();
    });
  });
  syncTools();

  const stallByPlot = new Map(stalls.map((item) => [item.plotId, item]));

  function showInfo(plot) {
    const stall = stallByPlot.get(plot.id);
    const mine = Boolean(stall && stall.ownerId === myUserId);
    const status = stall
      ? (mine ? 'حجرهٔ تو' : `حجرهٔ ${escapeHtml(stall.ownerName)}${stall.productTitle ? ` · ${escapeHtml(stall.productTitle)}` : ''}`)
      : 'جای خالی';
    info.innerHTML = `<strong>${escapeHtml(plotLabel(plot))}</strong>
      <span>${status}</span>
      <span>میزان عبور: ${trafficLabel(plot)} · اجارهٔ پیشنهادی: ${rentLabel(plot)}</span>
      ${!stall && pickable && onPick ? '<button type="button" class="btn btn-primary btn-small" data-pick>انتخاب این جا برای حجره‌ام</button>' : ''}`;
    info.querySelector('[data-pick]')?.addEventListener('click', () => onPick?.(plot));
  }

  function showFallback() {
    stage.innerHTML = '<div class="map-loading">نقشهٔ سه‌بعدی در این مرورگر در دسترس نیست؛ حجره‌ها را از فهرست بازار ببین.</div>';
  }

  /* فهرست جای‌ها زیر نقشه: همیشه کار می‌کند، حتی وقتی لمس روی بوم دقیق نیست. */
  const plotBox = host.querySelector('#mapPlots');
  plotBox.innerHTML = [1, 2, 3].map((alley) => {
    const row = plots
      .filter((plot) => plot.alley === alley)
      .sort((a, b) => (a.side === b.side ? a.slot - b.slot : (a.side === 'left' ? -1 : 1)));
    return `<div class="map-alley"><span>دالان ${faNumber(alley)}</span><div class="map-plot-row">${row.map((plot) => `<button type="button" class="map-plot${stallByPlot.has(plot.id) ? ' taken' : ''}" data-plot="${plot.id}" aria-label="${escapeHtml(plotLabel(plot))}">${plot.side === 'left' ? 'چپ' : 'راست'} ${faNumber(plot.slot)}</button>`).join('')}</div></div>`;
  }).join('');
  plotBox.addEventListener('click', (event) => {
    const button = event.target.closest('[data-plot]');
    if (!button) return;
    const plot = plots.find((item) => item.id === Number(button.dataset.plot));
    if (!plot) return;
    view.mode = 'alley';
    view.alley = plot.alley;
    view.z = slotZ(plot.slot);
    syncTools();
    showInfo(plot);
  });

  async function startScene() {
    let THREE;
    try {
      THREE = await import('../vendor/three.module.min.js');
    } catch {
      showFallback();
      return;
    }
    if (!host.isConnected) return;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      showFallback();
      return;
    }
    stage.innerHTML = '';
    let width = stage.clientWidth || 340;
    let height = stage.clientHeight || 320;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    const canvas = renderer.domElement;
    stage.appendChild(canvas);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f4e8d4');
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 80);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8c3a0, 1.1));
    const sun = new THREE.DirectionalLight(0xfff3e0, 1.4);
    sun.position.set(4, 9, 6);
    scene.add(sun);
    const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...extra });

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), mat('#c9ac7e', { roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    for (let alley = 1; alley <= 3; alley += 1) {
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 17), mat('#e3cfa4', { roughness: 0.95 }));
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(alleyX(alley), 0.01, -1.5);
      scene.add(floor);
      for (let z = -7; z <= 6; z += 3.2) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 0.2), mat('#8a5a2b'));
        beam.position.set(alleyX(alley), 3.1, z);
        scene.add(beam);
      }
    }

    const pickables = [];
    const pulses = [];
    for (const plot of plots) {
      const { x, z } = plotPosition(plot);
      const stall = stallByPlot.get(plot.id);
      const mine = Boolean(stall && stall.ownerId === myUserId);
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 1.0, 1.1),
        mat(stall ? (stall.accent || '#147d68') : '#f3ece0', { roughness: 0.7 })
      );
      box.position.set(x, 0.5, z);
      box.userData.plot = plot;
      scene.add(box);
      pickables.push(box);
      if (!stall) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.62, 0.8, 32),
          new THREE.MeshBasicMaterial({ color: '#34c39a', transparent: true, opacity: 0.6 })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(x, 0.03, z);
        ring.userData.plot = plot;
        scene.add(ring);
        pickables.push(ring);
        pulses.push(ring);
      }
      const lines = stall
        ? [trim(stall.ownerName, 18), trim(stall.productTitle, 22) || (mine ? 'حجرهٔ تو' : 'حجره')]
        : ['جای خالی', `دالان ${plot.alley}`];
      const signTexture = labelTexture(THREE, lines, stall ? (stall.accent || '#147d68') : '#fff8ec', stall ? '#ffd98a' : '#147d68');
      const signMat = new THREE.MeshBasicMaterial({ map: signTexture });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.32), signMat);
      const facing = plot.side === 'left' ? 1 : -1;
      sign.position.set(x + facing * 0.62, 0.72, z);
      sign.rotation.y = facing * Math.PI / 2;
      sign.userData.plot = plot;
      scene.add(sign);
      pickables.push(sign);
    }

    const walkers = [];
    for (let alley = 1; alley <= 3; alley += 1) {
      for (let i = 0; i < 2; i += 1) {
        const node = makePerson(THREE, scene, PERSON_COLORS[(alley + i) % PERSON_COLORS.length]);
        const walker = {
          node,
          z: -7 + ((alley * 3 + i * 7) % 13),
          dir: i ? 1 : -1,
          speed: 0.6 + i * 0.25,
          phase: alley + i,
          x: alleyX(alley) + (i ? 0.35 : -0.35)
        };
        node.position.set(walker.x, 0, walker.z);
        walkers.push(walker);
      }
    }

    const cameraPos = new THREE.Vector3(0, 12, 12);
    const lookPos = new THREE.Vector3(0, 0, -1);
    const goal = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
    function computeGoal() {
      if (view.mode === 'alley') {
        goal.pos.set(alleyX(view.alley), 1.7, view.z + 2.5);
        goal.look.set(alleyX(view.alley), 1.2, view.z - 4);
      } else {
        const distance = Math.max(14, 8.5 / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect));
        goal.pos.set(0, distance * 0.78, distance * 0.7 + 1);
        goal.look.set(0, 0, -1);
      }
    }
    computeGoal();
    cameraPos.copy(goal.pos);
    lookPos.copy(goal.look);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    canvas.addEventListener('click', (event) => {
      const rect = canvas.getBoundingClientRect();
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(pickables, false)[0]?.object;
      if (hit?.userData.plot) showInfo(hit.userData.plot);
    });

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let time = 0;
    let last = performance.now();
    let frame = 0;

    function paint(delta) {
      time += delta;
      computeGoal();
      cameraPos.lerp(goal.pos, 0.07);
      lookPos.lerp(goal.look, 0.07);
      camera.position.copy(cameraPos);
      camera.lookAt(lookPos);
      if (!still) {
        for (const walker of walkers) {
          walker.z += walker.dir * walker.speed * delta;
          if (walker.z > 6) walker.dir = -1;
          if (walker.z < -8) walker.dir = 1;
          walker.node.position.z = walker.z;
          walker.node.rotation.y = walker.dir > 0 ? 0 : Math.PI;
          walker.node.position.y = Math.abs(Math.sin(time * 5 + walker.phase)) * 0.05;
          /* در نمای دالان، رهگذرِ نزدیک دوربین پنهان می‌شود تا کادر را نپوشاند. */
          const inView = view.mode === 'alley'
            && Math.abs(walker.x - alleyX(view.alley)) < 1
            && Math.abs(walker.z - view.z) < 3;
          walker.node.visible = !inView;
        }
        pulses.forEach((ring, index) => { ring.material.opacity = 0.35 + Math.sin(time * 2.4 + index) * 0.3; });
      }
      renderer.render(scene, camera);
    }

    function loop() {
      if (!host.isConnected) { dispose(); return; }
      const now = performance.now();
      const delta = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!document.hidden) paint(delta);
      frame = requestAnimationFrame(loop);
    }

    const observer = new ResizeObserver(() => {
      width = stage.clientWidth || width;
      height = stage.clientHeight || height;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    });
    observer.observe(stage);

    function dispose() {
      controller.alive = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      scene.traverse((object) => {
        object.geometry?.dispose();
        const list = Array.isArray(object.material) ? object.material : [object.material];
        list.forEach((material) => {
          if (!material) return;
          material.map?.dispose();
          material.dispose();
        });
      });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    }
    controller.dispose = dispose;

    paint(0);
    frame = requestAnimationFrame(loop);
  }

  startScene().catch(() => showFallback());
  return controller;
}

function makePerson(THREE, scene, shirt) {
  const person = new THREE.Group();
  const pants = new THREE.MeshStandardMaterial({ color: '#3c4650', roughness: 0.85 });
  const body = new THREE.MeshStandardMaterial({ color: shirt, roughness: 0.85 });
  const skin = new THREE.MeshStandardMaterial({ color: '#c99b6a', roughness: 0.7 });
  const hatMat = new THREE.MeshStandardMaterial({ color: '#20262b', roughness: 0.85 });
  const legs = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.5, 4, 10), pants);
  legs.position.y = 0.45;
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.55, 4, 12), body);
  torso.position.y = 1.06;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), skin);
  head.position.y = 1.56;
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.18, 14), hatMat);
  hat.position.y = 1.74;
  person.add(legs, torso, head, hat);
  scene.add(person);
  return person;
}

function labelTexture(THREE, lines, background, foreground) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = foreground;
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 12, 488, 136);
  ctx.fillStyle = foreground;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, index) => {
    ctx.font = `bold ${index === 0 ? 44 : 30}px Tahoma, "Segoe UI", Arial, sans-serif`;
    ctx.fillText(line, 256, index === 0 ? 60 : 116);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
