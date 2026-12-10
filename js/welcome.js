/* صفحهٔ اول: همان صحنهٔ سه‌بعدی اتم با عکس‌های واقعی کالاها که در صفحهٔ خانه است،
   خوش‌آمد صوتی فارسی و چند پرسش کوتاه برای شروع ثبت‌نام. */

import { mountHeroScene, unmountHeroScene } from './scene.js';

const ROLE_KEY = 'bazaar-role';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let stopListening = null;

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

export function initWelcome({ openAccount } = {}) {
  const layer = document.getElementById('welcomeLayer');
  if (!layer) return;

  const stage = document.getElementById('welcomeStage');
  const title = document.getElementById('welcomeTitle');
  const note = document.getElementById('welcomeNote');
  const status = document.getElementById('welcomeStatus');
  const actions = document.getElementById('welcomeActions');
  const skip = document.getElementById('welcomeSkip');
  const role = localStorage.getItem(ROLE_KEY);
  let profileName = '';
  let roleDone = false;
  let methodDone = false;
  let introStarted = false;
  let hero = null;

  function show(html) {
    actions.innerHTML = html;
  }

  function setStatus(text) {
    if (status) status.textContent = text || '';
  }

  function close() {
    if (stopListening) stopListening();
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    layer.hidden = true;
    document.body.classList.remove('welcome-open');
    unmountHeroScene('welcomeStage');
    hero = null;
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

  function chooseRole(nextRole, error) {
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

  function chooseMethod(method, error) {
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

  function beginIntro() {
    if (introStarted || layer.hidden) return;
    introStarted = true;
    show('<p class="welcome-loading">بازار سنتی در حال تبدیل به بازار هوشمند است…</p>');
    hero?.expand();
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

  function start() {
    layer.hidden = false;
    document.body.classList.add('welcome-open');
    hero = mountHeroScene(stage, { intro: true });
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
