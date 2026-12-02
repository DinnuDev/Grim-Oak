/* Grim Oak — boot, input (keyboard / touch / gamepad), UI screens, events → audio/render, saves, music direction. */
{
  const $ = (id) => document.getElementById(id);
  const DATA = window.GO_DATA, ATLAS = window.GO_ATLAS;
  const SAVE_KEY = 'grimoak.save.v1', SET_KEY = 'grimoak.settings.v1';
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  const settings = Object.assign({ musicOn: true, musicVol: 0.7, sfxOn: true, sfxVol: 0.85, touch: 'auto', shake: true },
    (() => { try { return JSON.parse(store.get(SET_KEY)) || {}; } catch (e) { return {}; } })());
  const audio = new window.GOAudio(settings);
  const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  // ---- always landscape on phones: lock when the browser allows it, otherwise rotate the whole game
  function applyOrientation() {
    const rot = isTouch && window.innerHeight > window.innerWidth;
    document.documentElement.classList.toggle('rot', rot);
    const r = document.getElementById('root'); if (r) r.classList.toggle('short', view().h < 540);
    if (window.__goRenderer) window.__goRenderer.resize();
  }
  function view() { const r = document.getElementById('root'); return { w: r.clientWidth || innerWidth, h: r.clientHeight || innerHeight }; }
  window.GO_VIEW = view;
  function toLocal(e) {
    return document.documentElement.classList.contains('rot') ? { x: e.clientY, y: window.innerWidth - e.clientX } : { x: e.clientX, y: e.clientY };
  }
  let lockTried = false;
  function tryLandscapeLock() {
    if (!isTouch || lockTried) return; lockTried = true;
    try {
      const el = document.documentElement, fs = el.requestFullscreen || el.webkitRequestFullscreen;
      const lock = () => { try { const o = window.screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); } catch (x) {} };
      if (fs) { const pr = fs.call(el); if (pr && pr.then) pr.then(lock).catch(lock); else lock(); } else lock();
    } catch (x) {}
  }
  window.addEventListener('orientationchange', () => setTimeout(applyOrientation, 200));
  applyOrientation();

  let game = null, renderer = null, demo = null;
  let screen = 'title';           // title | play | ending
  let overlay = null;             // dialog | note | pause | settings | journal | how | minigame
  let overlayStack = [];
  let dialogQ = [], dialogThen = null, endingInfo = null;
  let mg = null, mgName = '';
  let tensionHold = 0, lastT = performance.now();

  // ------------------------------------------------------------ sprite icons into small canvases
  const atlasImg = new Image();
  function icon(cv, name) {
    const r = ATLAS[name]; const c = cv.getContext('2d');
    c.clearRect(0, 0, cv.width, cv.height); if (!r) return;
    const s = Math.min(cv.width / r[2], cv.height / r[3]);
    c.drawImage(atlasImg, r[0], r[1], r[2], r[3], (cv.width - r[2] * s) / 2, (cv.height - r[3] * s) / 2, r[2] * s, r[3] * s);
  }

  // ------------------------------------------------------------ toasts, place names
  let toastT = 0;
  function toast(t) { const el = $('toast'); el.textContent = t; el.style.opacity = 1; toastT = 3.2; }
  function placeName(n) { const el = $('place'); el.textContent = n; el.style.opacity = 1; clearTimeout(placeName.t); placeName.t = setTimeout(() => el.style.opacity = 0, 2600); }

  // ------------------------------------------------------------ overlays
  const SCREENS = ['title', 'how', 'settings', 'pause', 'journal', 'ending', 'note'];
  function show(id) {
    for (const s of SCREENS) $(s).classList.toggle('hidden', s !== id);
    const f = $(id) && $(id).querySelector('button'); if (f && !isTouch) f.focus();
  }
  function openOverlay(id) { if (overlay) overlayStack.push(overlay); overlay = id; show(id); if (game) game.paused = true; }
  function closeOverlay() {
    overlay = overlayStack.pop() || null;
    if (overlay) show(overlay); else { show(null); if (game && screen === 'play' && !dialogQ.length) game.paused = false; }
    if (screen === 'title' && !overlay) show('title');
    audio.play('ui', 0.6);
  }
  document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', closeOverlay));

  // ------------------------------------------------------------ dialog
  function pushDialog(lines, then) { dialogQ.push(...lines); if (then) dialogThen = then; if (overlay !== 'dialog') nextDialog(); }
  function nextDialog() {
    const d = dialogQ.shift();
    if (!d) {
      $('dialog').classList.add('hidden');
      if (overlay === 'dialog') overlay = overlayStack.pop() || null;
      if (game && !overlay) game.paused = false;
      if (dialogThen === 'ending') { dialogThen = null; showEnding(); }
      else if (dialogThen === 'act2') { dialogThen = null; game.startAct2(); processEvents(); }
      return;
    }
    overlay = 'dialog'; if (game) game.paused = true;
    const el = $('dialog'); el.classList.remove('hidden');
    $('dname').textContent = d.name || '';
    $('dtext').textContent = d.text;
    const who = d.who || (d.name === 'Thomas' ? 'thomas' : d.name === 'Susan' ? 'susan' : null);
    const face = !who ? null : who === 'thomas' ? 'wren_down0' : who === 'abbot' ? 'abbot0' : who === 'monk' ? 'monk0'
      : ATLAS[who + '_saved'] ? who + '_saved' : (window.GOPortrait[who] ? window.GOPortrait[who] + '_saved' : null);
    el.classList.toggle('noface', !face);
    if (face) icon(el.querySelector('canvas'), face);
    audio.play('page', 0.35);
  }
  $('dialog').addEventListener('pointerdown', (e) => { e.preventDefault(); nextDialog(); });

  // ------------------------------------------------------------ notes, journal, hints
  function showNote(t, x) { $('ntitle').textContent = t; $('ntext').textContent = x; openOverlay('note'); }
  $('note').addEventListener('pointerdown', (e) => { e.preventDefault(); closeOverlay(); });

  function hint(g) {
    const w = g.save.world, inv = g.P.inv;
    const fb = w.square.ents.find(e => e.t === 'fusebox');
    const cryptOpen = w.chapel.ents.find(e => e.t === 'door' && e.need && e.need.includes('eye_chapel'));
    if ((g.save.flags.act || 1) === 1) {
      const sw = w.reception.ents.find(e => e.t === 'switch'), gate = w.ward.ents.find(e => e.t === 'door' && e.need);
      const gen = w.basement.ents.find(e => e.t === 'fusebox');
      if (!w.ward.visited) return sw && !sw.on ? 'Find the light switch behind the reception desk, then the Ward Key in the records office.' : 'Find the Ward Key in the records office, then the east ward door.';
      if (!gate.open) return inv.h_fuse ? 'Open the north windows and bend a moonbeam with the mirror onto the stone Eye by the stair-gate.' : 'Search the ward for survivors — someone may know about the generator.';
      if (!gen.fixed) return 'Restore the basement generator with the fuse.';
      return 'Find Susan in the morgue, then weigh the operating theatre plates with crates to reach Helen.';
    }
    if (!w.square.visited) return inv.gate_key ? 'Unlock the east gate at the end of the road.' : 'Find the key to the east gate — try the old shed south of the road.';
    if (!inv.matches && !(w.inn.fire && Object.keys(w.inn.fire).length)) return 'Bram\'s inn lies through the west door of the square. Find a way to make fire.';
    if (!inv.chapel_key && !w.square.ents.some(e => e.t === 'door' && e.to === 'chapel' && !e.lock)) return 'Light the inn\'s hearth to warm Bram.';
    if (fb && !fb.fixed) return inv.fuse ? 'Seat the fuse in the box beside the well.' : 'Bram mentioned a fuse in his storeroom — mind how you push those crates.';
    if (cryptOpen && !cryptOpen.open) return 'In the chapel, open the east window and bend the moonbeam with mirrors onto the stone Eye.';
    if (!inv.mill_key && !w.square.ents.some(e => e.to === 'mill' && !e.lock)) return 'The crypt waits below the chapel. Two plates guard its gate.';
    if (!inv.tower_key && !w.square.ents.some(e => e.to === 'tower' && !e.lock)) return 'Hale\'s Mill lies beyond the square\'s east gate. The sluice lever won\'t stay up long.';
    return 'Climb the clock tower. Light all three Eyes at once, then kindle the Great Lantern.';
  }
  function showJournal() {
    const g = game, st = g.save.stats;
    const total = g.totalSurvivors();
    let h = `<p><b>Goal:</b> ${esc(hint(g))}</p><p style="color:var(--dim)">Rescued ${st.rescued.length} of ${total} · Secrets ${st.secrets.length} of 3 · ${fmtTime(st.time)}</p>`;
    if (st.rescued.length) h += `<p><b>Safe:</b> ${st.rescued.map(esc).join(', ')}</p>`;
    h += g.P.notes.length ? g.P.notes.map(n => `<details style="margin:8px 0"><summary style="cursor:pointer;color:var(--gold)">${esc(n.title)}</summary><p class="note">${esc(n.text)}</p></details>`).join('') : '<p style="color:var(--dim)">No notes found yet.</p>';
    $('jBody').innerHTML = h;
    openOverlay('journal');
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtTime = (t) => `${Math.floor(t / 60)}m ${String(Math.floor(t % 60)).padStart(2, '0')}s`;

  // ------------------------------------------------------------ HUD
  let hudSig = '';
  function updateHud() {
    const p = game.P;
    const sig = [p.hp, p.maxHp, p.held && p.held.t, p.held && p.held.lit, Math.round(p.oil), JSON.stringify(p.inv)].join('|');
    if (sig === hudSig) return; hudSig = sig;
    const hs = $('hearts');
    while (hs.children.length < p.maxHp) { const c = document.createElement('canvas'); c.width = c.height = 48; hs.appendChild(c); c.dataset.s = ''; }
    while (hs.children.length > p.maxHp) hs.removeChild(hs.lastChild);
    [...hs.children].forEach((c, i) => { const s = i < p.hp ? 'heart_full' : 'heart_empty'; if (c.dataset.s !== s) { icon(c, s); c.dataset.s = s; } });
    const hc = $('held').querySelector('canvas');
    if (p.held) {
      $('held').style.visibility = 'visible';
      icon(hc, p.held.t === 'lantern' ? 'lantern' + (p.held.lit && p.oil > 0 ? 1 : 0) : p.held.t === 'mirror' ? 'mirror_s' : 'flashlight');
      $('heldname').textContent = p.held.t === 'lantern' ? 'Lantern' : p.held.t === 'mirror' ? 'Mirror' : 'Flashlight';
      $('oil').style.display = p.held.t === 'lantern' ? 'block' : 'none';
      $('oil').firstElementChild.style.width = Math.max(0, p.oil) + '%';
    } else $('held').style.visibility = 'hidden';
    const inv = $('inv'); inv.innerHTML = '';
    for (const [id, n] of Object.entries(p.inv)) {
      if (n <= 0) continue;
      const sp = document.createElement('span'); const c = document.createElement('canvas'); c.width = c.height = 64; sp.appendChild(c);
      sp.title = id.replace('_', ' ');
      if (n > 1) { const b = document.createElement('b'); b.textContent = n; sp.appendChild(b); }
      inv.appendChild(sp); icon(c, renderer.itemIcon(id));
    }
  }

  // ------------------------------------------------------------ local saves (this device)
  let autoT = 0;
  function saveNow(data, quiet) {
    if (!game && !data) return;
    if (!data) { if (game.mode !== 'play') return; data = game.serialize(); }
    store.set(SAVE_KEY, data);
    if (!quiet) { const s = $('saved'); s.style.opacity = 1; clearTimeout(saveNow.t); saveNow.t = setTimeout(() => s.style.opacity = 0, 1400); }
  }
  window.addEventListener('pagehide', () => { if (game && screen === 'play') saveNow(null, true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && game && screen === 'play') saveNow(null, true); });

  // ------------------------------------------------------------ game lifecycle
  function startGame(fromSave, part) {
    audio.unlock(); tryLandscapeLock();
    game = new window.GO.Game(DATA);
    if (part === 2) { game.drain(); game.startAct2(); }
    if (fromSave) { try { game.load(store.get(SAVE_KEY)); } catch (e) { toast('That save could not be read — starting anew.'); game = new window.GO.Game(DATA); } }
    screen = 'play'; overlay = null; overlayStack = []; dialogQ = []; dialogThen = null; hudSig = '';
    show(null);
    $('hud').classList.remove('hidden'); $('pausebtn').classList.remove('hidden');
    applyTouchVisibility();
    renderer.fade = 1.2;
    audio.music('explore');
    processEvents();
    if (isTouch) { const sh = $('swipehint'); sh.classList.remove('hidden'); sh.style.animation = 'none'; void sh.offsetWidth; sh.style.animation = ''; setTimeout(() => sh.classList.add('hidden'), 5200); }
  }

  function toTitle() {
    if (game && game.mode === 'play') store.set(SAVE_KEY, game.serialize());
    screen = 'title'; game = null; overlay = null; overlayStack = []; dialogQ = [];
    $('dialog').classList.add('hidden'); $('hud').classList.add('hidden'); $('pausebtn').classList.add('hidden'); $('touch').classList.add('hidden');
    $('tContinue').classList.toggle('hidden', !store.get(SAVE_KEY));
    show('title'); audio.music('title'); audio.ambience(0.6, 0);
  }

  function showEnding() {
    if (!endingInfo) return;
    const e = endingInfo, st = e.stats;
    screen = 'ending';
    $('eTitle').textContent = e.title; $('eText').textContent = e.text;
    $('eStats').innerHTML = [['Townsfolk rescued', `${e.rescued} / ${e.total}`], ['Secrets found', `${st.secrets.length} / 3`], ['Time', fmtTime(st.time)],
      ['Steps', st.steps], ['Crates pushed', st.pushes], ['Times the dark took you', st.deaths]].map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join('');
    store.del(SAVE_KEY);
    show('ending'); $('hud').classList.add('hidden'); $('touch').classList.add('hidden'); $('pausebtn').classList.add('hidden');
    audio.music('ending', 3);
  }

  // ------------------------------------------------------------ events from the core
  function processEvents() {
    if (!game) return;
    for (const e of game.drain()) {
      switch (e.type) {
        case 'sfx': audio.play(e.id, e.id === 'heartbeat' ? 0.8 : 1); break;
        case 'step': audio.step(e.tile); break;
        case 'msg': toast(e.text); break;
        case 'dialog': pushDialog(e.lines, e.then); break;
        case 'note': showNote(e.title, e.text); break;
        case 'minigame': openMinigame(e.game, e.name); break;
        case 'map': placeName(e.name); renderer.fade = 1; hudSig = ''; break;
        case 'fade': renderer.fade = 1; break;
        case 'hurt': renderer.flash = 0.35; if (settings.shake) renderer.shake = 0.3; try { navigator.vibrate && navigator.vibrate(40); } catch (x) {} break;
        case 'death': toast('The dark takes you…'); break;
        case 'respawn': renderer.fade = 1.2; hudSig = ''; break;
        case 'dissolve': renderer.addParts('dissolve', e.x, e.y); break;
        case 'rescue': { const s = game.M.ents.find(q => q.name === e.name); if (s) renderer.addParts('rescue', s.x, s.y); hudSig = ''; break; }
        case 'heal': hudSig = ''; break;
        case 'item': hudSig = ''; break;
        case 'save': saveNow(e.data); break;
        case 'ending': endingInfo = e; break;
      }
    }
  }

  // ------------------------------------------------------------ minigames
  function openMinigame(name, label) {
    mg = new window.GOMinigames[name](audio); mgName = name;
    overlayStack.push(overlay); overlay = 'minigame'; game.paused = true;
    $('mg').classList.remove('hidden'); $('mgx').classList.remove('hidden');
    toast(label || name);
    audio.music(null);
  }
  function closeMinigame() {
    mg = null; $('mg').classList.add('hidden'); $('mgx').classList.add('hidden');
    overlay = overlayStack.pop() || null; if (!overlay) game.paused = false;
    audio.curMusic = null; audio.music('explore');
  }
  $('mgx').addEventListener('click', closeMinigame);
  const mgPtr = { down: false, x: 0, y: 0, tap: false, sx: 0, sy: 0, swipe: null };
  $('mg').addEventListener('pointerdown', (e) => { const l = toLocal(e); mgPtr.down = true; mgPtr.x = l.x; mgPtr.y = l.y; mgPtr.sx = l.x; mgPtr.sy = l.y; mgPtr.tap = true; });
  $('mg').addEventListener('pointermove', (e) => { const l = toLocal(e); mgPtr.x = l.x; mgPtr.y = l.y; });
  $('mg').addEventListener('pointerup', (e) => {
    const l = toLocal(e); mgPtr.down = false; const dx = l.x - mgPtr.sx, dy = l.y - mgPtr.sy;
    if (Math.hypot(dx, dy) > 30) { mgPtr.swipe = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'); mgPtr.tap = false; }
  });

  // ------------------------------------------------------------ input
  const keyDir = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
  const held = [];   // stack of held directions (latest wins)
  let actQueued = false, rotQueued = false, touchDir = null, tapQ = null, fromSwipe = false;
  window.addEventListener('keydown', (e) => {
    if (e.repeat && !keyDir[e.code]) return;
    audio.unlock();
    if (keyDir[e.code]) { e.preventDefault(); if (!held.includes(keyDir[e.code])) { held.push(keyDir[e.code]); tapQ = keyDir[e.code]; fromSwipe = false; } if (screen === 'play' && overlay && overlay !== 'minigame' && overlay !== 'dialog') return; }
    if (['Space', 'KeyE', 'Enter', 'NumpadEnter'].includes(e.code)) {
      if (overlay && overlay !== 'dialog' && overlay !== 'minigame' && overlay !== 'note' && document.activeElement && document.activeElement.tagName === 'BUTTON') return; // let focused buttons click
      e.preventDefault(); actQueued = true;
    }
    if (e.code === 'KeyR' || e.code === 'KeyQ') rotQueued = true;
    if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); onPause(); }
    if (e.code === 'KeyJ' && screen === 'play' && !overlay) showJournal();
  });
  window.addEventListener('keyup', (e) => { const d = keyDir[e.code]; if (d) { const i = held.indexOf(d); if (i >= 0) held.splice(i, 1); } });
  window.addEventListener('blur', () => { held.length = 0; touchDir = null; if (screen === 'play' && !overlay) onPause(); });

  // ---- swipe navigation (touch): swipe = one tile, swipe-and-hold = keep walking, drag to change direction
  const swipe = { on: false, ax: 0, ay: 0, sx: 0, sy: 0, id: null };
  const SW = 22;
  const swipeDir = (dx, dy) => Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  $('game').addEventListener('pointerdown', (e) => {
    e.preventDefault(); audio.unlock(); tryLandscapeLock();
    const l = toLocal(e); Object.assign(swipe, { on: true, ax: l.x, ay: l.y, sx: l.x, sy: l.y, id: e.pointerId });
    try { $('game').setPointerCapture(e.pointerId); } catch (x) {}
  });
  $('game').addEventListener('pointermove', (e) => {
    if (!swipe.on || e.pointerId !== swipe.id) return;
    const l = toLocal(e), dx = l.x - swipe.ax, dy = l.y - swipe.ay;
    if (Math.hypot(dx, dy) < SW) return;
    const d = swipeDir(dx, dy);
    if (d !== touchDir) { touchDir = d; tapQ = d; fromSwipe = true; }
    swipe.ax = l.x; swipe.ay = l.y;
  });
  const swipeEnd = (e) => {
    if (!swipe.on || (e && e.pointerId !== swipe.id)) return;
    if (e && !touchDir) { const l = toLocal(e), dx = l.x - swipe.sx, dy = l.y - swipe.sy; if (Math.hypot(dx, dy) >= SW) { tapQ = swipeDir(dx, dy); fromSwipe = true; } }
    swipe.on = false; touchDir = null;
  };
  $('game').addEventListener('pointerup', swipeEnd); $('game').addEventListener('pointercancel', swipeEnd); $('game').addEventListener('lostpointercapture', () => { swipe.on = false; touchDir = null; });
  for (const [id, fn] of [['bAct', () => actQueued = true], ['bRot', () => rotQueued = true]]) {
    const b = $(id);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); audio.unlock(); b.classList.add('on'); fn(); });
    b.addEventListener('pointerup', () => b.classList.remove('on')); b.addEventListener('pointercancel', () => b.classList.remove('on'));
  }
  $('pausebtn').addEventListener('click', () => onPause());

  let padPrev = {};
  function pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads && [...pads].find(p => p);
    if (!gp) return null;
    const b = (i) => gp.buttons[i] && gp.buttons[i].pressed;
    const edge = (i) => { const v = b(i), was = padPrev[i]; padPrev[i] = v; return v && !was; };
    if (edge(0)) actQueued = true;
    if (edge(2) || edge(3)) rotQueued = true;
    if (edge(9)) onPause();
    const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    if (b(12) || ay < -0.5) return 'up'; if (b(13) || ay > 0.5) return 'down'; if (b(14) || ax < -0.5) return 'left'; if (b(15) || ax > 0.5) return 'right';
    return null;
  }

  function onPause() {
    if (screen !== 'play') { if (overlay) closeOverlay(); return; }
    if (overlay === 'minigame') { closeMinigame(); return; }
    if (overlay === 'dialog') return;
    if (overlay) { closeOverlay(); return; }
    $('pHint').textContent = hint(game);
    saveNow();
    openOverlay('pause'); audio.play('ui', 0.6);
  }

  // menus
  $('tNew').addEventListener('click', () => { audio.unlock(); audio.play('ui'); store.del(SAVE_KEY); startGame(false); });
  $('tPart1').addEventListener('click', () => { audio.unlock(); audio.play('ui'); store.del(SAVE_KEY); startGame(false, 1); });
  $('tPart2').addEventListener('click', () => { audio.unlock(); audio.play('ui'); store.del(SAVE_KEY); startGame(false, 2); });
  $('tContinue').addEventListener('click', () => { audio.unlock(); audio.play('ui'); startGame(true); });
  $('tHow').addEventListener('click', () => { audio.unlock(); openOverlay('how'); });
  $('tSettings').addEventListener('click', () => { audio.unlock(); openSettings(); });
  $('pResume').addEventListener('click', () => { closeOverlay(); });
  $('pJournal').addEventListener('click', () => showJournal());
  $('pSettings').addEventListener('click', () => openSettings());
  $('pRestart').addEventListener('click', () => { overlay = null; overlayStack = []; show(null); dialogQ = []; $('dialog').classList.add('hidden'); game.paused = false; game.restartRoom(); renderer.fade = 1.2; hudSig = ''; });
  $('pQuit').addEventListener('click', () => toTitle());
  $('eTitleBtn').addEventListener('click', () => { endingInfo = null; toTitle(); });

  function openSettings() { syncSettings(); openOverlay('settings'); }
  function syncSettings() {
    const t = (id, on, label) => { $(id).classList.toggle('on', on); $(id).textContent = label || (on ? 'On' : 'Off'); };
    t('sMusic', settings.musicOn); t('sSfx', settings.sfxOn); t('sShake', settings.shake);
    t('sTouch', settings.touch !== 'off', { auto: 'Auto', on: 'On', off: 'Off' }[settings.touch]);
    $('sMusicVol').value = settings.musicVol; $('sSfxVol').value = settings.sfxVol;
  }
  function saveSettings() { store.set(SET_KEY, JSON.stringify(settings)); audio.apply(); syncSettings(); applyTouchVisibility(); }
  $('sMusic').addEventListener('click', () => { settings.musicOn = !settings.musicOn; saveSettings(); });
  $('sSfx').addEventListener('click', () => { settings.sfxOn = !settings.sfxOn; saveSettings(); audio.play('ui'); });
  $('sShake').addEventListener('click', () => { settings.shake = !settings.shake; saveSettings(); });
  $('sTouch').addEventListener('click', () => { settings.touch = { auto: 'on', on: 'off', off: 'auto' }[settings.touch]; saveSettings(); });
  $('sMusicVol').addEventListener('input', (e) => { settings.musicVol = +e.target.value; saveSettings(); });
  $('sSfxVol').addEventListener('input', (e) => { settings.sfxVol = +e.target.value; saveSettings(); });
  function applyTouchVisibility() {
    const show = screen === 'play' && (settings.touch === 'on' || (settings.touch === 'auto' && isTouch));
    $('touch').classList.toggle('hidden', !show);
    document.documentElement.style.setProperty('--tb', '0px');
  }
  $('tKeys').innerHTML = isTouch ? 'Best with headphones, phone held sideways. <b>Swipe</b> to walk (hold to keep walking), <b>Use</b> and <b>Turn</b> to act. Progress saves on this device.'
    : 'Best with headphones. &nbsp;<kbd>←↑↓→</kbd> move &nbsp;<kbd>Space</kbd> use &nbsp;<kbd>R</kbd> turn &nbsp;<kbd>Esc</kbd> pause';

  // ------------------------------------------------------------ direction & music
  let blockT = 0;
  function direct(dt) {
    const g = game;
    if (!g || screen !== 'play') return;
    const padDir = pollPad();
    const dir = touchDir || held[held.length - 1] || padDir;
    if (overlay === 'dialog') { if (actQueued) nextDialog(); actQueued = false; rotQueued = false; return; }
    if (overlay === 'note') { if (actQueued) closeOverlay(); actQueued = false; return; }
    if (overlay === 'minigame') {
      const fieldPtr = mgPtr.down || mgPtr.tap ? { down: mgPtr.down, x: mgPtr.x, y: mgPtr.y } : null;
      mg.update(dt, { dir, act: actQueued || (mgPtr.tap && !mgPtr.down), ptr: fieldPtr, swipe: mgPtr.swipe });
      if (!mgPtr.down) mgPtr.tap = false; mgPtr.swipe = null; actQueued = false; rotQueued = false; return;
    }
    if (overlay) { actQueued = rotQueued = false; return; }
    if (actQueued) { g.act(); actQueued = false; }
    if (rotQueued) { g.rotate(); rotQueued = false; }
    // Movement feel: a tap moves exactly one tile; a tap toward a new direction just turns you;
    // holding walks continuously after a short delay. No overshooting.
    blockT -= dt;
    const want = dir || tapQ;
    if (!want) { curDir = null; fromSwipe = false; return; }
    if (want !== curDir) {
      curDir = want; heldFor = 0; stepsThisPress = 0;
      turnedOnly = !fromSwipe && !g.move && g.P.dir !== want && g.mode === 'play';
      if (turnedOnly) { g.P.dir = want; blockT = 0; }
    }
    heldFor += dt;
    if (!g.move && g.mode === 'play' && blockT <= 0) {
      const firstStep = stepsThisPress === 0 && (!turnedOnly || (dir && heldFor > 0.14));
      const repeat = stepsThisPress > 0 && dir && heldFor > (fromSwipe ? 0.32 : 0.22);
      if (firstStep || repeat) {
        const ok = g.tryMove(want);
        stepsThisPress++;
        if (!ok) blockT = 0.3;
      }
    }
    // a released tap is spent once it has stepped or turned
    if (!dir && (stepsThisPress > 0 || turnedOnly)) { tapQ = null; curDir = null; fromSwipe = false; }
  }
  let curDir = null, heldFor = 0, stepsThisPress = 0, turnedOnly = false;

  function directMusic(dt) {
    if (!game || screen !== 'play' || overlay === 'minigame') return;
    if (game.mode === 'ending') { audio.music('ending', 3); return; }
    const p = game.P, dark = game.lightAt(p.x, p.y) < 0.18;
    const threat = game.M.ents.some(e => e.t === 'monster' && e.alive && (e.state === 'stalk' || e.state === 'attack') && Math.abs(e.x - p.x) + Math.abs(e.y - p.y) <= 5);
    if (threat && dark) tensionHold = 4; else tensionHold -= dt;
    audio.music(tensionHold > 0 ? 'tension' : 'explore', tensionHold > 0 ? 0.8 : 3);
    let fire = 0;
    for (const e of game.M.ents) if (e.t === 'brazier' || e.t === 'candle' || (e.t === 'greatlantern' && e.on)) fire = Math.max(fire, 1 - (Math.abs(e.x - p.x) + Math.abs(e.y - p.y)) / 7);
    for (const k of Object.keys(game.M.fire)) { const [x, y] = k.split(',').map(Number); fire = Math.max(fire, 1 - (Math.abs(x - p.x) + Math.abs(y - p.y)) / 8); }
    audio.ambience(game.D.outdoor ? 0.75 : 0.15, Math.max(0, fire) * 0.9);
  }

  // ------------------------------------------------------------ main loop
  function frame(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    if (screen === 'play' && game) {
      direct(dt);
      game.tick(dt);
      processEvents();
      directMusic(dt);
      updateHud();
      renderer.draw(game, dt, { bloom: game.save.flags.ending === 'best', padPx: 0 });
    } else if (demo) {
      demo.t = (demo.t || 0) + dt;
      if (Math.floor(demo.t * 2) !== Math.floor((demo.t - dt) * 2)) demo.g.updateMonsters(0.5);
      demo.g.computeLight();
      const ending = screen === 'ending' && endingInfo;
      renderer.draw(demo.g, dt, { noPlayer: true, camX: 16.5 + Math.sin(demo.t * 0.07) * 7, camY: 11 + Math.cos(demo.t * 0.05) * 3, ambient: ending ? 0.25 : 0.06,
        bloom: ending && endingInfo.kind === 'best' });
    }
    if (overlay === 'minigame' && mg) {
      const cv = $('mg'), dpr = Math.min(2, window.devicePixelRatio || 1), V = view(), W = V.w, H = V.h;
      if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
      const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.fillStyle = mgName === 'worm' ? '#030805' : mgName === 'darts' ? '#120c0a' : '#0a0806'; c.fillRect(0, 0, W, H);
      mg.draw(c, W, H);
    }
    if (screen === 'play' && game && game.mode === 'play' && !overlay) { autoT += dt; if (autoT > 12) { autoT = 0; saveNow(null, true); } }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------ boot
  function makeDemo() {
    const g = new window.GO.Game(DATA);
    g.drain();
    g.enterMap('square', 16, 22, 'up', true); g.drain();
    for (const e of g.M.ents) { if (e.t === 'lamp') e.on = true; if (e.t === 'survivor') e.rescued = true; }
    g.P.held = null; g.P.x = -5; g.P.y = -5;
    g.mode = 'play';
    return { g, t: 0 };
  }
  window.addEventListener('resize', () => applyOrientation());
  window.addEventListener('pointerdown', () => audio.unlock(), { once: false, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'play' && !overlay) onPause(); });
  atlasImg.onload = () => {
    renderer = new window.GORenderer($('game'), atlasImg, ATLAS); window.__goRenderer = renderer; applyOrientation();
    demo = makeDemo();
    $('loading').classList.add('hidden');
    toTitle();
    requestAnimationFrame((t) => { lastT = t; frame(t); });
  };
  atlasImg.onerror = () => { $('loading').textContent = 'Could not load the art. Please reload.'; };
  atlasImg.src = 'art/atlas.png';
  window.__grimoak = { get game() { return game; }, startGame, settings, audio };
}
