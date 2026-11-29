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
    live_engine: 'gemini', live_model: 'gemini-3.8-live', live_voice: 'Leda' };
  let P = null;                                            // prompts.json
  const promptsReady = fetch('prompts.json').then(r => r.json()).then(j => { P = j; return j; });
  const S = () => { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch (e) { return Object.assign({}, DEF); } };
  const save = (o) => { try { localStorage.setItem(STORE, JSON.stringify(o)); } catch (e) {} };
  const mem = () => { try { return JSON.parse(localStorage.getItem(MEM) || '[]'); } catch (e) { return []; } };
  const remember = (role, content) => { const m = mem(); m.push({ role, content: String(content).slice(0, 1500) }); try { localStorage.setItem(MEM, JSON.stringify(m.slice(-24))); } catch (e) {} };
  const G = 'https://generativelanguage.googleapis.com/v1beta/models/';
  const realFetch = window.fetch.bind(window);
  const J = (obj, status) => new Response(JSON.stringify(obj), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
  const pick = (t) => { t = String(t || '').replace(/<think>[\s\S]*?<\/think>/g, ''); return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); };
  const say = (msg) => { console.log('[phone brain] ' + msg); if (/fail/.test(msg)) try { window.dispatchEvent(new CustomEvent('aiworld-note', { detail: msg })); } catch (e) {} };

  // ---------------------------------------------------------------- the AI services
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
    const r = await realFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(body) });
    if (!r.ok) { const e = new Error(url.split('/')[2] + ' ' + r.status); e.code = r.status; throw e; }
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
  async function writeShow(ask, emit) {
    await promptsReady;
    const sh = P.shows[Math.floor(Math.random() * P.shows.length)], s = S(), sent = [];
    const user = sh.user.replace('present yourself in full detail', ask || 'present yourself in full detail');
    const out = (ln) => { const p = partOf(ln, !sent.length); if (p) { sent.push(p); emit({ line: p }); } };
    try {                                                     // 1. fast opening
      const t = await groq(sh.system + '\n\nRIGHT NOW write ONLY the first 4 parts: the opening hook, the first roast, and the start of the story. The rest of the show is written by someone else.', user, true, 900);
      (pick(t).lines || []).slice(0, 4).forEach(out);
    } catch (e) { say('show opening failed: ' + e.message); }
    const n0 = sent.length;
    const cont = () => sent.length ? user + '\n\nTHE SHOW ALREADY STARTED. You already said: ' + sent.map(p => p.text).join(' | ') + '\nCONTINUE from there, do not greet again, do not repeat.' : user;
    if (s.vercel_api_key) {                                   // 2a. Grok (roast champion) through Vercel
      try {
        const ctl = new AbortController(), kill = setTimeout(() => ctl.abort(), 30000);
        const r = await realFetch('https://ai-gateway.vercel.sh/v1/chat/completions', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.vercel_api_key },
          body: JSON.stringify({ model: s.vercel_model || P.vercel_model, stream: true, temperature: 1.0, max_tokens: 8000,
            messages: [{ role: 'system', content: sh.system + '\n\nReturn ONLY the JSON object.' }, { role: 'user', content: cont() }] }) });
        clearTimeout(kill); if (!r.ok) throw new Error('Vercel ' + r.status);
        for await (const ln of guarded(partsFrom(sseText(r, 'openai')), ctl, 25000, 20000)) out(ln);
      } catch (e) { say('Grok failed: ' + e.message); }
    }
    if (s.gemini_api_key && sent.length - n0 < 8) {           // 2b. free Gemini rotation, streamed
      const so = showOrder();
      for (const m of so.order) {
        const got = sent.length;
        try {
          const ctl = new AbortController();
          const go = (think) => realFetch(G + m + ':streamGenerateContent?alt=sse', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': s.gemini_api_key },
            body: JSON.stringify({ systemInstruction: { parts: [{ text: sh.system }] }, contents: [{ role: 'user', parts: [{ text: cont() }] }],
              generationConfig: Object.assign({ temperature: 1.0, responseMimeType: 'application/json', maxOutputTokens: 16000 }, think ? { thinkingConfig: { thinkingLevel: 'low' } } : {}) }) });
          const kill = setTimeout(() => ctl.abort(), 30000);
          let r = await go(/^gemini-(3|4)/.test(m) && !/lite/.test(m));
          if (r.status === 400) r = await go(false);
          if (r.status === 503 || r.status === 500) { await new Promise(z => setTimeout(z, 2000)); r = await go(false); }   // Google busy: one more try
          clearTimeout(kill);              // this model does not take the thinking setting: ask again without it
          if (r.status === 429) { so.used(m); continue; }
          if (!r.ok) throw new Error('Gemini ' + r.status);
          for await (const ln of guarded(partsFrom(sseText(r, 'gemini')), ctl, 25000, 20000)) out(ln);
        } catch (e) { say(m + ' failed: ' + e.message); }
        if (sent.length - n0 >= 8) break;
      }
    }
    if (sent.length - n0 < 8 && s.groq_api_key) {             // 3. backup
      try { (pick(await groq(sh.system, cont(), true, 7000)).lines || []).forEach(out); } catch (e) { say('show backup failed: ' + e.message); }
    }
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
  async function handle(path, method, body) {
    const s = S();
    if (path === '/' || path === '/health') return J({ status: 'ok', brain: 'phone', provider: 'phone' });
    if (path === '/settings') {
      if (method === 'POST') {
        const n = Object.assign({}, s);
        for (const [k, v] of Object.entries(body || {})) {
          const key = k.replace(/^(gemini|groq|vercel|openrouter)_api_key$/, '$1_api_key');
          n[key] = typeof v === 'string' ? v.trim() : v;
        }
        save(n);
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
      return J({ token: 'phone', key: s.gemini_api_key, api_version: 'v1beta', model: s.live_model || P.live_models[0], voice: s.live_voice || 'Leda',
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
    return J({ error: 'Not on the phone yet: ' + path }, 404);     // /draw, /sculpt, /look, /picture: laptop only for now
  }

  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    let path = null;
    if (url.startsWith(BRAIN)) path = url.slice(BRAIN.length).split('?')[0] || '/';
    else if (url === 'brain') path = '/brain';
    if (path === null) return realFetch(input, init);
    let body = {}; try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (e) {}
    return handle(path, (init && init.method) || 'GET', body).catch(e => J({ error: String(e.message || e) }, 500));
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
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: s.live_voice || 'Leda' } } } },
        systemInstruction: { parts: [{ text: 'You are only a voice actor. Every message is a line from a script. Say it out loud EXACTLY as written, '
          + 'word for word, with natural feeling (sassy, funny, warm). Never add words, never answer it, never comment, never skip anything.' }] } } }));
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
    const src = V.ctx.createBufferSource(); src.buffer = buf; src.connect(V.analyser);
    GV.playAt = Math.max(V.ctx.currentTime + 0.03, GV.playAt); src.start(GV.playAt); GV.playAt += buf.duration;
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
    getVoices: () => [], speaking: false, pending: false,
    speak(u) { if (!S().gemini_api_key) { if (window.__androidSpeak) window.__androidSpeak(u); else if (u.onend) u.onend({}); return; }
      GV.queue.push({ u, gen: GV.gen, started: false }); gvNext(); },
    cancel() { GV.gen++; GV.queue = []; if (GV.cur) { clearTimeout(GV.cur.timer); GV.cur = null; try { GV.ws && GV.ws.close(); } catch (e) {} }   // a half-read line must not leak into the next one
       GV.srcs.forEach(x => { try { x.stop(); } catch (e) {} }); GV.srcs = []; GV.playAt = 0;
      if (window.__androidStop) window.__androidStop(); }
  };
  // the browser's own speechSynthesis is read-only: put ours in its place this way
  Object.defineProperty(window, 'speechSynthesis', { value: GSS, configurable: true, writable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: function (text) { this.text = text; this.rate = 1; this.pitch = 1; }, configurable: true, writable: true });
  document.addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style'); st.textContent = '#ak_cchip{display:none!important}'; document.head.appendChild(st);   // no AI Council on the phone
    setTimeout(() => {                                       // phone: her voice = Gemini Live (Live chat) + phone voice for everything else
      const v = document.getElementById('voicesel');
      if (v) { [...v.options].forEach(o => { if (!['browser', 'off'].includes(o.value)) o.remove(); }); v.value = 'browser'; v.options[0].textContent = 'Voice: Gemini (Leda)'; v.dispatchEvent(new Event('change')); }
      const s = S(); if (!s.gemini_api_key && !s.groq_api_key) { const b = document.getElementById('apikeybtn'); if (b) b.click(); }   // first start: open the key box
    }, 1500);
  });
})();
