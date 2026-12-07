import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, store } from './api.js';
import { BY_ID, EVENT, MOVIES, SHARE_MESSAGE, poster } from './movies.js';
import { Lights, Snow, burst, grandBurst, useMusic } from './fx.jsx';
import Admin from './Admin.jsx';

export function useLive() {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(async () => {
    try {
      setState(await api('/api/state'));
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    load();
    let es;
    try {
      es = new EventSource('/api/stream');
      es.addEventListener('update', load);
    } catch {}
    const poll = setInterval(load, 12000);
    const vis = () => !document.hidden && load();
    document.addEventListener('visibilitychange', vis);
    return () => { es?.close(); clearInterval(poll); document.removeEventListener('visibilitychange', vis); };
  }, [load]);
  return { state, error, reload: load };
}

function useCountdown(target) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const ms = new Date(target).getTime() - now;
  if (ms <= 0) return null;
  const s = Math.floor(ms / 1000);
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}

function Countdown() {
  const c = useCountdown(EVENT.startsAt);
  if (!c) return <p className="mt-3 text-gold font-display text-lg">¡Hoy es la función! 🎬</p>;
  const Box = ({ v, l }) => (
    <div className="min-w-[62px] rounded-xl border border-gold/25 bg-black/30 px-2 py-2 backdrop-blur">
      <div className="font-display text-2xl font-bold tabular-nums text-cream">{String(v).padStart(2, '0')}</div>
      <div className="text-[10px] uppercase tracking-widest text-gold/80">{l}</div>
    </div>
  );
  return (
    <div className="mt-4 flex justify-center gap-2" role="timer" aria-label="Cuenta regresiva para el evento">
      <Box v={c.d} l="días" /><Box v={c.h} l="horas" /><Box v={c.m} l="min" /><Box v={c.s} l="seg" />
    </div>
  );
}

function Header({ music }) {
  return (
    <header className="relative z-10 px-4 pb-4 pt-10 text-center">
      <div className="mb-2 flex justify-end">
        <button onClick={music.toggle} aria-pressed={music.on} aria-label={music.on ? 'Desactivar música' : 'Activar música navideña'}
          className="rounded-full border border-gold/30 bg-black/40 px-3 py-1.5 text-sm backdrop-blur active:scale-95">
          {music.on ? '🔊 Música: sí' : '🔇 Música: no'}
        </button>
      </div>
      <p className="font-display text-sm tracking-[0.25em] text-gold/90">🎄 FAMILIA FIALLO VARGAS 🎄</p>
      <h1 className="mt-1 font-display text-5xl font-bold leading-none text-cream drop-shadow-[0_2px_18px_rgba(245,197,92,.35)] sm:text-6xl">
        CINE NAVIDEÑO
      </h1>
      <p className="mx-auto mt-3 max-w-md text-balance text-base text-cream/90">¡Tú eliges la película de nuestra noche navideña!</p>
      <p className="mt-1 text-sm text-cream/70">📅 {EVENT.dateLabel} · 🕡 {EVENT.timeLabel} · 📍 {EVENT.place}</p>
      <Countdown />
    </header>
  );
}

function ShareBar() {
  const [copied, setCopied] = useState(false);
  const url = location.origin + '/';
  const wa = `https://wa.me/?text=${encodeURIComponent(SHARE_MESSAGE(url))}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); } catch {
      const t = document.createElement('textarea'); t.value = url; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
    }
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="mx-auto mt-6 flex max-w-xl flex-col gap-2 px-4 sm:flex-row">
      <a href={wa} target="_blank" rel="noopener noreferrer"
        className="flex-1 rounded-xl bg-[#1faa59] px-4 py-3 text-center font-semibold text-white shadow-lg active:scale-[.98]">
        Compartir votación por WhatsApp
      </a>
      <button onClick={copy} className="rounded-xl border border-gold/40 bg-black/30 px-4 py-3 font-medium text-gold active:scale-[.98]">
        {copied ? '✓ Enlace copiado' : '🔗 Copiar enlace'}
      </button>
    </div>
  );
}

function Tabs({ tab, setTab }) {
  const items = [['votar', '🎬 Votar'], ['resultados', '📊 Resultados']];
  return (
    <nav className="sticky top-8 z-20 mx-3 mb-4 flex max-w-md sm:mx-auto gap-1 rounded-full border border-white/10 bg-black/55 p-1 backdrop-blur-md" aria-label="Secciones">
      {items.map(([k, l]) => (
        <button key={k} onClick={() => setTab(k)} aria-current={tab === k}
          className={`flex-1 rounded-full px-4 py-2 text-sm font-semibold transition ${tab === k ? 'bg-gold text-pine shadow' : 'text-cream/80'}`}>
          {l}
        </button>
      ))}
    </nav>
  );
}

function Bar({ percent, hot }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`bar h-full rounded-full ${hot ? 'bg-gradient-to-r from-gold to-amber-300' : 'bg-gradient-to-r from-emerald-500 to-emerald-300'}`} style={{ width: `${percent}%` }} />
    </div>
  );
}

function MovieCard({ m, r, selected, onSelect, disabled, leader }) {
  const [open, setOpen] = useState(false);
  return (
    <article className={`card-select relative flex flex-col overflow-hidden rounded-2xl border-2 bg-forest/80 ${selected ? 'card-selected border-gold shadow-[0_0_0_3px_rgba(245,197,92,.25),0_12px_30px_rgba(0,0,0,.5)]' : 'border-white/10'}`}>
      <button type="button" onClick={onSelect} disabled={disabled} aria-pressed={selected} aria-label={`${selected ? 'Quitar' : 'Seleccionar'} ${m.es}`} className="block w-full text-left disabled:opacity-60">
        <div className="relative aspect-[2/3] w-full bg-black/40">
          <img src={poster(m.id)} alt={`Portada de ${m.original}`} decoding="async" className="h-full w-full object-cover" />
          {selected && (
            <span className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-emerald-500 text-lg font-bold text-white shadow-lg ring-2 ring-white/80">✓</span>
          )}
          {leader && <span className="absolute left-2 top-2 rounded-full bg-gold px-2 py-0.5 text-xs font-bold text-pine">👑 Líder</span>}
        </div>
        <div className="px-3 pt-2">
          <h3 className="font-display text-base font-bold leading-tight text-cream">{m.original}</h3>
          <p className="text-sm leading-tight text-gold/90">{m.es}</p>
          <p className="mt-1 text-xs text-cream/70">{m.year} · {m.minutes} min · {m.genre}</p>
        </div>
      </button>
      <div className="px-3 pb-3 pt-2">
        <div className="mb-1 flex items-baseline justify-between text-xs">
          <span className="font-semibold text-cream">{r.votes} {r.votes === 1 ? 'voto' : 'votos'}</span>
          <span className="text-gold">{r.percent}%</span>
        </div>
        <Bar percent={r.percent} hot={leader} />
        <div className="mt-2 flex gap-2">
          <a href={m.trailer} target="_blank" rel="noopener noreferrer" className="flex-1 rounded-lg border border-white/15 px-2 py-1.5 text-center text-xs font-medium text-cream active:scale-95">▶ Tráiler</a>
          <button type="button" onClick={onSelect} disabled={disabled}
            className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold active:scale-95 disabled:opacity-50 ${selected ? 'bg-emerald-600 text-white' : 'bg-white/10 text-cream'}`}>
            {selected ? '✓ Quitar' : '○ Seleccionar'}
          </button>
        </div>
        <button type="button" onClick={() => setOpen(!open)} className="mt-2 w-full text-left text-xs text-cream/60" aria-expanded={open}>
          {open ? '▲ Ocultar detalles' : '▼ Sinopsis y quién votó'}
        </button>
        {open && (
          <div className="mt-1 space-y-2 text-xs text-cream/80">
            <p>{m.desc}</p>
            <p className="text-cream/60">{r.voters.length ? <>Votaron: <span className="text-cream">{r.voters.join(', ')}</span></> : 'Aún sin votos.'}</p>
          </div>
        )}
      </div>
    </article>
  );
}

function Consent() {
  return <p className="text-xs leading-snug text-cream/70">Tu nombre y la película elegida serán visibles para los demás participantes.</p>;
}

function VoteView({ state, reload, onVoted }) {
  const [name, setName] = useState(store.get('cn_name') || '');
  const [sel, setSel] = useState(state.me?.movieIds || []);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [done, setDone] = useState(null);
  const [conflict, setConflict] = useState(false);
  const [claim, setClaim] = useState(store.get('cn_claim'));
  const synced = useRef(false);
  const byId = useMemo(() => Object.fromEntries(state.movies.map((m) => [m.id, m])), [state.movies]);

  useEffect(() => {
    if (state.me && !synced.current) {
      synced.current = true;
      setName(state.me.name);
      setSel(state.me.movieIds || []);
    }
  }, [state.me]);

  useEffect(() => {
    if (!claim) return;
    const t = setInterval(async () => {
      try {
        const r = await api(`/api/conflict/${claim}`);
        if (r.status === 'approved' && r.voter) {
          store.set('cn_voter', r.voter); store.del('cn_claim'); setClaim(null);
          burst(); reload(); setDone({ name: store.get('cn_name') || name, updated: false });
        } else if (r.status === 'dismissed') {
          store.del('cn_claim'); setClaim(null);
          setErr('El administrador no aprobó esa solicitud. Prueba agregando tu apellido o una inicial.');
        }
      } catch {}
    }, 4000);
    return () => clearInterval(t);
  }, [claim, reload, name]);

  const closed = state.closed;
  const isUpdate = !!state.me;
  const toggle = (id) => !closed && setSel((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  async function submit() {
    setErr(null);
    if (name.trim().length < 2) return setErr('Escribe tu nombre (mínimo 2 letras).');
    if (!sel.length) return setErr('Elige al menos una película tocando su tarjeta.');
    if (!consent && !isUpdate) return setErr('Marca la casilla para confirmar que entiendes que tu voto será visible.');
    setBusy(true);
    try {
      const r = await api('/api/vote', { method: 'POST', body: { name, movieIds: sel, consent: true } });
      if (r.voter) store.set('cn_voter', r.voter);
      store.set('cn_name', r.name);
      burst();
      setDone({ name: r.name, updated: r.updated });
      onVoted?.();
      reload();
    } catch (e) {
      if (e.code === 'name_taken' && !state.me) { setConflict(true); setErr(e.message); } else setErr(e.message);
    } finally { setBusy(false); }
  }

  async function askAdmin() {
    setBusy(true);
    try {
      const r = await api('/api/conflict', { method: 'POST', body: { name, movieIds: sel } });
      store.set('cn_claim', r.claim); store.set('cn_name', name); setClaim(r.claim); setConflict(false); setErr(null);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  if (done) {
    return (
      <section className="mx-auto max-w-md px-4 text-center">
        <div className="rounded-3xl border border-gold/40 bg-forest/90 p-6 shadow-2xl">
          <div className="text-5xl">🎉</div>
          <h2 className="mt-2 font-display text-2xl font-bold text-cream">¡Gracias, {done.name}!</h2>
          <p className="mt-1 text-cream/90">Tu voto ha sido registrado correctamente</p>
          <div className="mx-auto mt-4 flex flex-wrap justify-center gap-2">
            {sel.map((id) => (
              <div key={id} className="w-20 overflow-hidden rounded-lg border-2 border-gold">
                <img src={poster(id)} alt={BY_ID[id].original} className="w-full" />
              </div>
            ))}
          </div>
          <p className="mt-2 font-display text-gold">{sel.map((id) => BY_ID[id].original).join(' · ')}</p>
          <div className="mt-5 flex gap-2">
            <button onClick={() => { setDone(null); onVoted?.('resultados'); }} className="flex-1 rounded-xl bg-gold px-4 py-3 font-semibold text-pine">Ver resultados</button>
            <button onClick={() => setDone(null)} className="flex-1 rounded-xl border border-white/20 px-4 py-3 text-cream">Cambiar voto</button>
          </div>
        </div>
      </section>
    );
  }

  if (claim) {
    return (
      <section className="mx-auto max-w-md px-4 text-center">
        <div className="rounded-3xl border border-gold/30 bg-forest/90 p-6">
          <div className="text-4xl">⏳</div>
          <h2 className="mt-2 font-display text-xl font-bold text-cream">Esperando al administrador</h2>
          <p className="mt-2 text-sm text-cream/80">Ya enviamos tu solicitud. Cuando la apruebe, tu voto se registrará automáticamente. Puedes dejar esta pantalla abierta.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-3xl px-3">
      <div className="mx-auto max-w-xl rounded-2xl border border-white/10 bg-forest/80 p-4">
        <label htmlFor="nombre" className="block text-sm text-cream/80">Nombre del participante</label>
        <input id="nombre" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="name" disabled={closed}
          placeholder="Escribe tu nombre..." className="mt-1 w-full rounded-xl border border-gold/40 bg-pine/70 px-3 py-3 text-lg text-cream outline-none placeholder:text-cream/40 focus:border-gold focus:ring-2 focus:ring-gold/30" />
        <p className="mt-3 rounded-lg bg-gold/10 px-3 py-2 text-xs text-gold">👉 Puedes elegir varias películas. Toca otra vez una película seleccionada para quitarla. <b>({sel.length} {sel.length === 1 ? 'elegida' : 'elegidas'})</b></p>
        {isUpdate && <p className="mt-2 text-xs text-emerald-300">Ya votaste desde este dispositivo. Puedes cambiar tu voto abajo; no se duplicará.</p>}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {MOVIES.map((m) => (
          <MovieCard key={m.id} m={m} r={byId[m.id]} selected={sel.includes(m.id)} onSelect={() => toggle(m.id)} disabled={closed} leader={state.leaders.includes(m.id) && state.totalVotes > 0} />
        ))}
      </div>

      <div className="sticky bottom-0 z-20 -mx-3 mt-5 border-t border-white/10 bg-gradient-to-t from-pine via-pine/95 to-pine/80 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto max-w-xl space-y-2">
          {!isUpdate && !closed && (
            <label className="flex items-start gap-2 text-xs text-cream/80">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-500" />
              <span>Entiendo que mi nombre y las películas que seleccione serán visibles para los demás participantes.</span>
            </label>
          )}
          {isUpdate && <Consent />}
          {err && <p role="alert" className="rounded-lg bg-berry/25 px-3 py-2 text-sm text-red-100">{err}</p>}
          {conflict && (
            <button onClick={askAdmin} disabled={busy} className="w-full rounded-xl border border-gold/50 px-4 py-2 text-sm text-gold">
              Soy otra persona / perdí mi voto: pedir ayuda al administrador
            </button>
          )}
          {closed ? (
            <p className="rounded-xl bg-white/10 px-4 py-3 text-center text-cream">🔒 La votación está cerrada.</p>
          ) : (
            <button onClick={submit} disabled={busy}
              className="w-full rounded-xl bg-berry px-4 py-3.5 text-lg font-semibold text-white shadow-lg transition active:scale-[.98] disabled:opacity-60">
              {busy ? 'Enviando…' : isUpdate ? 'Actualizar mi voto' : 'Confirmar mi voto'}{sel.length > 0 && !busy ? ` (${sel.length})` : ''}
            </button>
          )}
          {state.deadline && !closed && <p className="text-center text-xs text-cream/60">Cierra: {new Date(state.deadline).toLocaleString('es-DO', { timeZone: 'America/Santo_Domingo', dateStyle: 'long', timeStyle: 'short' })}</p>}
        </div>
      </div>
    </section>
  );
}

function Favorite({ state }) {
  const leaders = state.leaders;
  return (
    <section className="mx-auto max-w-xl px-4">
      <h2 className="text-center font-display text-2xl font-bold text-cream">🏆 Película favorita del momento</h2>
      {state.totalVotes === 0 ? (
        <p className="mt-3 rounded-2xl border border-white/10 bg-forest/70 p-6 text-center text-cream/70">Aún no hay votos. ¡Sé la primera persona en votar!</p>
      ) : (
        <>
          {state.tie && <p className="mt-2 rounded-xl bg-gold/15 px-3 py-2 text-center text-sm text-gold">¡Hay un empate! Las películas empatadas comparten el primer lugar.</p>}
          <div className={`mt-10 grid gap-4 ${leaders.length > 1 ? 'grid-cols-2' : 'mx-auto max-w-[260px]'}`}>
            {leaders.map((id) => {
              const m = BY_ID[id], r = state.movies.find((x) => x.id === id);
              return (
                <div key={id} className="relative">
                  <div className="crown absolute -top-6 left-1/2 z-10 -translate-x-1/2 text-4xl drop-shadow-[0_0_10px_rgba(245,197,92,.8)]">👑</div>
                  <img src={poster(id)} alt={`Portada de ${m.original}`} className="w-full rounded-2xl border-2 border-gold shadow-[0_0_40px_rgba(245,197,92,.35)]" />
                  <p className="mt-2 text-center font-display text-lg font-bold text-cream">{m.original}</p>
                  <p className="text-center text-sm text-gold">{r.votes} {r.votes === 1 ? 'voto' : 'votos'} · {r.percent}%</p>
                </div>
              );
            })}
          </div>
          {!state.closed && <p className="mt-3 text-center text-xs text-cream/60">Resultado parcial: la ganadora se declara cuando el administrador cierre la votación.</p>}
        </>
      )}
    </section>
  );
}

function Results({ state }) {
  const byId = Object.fromEntries(state.movies.map((m) => [m.id, m]));
  const medals = ['🥇', '🥈', '🥉'];
  const top3 = state.ranking.slice(0, 3);
  return (
    <div className="space-y-8">
      <div className="mx-auto grid max-w-xl grid-cols-2 gap-3 px-4 text-center">
        <div className="rounded-2xl border border-white/10 bg-forest/80 p-3"><div className="font-display text-3xl font-bold text-gold">{state.participants}</div><div className="text-xs text-cream/70">participantes</div></div>
        <div className="rounded-2xl border border-white/10 bg-forest/80 p-3"><div className="font-display text-3xl font-bold text-gold">{state.totalVotes}</div><div className="text-xs text-cream/70">votos registrados (selecciones)</div></div>
      </div>
      <p className="mx-auto max-w-xl px-4 text-center text-xs text-cream/60">Cada persona puede elegir varias películas. El porcentaje es la parte de participantes que eligió cada una.</p>
      <Favorite state={state} />
      {state.totalVotes > 0 && (
        <section className="mx-auto max-w-xl px-4">
          <h3 className="mb-2 font-display text-lg font-bold text-cream">Podio</h3>
          <div className="grid grid-cols-3 gap-2">
            {top3.map((id, i) => (
              <div key={id} className="rounded-xl border border-white/10 bg-forest/80 p-2 text-center">
                <div className="text-xl">{medals[i]}</div>
                <img src={poster(id)} alt="" className="mx-auto w-full rounded-lg" loading="lazy" />
                <p className="mt-1 text-xs font-semibold leading-tight text-cream">{BY_ID[id].original}</p>
                <p className="text-xs text-gold">{byId[id].votes} votos</p>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="mx-auto max-w-xl space-y-3 px-4">
        <h3 className="font-display text-lg font-bold text-cream">Ranking completo</h3>
        {state.ranking.map((id, i) => {
          const m = BY_ID[id], r = byId[id];
          const lead = state.leaders.includes(id) && state.totalVotes > 0;
          return (
            <div key={id} className={`flex gap-3 rounded-2xl border p-3 ${lead ? 'border-gold/60 bg-gold/10' : 'border-white/10 bg-forest/70'}`}>
              <img src={poster(id)} alt="" loading="lazy" className="h-24 w-16 flex-none rounded-lg object-cover" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <h4 className="truncate font-display font-bold text-cream">{i + 1}. {m.original}</h4>
                  <span className="flex-none text-sm font-semibold text-gold">{r.percent}%</span>
                </div>
                <p className="text-xs text-cream/60">{m.es} · {r.votes} {r.votes === 1 ? 'voto' : 'votos'}</p>
                <div className="mt-2"><Bar percent={r.percent} hot={lead} /></div>
                <p className="mt-2 text-xs text-cream/80">{r.voters.length ? r.voters.join(', ') : <span className="text-cream/40">Sin votos todavía</span>}</p>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}

function WinnerScreen({ state }) {
  const id = state.winner.movieId, m = BY_ID[id], r = state.movies.find((x) => x.id === id);
  useEffect(() => { grandBurst(); }, [id]);
  return (
    <section className="mx-auto max-w-md px-4 text-center">
      <div className="rounded-3xl border-2 border-gold bg-gradient-to-b from-holly to-forest p-5 shadow-[0_0_60px_rgba(245,197,92,.3)]">
        <div className="crown text-5xl">👑</div>
        <h2 className="mt-1 font-display text-3xl font-bold text-gold">¡Tenemos película ganadora!</h2>
        <img src={poster(id)} alt={`Portada de ${m.original}`} className="mx-auto mt-4 w-56 rounded-2xl border-2 border-gold shadow-2xl" />
        <p className="mt-3 font-display text-2xl font-bold text-cream">{m.original}</p>
        <p className="text-gold">{m.es}</p>
        <p className="mt-1 text-sm text-cream/80">{r.votes} {r.votes === 1 ? 'voto' : 'votos'} · {r.percent}%</p>
        {state.winner.byAdmin && state.tie && <p className="mt-3 rounded-lg bg-white/10 px-3 py-2 text-xs text-cream/90">Hubo un empate: la ganadora fue decidida por el administrador.</p>}
        <p className="mt-3 text-sm text-cream/80">Nos vemos el {EVENT.dateLabel}, {EVENT.timeLabel}, en la {EVENT.place}. 🍿</p>
      </div>
    </section>
  );
}

function Skeleton() {
  return <div className="mx-auto grid max-w-3xl grid-cols-2 gap-3 px-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="shimmer aspect-[2/3] rounded-2xl" />)}</div>;
}

function Public() {
  const { state, error, reload } = useLive();
  const music = useMusic();
  const [tab, setTab] = useState(location.hash === '#resultados' ? 'resultados' : 'votar');
  const setT = (t) => { setTab(t); history.replaceState(null, '', t === 'resultados' ? '#resultados' : '#'); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  return (
    <div className="relative min-h-dvh pb-10">
      <Lights />
      <Snow />
      <Header music={music} />
      <main className="relative z-10">
        {!state && !error && <Skeleton />}
        {!state && error && (
          <div className="mx-auto max-w-md px-4 text-center">
            <p className="rounded-xl bg-berry/25 p-4 text-red-100">{error}</p>
            <button onClick={reload} className="mt-3 rounded-xl bg-gold px-5 py-2 font-semibold text-pine">Reintentar</button>
          </div>
        )}
        {state && (
          <>
            {state.closed && state.winner && <WinnerScreen state={state} />}
            {state.closed && state.pendingTie && (
              <p className="mx-auto mb-4 max-w-md rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3 text-center text-gold">🤝 Votación cerrada con empate. El administrador decidirá la ganadora.</p>
            )}
            {state.closed && !state.winner && !state.pendingTie && state.totalVotes === 0 && (
              <p className="mx-auto mb-4 max-w-md rounded-2xl bg-white/10 px-4 py-3 text-center text-cream">🔒 La votación está cerrada.</p>
            )}
            {error && <p className="mx-auto mb-3 max-w-md rounded-lg bg-berry/25 px-3 py-2 text-center text-xs text-red-100">Reconectando… {error}</p>}
            <div className="mt-4"><Tabs tab={tab} setTab={setT} /></div>
            {tab === 'votar' ? <VoteView state={state} reload={reload} onVoted={(t) => t && setT(t)} /> : <Results state={state} />}
            <ShareBar />
            <footer className="mt-8 px-4 text-center text-xs text-cream/40">Portadas © sus respectivos estudios · Hecho con 🎄 para la Familia Fiallo Vargas</footer>
          </>
        )}
      </main>
    </div>
  );
}

export default function App() {
  if (location.pathname.replace(/\/$/, '') === '/panel') return <Admin />;
  return <Public />;
}
