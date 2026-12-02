/* Grim Oak — audio: WebAudio SFX buffers, streamed music + ambience through gain nodes (works on iOS), crossfades. */
(function () {
  'use strict';
  const SFX = ['step_grass0', 'step_grass1', 'step_wood0', 'step_wood1', 'step_stone0', 'step_stone1', 'door', 'locked', 'unlock', 'gate',
    'pickup', 'drop', 'push', 'lever', 'plate', 'match', 'ignite', 'shutter', 'mirror', 'sensor', 'growl', 'dissolve', 'hurt', 'heartbeat',
    'rescue', 'death', 'secret', 'refill', 'ui', 'hollow_near', 'page', 'blip_hi', 'blip_lo'];
  const MUSIC = { title: 'music_title', explore: 'music_explore', tension: 'music_tension', ending: 'music_ending' };
  const AMB = { wind: 'amb_wind', fire: 'amb_fire' };

  class Audio {
    constructor(settings) {
      this.s = settings; this.ctx = null; this.buf = {}; this.ready = false;
      this.tracks = {}; this.ambs = {}; this.curMusic = null; this.lastStep = 0;
    }

    unlock() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
      this.sfxGain = this.ctx.createGain(); this.sfxGain.connect(this.master);
      this.musGain = this.ctx.createGain(); this.musGain.connect(this.master);
      this.ambGain = this.ctx.createGain(); this.ambGain.connect(this.master);
      this.apply();
      for (const [k, f] of Object.entries(MUSIC)) this.tracks[k] = this.stream(f, this.musGain, k !== 'ending');
      for (const [k, f] of Object.entries(AMB)) this.ambs[k] = this.stream(f, this.ambGain, true);
      Promise.all(SFX.map(n => fetch('audio/sfx_' + n + '.mp3').then(r => r.arrayBuffer())
        .then(b => new Promise((res) => this.ctx.decodeAudioData(b, d => { this.buf[n] = d; res(); }, () => res())))
        .catch(() => {}))).then(() => { this.ready = true; });
      if (this.want) { const w = this.want; this.want = null; this.music(w); }
    }

    stream(file, dest, loop) {
      const el = document.createElement('audio');
      el.src = 'audio/' + file + '.mp3'; el.loop = loop; el.preload = 'auto'; el.crossOrigin = 'anonymous';
      let g = null;
      try {
        const src = this.ctx.createMediaElementSource(el);
        g = this.ctx.createGain(); g.gain.value = 0;
        src.connect(g); g.connect(dest);
      } catch (e) { g = null; }
      return { el, g, on: false };
    }

    apply() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime, s = this.s;
      this.sfxGain.gain.setTargetAtTime(s.sfxOn ? s.sfxVol : 0, t, 0.05);
      this.musGain.gain.setTargetAtTime(s.musicOn ? s.musicVol * 0.85 : 0, t, 0.15);
      this.ambGain.gain.setTargetAtTime(s.sfxOn ? s.sfxVol * 0.7 : 0, t, 0.15);
    }

    fadeTo(tr, v, sec) {
      if (!tr || !tr.g) return;
      const t = this.ctx.currentTime;
      tr.g.gain.cancelScheduledValues(t); tr.g.gain.setValueAtTime(tr.g.gain.value, t); tr.g.gain.linearRampToValueAtTime(v, t + sec);
      if (v > 0 && tr.el.paused) { const pr = tr.el.play(); if (pr) pr.catch(() => {}); }
      if (v === 0) { clearTimeout(tr.stopT); tr.stopT = setTimeout(() => { if (tr.g.gain.value < 0.01) tr.el.pause(); }, sec * 1000 + 100); }
      else clearTimeout(tr.stopT);
      tr.on = v > 0;
    }

    music(name, sec) {
      if (!this.ctx) { this.want = name; return; }
      if (this.curMusic === name) return;
      sec = sec || 1.6;
      for (const [k, tr] of Object.entries(this.tracks)) {
        if (k === name) { if (name === 'ending') tr.el.currentTime = 0; this.fadeTo(tr, 1, sec); }
        else if (tr.on) this.fadeTo(tr, 0, sec);
      }
      this.curMusic = name;
    }

    ambience(wind, fire) {
      if (!this.ctx) return;
      this.setAmb('wind', wind); this.setAmb('fire', fire);
    }
    setAmb(k, v) {
      const tr = this.ambs[k]; if (!tr || !tr.g) return;
      if (Math.abs((tr.v || 0) - v) < 0.03) return;
      tr.v = v; this.fadeTo(tr, v, 0.8);
    }

    play(name, vol, rate) {
      if (!this.ctx || !this.buf[name] || !this.s.sfxOn) return;
      const src = this.ctx.createBufferSource(); src.buffer = this.buf[name];
      src.playbackRate.value = rate || (0.94 + Math.random() * 0.12);
      const g = this.ctx.createGain(); g.gain.value = vol === undefined ? 1 : vol;
      src.connect(g); g.connect(this.sfxGain); src.start();
    }

    step(tile) {
      const now = performance.now(); if (now - this.lastStep < 90) return; this.lastStep = now;
      const kind = /grass|dirt/.test(tile) ? 'grass' : /wood|carpet|bridge/.test(tile) ? 'wood' : 'stone';
      this.play(`step_${kind}${Math.random() < 0.5 ? 0 : 1}`, 0.55);
    }
  }
  window.GOAudio = Audio;
})();
