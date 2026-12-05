// ============================================================================
// PHONE_APP_V1 (Imran, 28 Nov): AI World on the phone, no laptop.
// This file stands in for Brain.py. Every call the room makes to http://localhost:5005/... is answered here,
// on the phone, straight to Google (Gemini + Gemini Live voice), Groq and Vercel (Grok) with YOUR keys.
// Keys stay on the phone (app storage). Prompts come from phone/prompts.json (exported from Brain.py).
// ============================================================================
(function () {
  const BRAIN = 'http://localhost:5005';
  const STORE = 'aiworld_phone_settings';
  const MEM = 'aiworld_phone_memory';
  const DEF = { provider: 'council', gemini_api_key: '', groq_api_key: '', vercel_api_key: '', openrouter_api_key: '',
    openrouter_model: 'openrouter/free', groq_model: 'openai/gpt-oss-120b', vercel_model: '', gemini_model: 'gemini-3.5-flash-lite',
    live_engine: 'gemini', live_model: 'gemini-3.8-live', live_voice: 'Laomedeia' };   // NATIVE_ACCENT_V1: Laomedeia (upbeat) is her voice
  let P = null;                                            // prompts.json
  const promptsReady = fetch('prompts.json').then(r => r.json()).then(j => { P = j; return j; });
  const S = () => { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch (e) { return Object.assign({}, DEF); } };
  const save = (o) => { try { localStorage.setItem(STORE, JSON.stringify(o)); } catch (e) {} };
  try { if (!localStorage.getItem('aiworld_voice_laomedeia')) {     // NATIVE_ACCENT_V1: once, the old saved Leda becomes Laomedeia (Imran's pick)
    localStorage.setItem('aiworld_voice_laomedeia', '1'); const o = S(); if (!o.live_voice || o.live_voice === 'Leda') { o.live_voice = 'Laomedeia'; save(o); } }
    const o2 = S(); if (o2.live_voice !== 'Laomedeia' || o2.phone_voice === 'android') { o2.live_voice = 'Laomedeia'; o2.phone_voice = 'gemini'; save(o2); } } catch (e) {}   // TWO_VOICES_V1: Laomedeia only, no phone voice
  const mem = () => { try { return JSON.parse(localStorage.getItem(MEM) || '[]'); } catch (e) { return []; } };
  const remember = (role, content) => { const m = mem(); m.push({ role, content: String(content).slice(0, 1500) }); try { localStorage.setItem(MEM, JSON.stringify(m.slice(-24))); } catch (e) {} };
  const G = 'https://generativelanguage.googleapis.com/v1beta/models/';
  const realFetch = window.fetch.bind(window);
  const J = (obj, status) => new Response(JSON.stringify(obj), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
  const pick = (t) => { t = String(t || '').replace(/<think>[\s\S]*?<\/think>/g, ''); return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); };
  const say = (msg) => { console.log('[phone brain] ' + msg); if (/fail|show brain/.test(msg)) try { window.dispatchEvent(new CustomEvent('aiworld-note', { detail: msg })); } catch (e) {} };

  // ---------------------------------------------------------------- the AI services
  // NATIVE_NET_V1: Grok (Vercel) and Groq go through Android (no CORS), so their real error text reaches us
  const NET = {}; let netN = 0;
  window.__netEvent = (id, kind, a, b) => { const n = NET[id]; if (n && n[kind]) n[kind](a, b); };
  function nativeFetch(url, init) {
    init = init || {};
    return new Promise((ok, bad) => {
      const id = 'n' + (++netN), enc = new TextEncoder(); let ctl, gotStatus = false;
      const stream = new ReadableStream({ start(c) { ctl = c; } });
      const fail = (m) => { delete NET[id]; const e = new Error(m); try { ctl.error(e); } catch (x) {} if (!gotStatus) bad(e); };
      NET[id] = {
        status: (code, ct) => { gotStatus = true; ok(new Response(stream, { status: code, headers: { 'Content-Type': ct || 'application/json' } })); },
        chunk: (t) => { try { ctl.enqueue(enc.encode(t)); } catch (x) {} },
        end: () => { delete NET[id]; try { ctl.close(); } catch (x) {} if (!gotStatus) bad(new Error('no answer')); },
        error: (m) => fail(m || 'network error'),
      };
      const sig = init.signal;
      if (sig) { if (sig.aborted) return fail('signal is aborted'); sig.addEventListener('abort', () => { try { window.AndroidNet.cancel(id); } catch (x) {} fail('signal is aborted'); }); }
      const h = {}; try { new Headers(init.headers || {}).forEach((v, k) => { h[k] = v; }); } catch (x) {}
      window.AndroidNet.start(id, url, init.method || 'GET', JSON.stringify(h), typeof init.body === 'string' ? init.body : '');
    });
  }
  const apiFetch = (url, init) => (window.AndroidNet && /^https:\/\/(ai-gateway\.vercel\.sh|api\.groq\.com)\//.test(url)) ? nativeFetch(url, init) : realFetch(url, init);
  async function gemini(model, system, user, json, maxTok) {
    const k = S().gemini_api_key; if (!k) throw new Error('no Gemini key');
    const body = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: Object.assign({ temperature: 1.0, maxOutputTokens: maxTok || 2000 }, json ? { responseMimeType: 'application/json' } : {}) };
    const r = await realFetch(G + model + ':generateContent', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k }, body: JSON.stringify(body) });
    if (!r.ok) { const e = new Error('Gemini ' + r.status); e.code = r.status; throw e; }
    const d = await r.json();
    return ((d.candidates || [])[0] || { content: { parts: [] } }).content.parts.filter(p => !p.thought).map(p => p.text || '').join('');
  }
  async function openai(url, key, model, system, user, json, maxTok, extra) {
    const body = Object.assign({ model, temperature: 0.9, max_tokens: maxTok || 1500,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }, json ? { response_format: { type: 'json_object' } } : {}, extra || {});
    const r = await apiFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(body) });
    if (!r.ok) { let t = ''; try { t = (await r.text()).replace(/\s+/g, ' ').slice(0, 90); } catch (x) {} const e = new Error(url.split('/')[2] + ' ' + r.status + ' ' + t); e.code = r.status; throw e; }
    const d = await r.json(); return (d.choices[0].message.content || '');
  }
  const groq = (system, user, json, maxTok) => { const s = S(); if (!s.groq_api_key) throw new Error('no Groq key');
    return openai('https://api.groq.com/openai/v1/chat/completions', s.groq_api_key, s.groq_model || 'openai/gpt-oss-120b', system, user, json, maxTok,
      /gpt-oss/.test(s.groq_model || 'gpt-oss') ? { reasoning_effort: 'low' } : {}); };

  async function* sseText(r, kind) {                     // streamed text pieces (Gemini ?alt=sse or OpenAI style)
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    while (true) {
      const { value, done } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true }); let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue; const b = line.slice(5).trim(); if (b === '[DONE]') return;
        let d; try { d = JSON.parse(b); } catch (e) { continue; }
        if (kind === 'gemini') for (const c of d.candidates || []) for (const p of (c.content || {}).parts || []) { if (p.text && !p.thought) yield p.text; }
        else for (const c of d.choices || []) { const t = (c.delta || {}).content; if (t) yield t; }
      }
    }
  }
  // STALL_GUARD_V1 (Imran: "brain fail after line 3"): a stream that sends no new part for too long is cut, and the next brain takes over.
  async function* guarded(gen, ctl, firstMs, gapMs) {
    const it = gen[Symbol.asyncIterator](); let first = true;
    while (true) {
      let tm; const stall = new Promise((_, no) => { tm = setTimeout(() => { try { ctl.abort(); } catch (e) {} no(new Error('no new line for ' + Math.round((first ? firstMs : gapMs) / 1000) + ' s')); }, first ? firstMs : gapMs); });
      let r; try { r = await Promise.race([it.next(), stall]); } finally { clearTimeout(tm); }
      if (r.done) return; first = false; yield r.value;
    }
  }
  async function* partsFrom(pieces) {                    // {"lines":[{...},{...}]}: yield each part as soon as its } arrives
    let buf = '', depth = 0, inStr = false, esc = false, start = -1;
    for await (const piece of pieces) for (const ch of piece) {
      buf += ch;
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true;
      else if (ch === '{' || ch === '[') { depth++; if (ch === '{' && depth === 3) start = buf.length - 1; }
      else if (ch === '}' || ch === ']') { if (ch === '}' && depth === 3 && start >= 0) { try { yield JSON.parse(buf.slice(start)); } catch (e) {} start = -1; } depth--; }
    }
  }

  // ---------------------------------------------------------------- chat (typed messages, old live chat)
  function cleanReply(j) {
    j = j || {}; const E = (P && P.emotions) || [], A = (P && P.animations) || [];
    return { response: String(j.response || '').trim() || 'Say that again, slower.', emotion: E.includes(j.emotion) ? j.emotion : 'amused',
      animation: A.includes(j.animation) ? j.animation : 'idle', actions: Array.isArray(j.actions) ? j.actions : [] };
  }
  async function chat(text, context) {
    await promptsReady;
    const hist = mem().slice(-12).map(m => (m.role === 'user' ? 'HE SAID: ' : 'YOU SAID: ') + m.content).join('\n');
    const system = P.personality + '\n\nReturn ONLY one JSON object with the keys response, emotion, animation, actions.';
    const user = (hist ? 'Recent talk:\n' + hist + '\n\n' : '') + (context ? 'Right now in the room: ' + JSON.stringify(context) + '\n\n' : '') + 'He says: ' + text;
    const s = S(), tries = [];
    if (s.gemini_api_key) tries.push(() => gemini(s.gemini_model || 'gemini-3.5-flash-lite', system, user, true, 1200));
    if (s.groq_api_key) tries.push(() => groq(system, user, true, 1200));
    for (const t of tries) { try { const r = cleanReply(pick(await t())); remember('user', text); remember('assistant', r.response); return r; } catch (e) { say('chat try failed: ' + e.message); } }
    throw new Error('No brain answered. Check your keys in the API key box.');
  }

  // ---------------------------------------------------------------- presentation: Groq opening, then Grok (Vercel) or the free Gemini rotation
  const ROT = 'aiworld_phone_showrot';
  function showOrder() {
    const day = new Date(Date.now() - 8 * 3600e3).toISOString().slice(0, 10);
    let st; try { st = JSON.parse(localStorage.getItem(ROT) || '{}'); } catch (e) { st = {}; }
    if (st.day !== day) st = { day, next: st.next || 0, used: [] };
    const R = P.show_rotation, i = (st.next || 0) % R.length; st.next = i + 1; localStorage.setItem(ROT, JSON.stringify(st));
    return { order: R.slice(i).concat(R.slice(0, i), P.show_backups).filter(m => !st.used.includes(m)), used: (m) => { st.used.push(m); localStorage.setItem(ROT, JSON.stringify(st)); } };
  }
  function partOf(ln, first) {
    if (!ln || typeof ln !== 'object') ln = { text: String(ln || '') };
    const t = String(ln.text || '').trim(); if (!t) return null;
    const out = { action: first ? 'wave' : (ln.action || 'talk'), mood: (P.emotions || []).includes(ln.mood) ? ln.mood : 'amused', text: t, pause: 0.5 };
    if (ln.tv && typeof ln.tv === 'object') out.tv = ln.tv;
    return out;
  }
  // SHOW_RACE_V1 (29 Nov, Imran: "brains failing one by one", "Grok not loading"): no more waiting for one brain at a time.
  // At the press of Present, three brains start AT THE SAME TIME: Groq writes the quick opening, and Grok + the first free Gemini
  // race to write the rest. Whoever sends the first real part wins, the loser is stopped. If the winner goes quiet,
  // the next Gemini models and then Groq finish the show. Grok for shows is the NON-reasoning one: it starts writing at once
  // (grok-4.7 thinks silently for a long time before its first word, so it never got to speak).
  const SHOW_GROK = 'spacexai/grok-4.20-non-reasoning';
  function geminiStream(m, system, user, ctl) {
    const s = S();
    const go = (think) => realFetch(G + m + ':streamGenerateContent?alt=sse', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': s.gemini_api_key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: Object.assign({ temperature: 1.0, responseMimeType: 'application/json', maxOutputTokens: 16000 }, think ? { thinkingConfig: { thinkingLevel: 'minimal' } } : {}) }) });
    return (async () => {
      let r = await go(/^gemini-(3|4)/.test(m) && !/lite/.test(m));
      if (r.status === 400) r = await go(false);                      // this model does not take the thinking setting
      if (r.status === 503 || r.status === 500) { await new Promise(z => setTimeout(z, 2000)); r = await go(false); }   // Google busy: one more try
      if (!r.ok) { const e = new Error('Gemini ' + r.status); e.code = r.status; throw e; }
      return partsFrom(sseText(r, 'gemini'));
    })();
  }
  function grokStream(system, user, ctl) {
    const s = S(), saved = String(s.vercel_model || ''), model = /non-reasoning/.test(saved) ? saved : SHOW_GROK;
    return (async () => {
      const r = await apiFetch('https://ai-gateway.vercel.sh/v1/chat/completions', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.vercel_api_key },
        body: JSON.stringify({ model, stream: true, temperature: 1.0, max_tokens: 8000, messages: [{ role: 'system', content: system + '\n\nReturn ONLY the JSON object.' }, { role: 'user', content: user }] }) });
      if (!r.ok) { let t = ''; try { t = (await r.text()).slice(0, 80); } catch (e) {} throw new Error('Vercel ' + r.status + ' ' + t); }
      return partsFrom(sseText(r, 'openai'));
    })();
  }
  function racer(name, open) {                    // start a brain now; .first() waits for its first part
    const ctl = new AbortController(), kill = setTimeout(() => ctl.abort(), 60000);
    const it = open(ctl).then(g => { clearTimeout(kill); return guarded(g, ctl, 60000, 25000)[Symbol.asyncIterator](); });
    const first = it.then(i => i.next()).then(r => { if (r.done) throw new Error('wrote nothing'); return r.value; });
    const me = { name, ctl, it, first, lost: false };
    first.catch(e => { if (!me.lost) say(name + ' failed: ' + e.message); });
    return me;
  }
  async function writeShow(ask, emit) {
    await promptsReady;
    const sh = P.shows[Math.floor(Math.random() * P.shows.length)], s = S(), sent = [];
    const user = sh.user.replace('present yourself in full detail', ask || 'present yourself in full detail');
    const out = (ln) => { const p = partOf(ln, !sent.length); if (p) { sent.push(p); emit({ line: p }); } };
    const restUser = user + '\n\nSOMEONE ELSE ALREADY DID THE OPENING (the hello, the hook and the first roast). Start straight with the story and the main part. Do NOT greet, do NOT introduce yourself again.';
    const so = showOrder(), gems = s.gemini_api_key ? so.order.slice() : [];
    // 1. everyone starts at once
    const opener = s.groq_api_key ? groq(sh.system + '\n\nRIGHT NOW write ONLY the first 3 parts: the opening hook, the first roast, and the start of the story. The rest of the show is written by someone else.', user, true, 900).catch(e => { say('show opening failed: ' + e.message); return ''; }) : Promise.resolve('');
    const racers = [];
    const grokOff = (() => { try { return localStorage.getItem('aiworld_grok_off') === new Date().toISOString().slice(0, 10); } catch (e) { return false; } })();
    if (s.vercel_api_key && !grokOff) { const g = racer('Grok', (ctl) => grokStream(sh.system, restUser, ctl)); racers.push(g);
      g.first.catch(e => { if (/Vercel 40[1-3]/.test(e.message)) try { localStorage.setItem('aiworld_grok_off', new Date().toISOString().slice(0, 10)); } catch (x) {} }); }   // Vercel said no: skip Grok for today
    if (gems.length) { const m = gems.shift(); racers.push(racer(m, (ctl) => geminiStream(m, sh.system, restUser, ctl).catch(e => { if (e.code === 429) so.used(m); throw e; }))); }
    // 2. the opening is said first
    try { (pick(await opener).lines || []).slice(0, 3).forEach(out); } catch (e) {}
    const n0 = sent.length;
    // 3. the race: first brain with a real part wins
    let win = null, firstPart = null;
    if (racers.length) {
      const late = gems.find(m => /lite/.test(m));
      if (late) {                                          // nobody has a line after 20 s: the fast Flash-Lite joins the race
        const lateP = new Promise((ok, no) => setTimeout(() => {
          if (win) return no(new Error('not needed'));
          gems.splice(gems.indexOf(late), 1); const r = racer(late, (ctl) => geminiStream(late, sh.system, restUser, ctl)); racers.push(r);
          r.first.then(v => { if (!win) win = r; ok(v); }, no);
        }, 20000));
        lateP.catch(() => {});
        try { firstPart = await Promise.any(racers.map(r => r.first.then(v => { if (!win) win = r; return v; })).concat([lateP])); } catch (e) {}
      } else {
        try { firstPart = await Promise.any(racers.map(r => r.first.then(v => { if (!win) win = r; return v; }))); } catch (e) {}
      }
      for (const r of racers) if (r !== win) { r.lost = true; try { r.ctl.abort(); } catch (e) {} }
      if (win) {
        say('show brain: ' + win.name);
        out(firstPart);
        try { const it = await win.it; while (true) { const r = await it.next(); if (r.done) break; out(r.value); } }
        catch (e) { say(win.name + ' failed: ' + e.message); }
      }
    }
    // 4. winner stopped early or nobody won: the next free Gemini models, one at a time, then Groq
    const cont = () => user + '\n\nTHE SHOW ALREADY STARTED. You already said: ' + sent.map(p => p.text).join(' | ') + '\nCONTINUE from there, do not greet again, do not repeat.';
    while (sent.length - n0 < 4 && gems.length) {
      const m = gems.shift(), r = racer(m, (ctl) => geminiStream(m, sh.system, cont(), ctl).catch(e => { if (e.code === 429) so.used(m); throw e; }));
      try { out(await r.first); const it = await r.it; while (true) { const x = await it.next(); if (x.done) break; out(x.value); } } catch (e) {}
    }
    if (sent.length - n0 < 4 && s.groq_api_key) {
      try { (pick(await groq(sh.system, cont(), true, 7000)).lines || []).forEach(out); } catch (e) { say('show backup failed: ' + e.message); }
    }
    if (!sent.length) say('show failed: no brain answered. Check the keys under More > API key');
    return sent;
  }
  function streamResponse(run) {
    const enc = new TextEncoder();
    return new Response(new ReadableStream({ async start(c) {
      const emit = (o) => { try { c.enqueue(enc.encode(JSON.stringify(o) + '\n')); } catch (e) {} };
      try { await run(emit); } catch (e) { emit({ done: true, error: String(e.message || e) }); }
      try { c.close(); } catch (e) {}
    } }), { status: 200, headers: { 'Content-Type': 'application/x-ndjson' } });
  }

  // ---------------------------------------------------------------- answer the room's calls
  async function handle(path, method, body, query) {
    const s = S();
    if (path === '/' || path === '/health') return J({ status: 'ok', brain: 'phone', provider: 'phone' });
    if (path === '/settings') {
      if (method === 'POST') {
        const n = Object.assign({}, s);
        for (const [k, v] of Object.entries(body || {})) {
          const key = k.replace(/^(gemini|groq|vercel|openrouter)_api_key$/, '$1_api_key');
          n[key] = typeof v === 'string' ? v.trim() : v;
        }
        save(n); if (body.vercel_api_key) try { localStorage.removeItem('aiworld_grok_off'); } catch (e) {}
      }
      await promptsReady; const t = S();
      return J({ provider: t.provider, council_ready: false, gemini_key: t.gemini_api_key, groq_key: t.groq_api_key, groq_model: t.groq_model, groq_models: P.groq_models,
        vercel_key: t.vercel_api_key, vercel_model: t.vercel_model || P.vercel_model, openrouter_key: t.openrouter_api_key, openrouter_model: t.openrouter_model,
        live_engine: t.live_engine, live_model: t.live_model, live_models: P.live_models, live_voice: t.live_voice, live_voices: P.live_voices, gemini_model: t.gemini_model });
    }
    if (path === '/live_token') {                              // the phone talks to Gemini Live with the key itself (no laptop to make a token)
      await promptsReady;
      if (!s.gemini_api_key) return J({ error: 'Put your Gemini key in the API key box first.' }, 400);
      const hist = mem().slice(-10).map(m => (m.role === 'user' ? 'He: ' : 'You: ') + m.content).join('\n');
      return J({ token: 'phone', key: s.gemini_api_key, api_version: 'v1beta', model: s.live_model || P.live_models[0], voice: s.live_voice || 'Laomedeia',
        system: P.live_system + (hist ? '\n\nWHAT YOU TWO SAID LAST TIME:\n' + hist : '') + (body && body.context ? '\n\nRIGHT NOW: ' + JSON.stringify(body.context) : ''),
        emotions: P.emotions, actions: P.room_actions });
    }
    if (path === '/live_log') { if (body.user) remember('user', body.user); if (body.her) remember('assistant', body.her); return J({ ok: true }); }
    if (path === '/judge') {
      await promptsReady;
      const user = 'She is saying: ' + String(body.her || '').slice(0, 400) + '\nHe just said: ' + String(body.heard || '') + (body.show ? '\n(She is giving a presentation.)' : '');
      for (const f of [() => gemini('gemini-3.5-flash-lite', P.judge, user, true, 200), () => groq(P.judge, user, true, 200)]) {
        try { const j = pick(await f()); if (['now', 'later', 'ignore', 'stop'].includes(j.do)) return J({ do: j.do, why: String(j.why || '').slice(0, 120), by: 'phone' }); } catch (e) {}
      }
      return J({ error: 'judge down' }, 500);
    }
    if (path === '/idle') {                                    // IDLE_LIFE_V1: the AI picks what she does in her free time
      await promptsReady;
      const ch = (body.choices || []).filter(c => c && c.id), ids = ch.map(c => String(c.id));
      if (!ids.length || !P.idle) return J({ error: 'no choices' }, 400);
      const user = 'Things she can do now:\n' + ch.slice(0, 40).map(c => '- ' + c.id + ': ' + String(c.what || '').slice(0, 120)).join('\n') +
        '\n\nHer state: mood ' + body.mood + '/100, energy ' + body.energy + '/100, boredom ' + body.bored + '. Local time: ' + String(body.time || '?').slice(0, 20) +
        '.\nShe did recently (newest last): ' + ((body.last || []).slice(-6).join(', ') || 'nothing yet') + '.\nRight now in the room: ' + String(body.now || 'nothing special').slice(0, 300);
      for (const f of [() => gemini('gemini-3.5-flash-lite', P.idle, user, true, 200), () => groq(P.idle, user, true, 200)]) {
        try { const j = pick(await f()); if (ids.includes(String(j.do))) return J({ do: String(j.do), say: String(j.say || '').slice(0, 120), text: String(j.text || '').slice(0, 60), why: String(j.why || '').slice(0, 120), by: 'phone' }); } catch (e) {}
      }
      return J({ error: 'idle brain down' }, 500);
    }
    if (path === '/think') {
      await promptsReady; const q = String(body.question || '');
      for (const f of [() => gemini('gemini-3.5-flash-lite', P.think, q, false, 900), () => groq(P.think, q, false, 900)]) { try { return J({ answer: (await f()).trim(), by: 'phone' }); } catch (e) {} }
      return J({ error: 'No brain answered.' }, 500);
    }
    if (path === '/brain') { try { return J(await chat(body.text || body.message || '', body.context)); } catch (e) { return J({ error: e.message }, 503); } }
    if (path === '/brain_stream') return streamResponse(async (emit) => {
      const r = await chat(body.text || body.message || '', body.context);
      for (const sn of r.response.split(/(?<=[.?!])\s+/).filter(Boolean)) emit({ say: sn });
      emit(Object.assign({ done: true }, r));
    });
    if (path === '/present_stream') return streamResponse(async (emit) => {
      const parts = await writeShow(String(body.ask || ''), emit); emit({ done: true, count: parts.length });
    });
    if (path === '/present') { const parts = []; await writeShow(String(body.ask || ''), (o) => o.line && parts.push(o.line)); return parts.length ? J({ lines: parts }) : J({ error: 'No brain wrote the show.' }, 500); }
    if (path === '/draw') {                                    // PHONE_TV_V1 + DRAW_SAVE_V2: TV drawings, saved on the phone and reused
      await promptsReady; const what = String(body.what || '').trim().slice(0, 200);
      if (!what) return J({ error: 'nothing to draw' }, 400);
      const saved = savedLookup('aiworld_draw_', what); if (saved && saved.svg) return J(Object.assign({ by: 'saved drawing' }, saved));
      const tries = [], user = 'Draw: ' + what + '\n(Keep it simple: about 15 to 40 shapes, so it draws fast.)';
      if (s.gemini_api_key) tries.push(['gemini-3.5-flash-lite', () => gemini('gemini-3.5-flash-lite', P.draw, user, false, 5000)]);   // fastest, 500 a day free
      if (s.groq_api_key) tries.push(['groq', () => groq(P.draw, user, false, 5000)]);
      if (s.gemini_api_key) tries.push(['gemini-3.1-flash-lite', () => gemini('gemini-3.1-flash-lite', P.draw, user, false, 5000)], ['gemini-3.5-flash', () => gemini('gemini-3.5-flash', P.draw, user, false, 6000)]);
      const why = [];
      for (const [who, f] of tries) {
        try {
          const text = await f(), svg = cleanSvg(text), dm = /<desc>([\s\S]*?)<\/desc>/i.exec(text);
          const out = { svg, desc: dm ? dm[1].replace(/<[^>]*>/g, '').trim().slice(0, 300) : '' };
          saveLookup('aiworld_draw_', what, out);
          return J(Object.assign({ by: who }, out));
        } catch (e) { why.push(who + ': ' + e.message); }
      }
      say('drawing failed: ' + why.join(' | '));
      return J({ error: 'No brain could draw it: ' + why.join(' | ') }, 500);
    }
    if (path === '/sculpt') {                                  // PHONE_SCULPT_V1: same rules as Brain.py make_sculpture, saved on the phone
      await promptsReady; const what = String(body.what || '').trim().slice(0, 160);
      if (!what) return J({ error: 'nothing to sculpt' }, 400);
      const forma = body.kind === 'forma' && !!P.sculpt_forma;   // FORMA_SCULPT_V1: a Forma recipe, or the old simple shapes
      const SYS = forma ? P.sculpt_forma : P.sculpt, KEY = forma ? 'aiworld_sculptf_' : 'aiworld_sculpt_', clean = forma ? cleanForma : cleanSculpture;
      const saved = savedLookup(KEY, what); if (saved && (forma ? saved.forma : saved.parts)) return J(Object.assign({ by: 'saved sculpture' }, saved));
      const tries = [], user = 'Build: ' + what, room = forma ? 9000 : 6000;
      if (s.gemini_api_key) tries.push(['gemini-3.5-flash', () => gemini('gemini-3.5-flash', SYS, user, true, room)], ['gemini-3.5-flash-lite', () => gemini('gemini-3.5-flash-lite', SYS, user, true, room - 1000)]);
      if (s.groq_api_key) tries.push(['groq', () => groq(SYS, user, true, room - 1000)]);
      const why = [];
      for (const [who, f] of tries) {
        try { const sc = clean(await f()); saveLookup(KEY, what, sc); return J(Object.assign({ by: who }, sc)); }
        catch (e) { why.push(who + ': ' + e.message); }
      }
      say('sculpt failed: ' + why.join(' | '));
      return J({ error: 'No brain could sculpt it: ' + why.join(' | ') }, 500);
    }
    if (path === '/picture') {                                 // PHONE_TV_V1: a real photo from Wikipedia, like Brain.py
      const q = String((new URLSearchParams(query || '')).get('q') || '').trim().slice(0, 120);
      if (!q) return J({ error: 'no picture words' }, 400);
      const H = { 'Api-User-Agent': 'AIWorld/1.0 (class project, Bridgewater State University)' };
      try {
        const sr = await realFetch('https://en.wikipedia.org/w/rest.php/v1/search/page?q=' + encodeURIComponent(q) + '&limit=5', { headers: H });
        const pages = ((await sr.json()).pages) || [];
        for (const pg of pages) {
          if (!pg.key) continue;
          const sm = await (await realFetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(pg.key), { headers: H })).json();
          let img = (sm.originalimage || {}).source || (sm.thumbnail || {}).source;
          if (!img || /\.svg$/i.test(img)) continue;
          if (sm.thumbnail && (sm.originalimage || {}).width > 1600) img = sm.thumbnail.source;
          const ir = await realFetch(img); if (!ir.ok) continue;
          const blob = await ir.blob();
          return new Response(blob, { status: 200, headers: { 'Content-Type': blob.type || 'image/jpeg', 'X-Picture-Title': encodeURIComponent(sm.title || q) } });
        }
        throw new Error('no photo found for ' + q);
      } catch (e) { return J({ error: String(e.message || e) }, 404); }
    }
    return J({ error: 'Not on the phone yet: ' + path }, 404);     // /look: laptop only for now
  }
  // DRAW_SAVE_V2: a saved drawing is reused when the words are close enough ("a girl at a desk" = "the girl sitting at her desk")
  const STOP = new Set('a an the of and with at in on to her his my your its for from by is are simple drawing picture diagram showing'.split(' '));
  const words = (t) => String(t).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w)).map(w => w.replace(/(ing|s)$/, ''));
  function savedLookup(prefix, what) {
    const want = new Set(words(what)); if (!want.size) return null;
    let best = null, bestScore = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i); if (!k || !k.startsWith(prefix)) continue;
      let v; try { v = JSON.parse(localStorage.getItem(k)); } catch (e) { continue; }
      const have = new Set(words(v.what || k.slice(prefix.length).replace(/_/g, ' ')));
      const both = [...want].filter(w => have.has(w)).length, score = both / (new Set([...want, ...have]).size || 1);
      if (score > bestScore) { bestScore = score; best = v; }
    }
    return bestScore >= 0.7 ? best : null;
  }
  function saveLookup(prefix, what, data) {
    const k = prefix + words(what).join('_').slice(0, 80);
    try { localStorage.setItem(k, JSON.stringify(Object.assign({ what }, data))); } catch (e) {        // full: drop the oldest saved ones
      const ks = []; for (let i = 0; i < localStorage.length; i++) { const x = localStorage.key(i); if (x && x.startsWith(prefix)) ks.push(x); }
      ks.slice(0, 10).forEach(x => localStorage.removeItem(x)); try { localStorage.setItem(k, JSON.stringify(Object.assign({ what }, data))); } catch (e2) {}
    }
  }
  function cleanSculpture(text) {                            // same as Brain.py clean_sculpture: only shapes, sizes, places, colors
    text = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '');
    const d = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)), parts = [];
    const num = (v, def) => { v = Number(v); return isFinite(v) && Math.abs(v) < 100 ? v : def; };
    const three = (a, def) => (Array.isArray(a) ? a : []).concat([def, def, def]).slice(0, 3);
    for (const p of (d.parts || []).slice(0, 60)) {
      if (!p || !(P.sculpt_shapes || []).includes(p.shape)) continue;
      parts.push({ shape: p.shape, size: three(p.size, 0.1).map(x => Math.max(0.005, Math.abs(num(x, 0.1)))), pos: three(p.pos, 0).map(x => num(x, 0)),
        rot: three(p.rot, 0).map(x => num(x, 0)), color: /^#[0-9a-fA-F]{6}$/.test(String(p.color)) ? p.color : '#cccccc' });
    }
    if (parts.length < 2) throw new Error('sculpture too empty');
    return { name: String(d.name || '').slice(0, 60), desc: String(d.desc || '').slice(0, 300), parts };
  }
  function cleanForma(text) {                               // FORMA_SCULPT_V1: same as Brain.py clean_forma (the page checks the recipe itself)
    text = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '');
    const d = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    const code = String(d.forma || '').trim().replace(/^```[a-zA-Z]*\s*|\s*```$/g, '').trim();
    if (!code || code.length > 6000) throw new Error('no usable Forma recipe');
    if (/\b(load|export|units)\s*\(/.test(code)) throw new Error('recipe uses something not allowed');
    if (!/^\s*[A-Za-z]\w*\s*=/m.test(code)) throw new Error('recipe has no parts');
    return { name: String(d.name || '').slice(0, 60), desc: String(d.desc || '').slice(0, 300), forma: code, kind: 'forma' };
  }
  function cleanSvg(text) {                                  // same as Brain.py clean_svg: only plain drawing shapes, nothing that can run
    text = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '');
    const m = /<svg[\s\S]*?<\/svg>/i.exec(text); if (!m) throw new Error('no <svg> in the answer');
    const body = m[0], vb = /viewBox\s*=\s*"([\d.\s\-]+)"/.exec(body), out = [];
    const OK = ['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2', 'points', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'style'];
    const re = new RegExp('<(' + (P.svg_tags || ['path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon']).join('|') + ')\\b([^>]*?)/?>', 'gi'); let el;
    while ((el = re.exec(body))) {
      const keep = []; const ar = /([a-zA-Z][a-zA-Z0-9\-]*)\s*=\s*"([^"]*)"/g; let a;
      while ((a = ar.exec(el[2]))) { const k = a[1].toLowerCase(), v = a[2];
        if (k.startsWith('on') || k.includes('href') || /url\(|javascript/i.test(v)) continue;
        if (OK.includes(k)) keep.push(k + '="' + v.replace(/[<>]/g, '') + '"'); }
      out.push('<' + el[1].toLowerCase() + ' ' + keep.join(' ') + '/>');
    }
    if (out.length < 3) throw new Error('drawing too empty');
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + (vb ? vb[1] : '0 0 400 300') + '">' + out.slice(0, 120).join('') + '</svg>';
  }

  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    let path = null;
    if (url.startsWith(BRAIN)) path = url.slice(BRAIN.length).split('?')[0] || '/';
    else if (url === 'brain') path = '/brain';
    if (path === null) return realFetch(input, init);
    let body = {}; try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
    return handle(path, (init && init.method) || 'GET', body, (url.split('?')[1] || '')).catch(e => J({ error: String(e.message || e) }, 500));
  };
  window.AIWorld = window.AIWorld || {};
  window.AIWorld.phone = true;

  // ---------------------------------------------------------------- GEMINI_VOICE_V1: her Gemini Live voice (Leda) reads EVERYTHING
  // Typed chat and presentations use the page's "browser voice" path; on the phone that path is answered here:
  // one Gemini Live connection that only reads text out loud (Live voice = unlimited on the free key).
  // If Gemini cannot be reached, Android's own voice speaks instead.
  const GV = { ws: null, ready: null, queue: [], cur: null, srcs: [], playAt: 0, gen: 0 };
  const unb64 = (str) => { const b = atob(str), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
  function gvCtx() { try { if (typeof voiceCtx === 'function') voiceCtx(); } catch (e) {} return (typeof VOICE !== 'undefined' && VOICE.ctx) ? VOICE : null; }
  function gvConnect() {
    if (GV.ready) return GV.ready;
    const s = S(); if (!s.gemini_api_key) return Promise.reject(new Error('no Gemini key'));
    GV.ready = new Promise((ok, bad) => {
      const ws = new WebSocket('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=' + encodeURIComponent(s.gemini_api_key));
      GV.ws = ws; const t = setTimeout(() => bad(new Error('Gemini voice timeout')), 12000);
      ws.onopen = () => ws.send(JSON.stringify({ setup: { model: 'models/' + (s.live_model || 'gemini-3.8-live'),
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: s.live_voice || 'Laomedeia' } } } },
        systemInstruction: { parts: [{ text: 'You are only a voice actor. Every message is a line from a script. Say it out loud EXACTLY as written, '
          + 'word for word, with natural feeling (sassy, funny, warm). Never add words, never answer it, never comment, never skip anything. '
          + 'Never translate a line: read it in the language it is written in. NATIVE_ACCENT_V1: speak every language like a born native speaker of it, never with an English accent: Hindi like a young woman from Delhi (natural Hindustani, everyday words, not textbook Sanskrit words), Pashto like a native Pashtun from Peshawar (Peshawar Pashto only, not Kabul or Kandahar Pashto, not Urdu or Persian), Urdu like someone from Lahore or Karachi, Spanish like a native Latin American speaker (Mexican style), English in your normal American voice. Hinglish (Hindi and English mixed) sounds like a Delhi girl talking to friends.'
          + ((window.AIWorld && window.AIWorld.voicePace) === 'normal' ? '' : ' Read at a brisk, fast pace, like an excited host, with only short pauses.') }] } } }));   // VOICE_SPEED_V1
      ws.onmessage = async (ev) => {
        let m; try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : await ev.data.text()); } catch (e) { return; }
        if (m.setupComplete) { clearTimeout(t); ok(ws); return; }
        const sc = m.serverContent; if (!sc || !GV.cur) return;
        for (const p of (sc.modelTurn && sc.modelTurn.parts) || []) if (p.inlineData && /audio\/pcm/.test(p.inlineData.mimeType)) gvPlay(p.inlineData.data, GV.cur);
        if (sc.turnComplete) gvFinish(GV.cur);
      };
      const down = () => { clearTimeout(t); GV.ws = null; GV.ready = null; if (GV.cur) { const c = GV.cur; GV.cur = null; gvFallback(c); } };
      ws.onerror = () => { down(); bad(new Error('Gemini voice error')); };
      ws.onclose = down;
    });
    return GV.ready;
  }
  function gvPlay(b64, job) {
    const V = gvCtx(); if (!V || job.gen !== GV.gen) return;
    const pcm = new Int16Array(unb64(b64)), f = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) f[i] = pcm[i] / 32768;
    const buf = V.ctx.createBuffer(1, f.length, 24000); buf.copyToChannel(f, 0);
    const src = V.ctx.createBufferSource(); src.buffer = buf; src.connect(V.inp || V.analyser);   // LIPSYNC_V1: through the lip sync model, like the laptop
    const sp = (window.AIWorld && window.AIWorld.voiceSpeed) || 1; src.playbackRate.value = sp;   // VOICE_SPEED_V1
    GV.playAt = Math.max(V.ctx.currentTime + 0.03, GV.playAt);
    try { window.AIWorld.lipAhead.push(f, 24000, GV.playAt, sp); } catch (e) {}   // LIP_AHEAD_V1: mouth shapes timed to the exact play moment
    src.start(GV.playAt); GV.playAt += buf.duration / sp;
    GV.srcs.push(src); src.onended = () => { GV.srcs = GV.srcs.filter(x => x !== src); };
    if (!job.started) { job.started = true; if (job.u.onstart) job.u.onstart({}); }
  }
  function gvFinish(job) {
    const V = gvCtx(); const left = V ? Math.max(0, GV.playAt - V.ctx.currentTime) : 0;
    GV.cur = null;
    setTimeout(() => { if (job.u.onend) job.u.onend({}); gvNext(); }, left * 1000 + 60);
  }
  function gvFallback(job) {                                // Gemini voice failed: Android voice reads this line
    if (window.AndroidTTS && window.__androidSpeak) window.__androidSpeak(job.u); else if (job.u.onend) job.u.onend({});
    gvNext();
  }
  async function gvNext() {
    if (GV.cur || !GV.queue.length) return;
    const job = GV.queue.shift(); GV.cur = job;
    try {
      const ws = await gvConnect();
      job.timer = setTimeout(() => { if (GV.cur === job && !job.started) { GV.cur = null; gvFallback(job); } }, 9000);
      ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: job.u.text }] }], turnComplete: true } }));
    } catch (e) { say('Gemini voice: ' + e.message); GV.cur = null; gvFallback(job); }
  }
  // Android's own voice (backup), through the app
  if (window.AndroidTTS) {
    const waiting = {}; let n = 0;
    window.__ttsEvent = (id, ev) => { const u = waiting[id]; if (!u) return; if (ev === 'start' && u.onstart) u.onstart({}); if (ev === 'end') { delete waiting[id]; if (u.onend) u.onend({}); } };
    window.__androidSpeak = (u) => { const id = 'u' + (++n); waiting[id] = u; window.AndroidTTS.speak(id, u.text, u.rate || 1, u.pitch || 1); };
    window.__androidStop = () => { for (const k in waiting) delete waiting[k]; window.AndroidTTS.stop(); };
  }
  const GSS = {
    getVoices: () => [],
    // NO_CUT_V1: tell the page the truth, so it does not start the next line (and cut this one) while she is still talking
    get speaking() { const V = gvCtx(); return !!(GV.cur || GV.srcs.length || (V && GV.playAt > V.ctx.currentTime)); },
    get pending() { return GV.queue.length > 0; },
    speak(u) { if (!S().gemini_api_key || S().phone_voice === 'android') { if (window.__androidSpeak) window.__androidSpeak(u); else if (u.onend) u.onend({}); return; }
      GV.queue.push({ u, gen: GV.gen, started: false }); gvNext(); },
    cancel() { GV.gen++; GV.queue = []; if (GV.cur) { clearTimeout(GV.cur.timer); GV.cur = null; try { GV.ws && GV.ws.close(); } catch (e) {} }   // a half-read line must not leak into the next one
       GV.srcs.forEach(x => { try { x.stop(); } catch (e) {} }); GV.srcs = []; GV.playAt = 0; try { window.AIWorld.lipAhead.clear(); } catch (e) {}
      if (window.__androidStop) window.__androidStop(); }
  };
  // the browser's own speechSynthesis is read-only: put ours in its place this way
  Object.defineProperty(window, 'speechSynthesis', { value: GSS, configurable: true, writable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: function (text) { this.text = text; this.rate = 1; this.pitch = 1; }, configurable: true, writable: true });
  // VOICE_MENU_V1 (29 Nov): the Voice button is a real menu: pick her Gemini voice, her speed, the phone's own voice, or off.
  // Voice names and descriptions are Google's own list for the Live API (Leda = Youthful, Laomedeia = Upbeat ...).
  const VOICE_INFO = { Laomedeia: 'upbeat' };   // TWO_VOICES_V1 (Imran, 30 Nov): Laomedeia is her only Gemini voice
  const SPEEDS = [[1, 'normal'], [1.15, 'fast'], [1.3, 'faster']];
  function voiceMenu(v) {
    const s = S(), cur = s.live_voice || 'Laomedeia', sp = (window.AIWorld && window.AIWorld.voiceSpeed) || 1;
    const spName = (SPEEDS.find(x => Math.abs(x[0] - sp) < 0.01) || [sp, sp + 'x'])[1];
    const off = v.value === 'off', android = s.phone_voice === 'android';
    v.innerHTML = '';
    const add = (parent, value, text) => { const o = document.createElement('option'); o.value = value; o.textContent = text; parent.appendChild(o); return o; };
    add(v, 'browser', off ? 'Voice: Off' : android ? 'Voice: Phone' : 'Voice: ' + cur + (spName === 'normal' ? '' : ' (' + spName + ')')).hidden = true;
    const g1 = document.createElement('optgroup'); g1.label = 'Her voice (Gemini)'; v.appendChild(g1);
    for (const n of Object.keys(VOICE_INFO)) add(g1, 'gv:' + n, (n === cur && !android ? '✓ ' : '') + n + ' - ' + VOICE_INFO[n]);
    const g2 = document.createElement('optgroup'); g2.label = 'Speed'; v.appendChild(g2);
    for (const [x, name] of SPEEDS) add(g2, 'sp:' + x, (Math.abs(x - sp) < 0.01 ? '✓ ' : '') + name[0].toUpperCase() + name.slice(1) + ' (' + x + 'x)');
    const g3 = document.createElement('optgroup'); g3.label = 'Other'; v.appendChild(g3);
    add(g3, 'off', (off ? '✓ ' : '') + 'Voice off');
    v.value = off ? 'off' : 'browser';
  }
  function gvReset() { GSS.cancel(); try { GV.ws && GV.ws.close(); } catch (e) {} GV.ws = null; GV.ready = null; }   // next line connects with the new voice
  document.addEventListener('change', (e) => {
    const v = e.target; if (!v || v.id !== 'voicesel') return;
    const val = v.value, s = S();
    if (val === 'browser') return;
    if (val === 'off') { setTimeout(() => voiceMenu(v), 0); return; }                // the page turns the voice off itself
    e.stopImmediatePropagation();
    let test = '';
    if (val.startsWith('gv:')) { s.live_voice = val.slice(3); s.phone_voice = 'gemini'; save(s); gvReset(); test = 'Hi, I am ' + s.live_voice + '. This is how I sound.'; }
    else if (val.startsWith('sp:')) { window.AIWorld.voiceSpeed = +val.slice(3); test = 'This is my new speed.'; }
    else if (val === 'pv:android') { s.phone_voice = 'android'; save(s); gvReset(); test = 'This is the phone voice.'; }
    v.value = 'browser';
    if (typeof VS !== 'undefined' && VS.mode === 'off') { VS.mode = 'browser'; try { localStorage.setItem('aiworld_voice_mode', 'browser'); } catch (x) {} }
    voiceMenu(v);
    try { if (window.AIWorld.geminiLive && window.AIWorld.geminiLive.isOn()) window.dispatchEvent(new CustomEvent('aiworld-note', { detail: 'New voice: turn Live chat off and on to use it there.' })); } catch (x) {}
    if (test && typeof sayMain === 'function') { try { stopVoices(); } catch (x) {} sayMain(test); }
  }, true);
  document.addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style'); st.textContent = '#ak_cchip{display:none!important}'; document.head.appendChild(st);   // no AI Council on the phone
    setTimeout(() => {                                       // phone: her voice = Gemini Live (Live chat) + phone voice for everything else
      const v = document.getElementById('voicesel');
      if (v) { voiceMenu(v); v.value = 'browser'; v.dispatchEvent(new Event('change')); voiceMenu(v); }   // TWO_VOICES_V1: voiceMenu adds the 'browser' (Laomedeia) choice
      const s = S(); if (!s.gemini_api_key && !s.groq_api_key) { const b = document.getElementById('apikeybtn'); if (b) b.click(); }   // first start: open the key box
    }, 1500);
  });
})();
