import { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';

const COLORS = ['#e63946', '#f5c55c', '#2ecc71', '#ffffff', '#ffb703'];
export function burst() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const end = Date.now() + 1400;
  (function frame() {
    confetti({ particleCount: 5, angle: 60, spread: 65, origin: { x: 0, y: 0.8 }, colors: COLORS, scalar: 1.1 });
    confetti({ particleCount: 5, angle: 120, spread: 65, origin: { x: 1, y: 0.8 }, colors: COLORS, scalar: 1.1 });
    if (Date.now() < end) requestAnimationFrame(frame);
  })();
  confetti({ particleCount: 90, spread: 100, origin: { y: 0.55 }, colors: COLORS, shapes: ['circle', 'square'] });
}
export function grandBurst() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const end = Date.now() + 4500;
  const t = setInterval(() => {
    if (Date.now() > end) return clearInterval(t);
    confetti({ particleCount: 40, spread: 360, startVelocity: 32, ticks: 90, origin: { x: Math.random(), y: Math.random() * 0.5 }, colors: COLORS });
  }, 260);
}

export function Snow() {
  const ref = useRef(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = ref.current, ctx = c.getContext('2d');
    let w, h, raf, flakes = [];
    const size = () => { w = c.width = innerWidth; h = c.height = innerHeight; };
    size();
    const n = Math.min(55, Math.round(w / 14));
    for (let i = 0; i < n; i++) flakes.push({ x: Math.random() * w, y: Math.random() * h, r: Math.random() * 2.2 + 0.6, v: Math.random() * 0.6 + 0.25, d: Math.random() * Math.PI * 2 });
    const tick = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,.7)';
      for (const f of flakes) {
        f.y += f.v; f.d += 0.01; f.x += Math.sin(f.d) * 0.35;
        if (f.y > h + 5) { f.y = -5; f.x = Math.random() * w; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    const onVis = () => { cancelAnimationFrame(raf); if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', onVis);
    addEventListener('resize', size);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', onVis); removeEventListener('resize', size); };
  }, []);
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-0 opacity-80" />;
}

export function Lights() {
  const n = 22;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-30 h-8 overflow-hidden">
      <svg className="absolute inset-x-0 top-0 h-5 w-full" preserveAspectRatio="none" viewBox="0 0 100 10"><path d="M0 2 Q12.5 9 25 2 T50 2 T75 2 T100 2" fill="none" stroke="#173d2a" strokeWidth=".5" vectorEffect="non-scaling-stroke" /></svg>
      <div className="absolute inset-x-0 top-1 flex justify-between px-2">
        {Array.from({ length: n }, (_, i) => (
          <span key={i} className="bulb" style={{ '--c': ['#e63946', '#f5c55c', '#2ecc71', '#ffd9a0'][i % 4], animationDelay: `${(i % 5) * 0.4}s`, marginTop: i % 2 ? 6 : 0 }} />
        ))}
      </div>
    </div>
  );
}

// Música instrumental sencilla ("We Wish You a Merry Christmas", dominio público), generada en el navegador.
const N = { D4: 293.66, E4: 329.63, F4s: 369.99, G4: 392, A4: 440, B4: 493.88, C5: 523.25, D5: 587.33 };
const TUNE = [
  ['D4', 1], ['G4', 1], ['G4', 0.5], ['A4', 0.5], ['G4', 0.5], ['F4s', 0.5], ['E4', 1], ['E4', 1], ['E4', 1],
  ['A4', 1], ['A4', 0.5], ['B4', 0.5], ['A4', 0.5], ['G4', 0.5], ['F4s', 1], ['D4', 1], ['D4', 1],
  ['B4', 1], ['B4', 0.5], ['C5', 0.5], ['B4', 0.5], ['A4', 0.5], ['G4', 1], ['E4', 1], ['D4', 0.5], ['D4', 0.5],
  ['E4', 1], ['A4', 1], ['F4s', 1], ['G4', 2],
];
export function useMusic() {
  const [on, setOn] = useState(false);
  const st = useRef({});
  useEffect(() => () => stop(), []);
  function stop() {
    const s = st.current;
    clearTimeout(s.timer);
    if (s.ctx) { s.ctx.close().catch(() => {}); s.ctx = null; }
  }
  function toggle() {
    if (on) { stop(); setOn(false); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const master = ctx.createGain(); master.gain.value = 0.09; master.connect(ctx.destination);
    st.current.ctx = ctx;
    const beat = 0.42;
    const play = () => {
      if (!st.current.ctx) return;
      let t = ctx.currentTime + 0.1;
      for (const [note, b] of TUNE) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle'; o.frequency.value = N[note] || N[note.replace('s', '')];
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.9, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + b * beat * 1.8);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + b * beat * 1.9);
        t += b * beat;
      }
      st.current.timer = setTimeout(play, (t - ctx.currentTime + 2.5) * 1000);
    };
    ctx.resume?.();
    play();
    setOn(true);
  }
  return { on, toggle };
}
