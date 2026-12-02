/* Grim Oak — canvas renderer: tiles, sprites, soft per-tile lighting, glows, particles. */
(function () {
  'use strict';
  const FLOOR_SPR = { 'l': ['lino0', 'lino1'], ',': ['grass0', 'grass1', 'grass0', 'grass2'], 'd': ['dirt0', 'dirt1'], ':': ['cobble0', 'cobble1', 'cobble2'],
    '=': ['wood0', 'wood1'], '-': ['flag0', 'flag1'], '_': ['carpet0'], 'n': ['bridge0'], '>': ['stairs_down'], '<': ['stairs_up'] };
  const WALL_KIND = { '#': 'stone_wall', 'b': 'brick_wall', 'w': 'wood_wall', 'H': 'hosp_wall' };
  const WIN_KIND = { stone_wall: 'stone', brick_wall: 'brick', wood_wall: 'wood', hosp_wall: 'tile' };
  const PROP_SPR = { t: 'table', k: 'barrel', p: 'pew', a: 'altar', e: 'bed', g: 'grave', c: 'coffin', u: 'well', m: 'millstone', r: 'rocks',
    q: 'counter', s: 'shelf', P: 'pillar', f: 'fence', z: 'cabinet', y: 'desk', v: 'wheelchair', j: 'gurney' };
  const WALLISH = new Set(['#', 'b', 'w', 'H', 'W', 'F', 'X', 'D', 'G', 'h', 's', 'z']);
  const PORTRAIT = { 'Old Maeve': 'maeve', 'Bram the Innkeeper': 'bram', 'Little Pip': 'pip', 'Sister Ilse': 'ilse',
    'Gravedigger Cole': 'cole', 'Miller Hale': 'hale', 'Tobin': 'tobin' };

  class Renderer {
    constructor(canvas, atlasImg, atlas) {
      this.cv = canvas; this.ctx = canvas.getContext('2d');
      this.img = atlasImg; this.A = atlas;
      this.lc = document.createElement('canvas'); this.lx = this.lc.getContext('2d');
      this.gc = document.createElement('canvas'); this.gx = this.gc.getContext('2d');
      this.parts = []; this.shake = 0; this.flash = 0; this.fade = 0; this.cam = null; this.time = 0;
      this.resize();
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const V = window.GO_VIEW ? window.GO_VIEW() : { w: window.innerWidth, h: window.innerHeight }, W = V.w, H = V.h;
      this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr);
      this.cv.style.width = W + 'px'; this.cv.style.height = H + 'px';
      this.dpr = dpr; this.W = W; this.H = H;
      const short = Math.min(W, H);
      this.TS = Math.max(34, Math.min(76, Math.round(short / (W < H ? 8.6 : 9.6)))) ;
    }

    spr(name, x, y, w, h, alpha) {
      const r = this.A[name]; if (!r) return;
      const c = this.ctx;
      if (alpha !== undefined) c.globalAlpha = alpha;
      c.drawImage(this.img, r[0], r[1], r[2], r[3], x, y, w === undefined ? r[2] * this.TS / 64 : w, h === undefined ? r[3] * this.TS / 64 : h);
      if (alpha !== undefined) c.globalAlpha = 1;
    }

    sprC(name, cx, by, scale, alpha, flip) {   // centered on x, bottom at y
      const r = this.A[name]; if (!r) return;
      const w = r[2] * this.TS / 64 * (scale || 1), h = r[3] * this.TS / 64 * (scale || 1);
      const c = this.ctx;
      if (alpha !== undefined) c.globalAlpha = alpha;
      if (flip) { c.save(); c.translate(cx, 0); c.scale(-1, 1); c.drawImage(this.img, r[0], r[1], r[2], r[3], -w / 2, by - h, w, h); c.restore(); }
      else c.drawImage(this.img, r[0], r[1], r[2], r[3], cx - w / 2, by - h, w, h);
      if (alpha !== undefined) c.globalAlpha = 1;
    }

    addParts(kind, x, y) {
      const n = kind === 'dissolve' ? 26 : kind === 'rescue' ? 30 : 10;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, sp = kind === 'rescue' ? 0.6 + Math.random() : 0.4 + Math.random() * 1.4;
        this.parts.push({ kind, x: x + 0.5, y: y + 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (kind === 'rescue' ? 0.8 : 0.3),
          life: 0.8 + Math.random() * 0.7, max: 1.5 });
      }
    }

    // critically-damped spring that glides a sprite toward its logical tile (no mechanical snapping)
    glide(o, tx, ty, dt, maxV) {
      if (o._vx === undefined || Math.abs(o._vx - tx) + Math.abs(o._vy - ty) > 2.5) { o._vx = tx; o._vy = ty; o._sx = 0; o._sy = 0; o._ph = o._ph || 0; return; }
      const k = 210, c = 2 * Math.sqrt(k);
      o._sx += (k * (tx - o._vx) - c * o._sx) * dt; o._sy += (k * (ty - o._vy) - c * o._sy) * dt;
      const sp = Math.hypot(o._sx, o._sy); if (sp > maxV) { o._sx *= maxV / sp; o._sy *= maxV / sp; }
      const bx = o._vx, by = o._vy;
      o._vx += o._sx * dt; o._vy += o._sy * dt;
      if (Math.abs(tx - o._vx) < 0.002 && Math.abs(ty - o._vy) < 0.002 && sp < 0.05) { o._vx = tx; o._vy = ty; }
      o._ph = (o._ph || 0) + Math.hypot(o._vx - bx, o._vy - by);
    }

    wind(x, y) {
      const t = this.time, gust = Math.pow(Math.max(0, Math.sin(t * 0.23 + 1)), 3);
      return Math.sin(t * 0.9 + x * 0.45 + y * 0.2) * (0.6 + gust) + Math.sin(t * 2.1 + x * 1.3 - y * 0.7) * 0.25;
    }

    defaultFloor(g) {
      if (g._floorFor === g.save.cur) return g._floorCh;
      const cnt = {};
      for (const row of g.M.grid) for (const ch of row) if (FLOOR_SPR[ch] && ch !== '>' && ch !== '<' && ch !== 'n') cnt[ch] = (cnt[ch] || 0) + 1;
      g._floorCh = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0]; g._floorFor = g.save.cur;
      return g._floorCh;
    }

    // ---------------------------------------------------------------- frame
    draw(g, dt, opts) {
      opts = opts || {};
      this.time += dt;
      const c = this.ctx, TS = this.TS, dpr = this.dpr;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.imageSmoothingEnabled = true;
      c.fillStyle = '#05060a'; c.fillRect(0, 0, this.W, this.H);
      const p = g.P;
      if (this.visMap !== g.save.cur) { p._vx = undefined; this.visMap = g.save.cur; }
      this.glide(p, p.x, p.y, Math.min(dt, 0.04), 1.25 / 0.2);
      const px = p._vx, py = p._vy;
      g.visPlayer = { x: px, y: py };
      // camera
      let tx = opts.camX !== undefined ? opts.camX : px + 0.5, ty = opts.camY !== undefined ? opts.camY : py + 0.5 + (opts.padPx || 0) / 2 / TS;
      const vw = this.W / TS, vh = this.H / TS;
      const clampC = (v, size, view) => size <= view ? size / 2 : Math.max(view / 2, Math.min(size - view / 2, v));
      tx = clampC(tx, g.w, vw); ty = clampC(ty, g.h, vh);
      if (!this.cam || opts.snap || this.camMap !== g.save.cur) { this.cam = { x: tx, y: ty }; this.camMap = g.save.cur; }
      const k = 1 - Math.exp(-dt * 8);
      this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k;
      let ox = Math.round((this.W / 2 - this.cam.x * TS) * dpr) / dpr, oy = Math.round((this.H / 2 - this.cam.y * TS) * dpr) / dpr;
      if (this.shake > 0) { this.shake -= dt; ox += (Math.random() - 0.5) * 8 * this.shake; oy += (Math.random() - 0.5) * 8 * this.shake; }
      this.ox = ox; this.oy = oy;
      const x0 = Math.max(0, Math.floor(-ox / TS) - 1), y0 = Math.max(0, Math.floor(-oy / TS) - 2);
      const x1 = Math.min(g.w - 1, Math.ceil((this.W - ox) / TS) + 1), y1 = Math.min(g.h - 1, Math.ceil((this.H - oy) / TS) + 2);
      const M = g.M, grid = M.grid, def = this.defaultFloor(g);
      const outdoor = g.D.outdoor;
      const fr3 = Math.floor(this.time * 8) % 3;

      // ---- ground & walls
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const ch = grid[y][x], X = ox + x * TS, Y = oy + y * TS;
        const h = (x * 73856093 ^ y * 19349663) >>> 0;
        let fl = FLOOR_SPR[ch] ? ch : def;
        if (ch === 'T' || ch === 'h' || ch === 'O' || ch === 'f') fl = outdoor ? ',' : def;
        if (ch === '~') { this.spr('water' + (Math.floor(this.time * 1.5 + x * 0.3) % 2), X, Y, TS + 0.5, TS + 0.5); continue; }
        const fs = FLOOR_SPR[fl] || FLOOR_SPR[def];
        if (!WALL_KIND[ch]) this.spr(fs[h % fs.length], X, Y, TS + 0.5, TS + 0.5);
        if (WALL_KIND[ch]) {
          const below = y + 1 < g.h ? grid[y + 1][x] : '#';
          const face = !WALLISH.has(below) && below !== 'T';
          this.spr(WALL_KIND[ch] + (face ? '_front' : '_top'), X, Y, TS + 0.5, TS + 0.5);
        } else if (ch === 'W' || ch === 'X') {
          const kind = this.wallKindNear(g, x, y);
          if (ch === 'X') this.spr('boarded', X, Y, TS + 0.5, TS + 0.5);
          else this.spr(`window_${kind}_${M.win[x + ',' + y] === 'open' ? 'open' : 'shut'}`, X, Y, TS + 0.5, TS + 0.5);
        } else if (ch === 'F') {
          this.spr('fireplace' + (M.fire[x + ',' + y] ? 1 + fr3 : 0), X, Y, TS + 0.5, TS + 0.5);
        } else if (ch === 'D' || ch === 'G') {
          const d = g.doorAt(x, y);
          if (ch === 'D') { this.spr(d && d.open ? 'door_open' : 'door_closed', X, Y, TS + 0.5, TS + 0.5); if (d && d.lock) this.spr('padlock', X, Y, TS, TS); }
          else { this.spr(d && d.open ? 'gate_open' : 'gate_closed', X, Y, TS + 0.5, TS + 0.5); if (d && d.lock) this.spr('padlock', X, Y, TS, TS); }
        } else if (ch === 'h') {
          const below = y + 1 < g.h ? grid[y + 1][x] : 'h';
          this.spr(below === 'h' ? 'hedge_top' : 'hedge_front', X, Y, TS + 0.5, TS + 0.5);
        } else if (ch === 'T') {
          this.spr('tree_trunk', X, Y, TS, TS);
        }
      }
      // ---- wind-blown grass blades (outdoors)
      if (outdoor) {
        c.lineCap = 'round';
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          if (grid[y][x] !== ',') continue;
          const h = (x * 2654435761 ^ y * 40503) >>> 0;
          const wv = this.wind(x, y);
          for (let b = 0; b < 3; b++) {
            const hx = ((h >> (b * 5)) & 31) / 31, hy = ((h >> (b * 5 + 15)) & 31) / 31;
            const bx = ox + (x + 0.1 + hx * 0.8) * TS, by = oy + (y + 0.25 + hy * 0.7) * TS, ln = TS * (0.12 + hx * 0.1);
            c.strokeStyle = b % 2 ? 'rgba(92,128,70,0.85)' : 'rgba(64,96,52,0.9)'; c.lineWidth = Math.max(1, TS * 0.03);
            c.beginPath(); c.moveTo(bx, by); c.quadraticCurveTo(bx + wv * ln * 0.25, by - ln * 0.6, bx + wv * ln * 0.55, by - ln); c.stroke();
          }
        }
      }
      // ---- y-sorted sprites: props, entities, characters
      const list = [];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const ch = grid[y][x];
        if (PROP_SPR[ch]) list.push({ y: y + (ch === 's' || ch === 'P' ? 0.02 : 0), f: () => this.sprC(PROP_SPR[ch], ox + (x + 0.5) * TS, oy + (y + 1) * TS) });
        if (ch === 'O' && (x === 0 || grid[y][x - 1] !== 'O') && (y === 0 || grid[y - 1][x] !== 'O'))
          list.push({ y: y + 1.9, f: () => { const bx2 = ox + (x + 1) * TS, by2 = oy + (y + 2.15) * TS, wv = this.wind(x, y);
            c.save(); c.translate(bx2, by2); c.transform(1, 0, wv * 0.025, 1, 0, 0); c.translate(-bx2, -by2);
            this.sprC(opts.bloom ? 'oak_bloom' : 'oak', bx2, by2); c.restore(); } });
      }
      for (const e of M.ents) {
        if (e.x < x0 - 2 || e.x > x1 + 2 || e.y < y0 - 2 || e.y > y1 + 3) continue;
        const X = ox + (e.x + 0.5) * TS, B = oy + (e.y + 1) * TS;
        switch (e.t) {
          case 'plate': list.push({ y: e.y - 0.5, f: () => this.sprC('plate' + (g.trig && g.trig[e.id] ? 1 : 0), X, B) }); break;
          case 'box': { this.glide(e, e.x, e.y, Math.min(dt, 0.04), 7); const bxv = ox + (e._vx + 0.5) * TS, byv = oy + (e._vy + 1) * TS;
            list.push({ y: e._vy, f: () => this.sprC(e.secret && !e.found ? 'box_secret' : 'box', bxv, byv) }); break; }
          case 'switch': list.push({ y: e.y, f: () => this.sprC('switch' + (e.on ? 1 : 0), X, B) }); break;
          case 'ceiling': break;
          case 'lantern': list.push({ y: e.y, f: () => this.sprC('lantern' + (e.lit ? 1 : 0), X, B) }); break;
          case 'flashlight': list.push({ y: e.y, f: () => this.drawFlash(X, B - TS * 0.45, e.dir, 1) }); break;
          case 'mirror': list.push({ y: e.y, f: () => this.sprC(e.o === '/' ? 'mirror_s' : 'mirror_b', X, B) }); break;
          case 'lamp': list.push({ y: e.y, f: () => this.sprC('lamp' + (e.on ? 1 : 0), X, B) }); break;
          case 'brazier': list.push({ y: e.y, f: () => this.sprC('brazier' + (Math.floor(this.time * (7 + e.uid % 3) + e.uid) % 3), X, B) }); break;
          case 'candle': list.push({ y: e.y, f: () => this.sprC('candle' + (Math.floor(this.time * (6 + e.uid % 4) + e.uid) % 3), X, B) }); break;
          case 'sensor': list.push({ y: e.y, f: () => this.sprC('sensor' + (g.trig && g.trig[e.id] ? 1 : 0), X, B) }); break;
          case 'lever': list.push({ y: e.y, f: () => this.sprC('lever' + (e.on ? 1 : 0), X, B) }); break;
          case 'fusebox': list.push({ y: e.y, f: () => this.sprC('fusebox' + (e.fixed ? 1 : 0), X, B) }); break;
          case 'arcade': list.push({ y: e.y, f: () => this.sprC('arcade', X, B) }); break;
          case 'dartboard': list.push({ y: e.y, f: () => this.sprC('dartboard', X, B) }); break;
          case 'greatlantern': list.push({ y: e.y, f: () => this.sprC('greatlantern' + (e.on ? 1 : 0), X, B, 1.3) }); break;
          case 'key': case 'item': case 'note': {
            const ic = e.t === 'note' ? 'note' : this.itemIcon(e.id);
            const bob = Math.sin(this.time * 3 + e.x) * TS * 0.05;
            list.push({ y: e.y - 0.4, f: () => this.sprC(ic, X, B - TS * 0.15 + bob, 0.62) }); break;
          }
          case 'survivor': {
            const nm = PORTRAIT[e.name] || 'maeve';
            const sh = e.rescued ? 0 : Math.sin(this.time * 40) * TS * 0.015;
            list.push({ y: e.y, f: () => {
              if (!e.rescued && e.glow > 0) { const c2 = this.ctx; c2.strokeStyle = 'rgba(255,220,140,0.9)'; c2.lineWidth = 3; c2.beginPath(); c2.arc(X, B - TS * 0.45, TS * 0.5, -Math.PI / 2, -Math.PI / 2 + 6.283 * Math.min(1, e.glow / 1.2)); c2.stroke(); }
              const br = 1 + Math.sin(this.time * 2.4 + e.uid) * 0.018;
              this.sprC((e.look || nm) + (e.rescued ? '_saved' : '_scared'), X + sh, B, (e.look === 'helen_child' ? 0.82 : 1) * br);
            } }); break;
          }
          case 'npc': list.push({ y: e.y, f: () => this.sprC((e.role === 'abbot' ? 'abbot' : 'monk') + (Math.floor(this.time * 1.2 + e.uid) % 2), X + Math.sin(this.time * 0.9 + e.uid) * TS * 0.02, B, 1 + Math.sin(this.time * 2 + e.uid) * 0.015) }); break;
          case 'monster': {
            if (!e.alive) break;
            this.glide(e, e.x, e.y, Math.min(dt, 0.04), 7.5);
            const mx = e._vx, my = e._vy + Math.sin(this.time * 2.2 + e.uid) * 0.04;
            e.rx = mx; e.ry = my;
            const fr = Math.floor(this.time * 6 + e.uid) % 3;
            list.push({ y: my, f: () => this.sprC('hollow' + fr, ox + (mx + 0.5) * TS, oy + (my + 1) * TS, 1.15, 0.92, e.face === 'left') });
            break;
          }
        }
      }
      // player
      if (!opts.noPlayer) {
        const dirs = { down: 'down', left: 'left', right: 'right', up: 'up' };
        const spd = Math.hypot(p._sx || 0, p._sy || 0);
        const walking = spd > 0.4;
        const ph = (p._ph || 0) * 2;                       // two footfalls per tile
        const frame = walking ? [1, 0, 2, 0][Math.floor(ph * 2) % 4] : 0;
        const bob = walking ? -Math.abs(Math.sin(ph * Math.PI)) * TS * 0.045 : 0;
        const breathe = walking ? 1 : 1 + Math.sin(this.time * 2.2) * 0.014;
        const X = ox + (px + 0.5) * TS, B = oy + (py + 1) * TS + bob;
        list.push({ y: py + 0.01, f: () => {
          if (g.mode === 'dead') { this.sprC('wren_down0', X, B, 1, 0.5); return; }
          const h = p.held;
          const back = p.dir === 'up';
          const drawHeld = () => {
            if (!h) return;
            const off = { down: [0.28, -0.32], up: [-0.28, -0.42], left: [-0.3, -0.34], right: [0.3, -0.34] }[p.dir];
            const hx = X + off[0] * TS, hy = B + off[1] * TS;
            if (h.t === 'lantern') this.sprC('lantern' + (h.lit && p.oil > 0 ? 1 : 0), hx, hy + TS * 0.25, 0.6);
            else if (h.t === 'flashlight') this.drawFlash(hx, hy, p.dir, 0.7);
            else if (h.t === 'mirror') this.sprC(h.o === '/' ? 'mirror_s' : 'mirror_b', hx, hy + TS * 0.25, 0.6);
          };
          if (back) drawHeld();
          this.sprC(`wren_${dirs[p.dir]}${frame}`, X, B, breathe);
          if (!back) drawHeld();
        } });
      }
      list.sort((a, b) => a.y - b.y);
      for (const it of list) it.f();
      // canopies
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (grid[y][x] === 'T') {
        const wv = this.wind(x, y), cx0 = ox + (x + 0.5) * TS, cy0 = oy + (y + 0.9) * TS;
        c.save(); c.translate(cx0, cy0); c.rotate(wv * 0.035); c.transform(1, 0, wv * 0.06, 1, 0, 0); c.translate(-cx0 + wv * TS * 0.04, -cy0);
        this.sprC('canopy' + ((x + y) % 2), cx0, oy + (y + 1.15) * TS, 0.95);
        c.restore();
      }

      // ---- falling leaves (outdoors), drawn under the darkness so light reveals them
      if (outdoor) {
        this.leaves = this.leaves || [];
        while (this.leaves.length < 22) this.leaves.push({ x: x0 + Math.random() * (x1 - x0 + 1), y: y0 - 1 + Math.random() * (y1 - y0), r: Math.random() * 6.28, s: 0.5 + Math.random() * 0.6, c: Math.random() < 0.5 ? '#8a6a32' : '#5d7a3a' });
        for (const lf of this.leaves) {
          const wv = this.wind(lf.x, lf.y);
          lf.x += (0.25 + wv * 0.5) * dt * lf.s; lf.y += 0.35 * dt * lf.s; lf.r += dt * (1.5 + wv);
          if (lf.y > y1 + 1 || lf.x > x1 + 2 || lf.x < x0 - 2) { lf.x = x0 + Math.random() * (x1 - x0 + 1); lf.y = y0 - 1; }
          const X = ox + lf.x * TS, Y = oy + lf.y * TS;
          c.save(); c.translate(X, Y); c.rotate(lf.r); c.scale(1, Math.abs(Math.sin(lf.r * 1.7)) * 0.8 + 0.2);
          c.fillStyle = lf.c; c.beginPath(); c.ellipse(0, 0, TS * 0.07, TS * 0.035, 0, 0, 6.283); c.fill(); c.restore();
        }
      } else this.leaves = null;
      // ---- lighting
      this.drawLight(g, ox, oy, outdoor, opts);
      this.drawHalos(g, ox, oy, px, py);

      // ---- over-dark: hollow eyes, particles, sensor glints
      for (const e of M.ents) {
        if (e.t !== 'monster' || !e.alive || e.rx === undefined) continue;
        const L = g.lightAt(e.x, e.y);
        const blink = (Math.sin(this.time * 2.3 + e.uid * 1.7) > -0.92) ? 1 : 0;
        if (!blink) continue;
        const X = ox + (e.rx + 0.5) * TS, Y = oy + (e.ry + 0.42) * TS;
        const glow = e.state === 'stalk' || e.state === 'attack' ? 1 : 0.65;
        const side = e.face === 'left' ? -1 : e.face === 'right' ? 1 : 0;
        c.globalCompositeOperation = 'lighter';
        for (const dx of side ? [0.02] : [-0.1, 0.1]) {
          const ex = X + (dx + side * 0.08) * TS;
          const gr = c.createRadialGradient(ex, Y, 0, ex, Y, TS * 0.16);
          gr.addColorStop(0, `rgba(255,${e.state === 'attack' ? 60 : 200},${e.state === 'attack' ? 40 : 120},${0.95 * glow})`); gr.addColorStop(1, 'rgba(255,80,40,0)');
          c.fillStyle = gr; c.fillRect(ex - TS * 0.2, Y - TS * 0.2, TS * 0.4, TS * 0.4);
          c.fillStyle = `rgba(255,250,220,${glow})`; c.fillRect(ex - TS * 0.03, Y - TS * 0.015, TS * 0.06, TS * 0.03);
        }
        c.globalCompositeOperation = 'source-over';
      }
      this.drawParts(dt, ox, oy);
      // vignette & feedback
      const vg = c.createRadialGradient(this.W / 2, this.H / 2, Math.min(this.W, this.H) * 0.35, this.W / 2, this.H / 2, Math.max(this.W, this.H) * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)');
      c.fillStyle = vg; c.fillRect(0, 0, this.W, this.H);
      const dark = g.mode === 'play' && g.lightAt(p.x, p.y) < 0.18;
      if (dark && !opts.noPlayer) {
        const a = 0.18 + 0.12 * Math.sin(this.time * 6.6);
        const rg = c.createRadialGradient(this.W / 2, this.H / 2, Math.min(this.W, this.H) * 0.25, this.W / 2, this.H / 2, Math.max(this.W, this.H) * 0.7);
        rg.addColorStop(0, 'rgba(60,0,10,0)'); rg.addColorStop(1, `rgba(90,0,14,${a})`);
        c.fillStyle = rg; c.fillRect(0, 0, this.W, this.H);
      }
      if (this.flash > 0) { this.flash -= dt; c.fillStyle = `rgba(160,10,20,${Math.max(0, this.flash) * 0.9})`; c.fillRect(0, 0, this.W, this.H); }
      if (this.fade > 0) { this.fade -= dt * 2.2; c.fillStyle = `rgba(0,0,0,${Math.max(0, Math.min(1, this.fade))})`; c.fillRect(0, 0, this.W, this.H); }
      if (g.mode === 'dead') { c.fillStyle = 'rgba(20,0,4,0.55)'; c.fillRect(0, 0, this.W, this.H); }
    }

    wallKindNear(g, x, y) {
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const k = WALL_KIND[g.tile(x + dx, y + dy)]; if (k) return WIN_KIND[k];
      }
      return 'stone';
    }

    itemIcon(id) {
      return ({ gate_key: 'key_iron', chapel_key: 'key_silver', mill_key: 'key_iron', tower_key: 'key_gold', matches: 'matches', fuse: 'fuse',
        oil: 'oil', crowbar: 'crowbar' })[id] || 'key_bronze';
    }

    drawFlash(cx, cy, dir, scale) {
      const r = this.A.flashlight; if (!r) return;
      const c = this.ctx, s = this.TS * (scale || 1);
      const ang = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 }[dir];
      c.save(); c.translate(cx, cy); c.rotate(ang);
      c.drawImage(this.img, r[0], r[1], r[2], r[3], -s / 2, -s / 2, s, s); c.restore();
    }

    // pulsing additive halos around every flame and bulb, dust drifting in the light, moths at the lamps
    drawHalos(g, ox, oy, px, py) {
      const c = this.ctx, TS = this.TS, t = this.time;
      c.globalCompositeOperation = 'lighter';
      const halo = (x, y, r, col, a) => {
        const X = ox + (x + 0.5) * TS, Y = oy + (y + 0.45) * TS, R = r * TS;
        const gr = c.createRadialGradient(X, Y, 0, X, Y, R);
        gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(0.35, `rgba(${col},${a * 0.35})`); gr.addColorStop(1, `rgba(${col},0)`);
        c.fillStyle = gr; c.fillRect(X - R, Y - R, R * 2, R * 2);
      };
      const fire = (seed) => 0.75 + 0.25 * Math.sin(t * 7.3 + seed) * Math.sin(t * 12.1 + seed * 2);
      const p = g.P;
      if (p.held && p.held.t === 'lantern' && p.held.lit && p.oil > 0) halo(px, py - 0.3, 0.9, '255,190,110', 0.32 * fire(1));
      const moths = [];
      for (const e of g.M.ents) {
        const s = e.uid || 0;
        if (e.t === 'brazier') halo(e.x, e.y - 0.5, 1.3, '255,140,60', 0.4 * fire(s));
        else if (e.t === 'candle') halo(e.x, e.y - 0.3, 0.7, '255,190,110', 0.38 * fire(s));
        else if (e.t === 'lantern' && e.lit) halo(e.x, e.y - 0.1, 0.9, '255,190,110', 0.32 * fire(s));
        else if (e.t === 'lamp' && e.on) { halo(e.x, e.y - 1.1, 1.1, '255,214,150', 0.34 * (0.94 + 0.06 * Math.sin(t * 2 + s))); moths.push([e.x, e.y - 1.1, s]); }
        else if (e.t === 'ceiling' && e.on) { const gl = Math.sin(t * 0.53 + s * 3.1) > 0.992 ? Math.abs(Math.sin(t * 47)) : 1; halo(e.x, e.y, 1.2, '210,235,255', 0.3 * gl); this.sprC('ceiling1', ox + (e.x + 0.5) * TS, oy + (e.y + 1) * TS, 1, 0.85 * gl); moths.push([e.x, e.y, s]); }
        else if (e.t === 'greatlantern' && e.on) halo(e.x, e.y - 1, 4, '255,230,170', 0.5 * fire(s));
        else if (e.t === 'flashlight') halo(e.x, e.y - 0.2, 0.45, '255,250,220', 0.35);
      }
      for (const k of Object.keys(g.M.fire)) { const [x, y] = k.split(',').map(Number); halo(x, y + 0.4, 1.4, '255,130,50', 0.42 * fire(x + y)); }
      // dust motes floating wherever there is light
      this.motes = this.motes || [];
      if (this.motesMap !== g.save.cur) { this.motes = []; this.motesMap = g.save.cur; }
      while (this.motes.length < 60) this.motes.push({ x: px - 8 + Math.random() * 17, y: py - 6 + Math.random() * 12, ph: Math.random() * 6.28, life: 4 + Math.random() * 6 });
      for (const m of this.motes) {
        m.life -= 1 / 60; m.ph += 0.01;
        m.x += Math.sin(t * 0.4 + m.ph * 3) * 0.004; m.y += Math.cos(t * 0.3 + m.ph * 2) * 0.003 - 0.002;
        const ix = Math.floor(m.x + 0.5), iy = Math.floor(m.y + 0.5);
        const L = ix >= 0 && iy >= 0 && ix < g.w && iy < g.h ? g.vl[iy * g.w + ix] : 0;
        if (m.life <= 0 || Math.abs(m.x - px) > 10 || Math.abs(m.y - py) > 8) { Object.assign(m, { x: px - 8 + Math.random() * 17, y: py - 6 + Math.random() * 12, life: 4 + Math.random() * 6 }); continue; }
        if (L < 0.25) continue;
        const a = Math.min(1, (L - 0.25) * 1.4) * Math.min(1, m.life) * (0.5 + 0.5 * Math.sin(t * 3 + m.ph * 7));
        c.fillStyle = `rgba(255,240,210,${a * 0.55})`;
        c.fillRect(ox + (m.x + 0.5) * TS, oy + (m.y + 0.5) * TS, 1.6, 1.6);
      }
      c.globalCompositeOperation = 'source-over';
      // moths circling the lamps
      for (const [x, y, s] of moths) for (let k = 0; k < 2; k++) {
        const a = t * (2.6 + k) + s + k * 2.1, rr = 0.25 + 0.12 * Math.sin(t * 5 + k);
        const X = ox + (x + 0.5 + Math.cos(a) * rr) * TS, Y = oy + (y + 0.45 + Math.sin(a * 1.3) * rr * 0.7) * TS;
        c.fillStyle = 'rgba(230,220,200,0.85)'; c.beginPath(); c.ellipse(X, Y, 2.2, 1.2 + Math.abs(Math.sin(t * 30 + k)) * 1.4, a, 0, 6.283); c.fill();
      }
    }

    drawLight(g, ox, oy, outdoor, opts) {
      const w = g.w, h = g.h, TS = this.TS;
      if (this.lc.width !== w || this.lc.height !== h) { this.lc.width = w; this.lc.height = h; this.gc.width = w; this.gc.height = h; }
      const id = this.lx.createImageData(w, h), gd = this.gx.createImageData(w, h);
      const D = id.data, G = gd.data;
      const amb = opts.ambient !== undefined ? opts.ambient : (outdoor ? 0.1 : 0.04);
      const fl = 1;
      g.computeLight(this.time);
      const VL = g.vl, VR = g.vr, VG = g.vg, VB = g.vb;
      const maxDark = outdoor ? 0.86 : 0.93;
      for (let i = 0; i < w * h; i++) {
        const L = Math.min(1.4, VL[i] + amb);
        const a = Math.max(0, Math.min(maxDark, 1 - L * 1.45));
        D[i * 4] = outdoor ? 4 : 3; D[i * 4 + 1] = outdoor ? 7 : 3; D[i * 4 + 2] = outdoor ? 20 : 10; D[i * 4 + 3] = a * 255;
        G[i * 4] = Math.min(255, VR[i] * 150); G[i * 4 + 1] = Math.min(255, VG[i] * 115); G[i * 4 + 2] = Math.min(255, VB[i] * 90);
        G[i * 4 + 3] = 255;
      }
      this.lx.putImageData(id, 0, 0); this.gx.putImageData(gd, 0, 0);
      const c = this.ctx;
      c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
      // draw with a half-tile inset so the bilinear filter centres on tiles
      c.drawImage(this.lc, 0, 0, w, h, ox, oy, w * TS, h * TS);
      c.globalCompositeOperation = 'soft-light';
      c.globalAlpha = 0.55;
      c.drawImage(this.gc, 0, 0, w, h, ox, oy, w * TS, h * TS);
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = 0.18;
      c.drawImage(this.gc, 0, 0, w, h, ox, oy, w * TS, h * TS);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      // pitch-black outside the map
      c.fillStyle = '#020306';
      if (ox > 0) c.fillRect(0, 0, ox, this.H);
      if (oy > 0) c.fillRect(0, 0, this.W, oy);
      if (ox + w * TS < this.W) c.fillRect(ox + w * TS, 0, this.W, this.H);
      if (oy + h * TS < this.H) c.fillRect(0, oy + h * TS, this.W, this.H);
    }

    drawParts(dt, ox, oy) {
      const c = this.ctx, TS = this.TS;
      c.globalCompositeOperation = 'lighter';
      this.parts = this.parts.filter(q => (q.life -= dt) > 0);
      for (const q of this.parts) {
        q.x += q.vx * dt; q.y += q.vy * dt; q.vy += (q.kind === 'rescue' ? -0.3 : 0.2) * dt;
        const a = Math.min(1, q.life / 0.6);
        const X = ox + q.x * TS, Y = oy + q.y * TS;
        if (q.kind === 'dissolve') { c.fillStyle = `rgba(255,${120 + (q.life * 80) | 0},60,${a})`; c.fillRect(X, Y, 3, 3); }
        else { c.fillStyle = `rgba(255,230,150,${a})`; c.beginPath(); c.arc(X, Y, 2.2, 0, 6.283); c.fill(); }
      }
      c.globalCompositeOperation = 'source-over';
    }
  }
  window.GORenderer = Renderer;
  window.GOPortrait = PORTRAIT;
})();
