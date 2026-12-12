/* Мои слова — локальное хранилище (IndexedDB) вместо сервера. Работает без интернета. */
(function () {
  'use strict';
  const DB_NAME = 'moi-slova', VER = 1;
  const FIELDS = ['word', 'translation', 'topic', 'ipa', 'audio', 'status', 'stage', 'due', 'last_test', 'introduced', 'right_n', 'wrong_n', 'ord'];
  const DEF = { ipa: '', audio: '', status: 'new', stage: 0, due: '', last_test: '', introduced: '', right_n: 0, wrong_n: 0, ord: 0 };
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, VER);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('words')) db.createObjectStore('words', { keyPath: 'id', autoIncrement: true });
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      r.onsuccess = () => { const db = r.result; db.onclose = () => { dbp = null; }; db.onversionchange = () => { db.close(); dbp = null; }; res(db); };
      r.onerror = () => { dbp = null; rej(r.error); };
    });
    return dbp;
  }
  async function tx(stores, mode, fn, retry = 1) {
    let db = await open(), t;
    try { t = db.transaction(stores, mode); }
    catch (e) { // Safari на iPhone закрывает соединение, пока открыт выбор файла и т.п. — открываем заново
      dbp = null; if (!retry) throw e;
      try { db.close(); } catch (x) { /* already closed */ }
      return tx(stores, mode, fn, 0);
    }
    return new Promise((res, rej) => {
      let out;
      Promise.resolve(fn(t)).then((v) => { out = v; });
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  }
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const kvGet = (k) => tx(['kv'], 'readonly', (t) => req(t.objectStore('kv').get(k)));
  const kvSet = (k, v) => tx(['kv'], 'readwrite', (t) => { t.objectStore('kv').put(v, k); });
  const allWords = () => tx(['words'], 'readonly', (t) => req(t.objectStore('words').getAll()));
  function clean(d) { const o = {}; FIELDS.forEach((k) => { if (k in d && d[k] !== undefined && d[k] !== null) o[k] = d[k]; }); return o; }

  // Аудио стартовых слов лежит в приложении; для остальных — запись Google (только при связи).
  let LOCAL_AUDIO = {};
  const slug = (w) => String(w).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  function audioFor(word, old) {
    const s = slug(word);
    if (LOCAL_AUDIO[s]) return LOCAL_AUDIO[s];
    if (old && !/dictionaryapi\.dev/.test(old)) return old;
    const w = String(word).trim().toLowerCase();
    return /^[a-z'-]+$/.test(w) ? `https://ssl.gstatic.com/dictionary/static/sounds/oxford/${encodeURIComponent(w)}--_us_1.mp3` : '';
  }

  async function state() {
    const words = (await allWords()).sort((a, b) => (a.ord - b.ord) || (a.id - b.id));
    return { logged: true, settings: (await kvGet('settings')) || {}, words };
  }
  async function seedIfEmpty() {
    const inited = await kvGet('inited');
    const starter = await (await fetch('./starter.json')).json();
    starter.forEach((w) => { if (w.audio) LOCAL_AUDIO[slug(w.word)] = w.audio; });
    if (inited) return false;
    await tx(['words', 'kv'], 'readwrite', (t) => {
      const st = t.objectStore('words');
      starter.forEach((w, i) => st.add({ ...DEF, ...clean(w), ord: i, created: Date.now() }));
      t.objectStore('kv').put({}, 'settings'); t.objectStore('kv').put(true, 'inited');
    });
    return true;
  }

  // ---- онлайн-словари (вызываются прямо с телефона) ----
  const cache = {};
  function fetchT(u, ms = 7000) {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
    return fetch(u, { signal: c.signal }).finally(() => clearTimeout(t));
  }
  async function cached(key, fn) {
    if (cache[key]) return cache[key];
    const kv = await kvGet('c:' + key); if (kv && !kv.offline) return (cache[key] = kv);
    const v = await fn(); if (v && !v.error && !v.offline) { cache[key] = v; kvSet('c:' + key, v).catch(() => {}); }
    return v;
  }
  async function ipaOf(w) {
    const r = await fetchT('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(w));
    if (r.status === 404) return '';
    if (!r.ok) throw new Error('net');
    const data = await r.json(); let us = '', any = '';
    for (const e of data) {
      for (const p of e.phonetics || []) { if (p.text) { any = any || p.text; if (/-us\.mp3$/.test(p.audio || '')) us = us || p.text; } }
      if (!any && e.phonetic) any = e.phonetic;
    }
    return us || any || '';
  }
  async function ipaWiki(w) {
    const u = 'https://en.wiktionary.org/w/api.php?action=parse&prop=wikitext&format=json&formatversion=2&redirects=1&origin=*&page=' + encodeURIComponent(w);
    const r = await fetchT(u); if (!r.ok) throw new Error('net');
    const d = await r.json(); const t = d.parse && d.parse.wikitext; if (!t) return '';
    const i = t.indexOf('==English=='); if (i < 0) return '';
    const rest = t.slice(i + 11); const j = rest.search(/\n==[^=]/); const en = j < 0 ? rest : rest.slice(0, j);
    const tags = [...en.matchAll(/\{\{IPA\|en\|([^}]*)\}\}/g)].map((m) => m[1]);
    if (!tags.length) return '';
    const pick = tags.find((x) => /a=[^|}]*(GA|US|GenAm)/.test(x)) || tags[0];
    const ipa = pick.split('|').find((x) => /^[/[]/.test(x));
    return ipa || '';
  }
  async function ipaAny(w) {
    try { const i = await ipaOf(w); if (i) return i; } catch (e) { /* try wiktionary */ }
    return ipaWiki(w);
  }
  async function lookup(w) {
    w = w.trim().toLowerCase(); if (!w) return { ipa: '', audio: '' };
    return cached('l:' + w, async () => {
      try {
        let ipa = await ipaAny(w);
        if (!ipa && w.includes(' ')) {
          const parts = [];
          for (const p of w.split(/\s+/)) { const i = await ipaAny(p); if (!i) { parts.length = 0; break; } parts.push(i.replace(/^[/[]|[/\]]$/g, '')); }
          if (parts.length) ipa = '/' + parts.join(' ') + '/';
        }
        if (!ipa) ipa = await dictIpa(w);
        return { ipa, audio: audioFor(w) };
      } catch (e) { const ipa = await dictIpa(w); return ipa ? { ipa, audio: audioFor(w), offline: true } : { ipa: '', audio: audioFor(w), error: true }; }
    });
  }
  let GHOST = 0;
  async function gtr(w, sl, tl) {
    const hosts = [['https://translate.googleapis.com/translate_a/single', 'gtx'], ['https://clients5.google.com/translate_a/single', 'dict-chrome-ex']];
    if (GHOST) hosts.unshift(hosts.splice(GHOST, 1)[0]);
    let d = null, lastErr = null;
    for (const [base, client] of hosts) {
      try {
        const u = new URL(base);
        u.search = new URLSearchParams([['client', client], ['sl', sl], ['tl', tl], ['dt', 't'], ['dt', 'bd'], ['q', w]]).toString();
        const r = await fetchT(u, 20000); if (!r.ok) throw new Error('net');
        d = await r.json(); GHOST = base.includes('clients5') ? 1 : 0; break;
      } catch (e) { lastErr = e; }
    }
    if (!d) throw lastErr || new Error('net');
    let main = (d[0] || []).filter((x) => x && x[0]).map((x) => x[0]).join('').trim();
    const alts = [];
    for (const pos of (d[1] || [])) for (const t of (pos[1] || []).slice(0, 4)) if (t.toLowerCase() !== main.toLowerCase() && !alts.includes(t)) alts.push(t);
    if (!main || main.toLowerCase() === w.toLowerCase()) main = alts.length ? alts.shift() : '';
    return { main, alts: alts.slice(0, 6) };
  }
  async function translate(w) {
    w = w.trim().toLowerCase(); if (!w) return { main: '', alts: [] };
    const ru = /[а-яё]/i.test(w);
    return cached((ru ? 'tr:' : 'te:') + w, async () => {
      try {
        let res = ru ? await gtr(w, 'ru', 'en') : await gtr(w, 'en', 'ru');
        res.from = ru ? 'ru' : 'en';
        if (ru && res.main && !res.alts.length && !res.main.includes(' ')) { const i = await ipaAny(res.main).catch(() => 'x'); if (!i) res = { main: '', alts: [], from: 'ru', none: true }; }
        return res;
      } catch (e) { return dictTranslate(w); }
    });
  }

  // ---- словарь Мюллера, встроен в приложение (работает без связи) ----
  let DICT = null, DMAP = null;
  async function loadDict() {
    if (DICT) return DICT;
    let d = null;
    try { d = await kvGet('mueller'); } catch (e) { d = null; }
    if (!d) { const r = await fetch('./mueller.json'); d = await r.json(); }
    DICT = d; DMAP = new Map(); DICT.forEach((e, i) => { const k = e[0].toLowerCase(); if (!DMAP.has(k)) DMAP.set(k, i); });
    return DICT;
  }
  const LABELS = /^(?:\d+\.\s*)?(?:(?:сущ|гл|прил|нареч|предл|мест|союз|межд|мн|атрибут|числ|предик|разг|тех|перен|амер|уст|поэт|груб|шутл|ирон|книжн|обыкн|спорт|мор|воен|эл|ж-д|горн|хим|физ|мед|юр|бот|зоол|ав|авто|полит|ист|фин|ком|стр|театр|муз|кул|с\.-х|радио|диал|школ|унив|библ|церк|лингв|грам|мат|геол|геогр|астр|тлв|кино|фото|полигр|текст|метал|архит|эк|психол|филос|лог|редк|презр|бран|сл|жарг|вульг|фр|лат|нем|ит|исп|греч|шотл|ирл|австрал|инд|егип|библ|миф|рел|собир|ласк|неодобр|пренебр|ед|attr|predic|pl|n|v|a|adv)\.\s*)+/i;
  function meanings(text) {
    const out = [];
    const segs = text.replace(/\(gave[^)]*\)/g, '').split(/\d+>|\n/);
    for (const seg of segs) {
      for (let piece of seg.split(';')) {
        piece = piece.replace(/\{[^}]*\}/g, '').replace(/\d+\.\s*/g, '').trim();
        piece = piece.replace(LABELS, '').trim().replace(/^[,.:\s]+|[,.:\s]+$/g, '');
        if (!piece || /[A-Za-z]/.test(piece.replace(/\([^)]*\)/g, '')) || piece.length > 60) continue;
        if (!/[а-яё]/i.test(piece)) continue;
        if (!out.includes(piece)) out.push(piece);
        if (out.length >= 8) return out;
      }
    }
    return out;
  }
  async function dictSearch(q) {
    await loadDict(); q = q.trim().toLowerCase(); const res = [];
    if (!q) return res;
    const add = (i, snip) => { if (i == null || res.some((r) => r.i === i)) return; const e = DICT[i]; res.push({ i, word: e[0], ipa: e[1], text: snip || e[2] }); };
    if (/[а-яё]/i.test(q)) {
      const exact = [], part = []; const re = new RegExp('(^|[^а-яё])' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^а-яё]|$)', 'i');
      for (let i = 0; i < DICT.length && exact.length < 12; i++) {
        const t = DICT[i][2]; if (!t.includes(q) && !t.toLowerCase().includes(q)) continue;
        if (meanings(t).some((m) => m.toLowerCase().replace(/\s*\([^)]*\)/g, '').split(/\s*,\s*/).includes(q))) exact.push(i);
        else if (part.length < 12 && re.test(t) && !/\s/.test(DICT[i][0])) part.push(i);
      }
      exact.sort((a, b) => DICT[a][2].length - DICT[b][2].length);
      [...exact, ...part].slice(0, 8).forEach((i) => add(i));
      return res;
    }
    add(DMAP.get(q));
    if (q.includes(' ')) {
      const head = DMAP.get(q.split(/\s+/)[0]);
      if (head != null) {
        const t = DICT[head][2]; const k = t.toLowerCase().indexOf(q);
        if (k >= 0) { const a = Math.max(0, t.lastIndexOf(';', k) + 1, t.lastIndexOf('>', k) + 1); let b = t.indexOf(';', k + q.length); if (b < 0) b = Math.min(t.length, k + 200); add(head, '… ' + t.slice(a, b).trim() + ' …'); }
      }
    }
    for (let i = 0; i < DICT.length && res.length < 6; i++) if (DICT[i][0].toLowerCase().startsWith(q) && DICT[i][0].length > q.length) add(i);
    return res;
  }
  async function dictTranslate(w) {
    try {
      const r = await dictSearch(w); if (!r.length) return { main: '', alts: [], offline: true };
      if (/[а-яё]/i.test(w)) { const ws = r.map((x) => x.word); return { main: ws[0], alts: ws.slice(1, 7), offline: true }; }
      const e = r.find((x) => x.word.toLowerCase() === w) || null;
      if (!e && r[0] && r[0].text.startsWith('…')) { const sn = r[0].text.replace(/…/g, '').replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), '').replace(/(^|\s)[а-я]>\s*/g, ' ').replace(/=/g, ''); const m = meanings(sn).flatMap((x) => x.split(/\s*,\s*/)); return { main: m[0] || '', alts: m.slice(1), offline: true }; }
      if (!e) return { main: '', alts: [], offline: true };
      const m = meanings(e.text); return { main: m[0] || '', alts: m.slice(1), offline: true };
    } catch (e) { return { main: '', alts: [], error: true }; }
  }
  async function dictIpa(w) { try { await loadDict(); const i = DMAP.get(w.toLowerCase()); return i == null ? '' : DICT[i][1] ? '/' + DICT[i][1] + '/' : ''; } catch (e) { return ''; } }

  async function dictStatus() { try { return (await kvGet('mueller-info')) || null; } catch (e) { return null; } }
  async function downloadDict(onProgress) {
    const r = await fetch('./mueller.json?dl=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('net');
    const total = Number(r.headers.get('content-length')) || 9084489;
    let text;
    if (r.body && r.body.getReader) {
      const rd = r.body.getReader(); const parts = []; let got = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (onProgress) onProgress(got, total); }
      const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
      text = new TextDecoder().decode(all);
    } else text = await r.text();
    const d = JSON.parse(text); if (!Array.isArray(d) || d.length < 1000) throw new Error('bad');
    await kvSet('mueller', d);
    const info = { count: d.length, date: new Date().toISOString().slice(0, 10) };
    await kvSet('mueller-info', info);
    DICT = d; DMAP = new Map(); d.forEach((e, i) => { const k = e[0].toLowerCase(); if (!DMAP.has(k)) DMAP.set(k, i); });
    return info;
  }

  function err(msg, status) { const e = new Error(msg); e.status = status; return e; }

  // Тот же набор «адресов», что был у сервера, чтобы остальной код не менять.
  async function handle(path, opts = {}) {
    const m = opts.method || 'GET', body = opts.body;
    const [p, qs] = path.split('?'); const q = new URLSearchParams(qs || '');
    if (p === '/api/me') { const created = await seedIfEmpty(); return { ...(await state()), created }; }
    if (p === '/api/settings' && m === 'PUT') { await kvSet('settings', body); return { ok: true }; }
    if (p === '/api/lookup') return lookup(q.get('w') || '');
    if (p === '/api/translate') return translate(q.get('w') || '');
    if (p === '/api/dict') return { entries: (await dictSearch(q.get('w') || '')).map((e) => ({ word: e.word, ipa: e.ipa, text: e.text.length > 2500 ? e.text.slice(0, 2500) + ' …' : e.text, meanings: meanings(e.text) })) };
    if (p === '/api/words' && m === 'POST') {
      const d = clean(body); if (!d.word) throw err('Нет слова', 400);
      const ws = await allWords(); const mx = ws.reduce((a, w) => Math.max(a, w.ord || 0), 0);
      const rec = { ...DEF, ...d, ord: d.ord ?? mx + 1, created: Date.now() };
      const id = await tx(['words'], 'readwrite', (t) => req(t.objectStore('words').add(rec)));
      return { ...rec, id };
    }
    let mm = p.match(/^\/api\/words\/(\d+)$/);
    if (mm && m === 'PUT') {
      const id = Number(mm[1]);
      return tx(['words'], 'readwrite', async (t) => {
        const st = t.objectStore('words'); const cur = await req(st.get(id)); if (!cur) return null;
        const nw = { ...cur, ...clean(body) }; st.put(nw); return nw;
      });
    }
    if (mm && m === 'DELETE') { await tx(['words'], 'readwrite', (t) => { t.objectStore('words').delete(Number(mm[1])); }); return { ok: true }; }
    if (p === '/api/import' && m === 'POST') {
      const words = body.words; if (!Array.isArray(words) || !words.length) throw err('В файле нет слов', 400);
      await tx(['words', 'kv'], 'readwrite', (t) => {
        const st = t.objectStore('words'); st.clear();
        words.forEach((w, i) => { const d = clean(w); if (!d.word) return; d.audio = audioFor(d.word, d.audio); st.add({ ...DEF, ...d, ord: d.ord ?? i, created: Date.now() }); });
        if (body.settings && typeof body.settings === 'object') { const st2 = { ...body.settings }; delete st2.today; t.objectStore('kv').put(st2, 'settings'); }
        t.objectStore('kv').put(true, 'inited');
      });
      return state();
    }
    if (p === '/api/login' || p === '/api/logout') return state();
    throw err('Неизвестная команда', 404);
  }

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  window.LocalStore = { handle, dictStatus, downloadDict };
})();
