/* صفحهٔ خوش‌آمد: صحنهٔ سه‌بعدی گذار از بازار سنتی به بازار هوشمند،
   خوش‌آمد صوتی فارسی و چند پرسش کوتاه برای شروع ثبت‌نام. */

const ROLE_KEY = 'bazaar-role';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let renderer = null;
let stageElement = null;
let sceneLinks = [];
let gridLines = null;
let morphTarget = 0;
let morphValue = 0;
let frameId = 0;
let stopListening = null;

function easeOut(t) {
  return 1 - Math.pow(1 - Math.min(Math.max(t, 0), 1), 3);
}

function pickFemaleVoice() {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  const persian = voices.filter((voice) => /fa|persian|farsi/i.test(`${voice.lang} ${voice.name}`));
  const female = persian.find((voice) => /female|زن|sara|dilara|leila|leyla|maryam|zahra|nazanin|homa|parisa|shiva|nava/i.test(voice.name));
  return female || persian[0] || null;
}

function speak(text) {
  return new Promise((resolve) => {
    if (!window.speechSynthesis || !text) { resolve(); return; }
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'fa-IR';
    utter.rate = 0.95;
    utter.pitch = 1.08;
    const voice = pickFemaleVoice();
    if (voice) utter.voice = voice;
    utter.onend = resolve;
    utter.onerror = resolve;
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utter);
    } catch {
      resolve();
    }
  });
}

function listen() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  return new Promise((resolve) => {
    if (!Recognition) { resolve({ error: 'unsupported' }); return; }
    const recognizer = new Recognition();
    recognizer.lang = 'fa-IR';
    recognizer.interimResults = false;
    recognizer.continuous = false;
    recognizer.maxAlternatives = 1;
    let heard = '';
    recognizer.onresult = (event) => {
      for (let i = 0; i < event.results.length; i += 1) heard += event.results[i][0].transcript;
    };
    recognizer.onerror = (event) => resolve({ error: event.error });
    recognizer.onend = () => resolve({ text: heard.trim() });
    try {
      recognizer.start();
    } catch {
      resolve({ error: 'start' });
    }
    stopListening = () => { try { recognizer.stop(); } catch { /* بی‌اهمیت */ } };
  });
}

/* ---------- صحنهٔ سه‌بعدی ---------- */

async function mountScene() {
  if (renderer) return true;
  const host = document.getElementById('welcomeStage');
  if (!host) return false;
  let THREE;
  try {
    THREE = await import('../vendor/three.module.min.js');
  } catch {
    return false;
  }
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  } catch {
    renderer = null;
    return false;
  }

  stageElement = host;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 60);
  camera.position.set(0, 2.5, 7.6);
  camera.lookAt(0, 0.1, 0);

  scene.add(new THREE.HemisphereLight(0xe7fff6, 0x0a2b25, 1.5));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
  keyLight.position.set(3, 6, 5);
  scene.add(keyLight);

  const warmColors = [0xd98b4a, 0xc9763a, 0xe3a25e, 0xb96f3c, 0xd98b4a, 0xc9763a];
  const coolColors = [0x147d68, 0x1c9a7e, 0x0f5c4d, 0x17836c, 0x147d68, 0x1c9a7e];
  const fromPositions = [
    [-2.1, 0.1, 0.6], [-0.6, 0.25, -0.5], [1.4, 0.1, 0.8],
    [0.3, 0.2, -1.2], [2.3, 0.15, -0.4], [-2.6, 0.3, -1.1]
  ];
  const toPositions = [
    [-1.5, 0, -0.8], [0, 0, -0.8], [1.5, 0, -0.8],
    [-1.5, 0, 0.8], [0, 0, 0.8], [1.5, 0, 0.8]
  ];

  const crates = [];
  for (let i = 0; i < 6; i += 1) {
    const body = new THREE.MeshStandardMaterial({ color: warmColors[i], roughness: 0.7 });
    const roof = new THREE.MeshStandardMaterial({ color: 0xb9703a, roughness: 0.8 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), body);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.78, 0.5, 4), roof);
    box.position.fromArray(fromPositions[i]);
    cap.position.set(0, 0.58, 0);
    cap.rotation.y = Math.PI / 4;
    box.add(cap);
    box.rotation.y = (i % 2 ? 1 : -1) * (0.35 + i * 0.08);
    scene.add(box);
    crates.push({
      box,
      body,
      roof,
      from: new THREE.Vector3().fromArray(fromPositions[i]),
      to: new THREE.Vector3().fromArray(toPositions[i]),
      warm: new THREE.Color(warmColors[i]),
      cool: new THREE.Color(coolColors[i]),
      warmRoof: new THREE.Color(0xb9703a),
      coolRoof: new THREE.Color(0x0c5f50)
    });
  }

  gridLines = new THREE.GridHelper(9, 9, 0x2f8f79, 0x1d6353);
  gridLines.material.transparent = true;
  gridLines.material.opacity = 0;
  gridLines.material.needsUpdate = true;
  gridLines.position.y = -0.45;
  scene.add(gridLines);

  const linkMaterial = new THREE.LineBasicMaterial({ color: 0x7fe6c9, transparent: true, opacity: 0 });
  const pairs = [[0, 1], [1, 2], [3, 4], [4, 5], [1, 4]];
  pairs.forEach(([a, b]) => {
    const geometry = new THREE.BufferGeometry().setFromPoints([crates[a].to, crates[b].to]);
    const line = new THREE.Line(geometry, linkMaterial.clone());
    scene.add(line);
    sceneLinks.push(line);
  });

  const clock = new THREE.Clock();
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function paint() {
    const time = clock.getElapsedTime();
    morphValue += (morphTarget - morphValue) * (still ? 1 : 0.05);
    const eased = easeOut(morphValue);
    crates.forEach((crate) => {
      crate.box.position.lerpVectors(crate.from, crate.to, eased);
      crate.box.rotation.y = (1 - eased) * 0.5;
      crate.body.color.lerpColors(crate.warm, crate.cool, eased);
      crate.roof.color.lerpColors(crate.warmRoof, crate.coolRoof, eased);
    });
    gridLines.material.opacity = Math.max(0, (eased - 0.4) * 0.6);
    sceneLinks.forEach((line) => {
      line.material.opacity = Math.max(0, (eased - 0.5) * 1.6);
    });
    const sway = still ? 0 : Math.sin(time * 0.18);
    camera.position.set(sway * 2.1, 2.5, 7.6);
    camera.lookAt(0, 0.1, 0);
    renderer.render(scene, camera);
  }

  function loop() {
    paint();
    frameId = requestAnimationFrame(loop);
  }
  loop();

  window.addEventListener('resize', () => {
    if (!renderer) return;
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  return true;
}

/* ---------- جریان خوش‌آمد ---------- */

export function initWelcome({ openAccount } = {}) {
  const layer = document.getElementById('welcomeLayer');
  if (!layer) return;

  const title = document.getElementById('welcomeTitle');
  const note = document.getElementById('welcomeNote');
  const status = document.getElementById('welcomeStatus');
  const actions = document.getElementById('welcomeActions');
  const skip = document.getElementById('welcomeSkip');
  const role = localStorage.getItem(ROLE_KEY);
  let profileName = '';
  let roleDone = false;
  let methodDone = false;

  function show(html) {
    actions.innerHTML = html;
  }

  function setStatus(text) {
    if (status) status.textContent = text || '';
  }

  function close() {
    if (stopListening) stopListening();
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    cancelAnimationFrame(frameId);
    layer.hidden = true;
    document.body.classList.remove('welcome-open');
    if (renderer) {
      renderer.dispose();
      renderer.domElement.remove();
      renderer = null;
    }
    morphTarget = 0;
    morphValue = 0;
  }

  function finish({ mode, name }) {
    close();
    if (openAccount) openAccount({ name: name || profileName, mode });
  }

  async function askRole(shouldSpeak = true) {
    roleDone = false;
    setStatus('');
    title.textContent = 'بازار هوشمند، شفاف و بی‌واسطه';
    note.textContent = 'تو خریدار هستی یا فروشنده؟ با دکمه انتخاب کن یا با صدا بگو.';
    show(`<div class="welcome-choices">
        <button class="welcome-btn" type="button" data-role="buyer">خریدار هستم</button>
        <button class="welcome-btn" type="button" data-role="seller">فروشنده هستم</button>
        <button class="welcome-btn welcome-btn-ghost" type="button" data-role-voice>با صدا بگو</button>
      </div>`);
    if (shouldSpeak) speak('شما خریدار هستید یا فروشنده؟');
    await delay(900);
    const answer = await listen();
    chooseRole(parseRole(answer.text), answer.error);
  }

  async function askMethod() {
    methodDone = false;
    setStatus('');
    title.textContent = 'ثبت‌نام را چطور کامل کنیم؟';
    note.textContent = 'صدا برای نام و راهنماست؛ ایمیل و رمز را باید تایپ کنی.';
    show(`<div class="welcome-choices">
        <button class="welcome-btn" type="button" data-method="text">متنی</button>
        <button class="welcome-btn welcome-btn-ghost" type="button" data-method="voice">با صدا</button>
      </div>`);
    speak('می‌خواهی ثبت‌نامت را به‌صورت صوتی تکمیل کنم یا ترجیح می‌دهی اطلاعاتت را متنی وارد کنی؟');
    await delay(900);
    const answer = await listen();
    chooseMethod(parseMethod(answer.text), answer.error);
  }

  async function askName() {
    setStatus('');
    title.textContent = 'نام یا نام کسب‌وکارت';
    note.textContent = 'نام را بگو؛ بعد ایمیل و رمز را در فرم تایپ می‌کنی.';
    show(`<div class="welcome-choices">
        <button class="welcome-btn" type="button" data-name-retry>دوباره بگو</button>
        <button class="welcome-btn welcome-btn-ghost" type="button" data-name-skip>خودم می‌نویسم</button>
      </div>`);
    speak('نام یا نام کسب‌وکارت را بگو.');
    await delay(900);
    const answer = await listen();
    if (answer.text) {
      profileName = answer.text;
      note.textContent = `نام ثبت شد: ${profileName}`;
      show(`<div class="welcome-choices">
          <button class="welcome-btn" type="button" data-finish>ادامه در فرم</button>
          <button class="welcome-btn welcome-btn-ghost" type="button" data-name-retry>دوباره بگو</button>
        </div>`);
      speak(`نام ثبت شد: ${profileName}. حالا ایمیل و رمز عبور را در فرم تایپ کن.`);
    } else {
      setStatus('نام را نشنیدم. می‌توانی دوباره بگویی یا خودت در فرم بنویسی.');
    }
  }

  async function chooseRole(nextRole, error) {
    if (roleDone) return;
    if (!nextRole) {
      if (error === 'unsupported' || error === 'not-allowed' || error === 'service-not-allowed') {
        setStatus('میکروفن در دسترس نیست؛ با دکمه‌های خریدار یا فروشنده انتخاب کن.');
      } else {
        setStatus('متوجه نشدم؛ دکمه‌ها را بزن یا دوباره با صدا بگو.');
      }
      return;
    }
    roleDone = true;
    if (stopListening) stopListening();
    localStorage.setItem(ROLE_KEY, nextRole);
    const label = nextRole === 'seller' ? 'فروشنده' : 'خریدار';
    speak(`عالی، تو ${label} هستی.`);
    askMethod();
  }

  async function chooseMethod(method, error) {
    if (methodDone) return;
    if (method === 'text') {
      methodDone = true;
      if (stopListening) stopListening();
      finish({ mode: 'text' });
      return;
    }
    if (method === 'voice') {
      methodDone = true;
      if (stopListening) stopListening();
      askName();
      return;
    }
    if (error === 'unsupported' || error === 'not-allowed' || error === 'service-not-allowed') {
      setStatus('میکروفن در دسترس نیست؛ دکمهٔ «متنی» را بزن.');
      return;
    }
    setStatus('دقیق نفهمیدم؛ «با صدا» یا «متنی» را انتخاب کن.');
  }

  layer.addEventListener('click', (event) => {
    const roleButton = event.target.closest('[data-role]');
    if (roleButton) { chooseRole(roleButton.dataset.role); return; }
    const roleVoice = event.target.closest('[data-role-voice]');
    if (roleVoice) { askRole(); return; }
    const methodButton = event.target.closest('[data-method]');
    if (methodButton) { chooseMethod(methodButton.dataset.method); return; }
    if (event.target.closest('[data-name-retry]')) { askName(); return; }
    if (event.target.closest('[data-name-skip]')) { finish({ mode: 'text' }); return; }
    if (event.target.closest('[data-finish]')) { finish({ mode: 'voice', name: profileName }); return; }
    if (event.target.closest('[data-start]')) beginIntro();
  });

  skip.addEventListener('click', () => close());

  let introStarted = false;

  function beginIntro() {
    if (introStarted || layer.hidden) return;
    introStarted = true;
    show('<p class="welcome-loading">بازار سنتی در حال تبدیل به بازار هوشمند است…</p>');
    morphTarget = 1;
    setStatus('');
    title.textContent = 'بازار هوشمند، شفاف و بی‌واسطه';
    note.textContent = 'اگر صدا پخش نشد، یعنی مرورگر اجازهٔ صدا یا میکروفن نداده؛ با دکمه‌ها ادامه بده.';
    const greeting = speak('به اپلیکیشن بازار هوشمند خوش آمدید. من دستیار صوتی اپلیکیشن هوشمند بازار هستم. شما خریدار هستید یا فروشنده؟');
    Promise.race([
      Promise.all([greeting, delay(2600)]),
      delay(12000)
    ]).then(() => askRole(false));
  }

  const startOnFirstTouch = (event) => {
    if (event.target.closest('#welcomeSkip')) return;
    beginIntro();
    window.removeEventListener('pointerdown', startOnFirstTouch, true);
    window.removeEventListener('keydown', startOnFirstTouch, true);
  };
  window.addEventListener('pointerdown', startOnFirstTouch, true);
  window.addEventListener('keydown', startOnFirstTouch, true);

  async function start() {
    layer.hidden = false;
    document.body.classList.add('welcome-open');
    mountScene();
    setStatus('');
    title.textContent = 'از بازار سنتی تا بازار هوشمند';
    note.textContent = 'بازار شلوغ و سنتی، آرام‌آرام به بازاری مرتب و هوشمند تبدیل می‌شود. صدا با اولین لمس پخش می‌شود.';
    show(`<div class="welcome-choices">
        <button class="welcome-btn" type="button" data-start>شروع با صدا</button>
      </div>
      <p class="welcome-hint">${role ? 'خوش برگشتی؛ می‌توانی مستقیم وارد شوی.' : 'هر جای صفحه را لمس کن تا خوش‌آمد پخش شود؛ یا دکمهٔ «شروع با صدا» را بزن.'}</p>`);
  }

  start();
}

function parseRole(text) {
  const said = String(text || '');
  if (said.includes('فروش') || said.includes('بفروش')) return 'seller';
  if (said.includes('خرید')) return 'buyer';
  return '';
}

function parseMethod(text) {
  const said = String(text || '');
  if (said.includes('صدا') || said.includes('حرف')) return 'voice';
  if (said.includes('متن') || said.includes('تایپ')) return 'text';
  return '';
}
