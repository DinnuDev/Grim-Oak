/* Grim Oak — game logic core. Pure JS (no DOM): runs in the browser and in Node for automated playtests. */
(function (root) {
  'use strict';
  const DIR = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const CW = { up: 'right', right: 'down', down: 'left', left: 'up' };
  const LIT = 0.18;            // below this a tile is "dark"
  const SENSE = 0.28;          // light-eye threshold
  const RESCUE = 0.3;          // survivor needs this much light
  const STEP_TIME = 0.2;       // seconds per tile (visuals glide; see render)
  const HOLDABLE = { lantern: 1, flashlight: 1, mirror: 1 };
  const SOLID_ENT = { box: 1, lantern: 1, flashlight: 1, mirror: 1, lamp: 1, brazier: 1, candle: 1, sensor: 1, lever: 1, fusebox: 1,
    survivor: 1, npc: 1, arcade: 1, dartboard: 1, greatlantern: 1, switch: 1 };
  const PICKUP = { key: 1, item: 1, note: 1 };
  const FIRE = { brazier: 1, candle: 1, lamp: 1, greatlantern: 1 };
  const SKIP = { start: 1, actstart: 1 };

  const clone = (o) => JSON.parse(JSON.stringify(o));

  class Game {
    constructor(data) {
      this.data = data;
      this.events = [];
      this.paused = false;
      this.mode = 'play';         // play | dead | ending
      this.newGame();
    }

    emit(type, p) { this.events.push(Object.assign({ type }, p || {})); }
    drain() { const e = this.events; this.events = []; return e; }

    // ------------------------------------------------------------ setup / saves
    newGame() {
      let uid = 1;
      const maps = {};
      for (const [id, m] of Object.entries(this.data.maps)) {
        maps[id] = {
          grid: m.rows.map(r => r.split('')),
          ents: m.ents.filter(e => !SKIP[e.t]).map(e => Object.assign({ uid: uid++ }, clone(e), this.initEnt(e))),
          win: {}, fire: {}, visited: false,
        };
      }
      const start = this.data.maps[this.data.start].ents.find(e => e.t === 'start');
      this.save = {
        v: 1, cur: this.data.start, uid,
        player: { x: start.x, y: start.y, dir: start.dir || 'down', hp: 5, maxHp: 5, oil: 100, inv: {}, notes: [],
          held: start.held ? Object.assign({ uid: uid++, t: start.held, x: 0, y: 0 }, this.initEnt({ t: start.held })) : null },
        world: maps,
        stats: { steps: 0, time: 0, deaths: 0, rescued: [], secrets: [], pushes: 0 },
        flags: { act: 1 },
      };
      this.mode = 'play';
      this.enterMap(this.save.cur, start.x, start.y, start.dir || 'down', true);
    }

    initEnt(e) {
      switch (e.t) {
        case 'door': return { open: false };
        case 'lever': return { on: false, left: 0 };
        case 'monster': return { alive: true, cd: Math.random() * 0.5, atk: 0, state: 'wander', face: 'down' };
        case 'survivor': return { rescued: false, glow: 0 };
        case 'lamp': return { on: !!e.on };
        case 'ceiling': return { on: !!e.on };
        case 'switch': return { on: false };
        case 'greatlantern': return { on: false };
        case 'lantern': return { lit: e.lit !== false };
        case 'flashlight': return { dir: e.dir || 'down' };
        case 'mirror': return { o: e.o || '/' };
        case 'npc': return { li: 0 };
        default: return {};
      }
    }

    serialize() { return JSON.stringify(this.save); }
    load(json) {
      const s = typeof json === 'string' ? JSON.parse(json) : json;
      if (!s || s.v !== 1 || !this.data.maps[s.cur]) throw new Error('bad save');
      this.save = s; this.mode = 'play';
      const p = s.player;
      this.enterMap(s.cur, p.x, p.y, p.dir, true);
    }

    get P() { return this.save.player; }
    get M() { return this.save.world[this.save.cur]; }
    get D() { return this.data.maps[this.save.cur]; }

    enterMap(id, x, y, dir, initial) {
      const s = this.save;
      s.cur = id;
      const p = s.player;
      p.x = x; p.y = y; p.dir = dir || p.dir;
      this.w = this.D.w; this.h = this.D.h;
      this.light = new Float32Array(this.w * this.h);
      this.lr = new Float32Array(this.w * this.h); this.lg = new Float32Array(this.w * this.h); this.lb = new Float32Array(this.w * this.h);
      this.move = null; this.darkT = 0; this.regenT = 0; this.beatT = 0;
      const first = !this.M.visited;
      this.M.visited = true;
      this.computeLight();
      this.updateTriggers(0, true);
      this.checkpoint = clone(s);
      this.emit('map', { id, name: this.D.name, outdoor: this.D.outdoor, first });
      if (!initial || first) this.emit('save', { data: this.serialize() });
      const intro = this.data.story.intros[id];
      if (intro && !s.flags['intro_' + id]) {
        s.flags['intro_' + id] = true;
        this.emit('dialog', { lines: intro.map(([n, t]) => ({ name: n, text: t, who: n === 'Thomas' ? 'thomas' : n === 'Susan' ? 'susan' : undefined })) });
      }
    }

    restartRoom() {
      this.save = clone(this.checkpoint);
      this.save.stats.deaths = this.save.stats.deaths; // preserved by checkpoint
      this.mode = 'play';
      const p = this.save.player;
      this.enterMap(this.save.cur, p.x, p.y, p.dir, true);
    }

    // ------------------------------------------------------------ queries
    tile(x, y) { return (x < 0 || y < 0 || x >= this.w || y >= this.h) ? '#' : this.M.grid[y][x]; }
    tdef(ch) { return this.data.tiles[ch] || ['?', 1, 1]; }
    entsAt(x, y) { return this.M.ents.filter(e => e.x === x && e.y === y && !(e.t === 'monster' && !e.alive)); }
    doorAt(x, y) { return this.M.ents.find(e => e.t === 'door' && e.x === x && e.y === y); }
    key(x, y) { return x + ',' + y; }
    lightAt(x, y) { return (x < 0 || y < 0 || x >= this.w || y >= this.h) ? 0 : this.light[y * this.w + x]; }
    has(id) { return (this.P.inv[id] || 0) > 0; }

    tileSolid(x, y) {
      const ch = this.tile(x, y);
      if (ch === 'D' || ch === 'G') { const d = this.doorAt(x, y); return !(d && d.open); }
      if (ch === 'W' && this.M.win[this.key(x, y)] === 'gone') return true;
      return !!this.tdef(ch)[1];
    }
    tileOpaque(x, y) {
      const ch = this.tile(x, y);
      if (ch === 'D' || ch === 'G') { const d = this.doorAt(x, y); return !(d && d.open) && ch === 'D'; } // iron gates let light through bars
      return !!this.tdef(ch)[2];
    }
    entSolidAt(x, y, ignore) {
      return this.M.ents.some(e => e !== ignore && e.x === x && e.y === y && (SOLID_ENT[e.t] || (e.t === 'monster' && e.alive)));
    }
    opaqueEntAt(x, y) { return this.M.ents.some(e => e.t === 'box' && e.x === x && e.y === y); }
    mirrorAt(x, y) { return this.M.ents.find(e => e.t === 'mirror' && e.x === x && e.y === y); }

    walkable(x, y, forBox) {
      if (this.tileSolid(x, y)) return false;
      if (this.entSolidAt(x, y)) return false;
      if (forBox) {
        if (this.M.ents.some(e => e.x === x && e.y === y && (e.t === 'exit' || PICKUP[e.t]))) return false;
        const ch = this.tile(x, y); if (ch === 'D' || ch === 'G' || ch === '>' || ch === '<') return false;
        if (this.P.x === x && this.P.y === y) return false;
      }
      return true;
    }

    // ------------------------------------------------------------ input actions
    tryMove(dir) {
      if (this.mode !== 'play' || this.paused || this.move) return false;
      const p = this.P;
      p.dir = dir;
      const [dx, dy] = DIR[dir];
      const nx = p.x + dx, ny = p.y + dy;
      const door = this.doorAt(nx, ny);
      if (door && !door.open) {
        if (door.lock) {
          if (this.has(door.lock)) { door.open = true; door.lock = null; this.emit('sfx', { id: 'unlock' }); this.emit('sfx', { id: door.gate ? 'gate' : 'door' }); this.emit('msg', { text: 'Unlocked.' }); }
          else { this.emit('sfx', { id: 'locked' }); this.emit('msg', { text: door.gate ? 'The gate is chained shut. It needs a key.' : 'Locked. There must be a key somewhere.' }); }
        } else if (door.need) { this.emit('sfx', { id: 'locked' }); this.emit('msg', { text: door.gate ? 'The bars won\'t move. Some mechanism holds them.' : 'It won\'t budge. Something else must open it.' }); }
        else { door.open = true; this.emit('sfx', { id: 'door' }); }
        return false;
      }
      const ex = this.M.ents.find(e => e.t === 'exit' && e.x === nx && e.y === ny) || (door && door.open && door.to ? door : null);
      if (ex && !this.tileSolid(nx, ny)) { this.transition(ex); return true; }
      if (this.tileSolid(nx, ny)) { return false; }
      const blockers = this.M.ents.filter(e => e.x === nx && e.y === ny && (SOLID_ENT[e.t] || (e.t === 'monster' && e.alive)));
      if (blockers.length) {
        const box = blockers.find(e => e.t === 'box');
        if (box && blockers.length === 1) {
          const bx = nx + dx, by = ny + dy;
          if (this.walkable(bx, by, true)) {
            box.px = box.x; box.py = box.y; box.mt = 0; box.x = bx; box.y = by; this.save.stats.pushes++;
            this.emit('sfx', { id: 'push' });
            if (box.secret && !box.found) { box.found = true; this.emit('sfx', { id: 'secret' }); this.emit('msg', { text: 'Something was hidden behind that.' }); }
          } else return false;
        } else return false;
      }
      this.move = { fx: p.x, fy: p.y, t: 0 };
      p.x = nx; p.y = ny;
      this.save.stats.steps++;
      this.emit('step', { tile: this.tdef(this.tile(nx, ny))[0] });
      this.onArrive();
      return true;
    }

    onArrive() {
      const p = this.P;
      for (const e of this.entsAt(p.x, p.y)) {
        if (!PICKUP[e.t]) continue;
        this.M.ents.splice(this.M.ents.indexOf(e), 1);
        if (e.t === 'note') {
          p.notes.push({ title: e.title, text: e.text });
          this.emit('sfx', { id: 'page' });
          this.emit('note', { title: e.title, text: e.text });
        } else {
          const id = e.id;
          if (id === 'oil') {
            this.addInv('oil');
            this.useOil();
          } else this.addInv(id);
          this.emit('sfx', { id: 'pickup' });
          this.emit('msg', { text: 'Found: ' + (e.name || id) + '.' });
          this.emit('item', { id, name: e.name || id });
        }
      }
    }

    addInv(id, n) { this.P.inv[id] = (this.P.inv[id] || 0) + (n || 1); }

    useOil() {
      const p = this.P;
      if (p.inv.oil > 0 && p.held && p.held.t === 'lantern' && p.oil < 60) {
        p.inv.oil--; p.oil = Math.min(100, p.oil + 70); p.held.lit = true;
        this.emit('sfx', { id: 'refill' }); this.emit('msg', { text: 'You refill the lantern.' });
      }
    }

    front() { const p = this.P, [dx, dy] = DIR[p.dir]; return [p.x + dx, p.y + dy]; }

    act() {
      if (this.mode !== 'play' || this.paused || this.move) return;
      const p = this.P;
      const [fx, fy] = this.front();
      const ents = this.entsAt(fx, fy);
      const pick = (t) => ents.find(e => e.t === t);
      let e;
      if ((e = pick('npc'))) {
        const line = e.lines[e.li % e.lines.length]; e.li++;
        this.emit('dialog', { lines: [{ name: e.name, text: line, who: e.role }] }); return;
      }
      if ((e = pick('survivor'))) {
        if (e.rescued) this.emit('dialog', { lines: [{ name: e.name, text: e.thanks, who: e.look }] });
        else this.emit('dialog', { lines: [{ name: e.name, text: e.need_fire ? 'So c-cold... the hearth... if only the hearth were lit...' : 'Please... don\'t leave me in the dark...', who: e.look }] });
        return;
      }
      if ((e = pick('arcade')) || (e = pick('dartboard'))) {
        const g = e.t === 'dartboard' ? 'darts' : e.game;
        if (!this.save.stats.secrets.includes(g)) { this.save.stats.secrets.push(g); this.emit('sfx', { id: 'secret' }); }
        this.emit('minigame', { game: g, name: e.name }); return;
      }
      if ((e = pick('switch'))) {
        e.on = !e.on; this.emit('sfx', { id: 'lever' }); this.updateTriggers(0);
        this.emit('msg', { text: e.on ? 'Click. The ceiling lights stutter into life.' : 'Click. Darkness.' }); return;
      }
      if ((e = pick('lever'))) {
        if (e.timer) { e.on = true; e.left = e.timer; this.emit('msg', { text: 'Clunk. Somewhere, gears begin to grind. Hurry!' }); }
        else e.on = !e.on;
        this.emit('sfx', { id: 'lever' }); this.updateTriggers(0); return;
      }
      if ((e = pick('fusebox'))) {
        if (e.fixed) { this.emit('msg', { text: 'The fuse box hums.' }); return; }
        const need = e.need_item || 'fuse';
        if (this.has(need)) { e.fixed = true; this.P.inv[need]--; this.emit('sfx', { id: 'lever' }); this.emit('sfx', { id: 'ignite' }); this.emit('msg', { text: 'You seat the fuse. Power hums back into the wires!' }); this.updateTriggers(0); }
        else this.emit('msg', { text: e.need_item ? 'The generator is dead. Its fuse has blown.' : 'The fuse box is dead. A fuse is missing.' });
        return;
      }
      if ((e = pick('greatlantern'))) {
        if (e.on) return;
        if (!this.has('matches')) { this.emit('msg', { text: 'The great wick is dry and ready. You need a flame.' }); return; }
        e.on = true; this.emit('sfx', { id: 'match' }); this.emit('sfx', { id: 'ignite' });
        this.computeLight(); this.finale(); return;
      }
      for (const t of ['lantern', 'flashlight', 'mirror']) {
        if ((e = pick(t))) {
          if (p.held) { this.emit('msg', { text: 'Your hands are full. Set down what you carry first.' }); return; }
          this.M.ents.splice(this.M.ents.indexOf(e), 1);
          p.held = e;
          if (t === 'lantern' && !e.lit) {
            if (this.has('matches')) { e.lit = true; p.oil = Math.max(p.oil, 50); this.emit('sfx', { id: 'match' }); this.emit('msg', { text: 'You light the lantern.' }); }
            else this.emit('msg', { text: 'An unlit lantern. You need matches.' });
          }
          if (t === 'lantern') this.useOil();
          this.emit('sfx', { id: 'pickup' }); return;
        }
      }
      if (pick('box')) { this.emit('msg', { text: 'A heavy crate. Walk into it to push.' }); return; }
      const ch = this.tile(fx, fy), k = this.key(fx, fy);
      if (ch === 'W') {
        const open = !this.M.win[k];
        this.M.win[k] = open ? 'open' : undefined; if (!open) delete this.M.win[k];
        this.emit('sfx', { id: 'shutter' }); this.emit('msg', { text: open ? 'You throw open the shutters. Moonlight pours in.' : 'You close the shutters.' }); return;
      }
      if (ch === 'X') {
        if (this.has('crowbar')) { this.M.grid[fy][fx] = 'W'; this.M.win[k] = 'open'; this.emit('sfx', { id: 'shutter' }); this.emit('msg', { text: 'The boards come away. Moonlight!' }); }
        else this.emit('msg', { text: 'Boarded up tight. You\'d need something to pry with.' });
        return;
      }
      if (ch === 'F') {
        if (this.M.fire[k]) { this.emit('msg', { text: 'The fire crackles warmly.' }); return; }
        if (this.has('matches')) { this.M.fire[k] = true; this.emit('sfx', { id: 'match' }); this.emit('sfx', { id: 'ignite' }); this.emit('msg', { text: 'The kindling catches. Light floods the room.' }); }
        else this.emit('msg', { text: 'A cold hearth, laid with dry wood. If only you had matches.' });
        return;
      }
      const door = this.doorAt(fx, fy);
      if (door && !door.open) { this.tryMove(p.dir); return; }
      // place what we hold
      if (p.held) {
        if (this.canPlace(fx, fy)) {
          const h = p.held; p.held = null;
          h.x = fx; h.y = fy;
          if (h.t === 'flashlight') h.dir = p.dir;
          this.M.ents.push(h);
          this.emit('sfx', { id: 'drop' });
          if (this.tutorialDrop !== true && h.t === 'lantern') { this.tutorialDrop = true; }
        } else this.emit('msg', { text: 'No room to set it down there.' });
        return;
      }
      if ((e = pick('sensor'))) { this.emit('msg', { text: 'A stone Eye. It stares, waiting for light.' }); return; }
      if ((e = pick('lamp'))) { this.emit('msg', { text: e.on ? 'The lamp burns steadily.' : (e.broken ? 'The lamp has been smashed. The monks were thorough.' : 'A dead lamp. It needs power.') }); return; }
    }

    canPlace(x, y) {
      if (this.tileSolid(x, y)) return false;
      const ch = this.tile(x, y);
      if (ch === 'D' || ch === 'G' || ch === '>' || ch === '<') return false;
      if (this.M.ents.some(e => e.x === x && e.y === y && (SOLID_ENT[e.t] || PICKUP[e.t] || e.t === 'exit' || (e.t === 'monster' && e.alive)))) return false;
      return true;
    }

    rotate() {
      if (this.mode !== 'play' || this.paused) return;
      const [fx, fy] = this.front();
      const e = this.M.ents.find(q => q.x === fx && q.y === fy && (q.t === 'mirror' || q.t === 'flashlight'));
      if (e) {
        if (e.t === 'mirror') e.o = e.o === '/' ? '\\' : '/';
        else e.dir = CW[e.dir];
        this.emit('sfx', { id: e.t === 'mirror' ? 'mirror' : 'lever' }); return;
      }
      const h = this.P.held;
      if (h && h.t === 'mirror') { h.o = h.o === '/' ? '\\' : '/'; this.emit('sfx', { id: 'mirror' }); return; }
      this.emit('msg', { text: 'Face a mirror or a flashlight to turn it.' });
    }

    transition(ex) {
      this.emit('sfx', { id: 'door' });
      this.emit('fade', {});
      this.enterMap(ex.to, ex.tx, ex.ty, ex.dir, false);
    }

    // ------------------------------------------------------------ lighting
    // gameplay light (steady) or, with vt set, a visual pass with flicker and smooth held-light position
    computeLight(vt) {
      const vis = vt !== undefined;
      const W = this.w, H = this.h;
      if (vis && (!this.vl || this.vl.length !== W * H)) { this.vl = new Float32Array(W * H); this.vr = new Float32Array(W * H); this.vg = new Float32Array(W * H); this.vb = new Float32Array(W * H); }
      const out = vis ? { L: this.vl, r: this.vr, g: this.vg, b: this.vb } : { L: this.light, r: this.lr, g: this.lg, b: this.lb };
      out.L.fill(0); out.r.fill(0); out.g.fill(0); out.b.fill(0);
      const p = this.P, M = this.M;
      const warm = [1, 0.72, 0.4], cool = [0.55, 0.7, 1], fire = [1, 0.55, 0.25], white = [1, 0.95, 0.82];
      const srcs = [];
      const fl = (kind, seed) => {
        if (!vis) return [1, 1];
        const t = vt, n = (a, b) => Math.sin(t * a + seed * 1.7) * Math.sin(t * b + seed);
        switch (kind) {
          case 'fire': { const k = 0.55 * n(7.1, 3.3) + 0.45 * n(12.7, 5.9); return [0.87 + 0.13 * k, 0.95 + 0.06 * k]; }
          case 'lamp': return [0.95 + 0.05 * Math.sin(t * 2.1 + seed), 0.98 + 0.03 * Math.sin(t * 1.3 + seed)];
          case 'ceiling': { const glitch = Math.sin(t * 0.53 + seed * 3.1) > 0.992 ? 0.35 + 0.65 * Math.abs(Math.sin(t * 47)) : 1; return [glitch * (0.98 + 0.02 * Math.sin(t * 50)), 1]; }
          case 'moon': return [0.9 + 0.1 * Math.sin(t * 0.6 + seed) * Math.sin(t * 0.37 + seed), 1];
          case 'torch': return [0.97 + 0.03 * Math.sin(t * 9 + seed), 1];
        }
        return [1, 1];
      };
      const circle = (x, y, r, s, c, kind, seed) => { const [ks, kr] = fl(kind, seed || 0); srcs.push({ x, y, r: r * kr, s: s * ks, c, a0: 0, a1: Math.PI * 2, beam: false }); };
      const cone = (x, y, dir, half, r, s, c, kind, seed) => {
        const [dx, dy] = DIR[dir]; const a = Math.atan2(dy, dx); const [ks, kr] = fl(kind, seed || 0);
        srcs.push({ x, y, r: r * kr, s: s * ks, c, a0: a - half, a1: a + half, beam: true });
      };
      if (p.held && this.mode !== 'dead') {
        const h = p.held, vp = vis && this.visPlayer ? this.visPlayer : p;
        if (h.t === 'lantern' && h.lit && p.oil > 0) circle(vp.x, vp.y, 3 + 1.7 * Math.min(1, p.oil / 25), 1, warm, 'fire', 1);
        if (h.t === 'flashlight') cone(vp.x, vp.y, p.dir, 0.3, 10, 1, white, 'torch', 2);
      }
      for (const e of M.ents) {
        const sd = e.uid || 0;
        switch (e.t) {
          case 'lantern': if (e.lit) circle(e.x, e.y, 4.7, 1, warm, 'fire', sd); break;
          case 'flashlight': cone(e.x, e.y, e.dir, 0.3, 10, 1, white, 'torch', sd); break;
          case 'lamp': if (e.on) circle(e.x, e.y, 4.8, 1, warm, 'lamp', sd); break;
          case 'ceiling': if (e.on) circle(e.x, e.y, 5.2, 0.85, [0.78, 0.95, 0.9], 'ceiling', sd); break;
          case 'brazier': circle(e.x, e.y, 4.4, 1, fire, 'fire', sd); break;
          case 'candle': circle(e.x, e.y, 2.7, 0.85, warm, 'fire', sd); break;
          case 'greatlantern': if (e.on) circle(e.x, e.y, 40, 1.4, white, 'fire', sd); break;
        }
      }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const ch = M.grid[y][x];
        if (ch !== 'W' && ch !== 'F') continue;
        const k = x + ',' + y;
        if (ch === 'W' && M.win[k] !== 'open') continue;
        if (ch === 'F' && !M.fire[k]) continue;
        for (const d of ['down', 'up', 'left', 'right']) {
          const [dx, dy] = DIR[d];
          if (!this.tdef(this.tile(x + dx, y + dy))[1]) {
            if (ch === 'W') cone(x, y, d, 0.11, 28, 0.85, cool, 'moon', x * 3 + y); else cone(x, y, d, 1.05, 7, 1, fire, 'fire', x * 3 + y);
            break;
          }
        }
      }
      for (const s of srcs) this.cast(s, out);
    }

    cast(s, out) {
      const W = this.w, H = this.h, L = out.L, R = out.r, G = out.g, B = out.b;
      const span = s.a1 - s.a0;
      const n = s.beam ? Math.ceil(span * s.r * 7) + 9 : Math.max(72, Math.ceil(s.r * 44));
      const step = 0.22;
      const c = s.c;
      const put = (ix, iy, v) => {
        const i = iy * W + ix;
        if (v > L[i]) L[i] = v;
        if (v * c[0] > R[i]) R[i] = v * c[0];
        if (v * c[1] > G[i]) G[i] = v * c[1];
        if (v * c[2] > B[i]) B[i] = v * c[2];
      };
      const sx = Math.floor(s.x + 0.5), sy = Math.floor(s.y + 0.5);
      if (sx >= 0 && sy >= 0 && sx < W && sy < H) put(sx, sy, s.s);
      for (let k = 0; k < n; k++) {
        const a = s.beam ? s.a0 + span * (k + 0.5) / n : s.a0 + span * k / n;
        let dx = Math.cos(a), dy = Math.sin(a);
        let x = s.x + 0.5, y = s.y + 0.5, d = 0, bounces = 0;
        let lastMx = -1, lastMy = -1, lastI = -1;
        while (d < s.r) {
          x += dx * step; y += dy * step; d += step;
          const ix = Math.floor(x), iy = Math.floor(y);
          if (ix < 0 || iy < 0 || ix >= W || iy >= H) break;
          const i = iy * W + ix;
          const v = s.beam ? s.s * (1 - 0.6 * d / s.r) : s.s * Math.pow(Math.max(0, 1 - d / s.r), 0.8);
          if (ix === sx && iy === sy && bounces === 0) continue;
          if (this.tileOpaque(ix, iy) || this.opaqueEntAt(ix, iy)) { put(ix, iy, v * 0.9); break; }
          if (i !== lastI) {
            put(ix, iy, v);
            lastI = i;
            const m = this.mirrorAt(ix, iy);
            if (m && !(ix === lastMx && iy === lastMy) && bounces < 8) {
              x = ix + 0.5; y = iy + 0.5;
              const ndx = m.o === '/' ? -dy : dy, ndy = m.o === '/' ? -dx : dx;
              dx = ndx; dy = ndy; bounces++; lastMx = ix; lastMy = iy;
            }
          }
        }
      }
    }

    isLit(x, y) { return this.lightAt(x, y) >= LIT; }

    // ------------------------------------------------------------ triggers, doors, lamps
    triggerState() {
      const st = {};
      const p = this.P;
      for (const e of this.M.ents) {
        let v;
        if (e.t === 'plate') v = (p.x === e.x && p.y === e.y) || this.M.ents.some(o => o !== e && o.x === e.x && o.y === e.y && SOLID_ENT[o.t]);
        else if (e.t === 'sensor') v = this.lightAt(e.x, e.y) >= SENSE;
        else if (e.t === 'lever' || e.t === 'switch') v = !!e.on;
        else if (e.t === 'fusebox') v = !!e.fixed;
        else continue;
        st[e.id] = st[e.id] || v;
      }
      return st;
    }

    updateTriggers(dt, silent) {
      for (const e of this.M.ents) if (e.t === 'lever' && e.timer && e.on) {
        e.left -= dt;
        if (e.left <= 0) { e.on = false; if (!silent) { this.emit('sfx', { id: 'lever' }); this.emit('msg', { text: 'The mechanism clanks back down.' }); } }
      }
      const st = this.triggerState();
      const prev = this.trig || {};
      if (!silent) for (const [k, v] of Object.entries(st)) {
        if (v && !prev[k]) {
          const e = this.M.ents.find(q => q.id === k);
          if (e && e.t === 'sensor') this.emit('sfx', { id: 'sensor' });
          if (e && e.t === 'plate') this.emit('sfx', { id: 'plate' });
        }
      }
      this.trig = st;
      const p = this.P;
      for (const e of this.M.ents) {
        if (e.t === 'door' && e.need) {
          const ok = e.need.every(k => st[k]);
          if (e.latch && e.latched) continue;
          if (ok && !e.open) { e.open = true; if (e.latch) e.latched = true; if (!silent) this.emit('sfx', { id: e.gate ? 'gate' : 'door' }); if (!silent) this.emit('msg', { text: e.gate ? 'With a groan, the gate rises.' : 'A door swings open.' }); }
          else if (!ok && e.open && !e.latch) {
            const occupied = (p.x === e.x && p.y === e.y) || this.M.ents.some(o => o !== e && o.x === e.x && o.y === e.y && o.t !== 'exit');
            if (!occupied) { e.open = false; if (!silent) this.emit('sfx', { id: 'gate' }); }
          }
        } else if ((e.t === 'lamp' || e.t === 'ceiling') && e.need) {
          const ok = e.need.every(k => st[k]);
          if (ok !== e.on) { e.on = ok; if (ok && !silent) this.emit('sfx', { id: 'ignite' }); }
        }
      }
    }

    // ------------------------------------------------------------ simulation tick
    tick(dt) {
      if (this.paused) return;
      const s = this.save, p = this.P;
      if (this.mode === 'dead') {
        this.deadT -= dt;
        if (this.deadT <= 0) { this.restartRoom(); this.emit('respawn', {}); }
        return;
      }
      if (this.mode !== 'play') return;
      s.stats.time += dt;
      if (this.move) { this.move.t += dt / STEP_TIME; if (this.move.t >= 1) this.move = null; }
      // lantern oil
      if (p.held && p.held.t === 'lantern' && p.held.lit) {
        const before = p.oil;
        p.oil = Math.max(0, p.oil - dt * 0.75);
        if (before > 25 && p.oil <= 25) this.emit('msg', { text: 'Your lantern is running low on oil.' });
        if (before > 0 && p.oil <= 0) { this.emit('msg', { text: 'The lantern gutters out! Find oil, or a flame to relight it.' }); this.emit('sfx', { id: 'drop' }); }
        if (p.oil < 60) this.useOil();
        // rekindle from fixed flames nearby
        if (p.oil < 100 && this.nearFlame(p.x, p.y)) { p.oil = Math.min(100, p.oil + dt * 30); if (before <= 0) this.emit('sfx', { id: 'ignite' }); }
      }
      this.computeLight();
      this.updateTriggers(dt);
      // darkness & health
      const lit = this.lightAt(p.x, p.y);
      if (lit < LIT) {
        this.darkT += dt; this.regenT = 0;
        this.beatT -= dt;
        if (this.beatT <= 0) { this.emit('sfx', { id: 'heartbeat' }); this.beatT = 0.95; }
        if (this.darkT >= 1.3) { this.darkT = 0; this.hurt(1, 'dark'); }
      } else {
        this.darkT = Math.max(0, this.darkT - dt * 2); this.beatT = 0;
        if (lit >= 0.5 && p.hp < p.maxHp) { this.regenT += dt; if (this.regenT >= 5) { this.regenT = 0; p.hp++; this.emit('heal', {}); } }
      }
      this.updateMonsters(dt);
      this.updateSurvivors(dt);
    }

    nearFlame(x, y) {
      for (const e of this.M.ents) {
        if (!FIRE[e.t]) continue;
        if (e.t === 'lamp' && !e.on) continue; if (e.t === 'greatlantern' && !e.on) continue;
        if (Math.abs(e.x - x) + Math.abs(e.y - y) <= 1) return true;
      }
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) if (this.tile(x + dx, y + dy) === 'F' && this.M.fire[this.key(x + dx, y + dy)]) return true;
      return false;
    }

    hurt(n, why) {
      const p = this.P;
      if (this.mode !== 'play') return;
      p.hp -= n;
      this.emit('hurt', { why });
      this.emit('sfx', { id: 'hurt' });
      if (p.hp <= 0) {
        p.hp = 0; this.mode = 'dead'; this.deadT = 2.6;
        this.checkpoint.stats.deaths = (this.checkpoint.stats.deaths || 0) + 1;
        this.emit('sfx', { id: 'death' }); this.emit('death', { why });
      }
    }

    // ------------------------------------------------------------ monsters
    darkFree(x, y, me) {
      if (this.tileSolid(x, y) || this.lightAt(x, y) >= LIT * 0.85) return false;
      if (this.M.ents.some(e => e !== me && e.x === x && e.y === y && (SOLID_ENT[e.t] || e.t === 'plate' || e.t === 'exit' || (e.t === 'monster' && e.alive)))) return false;
      const ch = this.tile(x, y); if (ch === 'D' || ch === 'G') return false;
      return !(this.P.x === x && this.P.y === y);
    }

    bfs(sx, sy, goal, passable, maxD) {
      const W = this.w, seen = new Int16Array(W * this.h).fill(-1);
      const q = [[sx, sy]]; seen[sy * W + sx] = 0;
      const from = new Int32Array(W * this.h).fill(-1);
      for (let qi = 0; qi < q.length; qi++) {
        const [x, y] = q[qi];
        if (goal(x, y) && !(x === sx && y === sy)) {
          let cx = x, cy = y, path = [[cx, cy]];
          while (from[cy * W + cx] >= 0) { const f = from[cy * W + cx]; cx = f % W; cy = (f / W) | 0; path.unshift([cx, cy]); }
          return path; // starts at sx,sy
        }
        if (seen[y * W + x] >= maxD) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= this.h || seen[ny * W + nx] >= 0) continue;
          if (!passable(nx, ny)) continue;
          seen[ny * W + nx] = seen[y * W + x] + 1; from[ny * W + nx] = y * W + x; q.push([nx, ny]);
        }
      }
      return null;
    }

    updateMonsters(dt) {
      const p = this.P;
      const pdark = this.lightAt(p.x, p.y) < LIT;
      for (const m of this.M.ents) {
        if (m.t !== 'monster' || !m.alive) continue;
        m.cd -= dt; m.atk -= dt;
        const here = this.lightAt(m.x, m.y);
        if (here >= LIT) {
          // burned by light: flee or dissolve
          m.state = 'flee';
          if (m.cd > 0.16) m.cd = 0.16;
          if (m.cd <= 0) {
            m.cd = 0.16;
            const path = this.bfs(m.x, m.y, (x, y) => this.darkFree(x, y, m), (x, y) => !this.tileSolid(x, y) && !this.entSolidAt(x, y, m) && !(p.x === x && p.y === y), 5);
            if (path && path.length > 1) { this.stepMonster(m, path[1][0], path[1][1]); }
            else { m.burn = (m.burn || 0) + 1; if (m.burn >= 2) this.killMonster(m); }
          }
          continue;
        }
        m.burn = 0;
        const dist = Math.abs(m.x - p.x) + Math.abs(m.y - p.y);
        if (dist === 1 && pdark && this.mode === 'play') {
          m.state = 'attack';
          if (m.atk <= 0) { m.atk = 1.25; m.face = p.x > m.x ? 'right' : p.x < m.x ? 'left' : p.y > m.y ? 'down' : 'up'; this.emit('sfx', { id: 'growl' }); this.emit('attack', { x: m.x, y: m.y }); this.hurt(1, 'hollow'); }
          continue;
        }
        if (m.cd > 0) continue;
        if (dist <= 8) {
          m.state = 'stalk';
          m.cd = pdark ? 0.34 : 0.6;
          const adj = (x, y) => Math.abs(x - p.x) + Math.abs(y - p.y) === 1;
          const path = this.bfs(m.x, m.y, adj, (x, y) => this.darkFree(x, y, m), 14);
          if (path && path.length > 1) {
            this.stepMonster(m, path[1][0], path[1][1]);
            if (!m.warned && dist <= 5) { m.warned = true; this.emit('sfx', { id: 'hollow_near' }); }
          }
        } else {
          m.state = 'wander'; m.cd = 0.9 + Math.random() * 0.8;
          const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [m.x + dx, m.y + dy]).filter(([x, y]) => this.darkFree(x, y, m));
          if (opts.length && Math.random() < 0.7) { const o = opts[(Math.random() * opts.length) | 0]; this.stepMonster(m, o[0], o[1]); }
        }
      }
    }

    stepMonster(m, x, y) {
      m.face = x > m.x ? 'right' : x < m.x ? 'left' : y > m.y ? 'down' : 'up';
      m.px = m.x; m.py = m.y; m.mt = 0;
      m.x = x; m.y = y;
    }

    killMonster(m) {
      m.alive = false;
      this.emit('sfx', { id: 'dissolve' });
      this.emit('dissolve', { x: m.x, y: m.y });
      this.M.ents.splice(this.M.ents.indexOf(m), 1);
    }

    // ------------------------------------------------------------ survivors
    updateSurvivors(dt) {
      for (const e of this.M.ents) {
        if (e.t !== 'survivor' || e.rescued || e.final) continue;
        let ok = this.lightAt(e.x, e.y) >= RESCUE;
        if (e.need_fire) ok = ok && Object.keys(this.M.fire).length > 0;
        e.glow = ok ? e.glow + dt : Math.max(0, e.glow - dt);
        if (e.glow >= 1.2) this.rescue(e);
      }
    }

    rescue(e) {
      const s = this.save, p = this.P;
      e.rescued = true;
      if (!s.stats.rescued.includes(e.name)) s.stats.rescued.push(e.name);
      p.maxHp = Math.min(12, p.maxHp + 1); p.hp = Math.min(p.maxHp, p.hp + 1);
      this.emit('sfx', { id: 'rescue' });
      this.emit('rescue', { name: e.name });
      const lines = [{ name: e.name, text: e.thanks, who: e.look }];
      if (e.gift) { this.addInv(e.gift); lines.push({ name: '', text: 'Received: ' + e.gift_name + '.' }); this.emit('item', { id: e.gift, name: e.gift_name }); }
      lines.push({ name: '', text: e.name + ' is safe. Your resolve grows (+1 max health).' });
      if (e.act_end) {
        for (const [n, t] of this.data.story.act_end) lines.push({ name: n, text: t, who: n === 'Susan' ? 'susan' : n === 'Thomas' ? 'thomas' : undefined });
        this.mode = 'cutscene';
        this.emit('dialog', { lines, then: 'act2' });
        return;
      }
      this.emit('dialog', { lines });
    }

    startAct2() {
      const s = this.save, p = this.P, a = this.data.act2;
      s.flags.act = 2; p.inv = {}; p.held = null; p.oil = 100; p.hp = p.maxHp;
      this.mode = 'play';
      this.emit('fade', {});
      this.enterMap(a.map, a.x, a.y, a.dir, false);
    }

    totalSurvivors() { return Object.values(this.data.maps).reduce((n, m) => n + m.ents.filter(e => e.t === 'survivor').length, 0); }

    finale() {
      const s = this.save;
      for (const e of this.M.ents) if (e.t === 'survivor' && e.final && !e.rescued) { e.rescued = true; s.stats.rescued.push(e.name); }
      for (const e of this.M.ents) if (e.t === 'monster' && e.alive) this.killMonster(e);
      const n = s.stats.rescued.length, total = this.totalSurvivors();
      const kind = n >= total ? 'best' : n >= 4 ? 'good' : 'bad';
      const [title, text] = this.data.story.endings[kind];
      const tob = this.M.ents.find(e => e.final);
      const ab = this.M.ents.find(e => e.role === 'abbot');
      const lines = [];
      if (ab) lines.push({ name: ab.name, text: 'No — NO! The light — it was meant to be MINE to give them —', who: 'abbot' });
      if (tob) lines.push({ name: 'Helen', text: tob.thanks, who: tob.look });
      this.mode = 'ending';
      s.flags.ending = kind;
      this.emit('dialog', { lines, then: 'ending' });
      this.emit('ending', { kind, title, text, rescued: n, total, stats: clone(s.stats) });
      this.emit('save', { data: this.serialize() });
    }
  }

  const api = { Game, DIR, CW, LIT, STEP_TIME };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GO = api;
})(typeof window !== 'undefined' ? window : globalThis);
