// A small synthesized music box playing "Silent Night" (Gruber, 1818, public domain).
const N = { D4: 62, E4: 64, F4: 65, C4: 60, G4: 67, A4: 69, B4: 71, C5: 72, D5: 74, E5: 76, F5: 77 };
const A = 'G4 1.5 A4 .5 G4 1 E4 3', B = 'A4 2 A4 1 C5 1.5 B4 .5 A4 1';
const TUNE = `${A} ${A} D5 2 D5 1 B4 3 C5 2 C5 1 G4 3 ${B} ${A} ${B} ${A} D5 2 D5 1 F5 1.5 D5 .5 B4 1 C5 3 E5 3 C5 1.5 G4 .5 E4 1 G4 1.5 F4 .5 D4 1 C4 6`.split(' ');
const BARS = 'CCCCGGCCFFCCFFCCGGCCCGCC';
const CHORD = { C: [48, 55, 64], G: [43, 55, 62], F: [41, 57, 60] };
const BEAT = 0.62;
const hz = m => 440 * 2 ** ((m - 69) / 12);

export function createMusic() {
  let ctx, master, wet, timer, startAt = 0, i = 0, notes, on = true, playing = false;
  const length = 72 * BEAT;

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = on ? 0.5 : 0;
    master.connect(ctx.destination);
    const ir = ctx.createBuffer(2, ctx.sampleRate * 2.4, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let k = 0; k < d.length; k++) d[k] = (Math.random() * 2 - 1) * (1 - k / d.length) ** 3;
    }
    wet = ctx.createConvolver();
    wet.buffer = ir;
    const g = ctx.createGain();
    g.gain.value = 0.35;
    wet.connect(g).connect(master);
    notes = [];
    let t = 0;
    for (let k = 0; k < TUNE.length; k += 2) { notes.push([t * BEAT, N[TUNE[k]] + 12, 0.16]); t += +TUNE[k + 1]; }
    [...BARS].forEach((c, b) => CHORD[c].forEach((m, k) => notes.push([(b * 3 + k) * BEAT, m + 12, 0.06])));
    notes.sort((a, b) => a[0] - b[0]);
  }
  function bell(midi, when, vol, decay = 1.8) {
    for (const [ratio, amp, len] of [[1, 1, 1], [2, 0.32, 0.6], [4.1, 0.12, 0.25]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = hz(midi) * ratio;
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(vol * amp, when + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, when + decay * len);
      o.connect(g); g.connect(master); g.connect(wet);
      o.start(when); o.stop(when + decay * len + 0.05);
    }
  }
  function tick() {
    while (startAt + notes[i][0] < ctx.currentTime + 0.5) {
      const [t, m, v] = notes[i];
      if (startAt + t >= ctx.currentTime) bell(m, startAt + t, v);
      if (++i === notes.length) { i = 0; startAt += length + 1.5; }
    }
  }
  return {
    get on() { return on; },
    start() {
      init();
      if (!ctx) return;
      ctx.resume();
      if (playing) return;
      playing = true;
      startAt = ctx.currentTime + 0.4;
      timer = setInterval(tick, 150);
      document.addEventListener('visibilitychange', () => (document.hidden ? ctx.suspend() : ctx.resume()));
    },
    toggle() {
      on = !on;
      if (ctx) master.gain.setTargetAtTime(on ? 0.5 : 0, ctx.currentTime, 0.08);
      if (on) this.start();
      return on;
    },
    // Rising chimes: each lit memory is one step higher.
    chime(step = 0) {
      if (!ctx || !on) return;
      const scale = [72, 76, 79, 84, 88, 91, 96];
      const m = scale[Math.min(step, 6)];
      bell(m, ctx.currentTime + 0.01, 0.22, 2.4);
      bell(m + 7, ctx.currentTime + 0.1, 0.14, 2.4);
    },
    fanfare() {
      if (!ctx || !on) return;
      [72, 76, 79, 84, 88, 91, 96].forEach((m, k) => bell(m, ctx.currentTime + 0.02 + k * 0.09, 0.16, 3));
    },
  };
}
