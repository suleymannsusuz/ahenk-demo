// Ahenk tanıtım filmi için özgün müzik: Web Audio ile notası notasına üretilir (örnek ya da kayıt kullanılmaz).
// Aynı kod hem canlı dinlemede (AudioContext) hem dosyaya yazmada (OfflineAudioContext) çalışır.

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const Z = 0.0001;

export function engine(ctx, dest, { tone = 12000 } = {}) {
  const master = ctx.createGain();
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = tone; lp.Q.value = 0.5;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2; comp.knee.value = 8;
  master.connect(lp).connect(comp).connect(dest);

  // Yankı (oda): sönen gürültüden üretilen dürtü yanıtı
  const rev = ctx.createConvolver();
  const len = Math.floor(ctx.sampleRate * 2.4);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  }
  rev.buffer = ir;
  const revOut = ctx.createGain(); revOut.gain.value = 0.9;
  rev.connect(revOut).connect(master);

  // Gecikme (eko)
  const dl = ctx.createDelay(2);
  const fb = ctx.createGain(); fb.gain.value = 0.3;
  const dlf = ctx.createBiquadFilter(); dlf.type = 'lowpass'; dlf.frequency.value = 3200;
  dl.connect(dlf); dlf.connect(fb).connect(dl); dlf.connect(master);
  const dlRev = ctx.createGain(); dlRev.gain.value = 0.3; dlf.connect(dlRev).connect(rev);

  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

  const e = { ctx, master, dl, rev, noise };

  e.channel = (vol, dSend = 0, rSend = 0, pan = 0) => {
    const g = ctx.createGain(); g.gain.value = vol;
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    g.connect(p).connect(master);
    if (dSend) { const s = ctx.createGain(); s.gain.value = dSend; g.connect(s).connect(dl); }
    if (rSend) { const s = ctx.createGain(); s.gain.value = rSend; g.connect(s).connect(rev); }
    g.base = vol;
    return g;
  };
  e.delayTime = (sec) => { dl.delayTime.value = sec; };

  // Davul sesleri
  e.kick = (ch, t, v = 1) => {
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    g.gain.setValueAtTime(Z, t); g.gain.linearRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(Z, t + 0.5);
    o.connect(g).connect(ch); o.start(t); o.stop(t + 0.55);
  };
  e.hit = (ch, t, { type = 'bandpass', f = 2000, q = 1, v = 0.5, a = 0.001, d = 0.1 }) => {
    const s = ctx.createBufferSource(); s.buffer = noise;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Z, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(Z, t + a, d / 3);
    s.connect(fl).connect(g).connect(ch); s.start(t, Math.random() * 0.5); s.stop(t + a + d * 2.5);
  };
  e.snare = (ch, t, v = 0.5) => {
    e.hit(ch, t, { f: 1800, q: 0.7, v, d: 0.16 });
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 185;
    const g = ctx.createGain(); g.gain.setValueAtTime(v * 0.5, t); g.gain.setTargetAtTime(Z, t, 0.03);
    o.connect(g).connect(ch); o.start(t); o.stop(t + 0.2);
  };
  e.clap = (ch, t, v = 0.5) => {
    for (const k of [0, 0.011, 0.023]) e.hit(ch, t + k, { f: 1300, q: 1.4, v, d: k < 0.02 ? 0.012 : 0.2 });
  };
  e.hat = (ch, t, v = 0.2, open = false) => e.hit(ch, t, { type: 'highpass', f: 7500, q: 0.5, v, d: open ? 0.2 : 0.04 });
  e.shaker = (ch, t, v = 0.12) => e.hit(ch, t, { f: 5500, q: 1.2, v, a: 0.012, d: 0.06 });
  e.snap = (ch, t, v = 0.5) => {
    e.hit(ch, t, { f: 2600, q: 4, v, d: 0.05 });
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(1600, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.02);
    const g = ctx.createGain(); g.gain.setValueAtTime(v * 0.25, t); g.gain.setTargetAtTime(Z, t, 0.006);
    o.connect(g).connect(ch); o.start(t); o.stop(t + 0.05);
  };
  e.riser = (ch, t, dur, v = 0.25) => {
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
    const fl = ctx.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = 2;
    fl.frequency.setValueAtTime(400, t); fl.frequency.exponentialRampToValueAtTime(7000, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(Z, t); g.gain.exponentialRampToValueAtTime(v, t + dur * 0.95); g.gain.linearRampToValueAtTime(Z, t + dur + 0.05);
    s.connect(fl).connect(g).connect(ch); s.start(t); s.stop(t + dur + 0.1);
  };

  // Ezgili sesler
  e.rhodes = (ch, t, m, dur, v = 0.3) => {
    const f = mtof(m);
    const o = ctx.createOscillator(); o.frequency.value = f;
    const mod = ctx.createOscillator(); mod.frequency.value = f;
    const mg = ctx.createGain(); mg.gain.setValueAtTime(f * 2.2, t); mg.gain.setTargetAtTime(f * 0.3, t, 0.35);
    const tine = ctx.createOscillator(); tine.frequency.value = f * 14;
    const tg = ctx.createGain(); tg.gain.setValueAtTime(f * 0.8, t); tg.gain.setTargetAtTime(0, t, 0.02);
    mod.connect(mg).connect(o.frequency); tine.connect(tg).connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Z, t); g.gain.linearRampToValueAtTime(v, t + 0.004);
    g.gain.setTargetAtTime(v * 0.25, t + 0.004, 0.7); g.gain.setTargetAtTime(Z, t + dur, 0.12);
    o.connect(g).connect(ch);
    for (const x of [o, mod, tine]) { x.start(t); x.stop(t + dur + 0.8); }
  };
  e.pluck = (ch, t, m, v = 0.3, dec = 0.3) => {
    const f = mtof(m);
    const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 3;
    fl.frequency.setValueAtTime(Math.min(f * 8, 9000), t); fl.frequency.setTargetAtTime(f * 1.2, t, dec / 3);
    const g = ctx.createGain(); g.gain.setValueAtTime(Z, t); g.gain.linearRampToValueAtTime(v, t + 0.002); g.gain.setTargetAtTime(Z, t + 0.002, dec / 2.5);
    for (const det of [-6, 6]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      o.connect(fl); o.start(t); o.stop(t + dec * 3);
    }
    fl.connect(g).connect(ch);
  };
  e.bass = (ch, t, m, dur, v = 0.5, cut = 600) => {
    const f = mtof(m);
    const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cut;
    const g = ctx.createGain(); g.gain.setValueAtTime(Z, t); g.gain.linearRampToValueAtTime(v, t + 0.008);
    g.gain.setTargetAtTime(v * 0.75, t + 0.008, 0.15); g.gain.setTargetAtTime(Z, t + dur, 0.03);
    const o = ctx.createOscillator(); o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f * 2;
    const g2 = ctx.createGain(); g2.gain.value = 0.3;
    o.connect(fl); o2.connect(g2).connect(fl); fl.connect(g).connect(ch);
    for (const x of [o, o2]) { x.start(t); x.stop(t + dur + 0.2); }
  };
  e.marimba = (ch, t, m, v = 0.3) => {
    const f = mtof(m);
    for (const [r, a, d] of [[1, 1, 0.16], [3.9, 0.3, 0.025], [9.8, 0.1, 0.008]]) {
      const o = ctx.createOscillator(); o.frequency.value = f * r;
      const g = ctx.createGain(); g.gain.setValueAtTime(Z, t); g.gain.linearRampToValueAtTime(v * a, t + 0.002); g.gain.setTargetAtTime(Z, t + 0.002, d);
      o.connect(g).connect(ch); o.start(t); o.stop(t + d * 8 + 0.05);
    }
  };
  e.bell = (ch, t, m, v = 0.15, dur = 2) => {
    const f = mtof(m);
    const o = ctx.createOscillator(); o.frequency.value = f;
    const mod = ctx.createOscillator(); mod.frequency.value = f * 3.5;
    const mg = ctx.createGain(); mg.gain.setValueAtTime(f * 2.5, t); mg.gain.setTargetAtTime(f * 0.2, t, 0.4);
    mod.connect(mg).connect(o.frequency);
    const g = ctx.createGain(); g.gain.setValueAtTime(Z, t); g.gain.linearRampToValueAtTime(v, t + 0.002); g.gain.setTargetAtTime(Z, t + 0.002, dur / 4);
    o.connect(g).connect(ch);
    for (const x of [o, mod]) { x.start(t); x.stop(t + dur * 1.5); }
  };
  e.pad = (ch, t, ms, dur, v = 0.2, cut = 1400) => {
    const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cut; fl.Q.value = 0.5;
    const g = ctx.createGain(); g.gain.setValueAtTime(Z, t); g.gain.linearRampToValueAtTime(v, t + Math.min(0.5, dur / 3));
    g.gain.setValueAtTime(v, t + dur); g.gain.setTargetAtTime(Z, t + dur, 0.25);
    for (const m of ms) for (const det of [-7, 7]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
      const og = ctx.createGain(); og.gain.value = 1 / ms.length / 2;
      o.connect(og).connect(fl); o.start(t); o.stop(t + dur + 1.5);
    }
    fl.connect(g).connect(ch);
  };
  e.duck = (ch, t, depth = 0.35, rel = 0.22) => {
    ch.gain.setValueAtTime(ch.base * depth, t); ch.gain.linearRampToValueAtTime(ch.base, t + rel);
  };
  e.fades = (t0, len, fin = 0.4, fout = 1.5) => {
    master.gain.setValueAtTime(0, t0); master.gain.linearRampToValueAtTime(1, t0 + fin);
    master.gain.setValueAtTime(1, t0 + len - fout); master.gain.linearRampToValueAtTime(0, t0 + len);
  };
  return e;
}

// Örnek parçalar. t0: başlangıç, len: süre (sn).
export const SONGS = {
  A: {
    ad: 'Sabah ışığı', tarz: 'Lo-fi · yumuşak elektrikli piyano · 85 BPM', tone: 7000, trim: 1,
    play(e, t0, len) {
      const s = 60 / 85 / 4;
      const at = (bar, st) => t0 + (bar * 16 + st) * s + (st % 4 === 2 ? s * 0.33 : 0); // salınımlı (swing)
      const P = [
        { b: 38, c: [53, 57, 60, 64] }, { b: 43, c: [53, 59, 64, 69] },
        { b: 36, c: [52, 59, 62, 67] }, { b: 45, c: [55, 60, 64, 71] },
      ];
      const MEL = { 1: [[8, 72], [10, 74]], 3: [[0, 76], [6, 74], [8, 72], [12, 69]] };
      e.delayTime(s * 3);
      const keys = e.channel(0.75, 0.12, 0.35);
      const bass = e.channel(0.9);
      const drums = e.channel(0.8, 0, 0.12);
      const bell = e.channel(0.9, 0.35, 0.5, 0.15);
      // Hafif tremolo
      const lfo = e.ctx.createOscillator(); lfo.frequency.value = 4.2;
      const lg = e.ctx.createGain(); lg.gain.value = 0.1; lfo.connect(lg).connect(keys.gain); lfo.start(t0); lfo.stop(t0 + len + 1);
      const bars = Math.ceil(len / (16 * s));
      for (let bar = 0; bar < bars; bar++) {
        const p = P[bar % 4];
        p.c.forEach((m, i) => e.rhodes(keys, at(bar, 0) + i * 0.014, m, 6 * s, 0.22));
        p.c.forEach((m, i) => e.rhodes(keys, at(bar, 10) + i * 0.01, m, 4 * s, 0.14));
        if (bar >= 1) {
          e.bass(bass, at(bar, 0), p.b, 5 * s, 0.55, 380);
          e.bass(bass, at(bar, 10), p.b, 3 * s, 0.45, 380);
          for (const st of [0, 7, 10]) e.kick(drums, at(bar, st), st ? 0.6 : 0.8);
          for (const st of [4, 12]) e.snare(drums, at(bar, st), 0.32);
          for (let st = 0; st < 16; st += 2) e.hat(drums, at(bar, st), st % 4 ? 0.07 : 0.12);
        }
        if (bar >= 2) for (const [st, m] of MEL[bar % 4] || []) e.bell(bell, at(bar, st), m, 0.09, 1.6);
      }
    },
  },
  B: {
    ad: 'Şehir yürüyüşü', tarz: 'Modern minimal pop · synth arpej · 110 BPM', tone: 11000, trim: 1.1,
    play(e, t0, len) {
      const s = 60 / 110 / 4;
      const at = (bar, st) => t0 + (bar * 16 + st) * s;
      const P = [
        { b: 45, pad: [57, 60, 64], arp: [69, 72, 76, 81], mel: [[0, 76], [3, 79], [6, 76], [10, 74], [12, 72]] },
        { b: 41, pad: [57, 60, 65], arp: [65, 69, 72, 77], mel: [[0, 72], [3, 74], [6, 77], [10, 76]] },
        { b: 48, pad: [55, 60, 64], arp: [67, 72, 76, 79], mel: [[0, 76], [3, 79], [6, 84], [10, 83]] },
        { b: 43, pad: [55, 59, 62], arp: [67, 71, 74, 79], mel: [[0, 79], [6, 74], [10, 71], [12, 74]] },
      ];
      const ORDER = [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 3, 1, 2];
      e.delayTime(s * 3);
      const arp = e.channel(0.55, 0.3, 0.25, -0.15);
      const lead = e.channel(0.6, 0.35, 0.35, 0.15);
      const pad = e.channel(0.5, 0, 0.4);
      const bass = e.channel(0.85);
      const drums = e.channel(0.75, 0, 0.08);
      const fx = e.channel(0.6, 0, 0.5);
      const bars = Math.ceil(len / (16 * s));
      for (let bar = 0; bar < bars; bar++) {
        const p = P[bar % 4];
        const full = bar >= 2;
        e.pad(pad, at(bar, 0), p.pad, 16 * s, 0.22, full ? 1800 : 1000);
        for (let st = 0; st < 16; st++) e.pluck(arp, at(bar, st), p.arp[ORDER[st]], st % 4 === 0 ? 0.2 : 0.13, 0.22);
        if (bar === 1) e.riser(fx, at(1, 0), 16 * s, 0.12);
        if (!full) {
          for (let st = 2; st < 16; st += 4) e.hat(drums, at(bar, st), 0.08);
          if (bar === 1) for (const st of [4, 12]) e.snap(drums, at(bar, st), 0.35);
          continue;
        }
        for (const st of [0, 4, 8, 12]) { e.kick(drums, at(bar, st), 0.85); e.duck(pad, at(bar, st)); e.duck(bass, at(bar, st), 0.5, 0.15); }
        for (const st of [4, 12]) e.clap(drums, at(bar, st), 0.3);
        for (const st of [2, 6, 10, 14]) { e.hat(drums, at(bar, st), 0.12, true); e.bass(bass, at(bar, st), p.b, 1.6 * s, 0.5, 700); }
        for (let st = 0; st < 16; st++) if (st % 2) e.hat(drums, at(bar, st), 0.045);
        if (bar >= 4) for (const [st, m] of p.mel) e.pluck(lead, at(bar, st), m, 0.16, 0.5);
      }
    },
  },
  C: {
    ad: 'Butik', tarz: 'Şık · derin bas, parmak şıklatma, marimba · 100 BPM', tone: 10000, trim: 0.65,
    play(e, t0, len) {
      const s = 60 / 100 / 4;
      const at = (bar, st) => t0 + (bar * 16 + st) * s;
      const P = [
        { b: 38, pad: [53, 57, 60, 64], t: [62, 65, 69, 72, 74] },
        { b: 34, pad: [53, 57, 62, 65], t: [62, 65, 69, 70, 74] },
        { b: 31, pad: [53, 57, 58, 62], t: [62, 65, 67, 70, 74] },
        { b: 33, pad: [55, 57, 61, 64], t: [61, 64, 67, 69, 73] },
      ];
      const MOTIF = [[0, 0], [3, 2], [6, 1], [8, 3], [10, 2], [13, 4]];
      e.delayTime(s * 3);
      const mar = e.channel(0.8, 0.25, 0.3, -0.1);
      const bell = e.channel(0.7, 0.3, 0.6, 0.2);
      const pad = e.channel(0.35, 0, 0.5);
      const bass = e.channel(1.0);
      const drums = e.channel(0.75, 0, 0.15);
      const bars = Math.ceil(len / (16 * s));
      for (let bar = 0; bar < bars; bar++) {
        const p = P[bar % 4];
        e.pad(pad, at(bar, 0), p.pad, 16 * s, 0.16, 900);
        for (const [st, d] of [[0, 3], [3, 2], [6, 2], [10, 3], [14, 2]]) e.bass(bass, at(bar, st), st === 14 ? p.b + 12 : p.b, d * s, 0.6, 260);
        for (const st of [4, 12]) e.snap(drums, at(bar, st), 0.5);
        for (let st = 0; st < 16; st++) e.shaker(drums, at(bar, st), st % 4 === 2 ? 0.1 : 0.05);
        if (bar >= 1) for (const st of [0, 8, 11]) e.kick(drums, at(bar, st), st === 11 ? 0.5 : 0.75);
        if (bar >= 1) for (const [st, i] of MOTIF) e.marimba(mar, at(bar, st), p.t[i], st === 0 ? 0.32 : 0.24);
        if (bar % 2 === 0 && bar > 0) e.bell(bell, at(bar, 0), p.t[4] + 12, 0.07, 2.5);
      }
    },
  },
};

export function playSong(ctx, key, t0, len, dest = ctx.destination) {
  const song = SONGS[key];
  const trim = ctx.createGain(); trim.gain.value = song.trim ?? 1; trim.connect(dest);
  const e = engine(ctx, trim, { tone: song.tone });
  e.fades(t0, len);
  song.play(e, t0, len);
  return e;
}
