/* Grim Oak — secret minigames: WORM, DARTS, BELL-TENNIS. Each takes {dir, act, ptr} input and draws into a canvas. */
(function () {
  'use strict';
  const GREEN = '#7dff9a', AMBER = '#ffcf6a', DIM = 'rgba(125,255,154,0.25)';
  const best = (k, v) => { try { const o = +localStorage.getItem('go_mg_' + k) || 0; if (v !== undefined && v > o) localStorage.setItem('go_mg_' + k, v); return Math.max(o, v || 0); } catch (e) { return v || 0; } };

  class Worm {
    constructor(audio) { this.a = audio; this.reset(); }
    reset() { this.W = 24; this.H = 16; this.s = [[8, 8], [7, 8], [6, 8]]; this.d = [1, 0]; this.nd = [1, 0]; this.t = 0; this.sp = 0.14; this.score = 0; this.over = false; this.food(); }
    food() { do { this.f = [(Math.random() * this.W) | 0, (Math.random() * this.H) | 0]; } while (this.s.some(c => c[0] === this.f[0] && c[1] === this.f[1])); }
    update(dt, inp) {
      if (this.over) { if (inp.act) this.reset(); return; }
      const m = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[inp.dir];
      if (m && !(m[0] === -this.d[0] && m[1] === -this.d[1])) this.nd = m;
      if (inp.swipe) { const m2 = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[inp.swipe]; if (!(m2[0] === -this.d[0] && m2[1] === -this.d[1])) this.nd = m2; }
      this.t += dt;
      if (this.t < this.sp) return; this.t = 0; this.d = this.nd;
      const h = [this.s[0][0] + this.d[0], this.s[0][1] + this.d[1]];
      if (h[0] < 0 || h[1] < 0 || h[0] >= this.W || h[1] >= this.H || this.s.some(c => c[0] === h[0] && c[1] === h[1])) {
        this.over = true; this.hi = best('worm', this.score); this.a && this.a.play('blip_lo', 0.8, 0.6); return;
      }
      this.s.unshift(h);
      if (h[0] === this.f[0] && h[1] === this.f[1]) { this.score += 10; this.sp = Math.max(0.06, this.sp * 0.95); this.food(); this.a && this.a.play('blip_hi', 0.7); }
      else this.s.pop();
    }
    draw(c, W, H) {
      const cs = Math.floor(Math.min(W / (this.W + 2), (H - 80) / (this.H + 2))), ox = (W - cs * this.W) / 2, oy = (H - cs * this.H) / 2 + 20;
      c.strokeStyle = DIM; c.lineWidth = 2; c.strokeRect(ox - 4, oy - 4, cs * this.W + 8, cs * this.H + 8);
      c.fillStyle = AMBER; c.fillRect(ox + this.f[0] * cs + 3, oy + this.f[1] * cs + 3, cs - 6, cs - 6);
      this.s.forEach((p, i) => { c.fillStyle = i ? GREEN : '#d8ffe0'; c.fillRect(ox + p[0] * cs + 1, oy + p[1] * cs + 1, cs - 2, cs - 2); });
      c.fillStyle = GREEN; c.font = `${Math.max(16, cs)}px "Courier New", monospace`; c.textAlign = 'center';
      c.fillText(`WORM   SCORE ${this.score}   BEST ${best('worm')}`, W / 2, oy - 18);
      if (this.over) { c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(0, H / 2 - 40, W, 80); c.fillStyle = AMBER; c.fillText('GAME OVER — ACTION TO PLAY AGAIN', W / 2, H / 2 + 6); }
    }
  }

  class Darts {
    constructor(audio) { this.a = audio; this.reset(); }
    reset() { this.t = 0; this.darts = []; this.left = 6; this.score = 0; this.flying = null; this.over = false; }
    aim() { const t = this.t; return [Math.sin(t * 1.7) * 0.62 + Math.sin(t * 3.1) * 0.12, Math.cos(t * 2.3) * 0.55 + Math.sin(t * 4.7) * 0.1]; }
    ring(x, y) {
      const d = Math.hypot(x, y);
      if (d < 0.06) return 50; if (d < 0.14) return 25; if (d > 1) return 0;
      const ang = (Math.atan2(y, x) + Math.PI * 2 + Math.PI / 20) % (Math.PI * 2);
      const seg = [6, 13, 4, 18, 1, 20, 5, 12, 9, 14, 11, 8, 16, 7, 19, 3, 17, 2, 15, 10][Math.floor(ang / (Math.PI / 10))];
      const mult = d > 0.58 && d < 0.66 ? 3 : d > 0.92 ? 2 : 1;
      return seg * mult;
    }
    update(dt, inp) {
      this.t += dt;
      if (this.over) { if (inp.act) this.reset(); return; }
      if (this.flying) { this.flying.k += dt * 4; if (this.flying.k >= 1) { const [x, y] = this.flying.p; const pts = this.ring(x, y); this.score += pts; this.darts.push({ x, y, pts }); this.flying = null; this.a && this.a.play('drop', 0.8, 1.6); if (--this.left === 0) { this.over = true; best('darts', this.score); } } return; }
      if (inp.act) { this.flying = { p: this.aim(), k: 0 }; this.a && this.a.play('push', 0.4, 2); }
    }
    draw(c, W, H) {
      const R = Math.min(W, H) * 0.34, cx = W / 2, cy = H / 2 + 10;
      c.fillStyle = '#1b1410'; c.beginPath(); c.arc(cx, cy, R * 1.12, 0, 6.283); c.fill();
      for (let i = 0; i < 20; i++) {
        const a0 = i * Math.PI / 10 - Math.PI / 20, a1 = a0 + Math.PI / 10;
        for (const [r0, r1, cols] of [[0.14, 0.58, ['#e8d8b0', '#202020']], [0.58, 0.66, ['#2e8a46', '#b8302e']], [0.66, 0.92, ['#e8d8b0', '#202020']], [0.92, 1, ['#2e8a46', '#b8302e']]]) {
          c.fillStyle = cols[i % 2]; c.beginPath(); c.arc(cx, cy, R * r1, a0, a1); c.arc(cx, cy, R * r0, a1, a0, true); c.fill();
        }
      }
      c.fillStyle = '#2e8a46'; c.beginPath(); c.arc(cx, cy, R * 0.14, 0, 6.283); c.fill();
      c.fillStyle = '#b8302e'; c.beginPath(); c.arc(cx, cy, R * 0.06, 0, 6.283); c.fill();
      for (const d of this.darts) { c.fillStyle = '#ffcf6a'; c.beginPath(); c.arc(cx + d.x * R, cy + d.y * R, 5, 0, 6.283); c.fill(); }
      if (this.flying) { const [x, y] = this.flying.p, k = this.flying.k; c.fillStyle = '#fff'; c.beginPath(); c.arc(cx + x * R, cy + y * R + (1 - k) * R * 0.8, 6 + (1 - k) * 10, 0, 6.283); c.fill(); }
      else if (!this.over) {
        const [x, y] = this.aim(); c.strokeStyle = '#fff'; c.lineWidth = 2;
        c.beginPath(); c.arc(cx + x * R, cy + y * R, 12, 0, 6.283); c.moveTo(cx + x * R - 18, cy + y * R); c.lineTo(cx + x * R + 18, cy + y * R); c.moveTo(cx + x * R, cy + y * R - 18); c.lineTo(cx + x * R, cy + y * R + 18); c.stroke();
      }
      c.fillStyle = AMBER; c.font = `${Math.max(16, R * 0.09)}px Georgia, serif`; c.textAlign = 'center';
      c.fillText(`DARTS   ${this.score} pts   darts left ${this.left}   best ${best('darts')}`, W / 2, cy - R * 1.2);
      if (this.over) c.fillText('ACTION TO THROW AGAIN', W / 2, cy + R * 1.28); else c.fillText('ACTION / TAP TO THROW', W / 2, cy + R * 1.28);
    }
  }

  class Pong {
    constructor(audio) { this.a = audio; this.reset(); }
    reset() { this.py = 0.5; this.ay = 0.5; this.b = { x: 0.5, y: 0.5, vx: 0.45, vy: 0.25 }; this.sp = 0; this.sa = 0; this.over = false; }
    update(dt, inp) {
      if (this.over) { if (inp.act) this.reset(); return; }
      if (inp.dir === 'up') this.py -= dt * 0.9; if (inp.dir === 'down') this.py += dt * 0.9;
      if (inp.ptr && inp.ptr.down && this.field) this.py = (inp.ptr.y - this.field.oy) / this.field.fh;
      this.py = Math.max(0.1, Math.min(0.9, this.py));
      this.ay += Math.max(-0.55 * dt, Math.min(0.55 * dt, this.b.y - this.ay));
      const b = this.b; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y < 0.02 || b.y > 0.98) { b.vy *= -1; b.y = Math.max(0.02, Math.min(0.98, b.y)); this.a && this.a.play('blip_lo', 0.4); }
      const hit = (padY, side) => Math.abs(b.y - padY) < 0.11 && (side ? b.x > 0.94 && b.vx > 0 : b.x < 0.06 && b.vx < 0);
      if (hit(this.py, 0)) { b.vx = Math.abs(b.vx) * 1.06; b.vy += (b.y - this.py) * 2; this.a && this.a.play('blip_hi', 0.6); }
      if (hit(this.ay, 1)) { b.vx = -Math.abs(b.vx) * 1.04; b.vy += (b.y - this.ay) * 1.5; this.a && this.a.play('blip_hi', 0.6, 0.8); }
      if (b.x < -0.05 || b.x > 1.05) {
        if (b.x < 0) this.sa++; else this.sp++;
        this.a && this.a.play('page', 0.5);
        Object.assign(b, { x: 0.5, y: 0.5, vx: (b.x < 0 ? 0.45 : -0.45), vy: (Math.random() - 0.5) * 0.5 });
        if (this.sp >= 5 || this.sa >= 5) { this.over = true; if (this.sp >= 5) best('pong', 1); }
      }
    }
    draw(c, W, H) {
      const fw = Math.min(W * 0.9, H * 1.3), fh = fw * 0.6, ox = (W - fw) / 2, oy = (H - fh) / 2 + 16;
      this.field = { ox, oy, fw, fh };
      c.strokeStyle = 'rgba(255,207,106,0.4)'; c.lineWidth = 2; c.strokeRect(ox, oy, fw, fh);
      c.setLineDash([8, 10]); c.beginPath(); c.moveTo(ox + fw / 2, oy); c.lineTo(ox + fw / 2, oy + fh); c.stroke(); c.setLineDash([]);
      c.fillStyle = AMBER; const ph = fh * 0.2;
      c.fillRect(ox + 8, oy + this.py * fh - ph / 2, 10, ph); c.fillRect(ox + fw - 18, oy + this.ay * fh - ph / 2, 10, ph);
      c.beginPath(); c.arc(ox + this.b.x * fw, oy + this.b.y * fh, 8, 0, 6.283); c.fill();
      c.font = `${Math.max(18, fh * 0.08)}px Georgia, serif`; c.textAlign = 'center';
      c.fillText(`${this.sp}     BELL-TENNIS     ${this.sa}`, W / 2, oy - 14);
      if (this.over) c.fillText(this.sp >= 5 ? 'YOU WIN — ACTION TO REMATCH' : 'BROTHER AUTOMATON WINS — ACTION TO REMATCH', W / 2, oy + fh + 34);
      else c.fillText('↑ ↓ or drag to move', W / 2, oy + fh + 34);
    }
  }

  window.GOMinigames = { worm: Worm, darts: Darts, pong: Pong };
})();
