// PHONE_UI_V1 (Imran: "busy screen, fix it like iPhone"): the clean look, on the phone app and (29 Nov) the laptop page too.
// Top: one small glass pill (brain light + stats you can tap open). Bottom: a glass dock with the text box,
// a send arrow, a mic for Live chat, then Present, Voice and More. Everything else sits in a sheet that slides up from More.
(function () {
  const css = `
  :root { --glass: rgba(28,28,30,.62); --line: rgba(255,255,255,.14); --ink: #f5f5f7; --dim: rgba(235,235,245,.6); --blue: #0a84ff; --red: #ff453a; }
  body.pui, body.pui button, body.pui input, body.pui select { font-family: -apple-system, "SF Pro Text", Roboto, "Segoe UI", sans-serif !important; -webkit-tap-highlight-color: transparent; }
  .pui-glass { background: var(--glass) !important; -webkit-backdrop-filter: blur(22px) saturate(160%); backdrop-filter: blur(22px) saturate(160%); border: .5px solid var(--line) !important; }

  /* top pill: brain light + stats */
  body.pui #brainDot { top: calc(env(safe-area-inset-top, 0px) + 10px) !important; left: 12px !important; transform: none !important;
    padding: 7px 12px !important; font-size: 13px !important; font-weight: 600; color: var(--ink) !important; border-radius: 999px !important; cursor: pointer; }
  body.pui #brainDotLight { width: 8px !important; height: 8px !important; }
  body.pui .pui-hud { top: calc(env(safe-area-inset-top, 0px) + 50px) !important; left: 12px !important; right: auto !important; border-radius: 16px !important;
    font: 12px -apple-system, Roboto, sans-serif !important; color: var(--ink) !important; padding: 10px 12px !important; min-width: 0 !important;
    transform-origin: top left; transition: opacity .2s, transform .2s; }
  body.pui .pui-hud.pui-hide { opacity: 0; transform: scale(.9); pointer-events: none; }

  /* speech bubble sits just above the dock */
  body.pui #bubble { bottom: calc(env(safe-area-inset-bottom, 0px) + 150px) !important; max-width: 86vw !important; font-size: 16px !important; border-radius: 20px !important; }

  /* bottom dock */
  body.pui #bar { left: 10px !important; right: 10px !important; bottom: calc(env(safe-area-inset-bottom, 0px) + 10px) !important; transform: none !important;
    max-width: none !important; display: grid !important; grid-template-columns: 1fr auto auto; gap: 8px !important; padding: 10px !important; border-radius: 28px !important; }
  body.pui #bar #say { width: auto !important; min-width: 0; grid-column: 1; background: rgba(118,118,128,.24) !important; color: var(--ink) !important;
    padding: 12px 16px !important; font-size: 16px !important; border-radius: 22px !important; }
  body.pui #bar #say::placeholder { color: var(--dim); }
  body.pui #bar .pui-round { width: 44px; height: 44px; padding: 0 !important; border-radius: 50% !important; display: grid; place-items: center; font-size: 0 !important; }
  body.pui #bar #send { background: var(--blue) !important; }
  body.pui #bar #live { background: rgba(118,118,128,.3) !important; }
  body.pui #bar #live.rec, body.pui #bar #live.on { background: var(--red) !important; }
  body.pui #bar .pui-round svg { width: 22px; height: 22px; fill: #fff; }

  /* MIC_GLOW_V1 (Imran: "a live motion like Gemini so it is easier to see that it's listening"):
     a spinning Gemini-color glow around the mic. Listening: it grows with your voice and a soft ring keeps breathing out.
     Thinking: spins fast and small. She talks: slow and soft. Lives in ::before/::after, so it survives the button's text changes. */
  @property --puiSpin { syntax: '<angle>'; inherits: false; initial-value: 0deg; }
  body.pui #bar #live { position: relative; overflow: visible; }
  body.pui #bar #live.pui-live { background: #111 !important; }
  body.pui #bar #live.pui-live::before { content: ''; position: absolute; inset: -5px; border-radius: 50%; z-index: -1; pointer-events: none;
    background: conic-gradient(from var(--puiSpin), #4285f4, #9b72cb, #d96570, #f9ab00, #34a853, #4285f4);
    filter: blur(5px); opacity: .95; scale: calc(1 + var(--puiLvl, 0) * .7); transition: scale .09s linear, opacity .3s;
    animation: puiSpin 2.6s linear infinite; }
  body.pui #bar #live.pui-live.pui-think::before { animation-duration: .9s; scale: .95; }
  body.pui #bar #live.pui-live.pui-talk::before { animation-duration: 5s; opacity: .55; scale: calc(1 + var(--puiLvl, 0) * .25); }
  body.pui #bar #live.pui-live.pui-listen::after { content: ''; position: absolute; inset: 0; border-radius: 50%; z-index: -2; pointer-events: none;
    border: 2px solid rgba(138,180,248,.8); animation: puiBreath 1.8s ease-out infinite; }
  @keyframes puiSpin { to { --puiSpin: 360deg; } }
  @keyframes puiBreath { from { scale: 1; opacity: .8; } to { scale: 1.9; opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { body.pui #bar #live.pui-live::before, body.pui #bar #live.pui-live::after { animation: none; } }
  body.pui .pui-row { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1.25fr auto; gap: 8px; }
  body.pui .pui-row > * { height: 44px; border-radius: 14px !important; font-size: 15px !important; font-weight: 600; padding: 0 12px !important; }
  body.pui #presentbtn { background: #fff !important; color: #000 !important; }
  body.pui #voicesel { background: rgba(118,118,128,.3) !important; color: var(--ink) !important; -webkit-appearance: none; appearance: none; text-align: center; }
  body.pui #voicesel option { color: #000; }
  body.pui .pui-more { background: rgba(118,118,128,.3) !important; color: var(--ink) !important; min-width: 64px; }

  /* "More" sheet */
  .pui-scrim { position: fixed; inset: 0; z-index: 10000; background: rgba(0,0,0,.35); opacity: 0; pointer-events: none; transition: opacity .25s; }
  .pui-scrim.open { opacity: 1; pointer-events: auto; }
  .pui-sheet { position: fixed; left: 8px; right: 8px; bottom: calc(env(safe-area-inset-bottom, 0px) + 8px); z-index: 10001; border-radius: 26px;
    padding: 8px 14px 16px; transform: translateY(115%); transition: transform .32s cubic-bezier(.32,.72,0,1); color: var(--ink); }
  .pui-sheet.open { transform: none; }
  .pui-grab { width: 38px; height: 5px; border-radius: 3px; background: rgba(255,255,255,.3); margin: 4px auto 12px; }
  .pui-sheet h5 { margin: 0 4px 10px; font-size: 13px; font-weight: 600; color: var(--dim); text-transform: uppercase; letter-spacing: .04em; }
  .pui-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .pui-grid button { height: 56px; border: 0 !important; border-radius: 16px !important; background: rgba(118,118,128,.26) !important; color: var(--ink) !important;
    font-size: 15px !important; font-weight: 600; padding: 0 10px !important; white-space: normal !important; }
  .pui-grid button.rec { background: var(--red) !important; color: #fff !important; }
  .pui-done { margin-top: 12px; width: 100%; height: 50px; border: 0; border-radius: 16px; background: rgba(118,118,128,.26); color: var(--blue); font-size: 17px; font-weight: 600; }

  /* small note when a brain fails and the next one takes over */
  .pui-toast { position: fixed; left: 50%; top: calc(env(safe-area-inset-top, 0px) + 54px); transform: translate(-50%, -140px); z-index: 10002; max-width: 80vw;
    padding: 9px 14px; border-radius: 999px; font-size: 13px; color: var(--ink); transition: transform .3s cubic-bezier(.32,.72,0,1); white-space: normal; border-radius: 18px !important; max-height: 5.4em; overflow: hidden; text-align: center; }
  .pui-toast.show { transform: translate(-50%, 0); }
  /* laptop / wide screens: the dock and the sheet stay a comfortable width in the middle */
  @media (min-width: 760px) {
    body.pui #bar { left: 50% !important; right: auto !important; width: 680px; transform: translateX(-50%) !important; }
    .pui-sheet { left: 50%; right: auto; width: 520px; margin-left: -260px; }
    .pui-grid { grid-template-columns: 1fr 1fr 1fr; }
    body.pui #bubble { bottom: calc(env(safe-area-inset-bottom, 0px) + 160px) !important; max-width: 640px !important; }
  }
  `;
  const ICON_SEND = '<svg viewBox="0 0 24 24"><path d="M12 4l7 7-1.4 1.4L13 7.8V20h-2V7.8l-4.6 4.6L5 11z"/></svg>';
  const ICON_MIC = '<svg viewBox="0 0 24 24"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11z"/></svg>';

  function iconBtn(b, svg, label) {             // keep the old button (its click code stays), only change how it looks
    if (!b || b.dataset.pui) return; b.dataset.pui = '1';
    b.classList.add('pui-round'); b.setAttribute('aria-label', label);
    const keep = () => { if (!b.querySelector('svg')) { const t = b.textContent; b.innerHTML = svg; b.dataset.label = t; } b.classList.toggle('on', /stop|on|listening/i.test(b.dataset.label || '')); };
    keep(); new MutationObserver(keep).observe(b, { childList: true, characterData: true, subtree: true });
  }

  function build() {
    const bar = document.getElementById('bar'); if (!bar || bar.dataset.pui) return; bar.dataset.pui = '1';
    document.body.classList.add('pui');
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    bar.classList.add('pui-glass');

    // the stats panel (no id in the page): find it by its look
    const hud = [...document.body.children].find(d => d.tagName === 'DIV' && /Consolas/.test(d.style.cssText) && /right:\s*12px/.test(d.style.cssText));
    const dot = document.getElementById('brainDot');
    if (dot) dot.classList.add('pui-glass');
    if (hud) { hud.classList.add('pui-hud', 'pui-glass', 'pui-hide'); if (dot) dot.onclick = () => hud.classList.toggle('pui-hide'); }

    // dock: [ text box ][ send ][ mic ]  /  [ Present ][ Voice ][ More ]
    const say = document.getElementById('say'), send = document.getElementById('send'), live = document.getElementById('live');
    if (say) say.placeholder = 'Message';
    iconBtn(send, ICON_SEND, 'Send'); iconBtn(live, ICON_MIC, 'Live chat');
    const row = document.createElement('div'); row.className = 'pui-row';
    const more = document.createElement('button'); more.className = 'pui-more'; more.textContent = 'More';
    const present = document.getElementById('presentbtn'), voice = document.getElementById('voicesel');
    [present, voice].forEach(e => e && row.appendChild(e)); row.appendChild(more);
    bar.appendChild(row);

    // sheet
    const scrim = document.createElement('div'); scrim.className = 'pui-scrim';
    const sheet = document.createElement('div'); sheet.className = 'pui-sheet pui-glass';
    sheet.innerHTML = '<div class="pui-grab"></div><h5>More</h5><div class="pui-grid"></div><button class="pui-done">Done</button>';
    document.body.append(scrim, sheet);
    const grid = sheet.querySelector('.pui-grid');
    const open = (on) => { scrim.classList.toggle('open', on); sheet.classList.toggle('open', on); };
    more.onclick = () => open(true); scrim.onclick = () => open(false); sheet.querySelector('.pui-done').onclick = () => open(false);
    grid.addEventListener('click', (e) => { if (e.target.closest('button')) setTimeout(() => open(false), 150); });
    let y0 = null;                                  // swipe the sheet down to close
    sheet.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
    sheet.addEventListener('touchend', e => { if (y0 != null && e.changedTouches[0].clientY - y0 > 60) open(false); y0 = null; });

    // every other button in the bar (now or added later: shelf, cinema, API key, share, clip...) goes into the sheet
    const tidy = () => [...bar.children].forEach(el => {
      if (el === say || el === send || el === live || el === row) return;
      if (el.tagName === 'BUTTON' || el.tagName === 'SELECT' || el.tagName === 'LABEL') grid.appendChild(el);
    });
    tidy(); new MutationObserver(tidy).observe(bar, { childList: true });

    // brain notes
    const toast = document.createElement('div'); toast.className = 'pui-toast pui-glass'; document.body.appendChild(toast);
    let tt; window.addEventListener('aiworld-note', (e) => { toast.textContent = String(e.detail || '').replace(/failed:/, 'failed, switching:'); toast.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('show'), /403|401|402/.test(toast.textContent) ? 9000 : 3500); });
  }
  // MIC_GLOW_V1: listen to the SAME mic the live chat opens (no second mic) and feed its loudness to the glow.
  const MIC = { an: null, buf: null, ctx: null, track: null, lvl: 0 };
  const md = navigator.mediaDevices;
  if (md && md.getUserMedia && !md.__puiMic) {
    const real = md.getUserMedia.bind(md); md.__puiMic = true;
    md.getUserMedia = async (c) => {
      const st = await real(c);
      try {
        const tr = st.getAudioTracks()[0];
        if (tr) {
          MIC.ctx = MIC.ctx || new (window.AudioContext || window.webkitAudioContext)();
          if (MIC.ctx.state === 'suspended') MIC.ctx.resume().catch(() => {});
          const an = MIC.ctx.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = .4;
          MIC.ctx.createMediaStreamSource(st).connect(an);
          Object.assign(MIC, { an, track: tr, buf: new Float32Array(an.fftSize) });
        }
      } catch (e) {}
      return st;
    };
  }
  let glowT = 0;
  function glow(now) {
    requestAnimationFrame(glow);
    const dt = Math.min(.25, Math.max(0, ((now || 0) - glowT) / 1000)); glowT = now || 0;
    const b = document.getElementById('live'); if (!b || !document.body.classList.contains('pui')) return;
    const on = b.classList.contains('rec') || b.classList.contains('on');
    const label = String(b.dataset.label || b.getAttribute('aria-label') || '').toLowerCase();
    const state = !on ? '' : /talking/.test(label) ? 'talk' : /thinking|connecting/.test(label) ? 'think' : 'listen';
    b.classList.toggle('pui-live', on);
    ['listen', 'think', 'talk'].forEach(k => b.classList.toggle('pui-' + k, state === k));
    let v = 0;
    if (on && MIC.an && MIC.track && MIC.track.readyState === 'live') {
      MIC.an.getFloatTimeDomainData(MIC.buf); let sum = 0;
      for (let i = 0; i < MIC.buf.length; i++) sum += MIC.buf[i] * MIC.buf[i];
      v = Math.min(1, Math.max(0, (Math.sqrt(sum / MIC.buf.length) - .01) * 9));
    }
    MIC.lvl += (v - MIC.lvl) * (1 - Math.exp(-dt * (v > MIC.lvl ? 30 : 7)));   // jumps up fast, falls back in about half a second (same on slow and fast screens)
    b.style.setProperty('--puiLvl', MIC.lvl.toFixed(3));
  }
  requestAnimationFrame(glow);
  window.AIWorld = window.AIWorld || {}; window.AIWorld.micLevel = () => MIC.lvl;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(build, 0)); else build();
  window.addEventListener('load', build);
})();
