/* Мои слова — 10 своих слов в день */
(function () {
  'use strict';

  const TOPICS = ['Тело', 'Травмы и здоровье', 'Характер и эмоции', 'Фразовые глаголы', 'Грузовик и дорога', 'Холодильное дело', 'Инструменты', 'Слова с уроков', 'Мои слова'];
  // этапы: тип упражнения (0 выбор, 1 буквы, 2 на слух, 3 написать) и дни до следующего теста после верного ответа
  const STAGE_TYPES = [0, 1, 1, 3, 3, 2, 3];
  const FINAL_STAGE = 6;
  const GAPS = [1, 1, 1, 2, 2, 3, 14, 30];
  const LAST_STAGE = 8;
  const STAGE_NAMES = ['выбрать перевод', 'собрать из букв', 'собрать из букв ещё раз', 'написать по переводу', 'написать по переводу ещё раз', 'услышать и написать', 'итоговый тест', 'повторение', 'повторение'];
  const OLD_TO_NEW = { 0: 0, 1: 1, 2: 3, 3: 6, 4: 7, 5: 8 };

  const S = { code: null, words: [], settings: {}, tab: 'today', flow: null };
  const $app = document.getElementById('app');
  const $nav = document.getElementById('nav');
  const $sheet = document.getElementById('sheet');
  const $toast = document.getElementById('toast');

  // ---------- utils ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => ymd(new Date());
  const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); const t = new Date(y, m - 1, d + n); return ymd(t); };
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const norm = (s) => String(s || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[.!?,]/g, '').replace(/\s+/g, ' ').trim();
  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const WD = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  function plural(n, a, b, c) { const m = n % 10, h = n % 100; if (m === 1 && h !== 11) return a; if (m >= 2 && m <= 4 && (h < 10 || h >= 20)) return b; return c; }
  function toast(msg) { $toast.textContent = msg; $toast.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => $toast.classList.remove('show'), 2400); }
  const ICON = {
    sound: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  };

  // ---------- api ----------
  // Всё хранится в памяти телефона (store.js), сервер не нужен.
  async function api(path, opts = {}) {
    const o = { ...opts, body: opts.body ? JSON.parse(JSON.stringify(opts.body)) : undefined };
    return window.LocalStore.handle(path, o);
  }
  let saveTimer = null;
  function saveSettings() { clearTimeout(saveTimer); saveTimer = setTimeout(() => api('/api/settings', { method: 'PUT', body: S.settings }).catch(() => toast('Не удалось сохранить')), 400); }
  async function saveWord(w, fields) {
    const body = {}; fields.forEach((k) => (body[k] = w[k]));
    try { await api('/api/words/' + w.id, { method: 'PUT', body }); } catch (e) { toast('Не удалось сохранить'); }
  }
  function applyState(d) {
    S.words = d.words || []; S.settings = d.settings || {}; S.settings.history = S.settings.history || {};
    if (!S.settings.stages_v2) {
      S.words.forEach((w) => { if (w.status === 'learning') { const n = OLD_TO_NEW[w.stage] ?? w.stage; if (n !== w.stage) { w.stage = n; saveWord(w, ['stage']); } } });
      S.settings.stages_v2 = true; saveSettings();
    }
  }

  // ---------- audio ----------
  let currentAudio = null;
  const MALE = /(aaron|daniel|arthur|fred|alex|tom|gordon|rishi|evan|nathan|reed|oliver|male|guy|david|mark|james)/i;
  function enVoices() { return ('speechSynthesis' in window ? speechSynthesis.getVoices() : []).filter((x) => /^en/i.test(x.lang)); }
  function pickVoice() {
    const vs = enVoices(); if (!vs.length) return null;
    const want = S.settings.voice;
    if (want) { const v = vs.find((x) => x.name === want); if (v) return v; }
    const male = (l) => vs.find((x) => MALE.test(x.name) && (!l || x.lang.replace('_', '-') === l));
    return male('en-US') || male('en-GB') || male() || vs.find((x) => x.lang.replace('_', '-') === 'en-US') || vs[0];
  }
  function speakTTS(text, rate = 0.85) {
    return new Promise((resolve) => {
      if (!('speechSynthesis' in window)) return resolve();
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = rate;
      const v = pickVoice();
      if (v) { u.voice = v; u.lang = v.lang; }
      u.onend = resolve; u.onerror = resolve; speechSynthesis.speak(u);
      setTimeout(resolve, 4000);
    });
  }
  function play(w) {
    return new Promise((resolve) => {
      if (currentAudio) { currentAudio.pause(); currentAudio = null; }
      if (w.audio) {
        const a = new Audio(w.audio); currentAudio = a;
        let fell = false; const fall = () => { if (fell) return; fell = true; speakTTS(w.word).then(resolve); };
        a.onended = resolve; a.onerror = fall;
        a.play().catch(fall);
        setTimeout(resolve, 5000);
      } else speakTTS(w.word).then(resolve);
    });
  }
  if ('speechSynthesis' in window) speechSynthesis.getVoices();

  // ---------- learning logic ----------
  const byId = (id) => S.words.find((w) => w.id === id);
  const dueWords = () => { const t = today(); return S.words.filter((w) => w.status === 'learning' && w.due && w.due <= t && w.last_test !== t); };
  const todayList = () => (S.settings.today && S.settings.today.date === today() ? S.settings.today.ids.map(byId).filter(Boolean) : []);
  const dailyN = () => (S.settings.daily || 10) + ((S.settings.today && S.settings.today.date === today() && S.settings.today.extra) || 0);
  function newPool(strict) {
    const topic = S.settings.topic || 'all';
    const skip = (S.settings.today && S.settings.today.date === today() && S.settings.today.skipped) || [];
    let pool = S.words.filter((w) => w.status === 'new' && !skip.includes(w.id));
    if (topic !== 'all') {
      let p = pool.filter((w) => w.topic === topic);
      if (!p.length && strict && skip.length) { unskip(topic); p = S.words.filter((w) => w.status === 'new' && w.topic === topic); saveSettings(); }
      if (p.length || strict) pool = p;
    }
    return pool.sort((a, b) => (a.ord - b.ord) || (a.id - b.id));
  }
  function streak() {
    const h = S.settings.history || {}; let d = today(); let n = 0;
    if (!h[d]) d = addDays(d, -1);
    while (h[d]) { n++; d = addDays(d, -1); }
    return n;
  }
  function markActivity() { const t = today(); S.settings.history[t] = (S.settings.history[t] || 0) + 1; saveSettings(); }
  function testTypeFor(w) {
    if (w.stage <= FINAL_STAGE) return STAGE_TYPES[w.stage];
    return [0, 1, 2, 3][Math.floor(Math.random() * 4)];
  }
  function grade(w, ok) {
    const t = today();
    w.last_test = t;
    if (ok) {
      w.right_n = (w.right_n || 0) + 1;
      if (w.stage >= LAST_STAGE) { w.status = 'done'; w.due = ''; }
      else { w.due = addDays(t, GAPS[w.stage]); w.stage += 1; }
    } else {
      w.wrong_n = (w.wrong_n || 0) + 1;
      if (w.stage > FINAL_STAGE) w.stage = FINAL_STAGE;
      w.due = addDays(t, 1);
    }
    saveWord(w, ['status', 'stage', 'due', 'last_test', 'right_n', 'wrong_n']);
    markActivity();
  }

  // ---------- render root ----------
  function setTab(t) { S.tab = t; S.flow = null; render(); window.scrollTo(0, 0); }
  $nav.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
  function render() {
    if (!S.code) return renderLogin();
    if (S.flow) { $nav.hidden = true; $app.classList.add('full'); return S.flow.render(); }
    $nav.hidden = false; $app.classList.remove('full');
    $nav.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === S.tab));
    ({ today: renderToday, dict: renderDict, progress: renderProgress, more: renderMore })[S.tab]();
  }

  // ---------- login ----------
  function renderLogin() {
    $nav.hidden = true; $app.classList.add('full');
    $app.innerHTML = `
      <section class="login">
        <div class="logo" aria-hidden="true">10</div>
        <h1>Мои слова</h1>
        <p class="muted">Десять своих слов в день. Слова и прогресс хранятся под твоим личным кодом, поэтому на новом телефоне достаточно ввести тот же код.</p>
        <label class="field"><span>Личный код (не короче 4 символов)</span>
          <input id="code" class="input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="например, destiny58"></label>
        <div class="row wrap">
          <button id="enter" class="btn btn-primary">Войти</button>
          <button id="create" class="btn btn-ghost">Создать новый</button>
        </div>
        <p class="muted small" style="margin-top:var(--space-6)">Запиши код где-нибудь. Без него слова на сервере не найти, останется только файл резервной копии.</p>
      </section>`;
    const go = async (create) => {
      const code = document.getElementById('code').value.trim();
      if (code.length < 4) return toast('Код должен быть не короче 4 символов');
      try {
        S.code = code; const d = await api('/api/login', { method: 'POST', body: { code, create } });
        applyState(d); if (S.settings.code_hint !== code) { S.settings.code_hint = code; saveSettings(); } S.tab = 'today'; render();
        toast(d.created ? 'Готово. Стартовый словарь загружен.' : 'С возвращением');
      } catch (e) {
        S.code = null;
        toast(e.status === 404 ? 'Такого кода нет. Нажми «Создать новый».' : e.message);
      }
    };
    document.getElementById('enter').onclick = () => go(false);
    document.getElementById('create').onclick = () => go(true);
    document.getElementById('code').onkeydown = (e) => { if (e.key === 'Enter') go(false); };
  }

  // ---------- today ----------
  function renderToday() {
    const d = new Date();
    const list = todayList();
    const due = dueWords();
    const listDueToday = list.filter((w) => due.includes(w));
    const otherDue = due.filter((w) => !list.includes(w));
    const pool = newPool();
    const st = streak();
    const lastExp = S.settings.last_export;
    const needBackup = !lastExp || lastExp <= addDays(today(), -7);
    const learned = S.words.filter((w) => w.status === 'done').length;

    let newCard;
    if (!list.length) {
      newCard = pool.length
        ? `<div class="card hero"><h2>Новые слова на сегодня</h2><p>Посмотри карточки: известные слова пропусти, остальные возьми в работу. Наберётся ${dailyN()}.</p>
           <button class="btn btn-primary btn-block" data-act="pick">Выбрать слова</button></div>`
        : `<div class="card"><h2>Новые слова закончились</h2><p>Добавь свои слова в словаре или загрузи список с урока.</p><button class="btn btn-soft" data-act="dict">Открыть словарь</button></div>`;
    } else {
      newCard = `<div class="card hero"><h2>Слова дня: ${list.length}</h2>
        <p>${listDueToday.length ? 'Послушай их, а потом пройди первый тест.' : 'Первый тест по ним пройден. Завтра будет следующий.'}</p>
        <div class="row wrap"><button class="btn btn-primary" data-act="review">Посмотреть слова</button>
        ${pool.length ? `<button class="btn btn-ghost" data-act="${list.length < dailyN() ? 'pick' : 'more'}" style="background:transparent;color:#fff;border-color:oklch(0.7 0.04 240)">${list.length < dailyN() ? 'Добрать' : 'Ещё 5 слов'}</button>` : ''}</div></div>`;
    }
    const testCard = due.length
      ? `<div class="card"><div class="row between"><div><h2>Тесты на сегодня</h2><p style="margin:0">${due.length} ${plural(due.length, 'слово', 'слова', 'слов')}${otherDue.length && listDueToday.length ? `: ${listDueToday.length} новых и ${otherDue.length} на повторение` : ''}</p></div><div class="big">${due.length}</div></div>
         <button class="btn btn-primary btn-block" style="margin-top:var(--space-4)" data-act="tests">Начать тесты</button></div>`
      : `<div class="card"><h2>Тесты на сегодня</h2><p style="margin:0">${S.words.some((w) => w.status === 'learning') ? 'На сегодня всё пройдено. Следующие тесты появятся завтра.' : 'Тесты появятся, когда ты возьмёшь слова в работу.'}</p></div>`;
    const trainable = S.words.filter((w) => w.status === 'done' || (w.status === 'learning' && w.stage >= 1));
    const mist = todayMistakes();
    const mistCard = mist.length ? `<div class="card"><div class="row between"><div><h2>Ошибки за сегодня</h2><p style="margin:0">${mist.map((w) => esc(w.word)).join(', ')}</p></div><div class="big">${mist.length}</div></div>
      <p class="xs muted" style="margin:var(--space-2) 0 0">Слова идут по кругу, пока на каждое не ответишь правильно. На расписание не влияет.</p>
      <button class="btn btn-primary btn-block" style="margin-top:var(--space-4)" data-act="extra">Дополнительная тренировка</button></div>` : '';
    const trainCard = `<div class="card"><h2>Тренировка</h2><p>Смешанные тесты по словам, которые уже в работе. На расписание не влияет.</p>
      <button class="btn btn-soft" data-act="train" ${trainable.length < 4 ? 'disabled' : ''}>Потренироваться</button>${trainable.length < 4 ? '<div class="xs muted" style="margin-top:var(--space-2)">Откроется, когда слов в работе станет больше.</div>' : ''}</div>`;

    $app.innerHTML = `
      <header class="top"><div><h1>Сегодня</h1><div class="sub">${WD[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} · выучено ${learned}</div></div>
      ${st ? `<span class="streak">${st} ${plural(st, 'день', 'дня', 'дней')} подряд</span>` : ''}</header>
      ${needBackup ? `<div class="banner"><span>${lastExp ? 'Резервной копии больше недели.' : 'Резервной копии ещё нет.'} Сохрани слова в файл.</span><button class="btn btn-ghost" data-act="backup" style="min-height:40px">Сохранить</button></div>` : ''}
      ${newCard}${testCard}${mistCard}${trainCard}`;
    $app.onclick = (e) => {
      const a = e.target.closest('[data-act]'); if (!a) return;
      const act = a.dataset.act;
      if (act === 'pick') startPick();
      else if (act === 'more') { S.settings.today.extra = (S.settings.today.extra || 0) + 5; saveSettings(); startPick(); }
      else if (act === 'review') startReview(todayList());
      else if (act === 'tests') startTests(dueWords(), false);
      else if (act === 'train') startTests(shuffle(trainable).slice(0, 10), true);
      else if (act === 'extra') startTests(todayMistakes(), true, true);
      else if (act === 'dict') setTab('dict');
      else if (act === 'backup') exportBackup();
    };
  }

  // ---------- pick new words (carousel) ----------
  function startPick() {
    const t = today();
    if (!S.settings.today || S.settings.today.date !== t) S.settings.today = { date: t, ids: [] };
    let queue = newPool(true);
    let i = 0;
    const pickTopics = () => TOPICS.concat([...new Set(S.words.map((w) => w.topic))].filter((t) => !TOPICS.includes(t))).filter((t) => S.words.some((w) => w.topic === t && w.status === 'new'));
    S.flow = {
      render() {
        const chosen = S.settings.today.ids.length;
        const need = dailyN();
        const w = queue[i];
        const chipsHtml = `<div class="chips" style="margin-bottom:var(--space-3)"><button class="fchip ${(S.settings.topic || 'all') === 'all' ? 'on' : ''}" data-ptopic="all">Все</button>${pickTopics().map((t) => `<button class="fchip ${S.settings.topic === t ? 'on' : ''}" data-ptopic="${esc(t)}">${esc(t)} · ${S.words.filter((w) => w.topic === t && w.status === 'new').length}</button>`).join('')}</div>`;
        if (!w && chosen < need && (S.settings.topic || 'all') !== 'all') {
          $app.innerHTML = `<div class="flow-top"><button class="icon-btn" data-act="close" aria-label="Закрыть">${ICON.close}</button>
            <div class="bar"><i style="width:${(chosen / need) * 100}%"></i></div><div class="count">${chosen} / ${need}</div></div>${chipsHtml}
            <div class="card"><h2>В теме «${esc(S.settings.topic)}» новых слов больше нет</h2><p>Слова, на которых ты нажал «Не сегодня», отложены до завтра. Можно вернуть их кнопкой ниже или выбрать другую тему.</p>
            ${(() => { const sk = ((S.settings.today && S.settings.today.skipped) || []).filter((id) => byId(id)?.topic === S.settings.topic && byId(id)?.status === 'new').length; return sk ? `<button class="btn btn-primary btn-block" data-act="unskip" style="margin-bottom:var(--space-3)">Показать отложенные слова (${sk})</button>` : ''; })()}
            ${chosen ? '<button class="btn btn-soft btn-block" data-act="finish">Готово, к словам дня</button>' : ''}</div>`;
          $app.onclick = (e) => {
            const pt = e.target.closest('[data-ptopic]');
            if (pt) { S.settings.topic = pt.dataset.ptopic; unskip(S.settings.topic); saveSettings(); queue = newPool(true); i = 0; this.render(); return; }
            const a = e.target.closest('[data-act]'); if (!a) return;
            if (a.dataset.act === 'unskip') { unskip(S.settings.topic); saveSettings(); queue = newPool(true); i = 0; this.render(); return; }
            S.flow = null; saveSettings();
            if (a.dataset.act === 'finish') startReview(todayList()); else render();
          };
          return;
        }
        if (!w || chosen >= need) { S.flow = null; saveSettings(); return chosen ? startReview(todayList()) : render(); }
        $app.innerHTML = `
          <div class="flow-top"><button class="icon-btn" data-act="close" aria-label="Закрыть">${ICON.close}</button>
            <div class="bar"><i style="width:${(chosen / need) * 100}%"></i></div><div class="count">${chosen} / ${need}</div></div>
          ${chipsHtml}
          <article class="wcard swipe" id="swc">
            <span class="chip">${esc(w.topic)}</span>
            <div class="word">${esc(w.word)}</div>
            <div class="ipa">${esc(w.ipa)}</div>
            <div class="tr">${esc(w.translation)}</div>
            <button class="icon-btn lg" data-act="play" aria-label="Послушать">${ICON.sound}</button>
          </article>
          <div class="choice-row three">
            <button class="btn btn-ghost" data-act="known">Уже знаю</button>
            <button class="btn btn-ghost" data-act="skip">Не сегодня</button>
            <button class="btn btn-primary" data-act="learn">Учить</button>
          </div>
          <p class="xs muted" style="text-align:center;margin-top:var(--space-4)">Смахни карточку влево — «не сегодня», вправо — «учить».<br>«Не сегодня» оставляет слово в новых. «Уже знаю» убирает его из обучения.</p>`;
        play(w);
        $app.onclick = (e) => {
          const pt = e.target.closest('[data-ptopic]');
          if (pt) { S.settings.topic = pt.dataset.ptopic; unskip(S.settings.topic); saveSettings(); queue = newPool(true); i = 0; this.render(); return; }
          const a = e.target.closest('[data-act]'); if (!a) return;
          if (a.dataset.act === 'close') { S.flow = null; saveSettings(); render(); }
          else if (a.dataset.act === 'play') play(w);
          else if (a.dataset.act === 'known') { w.status = 'known'; saveWord(w, ['status']); i++; this.render(); }
          else if (a.dataset.act === 'skip') skip();
          else if (a.dataset.act === 'learn') learn();
        };
        const skip = () => { (S.settings.today.skipped = S.settings.today.skipped || []).push(w.id); saveSettings(); i++; this.render(); };
        const learn = () => {
          w.status = 'learning'; w.stage = 0; w.due = today(); w.introduced = today(); w.last_test = '';
          saveWord(w, ['status', 'stage', 'due', 'introduced', 'last_test']);
          S.settings.today.ids.push(w.id); saveSettings(); i++; this.render();
        };
        const card = document.getElementById('swc');
        let x0 = null, y0 = 0, dx = 0;
        card.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; x0 = e.clientX; y0 = e.clientY; dx = 0; card.setPointerCapture(e.pointerId); card.style.transition = 'none'; });
        card.addEventListener('pointermove', (e) => { if (x0 === null) return; dx = e.clientX - x0; if (Math.abs(dx) < Math.abs(e.clientY - y0) && Math.abs(dx) < 20) return; card.style.transform = `translateX(${dx}px) rotate(${dx / 25}deg)`; card.dataset.dir = dx > 40 ? 'r' : dx < -40 ? 'l' : ''; });
        const end = () => {
          if (x0 === null) return; x0 = null; card.style.transition = '';
          if (Math.abs(dx) > 90) { card.style.transform = `translateX(${dx > 0 ? 500 : -500}px) rotate(${dx > 0 ? 15 : -15}deg)`; card.style.opacity = '0'; setTimeout(() => (dx > 0 ? learn() : skip()), 180); }
          else { card.style.transform = ''; card.dataset.dir = ''; }
        };
        card.addEventListener('pointerup', end); card.addEventListener('pointercancel', end);
      },
    };
    render();
  }

  function unskip(topic) { if (S.settings.today && S.settings.today.skipped) S.settings.today.skipped = S.settings.today.skipped.filter((id) => topic !== 'all' && byId(id)?.topic !== topic); }
  function studyFrom(topic) {
    S.settings.topic = topic; const t = today();
    if (!S.settings.today || S.settings.today.date !== t) S.settings.today = { date: t, ids: [] };
    if (S.settings.today.ids.length >= dailyN()) S.settings.today.extra = (S.settings.today.extra || 0) + 5;
    S.settings.today.skipped = (S.settings.today.skipped || []).filter((id) => byId(id)?.topic !== topic);
    saveSettings(); S.tab = 'today'; startPick();
  }
  function learnNow(w) {
    const t = today();
    if (!S.settings.today || S.settings.today.date !== t) S.settings.today = { date: t, ids: [] };
    w.status = 'learning'; w.stage = 0; w.due = t; w.introduced = t; w.last_test = '';
    saveWord(w, ['status', 'stage', 'due', 'introduced', 'last_test']);
    if (!S.settings.today.ids.includes(w.id)) S.settings.today.ids.push(w.id);
    if (S.settings.today.ids.length > dailyN()) S.settings.today.extra = (S.settings.today.extra || 0) + 1;
    saveSettings();
  }
  // ---------- review list with play-all ----------
  function startReview(list) {
    let playing = false;
    S.flow = {
      render() {
        const pending = list.filter((w) => dueWords().includes(w));
        $app.innerHTML = `
          <div class="flow-top"><button class="icon-btn" data-act="close" aria-label="Назад">${ICON.back}</button><div style="flex:1;font-weight:600">Слова дня</div></div>
          <button class="btn btn-soft btn-block" data-act="all" style="margin-bottom:var(--space-4)">${ICON.sound.replace('<svg', '<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"')} Прослушать все</button>
          <div class="list">${list.map((w) => `
            <div class="li" data-id="${w.id}"><div class="main"><div><span class="w">${esc(w.word)}</span><span class="ipa">${esc(w.ipa)}</span></div><div class="t">${esc(w.translation)}</div></div>
            <button class="icon-btn" data-act="play" data-id="${w.id}" aria-label="Послушать ${esc(w.word)}">${ICON.sound}</button></div>`).join('')}</div>
          ${pending.length ? `<button class="btn btn-primary btn-block" data-act="test" style="margin-top:var(--space-5)">Начать тест (${pending.length})</button>` : '<p class="muted small" style="text-align:center;margin-top:var(--space-5)">Сегодняшний тест по этим словам пройден.</p>'}`;
        $app.onclick = async (e) => {
          const a = e.target.closest('[data-act]'); if (!a) return;
          const act = a.dataset.act;
          if (act === 'close') { playing = false; S.flow = null; render(); }
          else if (act === 'play') play(byId(Number(a.dataset.id)));
          else if (act === 'test') { playing = false; startTests(pending, false); }
          else if (act === 'all') {
            if (playing) { playing = false; return; }
            playing = true;
            for (const w of list) {
              if (!playing || S.flow?.kind) break;
              const row = $app.querySelector(`.li[data-id="${w.id}"]`); row && (row.style.background = 'var(--color-primary-soft)');
              await play(w); await new Promise((r) => setTimeout(r, 700));
              row && (row.style.background = '');
            }
            playing = false;
          }
        };
      },
    };
    render();
  }

  // ---------- tests ----------
  const todayMistakes = () => { const m = S.settings.mistakes; return m && m.date === today() ? m.ids.map(byId).filter(Boolean) : []; };
  function addMistake(w) {
    const t = today();
    if (!S.settings.mistakes || S.settings.mistakes.date !== t) S.settings.mistakes = { date: t, ids: [] };
    if (!S.settings.mistakes.ids.includes(w.id)) S.settings.mistakes.ids.push(w.id);
    saveSettings();
  }
  function startTests(words, training, repeat) {
    if (!words.length) return toast('Сейчас тестов нет');
    const rndType = () => [0, 1, 2, 3][Math.floor(Math.random() * 4)];
    const queue = shuffle(words).map((w) => ({ w, type: training ? rndType() : testTypeFor(w) }));
    let idx = 0, right = 0;
    const mistakes = [];
    const flow = {
      kind: 'test',
      render() {
        if (idx >= queue.length) return finish();
        const { w, type } = queue[idx];
        const head = `<div class="flow-top"><button class="icon-btn" data-act="close" aria-label="Закрыть">${ICON.close}</button>
          <div class="bar"><i style="width:${(idx / queue.length) * 100}%"></i></div><div class="count">${idx + 1} / ${queue.length}</div></div>`;
        if (type === 0) renderChoice(head, w);
        else if (type === 1) renderLetters(head, w);
        else if (type === 2) renderListen(head, w);
        else renderTyping(head, w, !training && w.stage === FINAL_STAGE);
      },
    };
    function done(w, ok, given) {
      if (!training) { grade(w, ok); if (!ok) addMistake(w); } else markActivity();
      if (ok) right++; else { if (!mistakes.includes(w)) mistakes.push(w); if (repeat) queue.push({ w, type: [1, 2, 3][Math.floor(Math.random() * 3)] }); }
      const v = document.createElement('div');
      v.className = 'verdict ' + (ok ? 'ok' : 'bad');
      v.innerHTML = ok
        ? `<b>Правильно</b><div>${esc(w.word)} <span class="ipa">${esc(w.ipa)}</span> — ${esc(w.translation)}</div>`
        : `<b>Ошибка</b>${given ? `<div class="you">${esc(given)}</div>` : ''}<div>Правильно: <b>${esc(w.word)}</b> <span class="ipa">${esc(w.ipa)}</span> — ${esc(w.translation)}</div>${repeat ? '<div class="xs" style="margin-top:4px">Это слово будет ещё раз в конце тренировки.</div>' : training ? '' : '<div class="xs" style="margin-top:4px">Это слово будет завтра ещё раз.</div>'}`;
      const next = document.createElement('button');
      next.className = 'btn btn-primary btn-block'; next.style.marginTop = 'var(--space-4)'; next.textContent = 'Дальше';
      next.onclick = () => { idx++; flow.render(); };
      const zone = $app.querySelector('.zone'); zone.appendChild(v); zone.appendChild(next);
      next.focus({ preventScroll: true }); next.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      play(w);
    }
    function bindClose() { $app.querySelector('[data-act=close]').onclick = () => { S.flow = null; render(); }; }
    function renderChoice(head, w) {
      const pool = S.words.filter((x) => x.id !== w.id && norm(x.translation) !== norm(w.translation));
      const same = shuffle(pool.filter((x) => x.topic === w.topic));
      const opts = shuffle([w, ...same.slice(0, 3).concat(shuffle(pool)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 3)]);
      $app.innerHTML = `${head}<div class="zone"><div class="q-label">Выбери перевод</div>
        <article class="wcard"><div class="word">${esc(w.word)}</div><div class="ipa">${esc(w.ipa)}</div>
        <button class="icon-btn lg" data-act="play" aria-label="Послушать">${ICON.sound}</button></article>
        <div class="options">${opts.map((o) => `<button class="opt" data-id="${o.id}">${esc(o.translation)}</button>`).join('')}</div></div>`;
      bindClose(); play(w);
      $app.querySelector('[data-act=play]').onclick = () => play(w);
      let answered = false;
      $app.querySelectorAll('.opt').forEach((b) => (b.onclick = () => {
        if (answered) return; answered = true;
        const ok = Number(b.dataset.id) === w.id;
        b.classList.add(ok ? 'ok' : 'bad');
        if (!ok) $app.querySelector(`.opt[data-id="${w.id}"]`).classList.add('ok');
        done(w, ok, ok ? '' : b.textContent);
      }));
    }
    function renderLetters(head, w) {
      const target = w.word;
      const chars = [...target];
      const fixed = (c) => /[\s\-'’.]/.test(c);
      const letters = shuffle(chars.map((c, i) => ({ c, i })).filter((x) => !fixed(x.c)));
      const filled = []; // indexes of tiles used, in order
      let errors = 0;
      $app.innerHTML = `${head}<div class="zone"><div class="q-label">Собери слово из букв</div>
        <article class="wcard" style="padding:var(--space-6) var(--space-4)"><div class="tr" style="margin:0">${esc(w.translation)}</div>
        <div class="slots ${chars.length > 9 ? 'tight' : ''}">${target.split(' ').map((part) => `<span class="sw">${[...part].map((c) => (fixed(c) ? `<span class="slot fixed">${esc(c)}</span>` : '<span class="slot"></span>')).join('')}</span>`).join('')}</div></article>
        <div class="tiles" style="margin-top:var(--space-5)">${letters.map((l, k) => `<button class="tile" data-k="${k}">${esc(l.c.toLowerCase())}</button>`).join('')}</div>
        <div class="row" style="justify-content:center;margin-top:var(--space-4)"><button class="link" data-act="giveup">Не помню</button></div></div>`;
      bindClose();
      const slotEls = [...$app.querySelectorAll('.slot:not(.gap):not(.fixed)')];
      const tiles = [...$app.querySelectorAll('.tile')];
      const order = chars.map((c, i) => ({ c, i })).filter((x) => !fixed(x.c));
      let finished = false;
      tiles.forEach((t) => (t.onclick = () => {
        if (finished) return;
        const k = Number(t.dataset.k); const pos = filled.length;
        const expected = order[pos].c.toLowerCase();
        if (letters[k].c.toLowerCase() !== expected) {
          errors++; t.classList.remove('wrong'); void t.offsetWidth; t.classList.add('wrong');
          if (errors >= 3) { finished = true; reveal(); done(w, false, ''); }
          return;
        }
        filled.push(k); t.classList.add('used');
        slotEls[pos].textContent = expected; slotEls[pos].classList.add('filled');
        if (filled.length === order.length) { finished = true; done(w, errors === 0, ''); if (errors) toast('Собрано, но с ошибками — повторим завтра'); }
      }));
      function reveal() { order.forEach((o, p) => { slotEls[p].textContent = o.c.toLowerCase(); slotEls[p].classList.add('filled'); }); tiles.forEach((t) => t.classList.add('used')); }
      $app.querySelector('[data-act=giveup]').onclick = () => { if (finished) return; finished = true; reveal(); done(w, false, ''); };
    }
    function typingZone(head, w, label, prompt, autoplay) {
      $app.innerHTML = `${head}<div class="zone"><div class="q-label">${label}</div>
        <article class="wcard" style="padding:var(--space-6) var(--space-4)">${prompt}</article>
        <input class="answer" id="ans" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Напиши по-английски" enterkeyhint="done">
        <button class="btn btn-primary btn-block" id="check" style="margin-top:var(--space-3)">Проверить</button>
        <div class="row" style="justify-content:center;margin-top:var(--space-2)"><button class="link" data-act="giveup">Не помню</button></div></div>`;
      bindClose();
      const inp = $app.querySelector('#ans'); const btn = $app.querySelector('#check');
      const pl = $app.querySelector('[data-act=play]'); if (pl) pl.onclick = () => play(w);
      if (autoplay) play(w);
      setTimeout(() => inp.focus(), 50);
      let finished = false;
      const check = (giveup) => {
        if (finished) return; const v = inp.value;
        if (!giveup && !v.trim()) return inp.focus();
        finished = true; inp.disabled = true; btn.remove(); $app.querySelector('[data-act=giveup]').remove();
        const ok = !giveup && norm(v) === norm(w.word);
        inp.style.borderColor = ok ? 'var(--color-ok)' : 'var(--color-bad)';
        done(w, ok, giveup ? '' : v);
      };
      btn.onclick = () => check(false);
      inp.onkeydown = (e) => { if (e.key === 'Enter') check(false); };
      $app.querySelector('[data-act=giveup]').onclick = () => check(true);
    }
    function renderListen(head, w) {
      typingZone(head, w, 'Послушай и напиши слово',
        `<button class="icon-btn lg" data-act="play" aria-label="Послушать ещё раз" style="margin:0">${ICON.sound}</button><div class="xs muted" style="margin-top:var(--space-3)">Нажми, чтобы послушать ещё раз</div>`, true);
    }
    function renderTyping(head, w, final) {
      typingZone(head, w, final ? 'Итоговый тест: переведи на английский' : 'Напиши слово по-английски', `<div class="tr" style="margin:0">${esc(w.translation)}</div><span class="chip" style="margin-top:var(--space-3)">${esc(w.topic)}</span>`, false);
    }
    function finish() {
      const n = queue.length;
      $app.innerHTML = `
        <section class="empty"><div class="done-ico">${ICON.check}</div>
        <h2 style="color:var(--color-text);margin:0 0 var(--space-2)">${repeat ? 'Все слова отвечены правильно' : training ? 'Тренировка окончена' : 'Тесты на сегодня пройдены'}</h2>
        <p>${repeat ? `Слов ${words.length}, попыток ${n}.` : `Правильно ${right} из ${n}.`}</p></section>
        ${mistakes.length ? `<div class="q-label">${repeat ? 'Были ошибки в этих словах' : 'Ошибки — ' + (training ? 'просто повтори' : 'эти слова будут завтра ещё раз')}</div><div class="list" style="margin-bottom:var(--space-5)">${mistakes.map((w) => `<div class="li"><div class="main"><div><span class="w">${esc(w.word)}</span><span class="ipa">${esc(w.ipa)}</span></div><div class="t">${esc(w.translation)}</div></div><button class="icon-btn" data-id="${w.id}" aria-label="Послушать">${ICON.sound}</button></div>`).join('')}</div>` : ''}
        ${mistakes.length ? `<button class="btn btn-primary btn-block" id="extra" style="margin-bottom:var(--space-3)">Дополнительная тренировка (${mistakes.length})</button>` : ''}
        <button class="btn ${mistakes.length ? 'btn-soft' : 'btn-primary'} btn-block" id="home">На главную</button>`;
      const ex = $app.querySelector('#extra'); if (ex) ex.onclick = () => startTests(mistakes.slice(), true, true);
      $app.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => play(byId(Number(b.dataset.id)))));
      $app.querySelector('#home').onclick = () => { S.flow = null; S.tab = 'today'; render(); };
    }
    S.flow = flow; render();
  }

  // ---------- dictionary ----------
  const STATUS = { new: ['новое', ''], learning: ['учу', 'learning'], done: ['выучено', 'done'], known: ['знал', 'known'] };
  let dictQ = '', dictTopic = 'all';
  let dictBusy = false;
  async function drawDictStatus() {
    const box = document.getElementById('dstat'); if (!box) return;
    if (dictBusy) return;
    const info = await LocalStore.dictStatus(); if (!document.getElementById('dstat')) return;
    if (info) {
      box.innerHTML = `<div class="xs muted" style="margin-bottom:var(--space-4)">Словарь Мюллера сохранён в телефоне: ${info.count.toLocaleString('ru-RU')} слов, ${info.date.split('-').reverse().join('.')}. Без интернета перевод идёт из него, с интернетом из Google.</div>`;
      return;
    }
    box.innerHTML = `<div class="card" style="margin-bottom:var(--space-4)"><p>Словарь Мюллера ещё не сохранён в телефоне. Без него без интернета перевода не будет.</p>
      <button class="btn btn-primary btn-block" id="d-dl">Скачать словарь в телефон (9 МБ)</button><div class="xs muted" id="d-pr" style="margin-top:var(--space-2)"></div></div>`;
    document.getElementById('d-dl').onclick = async () => {
      const btn = document.getElementById('d-dl'), pr = document.getElementById('d-pr');
      dictBusy = true; btn.disabled = true; btn.textContent = 'Скачиваю…'; pr.textContent = 'Не закрывай приложение до конца загрузки.';
      try {
        await LocalStore.downloadDict((got, total) => { const el = document.getElementById('d-pr'); if (el) el.textContent = `Скачано ${(got / 1048576).toFixed(1)} из ${(total / 1048576).toFixed(1)} МБ. Не закрывай приложение.`; });
        dictBusy = false; toast('Словарь Мюллера сохранён в телефоне'); drawDictStatus();
      } catch (e) {
        dictBusy = false; const b2 = document.getElementById('d-dl'), p2 = document.getElementById('d-pr');
        if (b2) { b2.disabled = false; b2.textContent = 'Скачать словарь в телефон (9 МБ)'; }
        if (p2) p2.textContent = 'Не получилось скачать. Проверь интернет и нажми ещё раз.';
      }
    };
  }
  function renderDict() {
    const topics = TOPICS.filter((t) => S.words.some((w) => w.topic === t)).concat([...new Set(S.words.map((w) => w.topic))].filter((t) => !TOPICS.includes(t)));
    $app.innerHTML = `
      <header class="top"><div><h1>Словарь</h1><div class="sub">${S.words.length} ${plural(S.words.length, 'слово', 'слова', 'слов')}</div></div>
        <div class="row"><button class="btn btn-ghost" data-act="bulk" style="min-height:44px">Список</button><button class="icon-btn" data-act="add" aria-label="Добавить слово" style="background:var(--color-primary);color:#fff;border-color:var(--color-primary)">${ICON.plus}</button></div></header>
      <input class="search" id="q" type="search" placeholder="Поиск по-английски или по-русски" value="${esc(dictQ)}">
      <div class="chips"><button class="fchip ${dictTopic === 'all' ? 'on' : ''}" data-topic="all">Все</button>${topics.map((t) => `<button class="fchip ${dictTopic === t ? 'on' : ''}" data-topic="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      ${dictTopic !== 'all' ? (() => { const n = S.words.filter((w) => w.topic === dictTopic && w.status === 'new').length; return n ? `<button class="btn btn-primary btn-block" data-act="study" style="margin-bottom:var(--space-4)">Учить слова из темы «${esc(dictTopic)}» (${n})</button>` : `<div class="xs muted" style="margin-bottom:var(--space-4)">В этой теме новых слов нет, все уже в работе.</div>`; })() : ''}
      <div id="dstat"></div><div id="dl"></div><div id="ext"></div>`;
    const drawList = () => {
      const q = norm(dictQ);
      const items = S.words.filter((w) => (dictTopic === 'all' || w.topic === dictTopic) && (!q || norm(w.word).includes(q) || norm(w.translation).includes(q)));
      document.getElementById('dl').innerHTML = items.length
        ? `<div class="list">${items.map((w) => `<button class="li" data-id="${w.id}"><div class="main"><div><span class="w">${esc(w.word)}</span><span class="ipa">${esc(w.ipa)}</span></div><div class="t">${esc(w.translation)}</div></div><span class="badge ${STATUS[w.status]?.[1] || ''}">${STATUS[w.status]?.[0] || ''}</span></button>`).join('')}</div>`
        : (q ? `<div class="empty" style="padding:var(--space-3)">В твоём словаре такого слова нет</div>` : '<div class="empty">Ничего не найдено</div>');
    };
    let extT = null, extSeq = 0;
    const drawExt = async () => {
      const box = document.getElementById('ext'); const raw = dictQ.trim();
      if (raw.length < 2) { box.innerHTML = ''; return; }
      const seq = ++extSeq;
      box.innerHTML = '<div class="q-label" style="margin-top:var(--space-5)">Большой словарь</div><div class="xs muted">Ищу перевод…</div>';
      const [t, d] = await Promise.all([translateW(raw), api('/api/dict?w=' + encodeURIComponent(raw)).catch(() => ({ entries: [] }))]); if (seq !== extSeq) return;
      const ru = /[а-яё]/i.test(raw);
      const opts = [t.main, ...(t.alts || [])].filter(Boolean).slice(0, 7);
      const pairs = opts.map((o) => ru ? { word: o.toLowerCase(), translation: raw.toLowerCase() } : { word: raw.toLowerCase(), translation: o });
      const label = t.offline ? (navigator.onLine ? 'Google не ответил — перевод из словаря Мюллера' : 'Нет связи — перевод из словаря Мюллера') : 'Большой словарь — нажми, чтобы добавить';
      let html = opts.length
        ? `<div class="q-label" style="margin-top:var(--space-5)">${label}</div><div class="list">${pairs.map((p, k) => {
          const have = S.words.some((x) => norm(x.word) === norm(p.word) && norm(x.translation) === norm(p.translation));
          return `<button class="li" data-ext="${k}" ${have ? 'disabled' : ''}><div class="main"><div><span class="w">${esc(p.word)}</span></div><div class="t">${esc(p.translation)}</div></div><span class="badge">${have ? 'уже есть' : '+ добавить'}</span></button>`;
        }).join('')}</div>`
        : `<div class="q-label" style="margin-top:var(--space-5)">Большой словарь</div><div class="xs muted">Перевод не найден</div>`;
      const ents = (d.entries || []).slice(0, ru ? 8 : 6);
      if (ents.length) html += `<div class="q-label" style="margin-top:var(--space-5)">Словарь Мюллера (работает без связи)</div>${ents.map((e, k) => `
        <details class="art"${k === 0 && !ru ? ' open' : ''}><summary><span class="w">${esc(e.word)}</span> <span class="ipa">${e.ipa ? '/' + esc(e.ipa) + '/' : ''}</span>${ru || k ? `<span class="t"> — ${esc((e.meanings || []).slice(0, 3).join('; '))}</span>` : ''}</summary>
          <div class="art-text">${esc(e.text)}</div>
          <button class="btn btn-ghost" data-art="${k}" style="min-height:40px;margin-top:var(--space-2)">+ добавить «${esc(e.word)}»</button></details>`).join('')}`;
      if (t.offline || !opts.length) { const gu = 'https://translate.google.com/?sl=' + (ru ? 'ru' : 'en') + '&tl=' + (ru ? 'en' : 'ru') + '&op=translate&text=' + encodeURIComponent(raw); html += `<a class="btn btn-ghost btn-block" href="${gu}" target="_blank" rel="noopener" style="margin-top:var(--space-3)">Открыть «${esc(raw)}» в Google Переводчике</a>`; }
      box.innerHTML = html;
      box.querySelectorAll('[data-ext]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); openEditor(null, pairs[Number(b.dataset.ext)]); }; });
      box.querySelectorAll('[data-art]').forEach((b) => { b.onclick = (ev) => { ev.stopPropagation(); const e = ents[Number(b.dataset.art)];
        openEditor(null, { word: e.word.toLowerCase(), translation: ru ? raw.toLowerCase() : ((e.meanings || [])[0] || '') }); }; });
    };
    drawList(); drawExt(); drawDictStatus();
    const q = document.getElementById('q');
    q.oninput = () => { dictQ = q.value; drawList(); clearTimeout(extT); extT = setTimeout(drawExt, 600); };
    $app.onclick = (e) => {
      const tb = e.target.closest('[data-topic]'); if (tb) { dictTopic = tb.dataset.topic; renderDict(); return; }
      const a = e.target.closest('[data-act]');
      if (a?.dataset.act === 'add') return openEditor(null);
      if (a?.dataset.act === 'bulk') return openBulk();
      if (a?.dataset.act === 'study') return studyFrom(dictTopic);
      const li = e.target.closest('.li[data-id]'); if (li) openEditor(byId(Number(li.dataset.id)));
    };
  }
  function openSheet(html) { $sheet.innerHTML = `<div class="sheet-body" role="dialog" aria-modal="true">${html}</div>`; $sheet.hidden = false; $sheet.onclick = (e) => { if (e.target === $sheet || e.target.closest('[data-close]')) closeSheet(); }; }
  function closeSheet() { $sheet.hidden = true; $sheet.innerHTML = ''; }
  function topicOptions(sel) { const list = [...new Set(TOPICS.concat(S.words.map((w) => w.topic)))]; return list.map((t) => `<option ${t === sel ? 'selected' : ''}>${esc(t)}</option>`).join(''); }
  async function lookup(word) { try { return await api('/api/lookup?w=' + encodeURIComponent(word)); } catch (e) { return { ipa: '', audio: '' }; } }
  async function translateW(word) { try { return await api('/api/translate?w=' + encodeURIComponent(word)); } catch (e) { return { main: '', alts: [] }; } }
  function openEditor(w, pre) {
    const isNew = !w;
    const d = w ? { ...w } : { word: '', translation: '', topic: 'Мои слова', ipa: '', audio: '', ...(pre || {}) };
    openSheet(`
      <div class="sheet-head"><h3>${isNew ? 'Новое слово' : 'Слово'}</h3><button class="icon-btn" data-close aria-label="Закрыть">${ICON.close}</button></div>
      <label class="field"><span>Слово по-английски</span><input class="input" id="e-word" value="${esc(d.word)}" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
      <label class="field"><span>Перевод</span><input class="input" id="e-tr" value="${esc(d.translation)}" placeholder="Найдётся сам — можно поправить. Несколько значений — через запятую"><div class="chips" id="e-alts" style="margin-top:var(--space-2)"></div></label>
      <label class="field"><span>Транскрипция <span class="xs" id="e-st"></span></span><div class="row"><input class="input" id="e-ipa" value="${esc(d.ipa)}" style="font-family:var(--font-ipa)"><button class="icon-btn" id="e-play" aria-label="Послушать">${ICON.sound}</button></div></label>
      <label class="field"><span>Тема</span><select class="select" id="e-topic">${topicOptions(d.topic)}</select></label>
      ${!isNew ? `<p class="small muted">Статус: ${STATUS[d.status]?.[0]}${d.status === 'learning' ? `, следующий тест: ${STAGE_NAMES[d.stage] || ''}${d.due ? ' — ' + d.due.split('-').reverse().join('.') : ''}` : ''}. Правильно ${d.right_n || 0}, ошибок ${d.wrong_n || 0}.</p>` : ''}
      <button class="btn btn-primary btn-block" id="e-save">${isNew ? 'Добавить' : 'Сохранить'}</button>
      ${!isNew ? `<div class="row wrap" style="margin-top:var(--space-3)">
        ${d.status !== 'new' ? '<button class="btn btn-ghost" id="e-reset">Учить заново</button>' : '<button class="btn btn-primary" id="e-learn">Учить сегодня</button><button class="btn btn-ghost" id="e-known">Уже знаю</button>'}
        <button class="btn btn-danger" id="e-del">Удалить</button></div>` : ''}`);
    const $w = document.getElementById('e-word'), $ipa = document.getElementById('e-ipa'), $st = document.getElementById('e-st');
    let audio = d.audio, looked = d.word;
    const doLookup = async () => {
      const v = $w.value.trim(); if (!v || v === looked) return; looked = v;
      $st.textContent = '— ищу…';
      const $tr = document.getElementById('e-tr'), $alts = document.getElementById('e-alts');
      const [r, t] = await Promise.all([lookup(v), translateW(v)]);
      if (t.main && (!$tr.value.trim() || $tr.value === $tr.dataset.auto)) { $tr.value = t.main; $tr.dataset.auto = t.main; }
      const opts = [t.main, ...(t.alts || [])].filter(Boolean);
      const parts = () => $tr.value.split(/\s*[,;]\s*/).map((x) => x.trim()).filter(Boolean);
      const mark = () => { const cur = parts().map(norm); $alts.querySelectorAll('[data-alt]').forEach((b) => b.classList.toggle('on', cur.includes(norm(b.dataset.alt)))); };
      $alts.innerHTML = opts.length > 1 ? '<div class="xs muted" style="width:100%">Значения — нажми, чтобы добавить или убрать (можно несколько):</div>' + opts.map((o) => `<button type="button" class="fchip" data-alt="${esc(o)}">${esc(o)}</button>`).join('') : '';
      $alts.querySelectorAll('[data-alt]').forEach((b) => { b.onclick = () => {
        const a = b.dataset.alt, cur = parts(), i = cur.findIndex((x) => norm(x) === norm(a));
        if (i >= 0) cur.splice(i, 1); else cur.push(a);
        $tr.value = cur.join(', '); $tr.dataset.auto = ''; mark(); }; });
      $tr.oninput = mark; mark();
      audio = r.audio || ''; if (r.ipa) { $ipa.value = r.ipa; $st.textContent = '— найдена'; } else $st.textContent = r.error ? '— нет связи со словарём' : '— не найдена, звук будет через голос телефона';
    };
    $w.onblur = doLookup;
    if (pre && pre.word) { looked = ''; doLookup(); }
    document.getElementById('e-play').onclick = () => play({ word: $w.value.trim(), audio });
    document.getElementById('e-save').onclick = async () => {
      const word = $w.value.trim(), translation = document.getElementById('e-tr').value.trim();
      if (!word || !translation) return toast('Нужно слово и перевод');
      if (looked !== word) await doLookup();
      const body = { word, translation, ipa: $ipa.value.trim(), audio, topic: document.getElementById('e-topic').value };
      try {
        if (isNew) {
          if (S.words.some((x) => norm(x.word) === norm(word))) toast('Такое слово уже было — добавлено ещё раз');
          const r = await api('/api/words', { method: 'POST', body: { ...body, status: 'new' } }); S.words.push(r);
        } else { Object.assign(w, body); await saveWord(w, Object.keys(body)); }
        closeSheet(); render(); toast(isNew ? 'Слово добавлено' : 'Сохранено');
      } catch (e) { toast(e.message); }
    };
    if (!isNew) {
      const reset = document.getElementById('e-reset');
      if (reset) reset.onclick = () => { Object.assign(w, { status: 'new', stage: 0, due: '', last_test: '', introduced: '' }); saveWord(w, ['status', 'stage', 'due', 'last_test', 'introduced']); closeSheet(); render(); toast('Слово вернётся в новые'); };
      const ln = document.getElementById('e-learn');
      if (ln) ln.onclick = () => { learnNow(w); closeSheet(); render(); toast('Слово добавлено в слова дня'); };
      const known = document.getElementById('e-known');
      if (known) known.onclick = () => { w.status = 'known'; saveWord(w, ['status']); closeSheet(); render(); };
      const del = document.getElementById('e-del');
      del.onclick = async () => {
        if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Точно удалить?'; return; }
        try { await api('/api/words/' + w.id, { method: 'DELETE' }); S.words = S.words.filter((x) => x.id !== w.id); closeSheet(); render(); toast('Удалено'); } catch (e) { toast(e.message); }
      };
    }
  }
  function parseLines(text) {
    return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const m = l.match(/^(.+?)\s*(?:\t|\||—|–|=|\s-\s)\s*(.+)$/);
      return m ? { word: m[1].trim(), translation: m[2].trim() } : (/^[a-z][a-z' .-]*$/i.test(l) ? { word: l, translation: '' } : null);
    }).filter(Boolean);
  }
  function openBulk() {
    openSheet(`
      <div class="sheet-head"><h3>Добавить списком</h3><button class="icon-btn" data-close aria-label="Закрыть">${ICON.close}</button></div>
      <p class="small muted">Каждое слово с новой строки: слово, тире, перевод. Можно писать и одно английское слово — перевод найдётся сам. Сюда можно вставить список, который Кельвин даёт в конце урока.</p>
      <label class="field"><textarea class="textarea" id="b-text" placeholder="lose — терять&#10;invoice — счёт на оплату"></textarea></label>
      <label class="field"><span>Тема</span><select class="select" id="b-topic">${topicOptions('Слова с уроков')}</select></label>
      <div class="small muted" id="b-info" style="margin-bottom:var(--space-3)"></div>
      <button class="btn btn-primary btn-block" id="b-go">Добавить</button>`);
    const ta = document.getElementById('b-text'), info = document.getElementById('b-info');
    ta.oninput = () => { const n = parseLines(ta.value).length; info.textContent = n ? `Распознано слов: ${n}` : ''; };
    document.getElementById('b-go').onclick = async () => {
      const items = parseLines(ta.value); if (!items.length) return toast('Не вижу слов. Формат: слово — перевод');
      const topic = document.getElementById('b-topic').value; const btn = document.getElementById('b-go'); btn.disabled = true;
      let n = 0, skipped = 0, notr = 0;
      for (const it of items) {
        if (S.words.some((x) => norm(x.word) === norm(it.word))) { skipped++; continue; }
        btn.textContent = `Добавляю ${n + 1} из ${items.length}…`;
        const [r, t] = await Promise.all([lookup(it.word), it.translation ? null : translateW(it.word)]);
        if (!it.translation) it.translation = (t && t.main) || '';
        if (!it.translation) { notr++; continue; }
        try { const w = await api('/api/words', { method: 'POST', body: { ...it, topic, ipa: r.ipa || '', audio: r.audio || '', status: 'new' } }); S.words.push(w); n++; } catch (e) { /* skip */ }
      }
      closeSheet(); dictTopic = topic; render();
      toast(`Добавлено ${n}${skipped ? `, уже были: ${skipped}` : ''}${notr ? `, без перевода: ${notr}` : ''}`);
    };
  }

  // ---------- progress ----------
  function renderProgress() {
    const c = (s) => S.words.filter((w) => w.status === s).length;
    const st = streak(); const h = S.settings.history || {};
    const t = today();
    const start = (() => { const d = new Date(); const wd = (d.getDay() + 6) % 7; return addDays(t, -wd - 21); })();
    const days = Array.from({ length: 28 }, (_, i) => addDays(start, i));
    const next = Array.from({ length: 7 }, (_, i) => addDays(t, i + 1)).map((d) => ({ d, n: S.words.filter((w) => w.status === 'learning' && w.due === d).length }));
    const activeDays = Object.keys(h).length;
    $app.innerHTML = `
      <header class="top"><div><h1>Прогресс</h1><div class="sub">Занимался ${activeDays} ${plural(activeDays, 'день', 'дня', 'дней')}</div></div>${st ? `<span class="streak">${st} подряд</span>` : ''}</header>
      <div class="stats">
        <div class="stat"><div class="n">${c('done')}</div><div class="l">выучено</div></div>
        <div class="stat"><div class="n">${c('learning')}</div><div class="l">в работе</div></div>
        <div class="stat"><div class="n">${c('new')}</div><div class="l">ждут очереди</div></div>
        <div class="stat"><div class="n">${c('known')}</div><div class="l">уже знал</div></div>
      </div>
      <div class="card"><h2>Последние 4 недели</h2><p>Оранжевый — день, когда были тесты.</p>
        <div class="cal">${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map((x) => `<div class="h">${x}</div>`).join('')}
        ${days.map((d) => `<div class="d ${h[d] ? 'on' : ''} ${d === t ? 'today' : ''}" title="${d}">${Number(d.slice(8))}</div>`).join('')}</div></div>
      <div class="card"><h2>Тесты на неделю вперёд</h2><p>Сколько слов придёт на повторение.</p>
        <div class="list">${next.map(({ d, n }) => { const [y, m, dd] = d.split('-').map(Number); const dt = new Date(y, m - 1, dd); return `<div class="li" style="min-height:48px"><div class="main">${WD[dt.getDay()]}, ${dd} ${MONTHS[m - 1]}</div><b style="font-variant-numeric:tabular-nums">${n}</b></div>`; }).join('')}</div></div>
      <div class="card"><h2>Как работают тесты</h2><p style="margin:0">Каждое слово проходит 4 теста в разные дни: 1-й день — выбрать перевод, 2-й — собрать из букв, 4-й — услышать и написать, 7-й — итоговый тест. Потом два повторения: через 2 недели и через месяц. Ошибка — и слово придёт завтра ещё раз.</p></div>`;
  }

  // ---------- more / settings / backup ----------
  async function exportBackup() {
    const data = { app: 'moi-slova', version: 1, exported: new Date().toISOString(), settings: S.settings, words: S.words.map(({ id, ...rest }) => rest) };
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const fname = `moi-slova-${today()}.json`;
    try {
      const f = new File([blob], fname, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        await navigator.share({ files: [f], title: 'Мои слова — копия' });
        S.settings.last_export = today(); saveSettings(); toast('Копия сохранена'); if (S.tab === 'today' && !S.flow) render(); return;
      }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = fname;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    S.settings.last_export = today(); saveSettings();
    toast('Файл сохранён. На iPhone он лежит в «Файлы» → «Загрузки».');
    if (S.tab === 'today' && !S.flow) render();
  }
  function renderMore() {
    const topics = TOPICS.concat([...new Set(S.words.map((w) => w.topic))].filter((t) => !TOPICS.includes(t))).filter((t) => S.words.some((w) => w.topic === t && w.status === 'new'));
    const cur = S.settings.topic || 'all';
    $app.innerHTML = `
      <header class="top"><div><h1>Ещё</h1><div class="sub">Настройки и резервная копия</div></div></header>
      <div class="card"><h2>Откуда брать новые слова</h2><p>Тема для следующих карточек. Если в ней закончатся слова, приложение остановится и предложит выбрать другую.</p>
        <select class="select" id="m-topic"><option value="all" ${cur === 'all' ? 'selected' : ''}>Все темы по порядку</option>${topics.map((t) => `<option value="${esc(t)}" ${t === cur ? 'selected' : ''}>${esc(t)} (${S.words.filter((w) => w.topic === t && w.status === 'new').length})</option>`).join('')}</select>
        <label class="field" style="margin:var(--space-4) 0 0"><span>Новых слов в день</span><select class="select" id="m-daily">${[5, 10, 15, 20, 25, 30].map((n) => `<option ${n === (S.settings.daily || 10) ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <div class="card"><h2>Голос</h2><p>Каким голосом телефон читает слова, для которых нет записи из словаря.</p>
        <select class="select" id="m-voice"><option value="">Мужской, выбрать сам</option>${enVoices().map((v) => `<option value="${esc(v.name)}" ${v.name === S.settings.voice ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select>
        <button class="btn btn-ghost" id="m-vtest" style="margin-top:var(--space-3)">Послушать</button></div>
      <div class="card"><h2>Проверка связи</h2><p>Если перевод не находится, нажми и пришли скриншот результата.</p><button class="btn btn-ghost" id="m-diag">Проверить связь</button><pre id="m-diag-out" class="xs" style="white-space:pre-wrap;margin-top:var(--space-2)"></pre></div>
      <div class="card"><h2>Резервная копия</h2><p>Файл со всеми словами и прогрессом. Сохраняй раз в неделю, особенно перед сменой телефона. ${S.settings.last_export ? 'Последний раз: ' + S.settings.last_export.split('-').reverse().join('.') + '.' : 'Ещё не сохранялась.'}</p>
        <div class="row wrap"><button class="btn btn-primary" id="m-exp">Сохранить в файл</button><button class="btn btn-ghost" id="m-imp">Загрузить из файла</button></div>
        <input type="file" id="m-file" accept=".json,application/json" hidden></div>
      <div class="card"><h2>Как поставить на экран телефона</h2>
        <ol class="steps"><li>Открой ссылку в Safari.</li><li>Нажми кнопку «Поделиться» (квадрат со стрелкой).</li><li>Выбери «На экран Домой».</li></ol></div>
      <div class="card"><h2>Где хранятся слова</h2><p style="margin:0">Прямо в памяти телефона, поэтому приложение работает без интернета. Связь нужна только для поиска перевода новых слов. Чтобы перенести слова на другой телефон, сохрани копию в файл и загрузи её там.</p><p style="margin:var(--space-3) 0 0"><b>Важно:</b> на iPhone приложение со значка на экране «Домой» и та же страница в Safari хранят слова отдельно друг от друга. Пользуйся только значком и загружай копию тоже в нём.</p></div>`;
    document.getElementById('m-topic').onchange = (e) => { S.settings.topic = e.target.value; unskip(S.settings.topic); saveSettings(); toast('Сохранено'); };
    document.getElementById('m-daily').onchange = (e) => { S.settings.daily = Number(e.target.value); saveSettings(); toast('Сохранено'); };
    document.getElementById('m-voice').onchange = (e) => { S.settings.voice = e.target.value; saveSettings(); speakTTS('conscious'); };
    document.getElementById('m-vtest').onclick = () => speakTTS('conscious');
    if ('speechSynthesis' in window && !enVoices().length) speechSynthesis.onvoiceschanged = () => { if (S.tab === 'more' && !S.flow) renderMore(); speechSynthesis.onvoiceschanged = null; };
    document.getElementById('m-exp').onclick = exportBackup;
    document.getElementById('m-diag').onclick = async () => {
      const out = document.getElementById('m-diag-out'); const lines = [];
      const show = () => { out.textContent = lines.join('\n'); };
      let ver = '?'; try { ver = ((await (await fetch('./sw.js?x=' + Date.now(), { cache: 'no-store' })).text()).match(/VERSION = '([^']+)'/) || [])[1] || '?'; } catch (e) { ver = 'нет: ' + e.message; }
      lines.push('Версия на сайте: ' + ver); lines.push('Сеть (onLine): ' + navigator.onLine); lines.push('Управляет SW: ' + !!(navigator.serviceWorker && navigator.serviceWorker.controller)); show();
      const t = async (name, url, opt) => { const t0 = Date.now(); try { const r = await fetch(url, opt); const txt = await r.text(); lines.push(name + ': ' + r.status + ', ' + (Date.now() - t0) + ' мс, ' + txt.slice(0, 40)); } catch (e) { lines.push(name + ': ОШИБКА ' + (e.name || '') + ' ' + (e.message || e) + ', ' + (Date.now() - t0) + ' мс'); } show(); };
      await t('Google', 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ru&dt=t&q=leak');
      await t('Google 2', 'https://clients5.google.com/translate_a/single?client=dict-chrome-ex&sl=en&tl=ru&dt=t&q=leak');
      await t('Сайт', './starter.json?x=' + Date.now(), { cache: 'no-store' });
      await t('Мюллер (начало)', './mueller.json?dl=' + Date.now(), { cache: 'no-store', headers: { Range: 'bytes=0-200' } });
      try { const i = await LocalStore.dictStatus(); lines.push('Мюллер в телефоне: ' + (i ? i.count + ' слов' : 'нет')); } catch (e) { lines.push('Мюллер в телефоне: ошибка ' + e.message); }
      try { const r = await api('/api/translate?w=bracket'); lines.push('Перевод bracket: ' + JSON.stringify(r).slice(0, 120)); } catch (e) { lines.push('Перевод bracket: ошибка ' + e.message); }
      show();
    };
    const file = document.getElementById('m-file');
    document.getElementById('m-imp').onclick = () => file.click();
    file.onchange = async () => {
      const f = file.files[0]; if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (!Array.isArray(data.words)) throw new Error('Это не файл «Моих слов»');
        openSheet(`<div class="sheet-head"><h3>Загрузить копию?</h3><button class="icon-btn" data-close aria-label="Закрыть">${ICON.close}</button></div>
          <p class="muted">В файле ${data.words.length} слов от ${String(data.exported || '').slice(0, 10).split('-').reverse().join('.')}. Текущие слова и прогресс будут заменены содержимым файла.</p>
          <button class="btn btn-primary btn-block" id="imp-go">Заменить</button>`);
        document.getElementById('imp-go').onclick = async () => {
          try { const d = await api('/api/import', { method: 'POST', body: data }); applyState(d); closeSheet(); render(); toast(`Загружено слов: ${S.words.length}`); } catch (e) { toast(e.message); }
        };
      } catch (e) { toast(e.message || 'Файл не читается'); }
      file.value = '';
    };
  }

  // ---------- boot ----------
  (async function boot() {
    try {
      const d = await api('/api/me');
      applyState(d); S.code = 'local';
      render();
      if (d.created) toast('Готово. Стартовый словарь загружен.');
    } catch (e) { $app.innerHTML = '<div class="boot">Не удалось открыть хранилище. Закрой и открой приложение ещё раз.</div>'; }
    if ('serviceWorker' in navigator) {
      const hadSW = !!navigator.serviceWorker.controller; let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadSW || reloaded) return; reloaded = true;
        if (!S.flow) location.reload(); else toast('Вышла новая версия. Она включится, когда закончишь.');
      });
      navigator.serviceWorker.register('./sw.js').catch(() => {});
      navigator.serviceWorker.ready.then((r) => { if (r.active) r.active.postMessage('warm'); }).catch(() => {});
    }
  })();
})();
