/* صفحهٔ شروع: خوش‌آمدگویی نام‌دار (مثل «خدا برکت بده بهت محسن آقا»، از داشبورد قابل ویرایش)،
   یادداشت روزانهٔ چرخشی و صحنهٔ سه‌بعدی حجرهٔ همین فروشنده در بازار سنتی. اگر فروشنده هنوز
   حجره ندارد، صفحه اطلاعات کوتاه حجره را می‌خواهد تا آن را روی نقشهٔ بازار راه‌اندازی کند.
   مشتریِ خریدار پشت در حجره ایستاده و درخواستش را در باکس ابری بیان می‌کند؛ با لمس آن،
   پنل پیشنهاد قیمت باز می‌شود تا فروشنده ادامهٔ مراحل فروش را دنبال کند.
   راهنمای صوتی و ثبت‌نام هم با دکمهٔ «راهنمای صوتی و ثبت‌نام» کار می‌کند. */

import { api, HOME_DEFAULT } from './api.js';
import { mountBazaarScene } from './bazaar.js';

const ROLE_KEY = 'bazaar-role';
const GREETED_KEY = 'bazaar-greeted-for';
let homeConfig = null;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const faNumber = (n) => new Intl.NumberFormat('fa-IR').format(Number(n) || 0);
const AMP = String.fromCharCode(38);
const ESCAPE_MAP = { '&': `${AMP}amp;`, '<': `${AMP}lt;`, '>': `${AMP}gt;`, '"': `${AMP}quot;`, "'": `${AMP}#39;` };
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPE_MAP[c] || c);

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

/* ---------- دادهٔ صفحهٔ شروع: تنظیم داشبودنی + حجرهٔ فروشنده ---------- */

function familyName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

/* خوش‌آمدگویی: بعد از ثبت هر کالای تازه، در بازشدن بعدی اپ یک‌بار نشان داده می‌شود.
   تصمیم برای هر نشست یک‌بار گرفته می‌شود تا با رندرهای بعدی پیام نپرد. */
const greetingDecision = {};
function greetingFor(snap) {
  const cfg = homeConfig?.greeting;
  if (!cfg || cfg.enabled === false) return '';
  const user = snap.user;
  if (!user?.name) return '';
  const mine = snap.listings.filter((item) => item.ownerId === user.id && item.createdAt);
  if (!mine.length) return '';
  const lastListing = mine.reduce((latest, item) => (item.createdAt > latest ? item.createdAt : latest), '');
  if (!(user.id in greetingDecision)) {
    let seen = {};
    try { seen = JSON.parse(localStorage.getItem(GREETED_KEY) || '{}') || {}; } catch { seen = {}; }
    const fresh = seen[user.id] !== lastListing;
    greetingDecision[user.id] = fresh;
    if (fresh) {
      try { localStorage.setItem(GREETED_KEY, JSON.stringify({ ...seen, [user.id]: lastListing })); } catch { /* بی‌اهمیت */ }
    }
  }
  if (!greetingDecision[user.id]) return '';
  const template = String(cfg.template || HOME_DEFAULT.greeting.template);
  const firstName = String(user.name).trim().split(/\s+/)[0] || user.name;
  return template.replace('{name}', firstName);
}

function dailyNoteText() {
  const notes = homeConfig?.dailyNotes;
  if (!Array.isArray(notes) || !notes.length) return '';
  const day = Math.floor(Date.now() / 86400000);
  return String(notes[day % notes.length]);
}

/* مشتری‌های پشت در: خریدارانی که برای دستهٔ کالاهای همین فروشنده درخواست ثبت کرده‌اند. */
function customersFor(snap) {
  const userId = snap.user?.id;
  if (!userId) return [];
  const categories = new Set(snap.listings.filter((item) => item.ownerId === userId).map((item) => item.category));
  if (!categories.size) return [];
  return (snap.requests || [])
    .filter((req) => req.buyerId && req.buyerId !== userId && categories.has(req.category))
    .slice(0, 3)
    .map((req) => ({
      id: req.id,
      title: escapeHtml(req.title),
      line: `${faNumber(req.quantity)} ${escapeHtml(req.unit || 'عدد')}`
        + (req.budget != null ? ` · اگر به قیمت ${faNumber(req.budget)} تومان بهم بدی` : ''),
      buyer: `خریدار: ${escapeHtml(req.buyerName || 'بازار')}`
    }));
}

export function initWelcome({ openAccount, openEntry, openSell, openStallSetup, openMarketMap, getSnapshot } = {}) {
  const layer = document.getElementById('welcomeLayer');
  if (!layer) return;

  const stage = document.getElementById('welcomeStage');
  const title = document.getElementById('welcomeTitle');
  const note = document.getElementById('welcomeNote');
  const greeting = document.getElementById('welcomeGreeting');
  const daily = document.getElementById('welcomeDailyNote');
  const status = document.getElementById('welcomeStatus');
  const actions = document.getElementById('welcomeActions');
  const skip = document.getElementById('welcomeSkip');
  const role = localStorage.getItem(ROLE_KEY);
  let bazaar = null;
  let mountedKey = null;
  let profileName = '';
  let roleDone = false;
  let methodDone = false;
  let introStarted = false;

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
    bazaar?.dispose();
    bazaar = null;
    mountedKey = null;
  }

  function finish({ mode, name }) {
    close();
    if (openAccount) openAccount({ name: name || profileName, mode });
  }

  /* کلید صحنه: اگر کاربر، پالت یا حجره عوض شود، صحنه از نو ساخته می‌شود. */
  function sceneKey(snap) {
    return JSON.stringify([
      snap.user?.id || null,
      homeConfig?.bazaar || null,
      snap.stall ? [snap.stall.ownerName, snap.stall.productTitle, snap.stall.accent, snap.stall.productPhoto] : null
    ]);
  }

  function mountScene(snap, customers) {
    const stall = snap.stall;
    const ownFamily = snap.user?.name ? familyName(snap.user.name) : '';
    const signText = stall ? `حجره ${stall.ownerName}` : ownFamily ? `حجره ${ownFamily}` : 'بازار هوشمند';
    bazaar = mountBazaarScene(stage, {
      signText,
      customers,
      palette: { ...(homeConfig?.bazaar || {}), ...(stall ? { accent: stall.accent } : {}) },
      poster: stall ? { title: stall.productTitle, photo: stall.productPhoto } : null,
      onCustomerTap: (id) => { close(); if (openSell) openSell(id); }
    });
    mountedKey = sceneKey(snap);
  }

  function paintStart() {
    const snap = getSnapshot ? getSnapshot() : { user: null, listings: [], requests: [], stall: null };
    const greetingText = greetingFor(snap);
    if (greeting) { greeting.hidden = !greetingText; greeting.textContent = greetingText; }
    const noteText = dailyNoteText();
    if (daily) { daily.hidden = !noteText; daily.textContent = noteText; }
    const customers = customersFor(snap);
    if (bazaar && mountedKey === sceneKey(snap)) {
      bazaar.setCustomers(customers);
    } else {
      bazaar?.dispose();
      mountScene(snap, customers);
    }
    if (snap.user && snap.stall) {
      title.textContent = `حجرهٔ ${snap.stall.ownerName} در بازار هوشمند`;
      note.textContent = customers.length
        ? `${faNumber(customers.length)} مشتری پشت در حجره منتظرند؛ روی باکس ابری بزن تا وارد پنل فروش شوی.`
        : 'حجره‌ات باز است؛ کالای تازه ثبت کن یا جای حجره‌ات را روی نقشه ببین.';
      show(`<div class="welcome-choices">
          <button class="welcome-btn" type="button" data-quick="listing">＋ ثبت کالا</button>
          <button class="welcome-btn welcome-btn-ghost" type="button" data-map>نقشهٔ بازار</button>
          <button class="welcome-btn welcome-btn-ghost" type="button" data-view="market">ورود به بازار</button>
        </div>
        <p class="welcome-hint">${role ? 'خوش برگشتی؛ می‌توانی مستقیم وارد شوی.' : 'هر خریداری که درخواستت را ببیند، پشت در حجره‌ات می‌ایستد.'}</p>`);
    } else if (snap.user) {
      title.textContent = 'حجره‌ات را در بازار هوشمند راه‌اندازی کنیم؟';
      note.textContent = 'چند اطلاعات کوتاه بده: نام حجره، کالای اصلی و جای حجره روی نقشهٔ بازار. بعد از آن، خریداران پشت در حجره‌ات می‌ایستند.';
      show(`<div class="welcome-choices">
          <button class="welcome-btn" type="button" data-stall-setup>راه‌اندازی حجره‌ام</button>
          <button class="welcome-btn welcome-btn-ghost" type="button" data-map>نقشهٔ بازار</button>
        </div>
        <p class="welcome-hint">${role ? 'خوش برگشتی؛ حجره‌ات هنوز راه‌اندازی نشده است.' : 'اولین بار است؛ اطلاعات حجره‌ات را بده تا برایت بسازم.'}</p>`);
    } else {
      title.textContent = 'از بازار سنتی تا بازار هوشمند';
      note.textContent = 'بازار شلوغ و سنتی، آرام‌آرام به بازاری مرتب و هوشمند تبدیل می‌شود؛ حجره، تابلو و خریداران را تماشا کن.';
      show(`<div class="welcome-choices">
          <button class="welcome-btn" type="button" data-view="account">ورود / ساخت حساب</button>
          <button class="welcome-btn welcome-btn-ghost" type="button" data-map>نقشهٔ بازار</button>
        </div>
        <p class="welcome-hint">مهمانی؛ برای ساختن حجره و دیدن خریداران وارد حساب شو.</p>
        <button class="welcome-link" type="button" data-start>راهنمای صوتی و ثبت‌نام</button>`);
    }
  }

  function loadConfig() {
    return api.getHomeConfig()
      .then((config) => { homeConfig = config || homeConfig; return homeConfig; })
      .catch(() => null);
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
    const quick = event.target.closest('[data-quick]');
    if (quick) { close(); if (openEntry) openEntry(quick.dataset.quick); return; }
    const stallSetup = event.target.closest('[data-stall-setup]');
    if (stallSetup) { close(); if (openStallSetup) openStallSetup(); return; }
    const map = event.target.closest('[data-map]');
    if (map) { close(); if (openMarketMap) openMarketMap(); return; }
    const enter = event.target.closest('[data-welcome-enter]');
    if (enter) { close(); return; }
    /* پیوندهای نما (حساب، بازار) اول لایهٔ شروع را می‌بندند؛ خود کلیک به نویگیشن اصلی می‌رسد. */
    const viewLink = event.target.closest('[data-view]');
    if (viewLink) { close(); return; }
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
    setStatus('');
    title.textContent = 'بازار هوشمند، شفاف و بی‌واسطه';
    note.textContent = 'اگر صدا پخش نشد، یعنی مرورگر اجازهٔ صدا یا میکروفن نداده؛ با دکمه‌ها ادامه بده.';
    const voiceIntro = speak('به اپلیکیشن بازار هوشمند خوش آمدید. من دستیار صوتی اپلیکیشن هوشمند بازار هستم. شما خریدار هستید یا فروشنده؟');
    Promise.race([
      Promise.all([voiceIntro, delay(2600)]),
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

  /* دادهٔ تازه (ورود کاربر، کالای تازه، حجرهٔ تازه) صحنه و متن‌ها را به‌روز می‌کند. */
  window.addEventListener('bazaar-welcome-data', () => {
    if (layer.hidden) return;
    paintStart();
  });

  function start() {
    layer.hidden = false;
    document.body.classList.add('welcome-open');
    paintStart();
    loadConfig().then(() => paintStart());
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
