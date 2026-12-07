import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { BY_ID, MOVIES, poster } from './movies.js';

const fmt = (d) => (d ? new Date(d).toLocaleString('es-DO', { timeZone: 'America/Santo_Domingo', dateStyle: 'short', timeStyle: 'medium' }) : '—');
const toLocalInput = (iso) => {
  if (!iso) return '';
  const p = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santo_Domingo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
  return p.replace(' ', 'T');
};

export default function Admin() {
  const [token, setToken] = useState(sessionStorage.getItem('cn_admin') || '');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState('');
  const [deadline, setDeadline] = useState('');
  const [resetText, setResetText] = useState('');
  const [busy, setBusy] = useState(false);

  const logout = useCallback(() => { sessionStorage.removeItem('cn_admin'); setToken(''); setData(null); }, []);
  const load = useCallback(async () => {
    if (!token) return;
    try {
      const d = await api('/api/admin/data', { admin: token });
      setData(d);
      setDeadline((cur) => cur || toLocalInput(d.cfg.deadline));
    } catch (e) { if (e.status === 401) logout(); else setErr(e.message); }
  }, [token, logout]);

  useEffect(() => {
    load();
    if (!token) return;
    const es = new EventSource('/api/stream');
    es.addEventListener('update', load);
    const t = setInterval(load, 15000);
    return () => { es.close(); clearInterval(t); };
  }, [token, load]);

  async function login(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const r = await api('/api/admin/login', { method: 'POST', body: { password: pw } });
      sessionStorage.setItem('cn_admin', r.token); setToken(r.token); setPw('');
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  }

  async function act(fn, ok) {
    setErr(''); setMsg('');
    try { await fn(); if (ok) setMsg(ok); await load(); } catch (e) { setErr(e.message); if (e.status === 401) logout(); }
  }
  const call = (path, method, body) => api(path, { method, body, admin: token });

  async function download() {
    try {
      const res = await fetch('/api/admin/export.csv', { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('No se pudo exportar');
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a'); a.href = url; a.download = 'votos-cine-navideno.csv'; a.click(); URL.revokeObjectURL(url);
    } catch (e) { setErr(e.message); }
  }

  const input = 'rounded-lg border border-white/20 bg-pine/70 px-3 py-2 text-cream outline-none focus:border-gold';
  const btn = 'rounded-lg px-3 py-2 text-sm font-semibold active:scale-95 disabled:opacity-50';

  if (!token) {
    return (
      <div className="grid min-h-dvh place-items-center px-4">
        <form onSubmit={login} className="w-full max-w-sm space-y-3 rounded-2xl border border-gold/30 bg-forest/90 p-6">
          <h1 className="font-display text-2xl font-bold text-cream">🔒 Panel de administración</h1>
          <p className="text-sm text-cream/70">Cine Navideño – Familia Fiallo Vargas</p>
          <input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Contraseña" className={`${input} w-full`} />
          {err && <p role="alert" className="text-sm text-red-300">{err}</p>}
          <button disabled={busy || !pw} className={`${btn} w-full bg-gold text-pine`}>{busy ? 'Entrando…' : 'Entrar'}</button>
        </form>
      </div>
    );
  }
  if (!data) return <div className="p-8 text-center text-cream/70">Cargando…{err && <p className="mt-2 text-red-300">{err}</p>}</div>;

  const { cfg, results, participants, conflicts } = data;
  const winner = results.winner;

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 pb-16">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold text-cream">🎬 Panel de administración</h1>
        <div className="flex gap-2">
          <a href="/" className={`${btn} border border-white/20 text-cream`}>Ver página</a>
          <button onClick={logout} className={`${btn} border border-white/20 text-cream`}>Salir</button>
        </div>
      </div>
      {err && <p role="alert" className="rounded-lg bg-berry/30 px-3 py-2 text-sm text-red-100">{err}</p>}
      {msg && <p className="rounded-lg bg-emerald-600/30 px-3 py-2 text-sm text-emerald-100">{msg}</p>}

      <section className="rounded-2xl border border-white/10 bg-forest/80 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className={`rounded-full px-3 py-1 text-sm font-bold ${cfg.closed ? 'bg-berry text-white' : 'bg-emerald-600 text-white'}`}>{cfg.closed ? '🔒 Cerrada' : '🟢 Abierta'}</span>
          <span className="text-sm text-cream/80">{participants.length} participantes · {results.totalVotes} votos</span>
          <div className="ml-auto flex flex-wrap gap-2">
            {cfg.closed ? (
              <button className={`${btn} bg-emerald-600 text-white`} onClick={() => act(() => call('/api/admin/status', 'POST', { status: 'open' }), 'Votación reabierta')}>Reabrir votación</button>
            ) : (
              <button className={`${btn} bg-berry text-white`} onClick={() => window.confirm('¿Cerrar la votación ahora?') && act(() => call('/api/admin/status', 'POST', { status: 'closed' }), 'Votación cerrada')}>Cerrar votación</button>
            )}
            <button className={`${btn} border border-gold/40 text-gold`} onClick={download}>⬇ Exportar CSV</button>
          </div>
        </div>
        {cfg.closed && (
          <div className="mt-3 rounded-lg bg-white/5 p-3 text-sm">
            {winner ? <>🏆 Ganadora: <b className="text-gold">{BY_ID[winner.movieId].original}</b>{winner.byAdmin ? ' (decidida por el administrador)' : ''}</> : results.pendingTie ? <span className="text-gold">Empate: reabre la votación o elige la ganadora manualmente abajo.</span> : 'Sin votos para declarar ganadora.'}
          </div>
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="text-xs text-cream/70">Fecha límite (hora de Santo Domingo)</label>
            <div className="mt-1 flex gap-2">
              <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} className={`${input} min-w-0 flex-1`} />
              <button className={`${btn} bg-gold text-pine`} onClick={() => act(() => call('/api/admin/deadline', 'POST', { deadline: deadline ? new Date(`${deadline}:00-04:00`).toISOString() : null }), 'Fecha límite guardada')}>Guardar</button>
              {cfg.deadline && <button className={`${btn} border border-white/20 text-cream`} onClick={() => { setDeadline(''); act(() => call('/api/admin/deadline', 'POST', { deadline: null }), 'Fecha límite quitada'); }}>Quitar</button>}
            </div>
          </div>
          <div>
            <label className="text-xs text-cream/70">Declarar ganadora oficialmente (cierra la votación)</label>
            <select defaultValue="" onChange={(e) => { const v = e.target.value; e.target.value = ''; if (v && window.confirm(`¿Declarar ganadora a “${BY_ID[v].original}”?`)) act(() => call('/api/admin/winner', 'POST', { movieId: v }), 'Ganadora declarada'); }} className={`${input} mt-1 w-full`}>
              <option value="">Elegir película…</option>
              {MOVIES.map((m) => <option key={m.id} value={m.id}>{m.original}</option>)}
            </select>
          </div>
        </div>
      </section>

      {conflicts.length > 0 && (
        <section className="rounded-2xl border border-gold/50 bg-gold/10 p-4">
          <h2 className="font-display text-lg font-bold text-gold">⚠ Nombres repetidos por revisar ({conflicts.length})</h2>
          <p className="text-xs text-cream/70">Alguien intentó votar con un nombre ya registrado desde otro dispositivo.</p>
          <ul className="mt-2 space-y-2">
            {conflicts.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-black/30 p-2 text-sm">
                <span className="flex-1"><b>{c.name}</b> → {c.movie_ids.map((m) => BY_ID[m]?.original).join(', ')} <span className="text-cream/50">({fmt(c.created_at)})</span></span>
                <button className={`${btn} bg-emerald-600 text-white`} onClick={() => act(() => call(`/api/admin/conflicts/${c.id}`, 'POST', { action: 'approve' }), 'Aprobado como persona distinta')}>Es otra persona</button>
                <button className={`${btn} border border-white/20 text-cream`} onClick={() => act(() => call(`/api/admin/conflicts/${c.id}`, 'POST', { action: 'dismiss' }), 'Solicitud descartada')}>Descartar</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-white/10 bg-forest/80 p-4">
        <h2 className="mb-2 font-display text-lg font-bold text-cream">Participantes y votos</h2>
        {participants.length === 0 ? <p className="text-sm text-cream/60">Aún no hay votos.</p> : (
          <div className="space-y-2">
            {participants.map((p) => (
              <div key={p.id} className="rounded-xl bg-black/25 p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-[8rem] flex-1">
                    <div className="font-semibold text-cream">{p.name}</div>
                    <div className="text-xs text-cream/60">Votó: {fmt(p.voted_at)}{p.updated_at && p.updated_at !== p.voted_at ? ` · editado ${fmt(p.updated_at)}` : ''}</div>
                  </div>
                  <button className={`${btn} border border-white/20 text-cream`} onClick={() => { const n = window.prompt('Corregir nombre:', p.name); if (n && n.trim() !== p.name) act(() => call(`/api/admin/participants/${p.id}`, 'PATCH', { name: n }), 'Nombre corregido'); }}>✎ Nombre</button>
                  <button className={`${btn} bg-berry/80 text-white`} onClick={() => window.confirm(`¿Eliminar el voto y a “${p.name}”?`) && act(() => call(`/api/admin/participants/${p.id}`, 'DELETE'), 'Eliminado')}>🗑</button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {MOVIES.map((m) => {
                    const on = p.movie_ids.includes(m.id);
                    return (
                      <button key={m.id} title={on ? 'Quitar' : 'Agregar'} onClick={() => {
                        const next = on ? p.movie_ids.filter((x) => x !== m.id) : [...p.movie_ids, m.id];
                        if (!next.length) return setErr('Cada participante debe tener al menos una película. Para quitarlo, usa 🗑.');
                        act(() => call(`/api/admin/participants/${p.id}`, 'PATCH', { movieIds: next }), 'Voto actualizado');
                      }} className={`rounded-full border px-2 py-1 text-xs ${on ? 'border-gold bg-gold/20 text-gold' : 'border-white/15 text-cream/50'}`}>
                        {on ? '✓ ' : ''}{m.original}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-white/10 bg-forest/80 p-4">
        <h2 className="mb-2 font-display text-lg font-bold text-cream">Resultados por película</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {results.ranking.map((id) => { const r = results.movies.find((m) => m.id === id); return (
            <div key={id} className="rounded-lg bg-black/25 p-2 text-sm"><b className="text-cream">{BY_ID[id].original}</b> — {r.votes} ({r.percent}%)<div className="text-xs text-cream/60">{r.voters.join(', ') || '—'}</div></div>
          ); })}
        </div>
      </section>

      <section className="rounded-2xl border border-berry/50 bg-berry/10 p-4">
        <h2 className="font-display text-lg font-bold text-red-200">Zona de riesgo</h2>
        <p className="text-sm text-cream/70">Reiniciar borra todos los votos y participantes. Escribe <b>REINICIAR</b> para confirmar.</p>
        <div className="mt-2 flex gap-2">
          <input value={resetText} onChange={(e) => setResetText(e.target.value)} placeholder="REINICIAR" className={`${input} flex-1`} />
          <button disabled={resetText !== 'REINICIAR'} className={`${btn} bg-berry text-white`} onClick={() => act(async () => { await call('/api/admin/reset', 'POST', { confirm: 'REINICIAR' }); setResetText(''); }, 'Votos reiniciados')}>Reiniciar todo</button>
        </div>
      </section>
    </div>
  );
}
