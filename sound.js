// All sound is synthesised. Slow motion drags every pitch down with it.
export function makeSound() {
  let ac, out, eng, eng2, sub, engGain, lp, skid, skidF, wind, muted = false, sir, sirG, whine, whineG, noise, last = 0;
  const start = () => {
    if (ac) { ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    out = ac.createGain(); out.gain.value = muted ? 0 : .5; const comp = ac.createDynamicsCompressor(); out.connect(comp); comp.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2; engGain = ac.createGain(); engGain.gain.value = 0; lp.connect(engGain); engGain.connect(out);
    const osc = (type, g) => { const o = ac.createOscillator(), k = ac.createGain(); o.type = type; k.gain.value = g; o.connect(k); k.connect(lp); o.start(); return o; };
    eng = osc('sawtooth', .5); eng2 = osc('square', .22); sub = osc('triangle', .7);
    const loop = (type, f, q) => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(out); s.start(); return [g, b]; };
    whine = ac.createOscillator(); whineG = ac.createGain(); whineG.gain.value = 0; whine.type = 'triangle'; whine.connect(whineG); whineG.connect(out); whine.start();
    [skid, skidF] = loop('bandpass', 1500, 5); [wind] = loop('lowpass', 500, .5);
  };
  let lph; const lpHorn = () => { if (!lph) { lph = ac.createBiquadFilter(); lph.type = 'lowpass'; lph.frequency.value = 1700; lph.connect(out); } return lph; };
  return {
    start, toggle() { muted = !muted; if (ac) out.gain.setTargetAtTime(muted ? 0 : .5, ac.currentTime, .03); return muted; },
    quiet(q) { if (ac) out.gain.setTargetAtTime(q || muted ? 0 : .5, ac.currentTime, .05); },
    voice: { pitch: 1, gain: 1, whine: 0 },
    update(rpm, load, slip, speed, scale, near = 1) {
      if (!ac) return; const t = ac.currentTime, vo = this.voice, f = (34 + rpm * 118) * (.35 + .65 * scale) * vo.pitch; whine.frequency.setTargetAtTime((500 + rpm * 1900) * (.3 + .7 * scale), t, .07); whineG.gain.setTargetAtTime(vo.whine * (.15 + load) * rpm * near, t, .08);
      eng.frequency.setTargetAtTime(f, t, .04); eng2.frequency.setTargetAtTime(f * 1.503, t, .04); sub.frequency.setTargetAtTime(f / 2, t, .04);
      lp.frequency.setTargetAtTime((260 + rpm * 900 + load * 900) * (.25 + .75 * scale), t, .05); engGain.gain.setTargetAtTime((.1 + .1 * load + .05 * rpm) * near * vo.gain, t, .06);
      skid.gain.setTargetAtTime(slip * .3, t, .05); skidF.frequency.setTargetAtTime(1500 * (.25 + .75 * scale), t, .05); wind.gain.setTargetAtTime(Math.min(.25, speed * speed * .25), t, .1);
    },
    hit(power, scale, bright = 0) {
      if (!ac || ac.currentTime - last < .05) return; last = ac.currentTime; const t = last, s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), k = .3 + .7 * scale;
      s.buffer = noise; s.playbackRate.value = k; b.type = 'lowpass'; b.frequency.value = (bright ? 1900 : 520) * k; g.gain.setValueAtTime(Math.min(.9, power), t); g.gain.exponentialRampToValueAtTime(.001, t + .22 / k); s.connect(b); b.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + .3 / k);
      const o = ac.createOscillator(), h = ac.createGain(); o.frequency.setValueAtTime(110 * k, t); o.frequency.exponentialRampToValueAtTime(38 * k, t + .18 / k); h.gain.setValueAtTime(Math.min(.8, power), t); h.gain.exponentialRampToValueAtTime(.001, t + .22 / k); o.connect(h); h.connect(out); o.start(t); o.stop(t + .25 / k);
    },
    yelp(vol, scale) { // cartoon shout
      if (!ac) return; const t = ac.currentTime, k = .35 + .65 * scale, o = ac.createOscillator(), b = ac.createBiquadFilter(), g = ac.createGain(), f = (Math.random() < .5 ? 210 : 370) * (.9 + Math.random() * .25) * k, d = .5 / k;
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.5, t + d * .25); o.frequency.exponentialRampToValueAtTime(f * .6, t + d); b.type = 'bandpass'; b.frequency.value = 950 * k; b.Q.value = 2.5; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .03); g.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(b); b.connect(g); g.connect(out); o.start(t); o.stop(t + d + .05);
    },
    siren(near, scale, time) { // near 0..1
      if (!ac) return; if (!sir) { sir = ac.createOscillator(); sir.type = 'square'; sirG = ac.createGain(); sirG.gain.value = 0; const b = ac.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = 1500; sir.connect(b); b.connect(sirG); sirG.connect(out); sir.start(); }
      const t = ac.currentTime; sir.frequency.setTargetAtTime((time % 1.1 < .55 ? 620 : 830) * (.3 + .7 * scale), t, .015); sirG.gain.setTargetAtTime(near * .1, t, .1);
    },
    // noise burst shaped into shots, thuds and bangs: freq in Hz, len in seconds
    burst(vol, freq, len, scale = 1, q = .7, type = 'lowpass') { if (!ac) return; const t = ac.currentTime, k = .3 + .7 * scale, s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), L = len / k; s.buffer = noise; s.playbackRate.value = k; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(freq * k, t); b.frequency.exponentialRampToValueAtTime(Math.max(60, freq * k * .18), t + L); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + L); s.connect(b); b.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + L + .02); },
    thump(vol, f, len, scale = 1) { if (!ac) return; const t = ac.currentTime, k = .3 + .7 * scale, o = ac.createOscillator(), g = ac.createGain(), L = len / k; o.frequency.setValueAtTime(f * k, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f * k * .3), t + L); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + L); o.connect(g); g.connect(out); o.start(t); o.stop(t + L + .02); },
    gun(id, vol, scale) { const p = { pistol: [.7, 3600, .16, 150], revolver: [.95, 2600, .28, 110], smg: [.5, 4200, .1, 170], shotgun: [1.1, 2200, .34, 90], rifle: [.75, 3300, .17, 130], sniper: [1.1, 2900, .55, 80], rocket: [.9, 1100, .7, 70] }[id]; if (!p) return; this.burst(p[0] * vol, p[1], p[2], scale); this.thump(p[0] * vol * .8, p[3], p[2] * .7, scale); },
    boom(vol, scale) { this.burst(1.3 * vol, 900, 1.5, scale); this.thump(1.3 * vol, 85, .9, scale); },
    // money: a bright two-note ring; alarm: a shop bell that rings on
    coin(big) { if (!ac) return; const t = ac.currentTime; [[988, 0], [1319, .08], ...(big ? [[1568, .16], [2093, .24]] : [])].forEach(([f, d]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t + d); g.gain.linearRampToValueAtTime(.07, t + d + .01); g.gain.exponentialRampToValueAtTime(.0005, t + d + .3); o.connect(g); g.connect(out); o.start(t + d); o.stop(t + d + .32); }); },
    alarm(sec, vol, scale = 1) { if (!ac) return; const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(), k = .3 + .7 * scale; o.type = 'square'; o.frequency.value = 1150 * k; g.gain.setValueAtTime(0, t); for (let i = 0; i < sec * 9; i++) { g.gain.setValueAtTime(vol, t + i / 9); g.gain.setValueAtTime(vol * .1, t + i / 9 + .055); } g.gain.setValueAtTime(0, t + sec); const b = ac.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = 2300; o.connect(b); b.connect(g); g.connect(out); o.start(t); o.stop(t + sec + .05); },
    click(f = 1800) { this.burst(.22, f, .05, 1, 3, 'bandpass'); },
    horn(vol, scale) { if (!ac) return; const t = ac.currentTime, k = .3 + .7 * scale; for (const f of [392, 494]) { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = f * k; g.gain.setValueAtTime(vol * .09, t); g.gain.setValueAtTime(vol * .09, t + .32 / k); g.gain.linearRampToValueAtTime(0, t + .36 / k); o.connect(g); g.connect(lpHorn()); o.start(t); o.stop(t + .4 / k); } },
    swoosh(down) {
      if (!ac) return; const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(down ? 300 : 60, t); o.frequency.exponentialRampToValueAtTime(down ? 42 : 260, t + .45); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.32, t + .08); g.gain.exponentialRampToValueAtTime(.001, t + .55); o.connect(g); g.connect(out); o.start(); o.stop(t + .6);
    },
  };
}
