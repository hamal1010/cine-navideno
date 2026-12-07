import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EventEmitter } from 'node:events';
import { pool, migrate, getSetting, setSetting } from './db.js';
import { MOVIES, MOVIE_IDS } from './movies.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, '..', 'web', 'dist');
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const SESSION_SECRET = process.env.SESSION_SECRET;
if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12 || !SESSION_SECRET) {
  console.error('Faltan ADMIN_PASSWORD (min. 12 caracteres) y/o SESSION_SECRET');
  process.exit(1);
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        mediaSrc: ["'self'", 'blob:', 'data:'],
        workerSrc: ["'self'", 'blob:'],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);
app.use(compression({ filter: (req, res) => (req.path === '/api/stream' ? false : compression.filter(req, res)) }));
app.use(express.json({ limit: '10kb' }));

const bus = new EventEmitter();
bus.setMaxListeners(0);
const notify = () => bus.emit('update', Date.now());

// ---------- utilidades ----------
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const rand = (n = 24) => crypto.randomBytes(n).toString('base64url');
const tse = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
const normName = (s) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
const cleanName = (s) => s.replace(/\s+/g, ' ').trim();
const deviceHash = (req) => sha(`${req.ip}|${req.get('user-agent') || ''}`).slice(0, 24);
const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M}\s.'’-]{1,39}$/u;
const nameSchema = z.string().transform(cleanName).refine((v) => NAME_RE.test(v), 'Nombre inválido');
const movieSchema = z.enum(MOVIE_IDS);
const picksSchema = z.array(movieSchema).min(1).max(MOVIE_IDS.length).transform((a) => [...new Set(a)]);

const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

// ---------- límites de solicitudes ----------
const limiter = (windowMs, limit) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'rate_limited', message: 'Demasiados intentos. Espera un momento e inténtalo otra vez.' },
  });
app.use('/api', limiter(60_000, 240));
const voteLimiter = limiter(10 * 60_000, 30);
const loginLimiter = limiter(15 * 60_000, 8);

// ---------- configuración / estado ----------
async function loadConfig() {
  const status = (await getSetting('status', 'open')) === 'closed' ? 'closed' : 'open';
  const deadline = await getSetting('deadline', null);
  const winner = await getSetting('winner', null); // {movieId, byAdmin}
  const deadlinePassed = !!deadline && Date.now() > new Date(deadline).getTime();
  return { status, deadline, winner, closed: status === 'closed' || deadlinePassed, deadlinePassed };
}

// rows: una fila por (participante, película elegida). El % es la parte de participantes que eligió cada película.
function computeResults(rows, cfg) {
  const byMovie = Object.fromEntries(MOVIE_IDS.map((id) => [id, []]));
  for (const r of rows) byMovie[r.movie_id]?.push(r.name);
  const total = rows.length;
  const people = new Set(rows.map((r) => r.pid)).size;
  const movies = MOVIE_IDS.map((id, i) => {
    const voters = byMovie[id].sort((a, b) => a.localeCompare(b, 'es'));
    return { id, order: i, votes: voters.length, percent: people ? Math.round((voters.length / people) * 1000) / 10 : 0, voters };
  });
  const ranking = [...movies].sort((a, b) => b.votes - a.votes || a.order - b.order);
  const max = ranking[0]?.votes || 0;
  const leaders = max > 0 ? ranking.filter((m) => m.votes === max).map((m) => m.id) : [];
  let winner = null;
  if (cfg.winner?.movieId) winner = { movieId: cfg.winner.movieId, byAdmin: !!cfg.winner.byAdmin };
  else if (cfg.closed && leaders.length === 1) winner = { movieId: leaders[0], byAdmin: false };
  return {
    movies,
    ranking: ranking.map((m) => m.id),
    leaders,
    tie: leaders.length > 1,
    winner: cfg.closed ? winner : null,
    pendingTie: cfg.closed && !winner && leaders.length > 1,
    totalVotes: total,
    voters: people,
  };
}

async function publicState(req) {
  const cfg = await loadConfig();
  const [{ rows }, parts] = await Promise.all([
    pool.query('SELECT p.id AS pid, p.name, v.movie_id FROM votes v JOIN participants p ON p.id=v.participant_id'),
    pool.query('SELECT count(*)::int AS n FROM participants'),
  ]);
  const res = computeResults(rows, cfg);
  let me = null;
  const parsed = parseVoter(req.get('x-voter'));
  if (parsed) {
    const r = await pool.query(
      `SELECT p.id, p.name, p.token_hash, COALESCE(array_agg(v.movie_id) FILTER (WHERE v.movie_id IS NOT NULL), '{}') AS movie_ids
       FROM participants p LEFT JOIN votes v ON v.participant_id=p.id WHERE p.id=$1 GROUP BY p.id`,
      [parsed.id]
    );
    if (r.rows[0] && tse(r.rows[0].token_hash, sha(parsed.token))) {
      me = { name: r.rows[0].name, movieIds: r.rows[0].movie_ids };
    }
  }
  return {
    now: new Date().toISOString(),
    status: cfg.status,
    closed: cfg.closed,
    deadline: cfg.deadline,
    participants: parts.rows[0].n,
    ...res,
    me,
  };
}

function parseVoter(h) {
  if (!h || typeof h !== 'string' || h.length > 120) return null;
  const i = h.indexOf('.');
  if (i < 30) return null;
  const id = h.slice(0, i);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return { id, token: h.slice(i + 1) };
}

async function authedParticipant(req) {
  const p = parseVoter(req.get('x-voter'));
  if (!p) return null;
  const r = await pool.query('SELECT id, name, name_norm, token_hash FROM participants WHERE id=$1', [p.id]);
  const row = r.rows[0];
  if (!row || !tse(row.token_hash, sha(p.token))) return null;
  return row;
}

async function savePicks(client, pid, movieIds) {
  await client.query('DELETE FROM votes WHERE participant_id=$1 AND NOT (movie_id = ANY($2::text[]))', [pid, movieIds]);
  await client.query(
    `INSERT INTO votes(participant_id, movie_id) SELECT $1, unnest($2::text[]) ON CONFLICT (participant_id, movie_id) DO NOTHING`,
    [pid, movieIds]
  );
  await client.query('UPDATE participants SET voted_updated_at=now() WHERE id=$1', [pid]);
}

// ---------- API pública ----------
app.get('/api/health', wrap(async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true });
}));

app.get('/api/state', wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await publicState(req));
}));

app.get('/api/stream', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write('retry: 4000\n\n');
  const send = (t) => res.write(`event: update\ndata: ${t}\n\n`);
  bus.on('update', send);
  const hb = setInterval(() => res.write(': hb\n\n'), 25_000);
  req.on('close', () => {
    clearInterval(hb);
    bus.off('update', send);
  });
});

const voteSchema = z.object({ name: nameSchema, movieIds: picksSchema, consent: z.literal(true) });

app.post('/api/vote', voteLimiter, wrap(async (req, res) => {
  const parsed = voteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'invalid', message: 'Revisa tu nombre, la película y la casilla de aceptación.' });
  const { name, movieIds } = parsed.data;
  const cfg = await loadConfig();
  if (cfg.closed) return res.status(403).json({ error: 'closed', message: 'La votación ya está cerrada.' });
  const norm = normName(name);
  const me = await authedParticipant(req);

  if (me) {
    // Cambiar el propio voto (y, si hace falta, corregir el nombre sin pisar a otra persona)
    if (me.name_norm !== norm) {
      const dup = await pool.query('SELECT 1 FROM participants WHERE name_norm=$1 AND id<>$2', [norm, me.id]);
      if (dup.rows.length) return res.status(409).json({ error: 'name_taken', message: 'Ese nombre ya lo usa otra persona.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('UPDATE participants SET name=$1, name_norm=$2 WHERE id=$3', [name, norm, me.id]);
      await savePicks(client, me.id, movieIds);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
    notify();
    return res.json({ ok: true, updated: true, name });
  }

  // Participante nuevo
  const dup = await pool.query('SELECT 1 FROM participants WHERE name_norm=$1', [norm]);
  if (dup.rows.length) {
    return res.status(409).json({
      error: 'name_taken',
      message: 'Ya existe un voto con ese nombre desde otro dispositivo. Si eres otra persona, agrega tu apellido o inicial; si eres la misma, pide ayuda al administrador.',
    });
  }
  const token = rand(24);
  const client = await pool.connect();
  let id;
  try {
    await client.query('BEGIN');
    const ins = await client.query(
      'INSERT INTO participants(name, name_norm, token_hash, device_hash) VALUES($1,$2,$3,$4) RETURNING id',
      [name, norm, sha(token), deviceHash(req)]
    );
    id = ins.rows[0].id;
    await savePicks(client, id, movieIds);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
  notify();
  res.json({ ok: true, updated: false, name, voter: `${id}.${token}` });
}));

// Solicitud de revisión cuando el nombre ya existe (la resuelve el administrador)
const conflictSchema = z.object({ name: nameSchema, movieIds: picksSchema });
app.post('/api/conflict', voteLimiter, wrap(async (req, res) => {
  const p = conflictSchema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'invalid', message: 'Datos inválidos.' });
  const cfg = await loadConfig();
  if (cfg.closed) return res.status(403).json({ error: 'closed', message: 'La votación ya está cerrada.' });
  const pending = await pool.query(`SELECT count(*)::int AS n FROM conflicts WHERE status='pending'`);
  if (pending.rows[0].n >= 50) return res.status(429).json({ error: 'rate_limited', message: 'Hay demasiadas solicitudes pendientes.' });
  const secret = rand(18);
  const r = await pool.query(
    'INSERT INTO conflicts(name,name_norm,movie_ids,secret_hash,device_hash) VALUES($1,$2,$3,$4,$5) RETURNING id',
    [p.data.name, normName(p.data.name), p.data.movieIds, sha(secret), deviceHash(req)]
  );
  notify();
  res.json({ ok: true, claim: `${r.rows[0].id}.${secret}` });
}));

app.get('/api/conflict/:claim', wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const claim = String(req.params.claim);
  const i = claim.indexOf('.');
  const id = claim.slice(0, i);
  if (i < 30 || !/^[0-9a-f-]{36}$/i.test(id)) return res.status(404).json({ error: 'not_found' });
  const r = await pool.query('SELECT status, secret_hash, participant_token, participant_id FROM conflicts WHERE id=$1', [id]);
  const row = r.rows[0];
  if (!row || !tse(row.secret_hash, sha(claim.slice(i + 1)))) return res.status(404).json({ error: 'not_found' });
  if (row.status === 'approved' && row.participant_token) {
    const voter = `${row.participant_id}.${row.participant_token}`;
    await pool.query('UPDATE conflicts SET participant_token=NULL WHERE id=$1', [id]); // se entrega una sola vez
    return res.json({ status: 'approved', voter });
  }
  res.json({ status: row.status });
}));

// ---------- Admin ----------
const signSession = (exp) => `${exp}.${crypto.createHmac('sha256', SESSION_SECRET).update(String(exp)).digest('base64url')}`;
function verifySession(tok) {
  if (typeof tok !== 'string') return false;
  const [exp, sig] = tok.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return tse(sig, crypto.createHmac('sha256', SESSION_SECRET).update(String(exp)).digest('base64url'));
}
const requireAdmin = (req, res, next) => {
  const h = req.get('authorization') || '';
  if (h.startsWith('Bearer ') && verifySession(h.slice(7))) return next();
  res.status(401).json({ error: 'unauthorized', message: 'Sesión de administrador no válida.' });
};

app.post('/api/admin/login', loginLimiter, wrap(async (req, res) => {
  const pw = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!tse(pw, ADMIN_PASSWORD)) return res.status(401).json({ error: 'bad_password', message: 'Contraseña incorrecta.' });
  res.json({ token: signSession(Date.now() + 12 * 3600_000) });
}));

app.get('/api/admin/data', requireAdmin, wrap(async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  const cfg = await loadConfig();
  const [parts, conf] = await Promise.all([
    pool.query(
      `SELECT p.id, p.name, p.created_at AS registered_at, p.voted_updated_at AS updated_at,
              COALESCE(array_agg(v.movie_id ORDER BY v.created_at) FILTER (WHERE v.movie_id IS NOT NULL), '{}') AS movie_ids,
              min(v.created_at) AS voted_at
       FROM participants p LEFT JOIN votes v ON v.participant_id=p.id GROUP BY p.id ORDER BY p.created_at`
    ),
    pool.query(`SELECT id, name, COALESCE(movie_ids, ARRAY[movie_id]) AS movie_ids, created_at FROM conflicts WHERE status='pending' ORDER BY created_at`),
  ]);
  const rows = parts.rows.flatMap((r) => r.movie_ids.map((m) => ({ pid: r.id, name: r.name, movie_id: m })));
  res.json({ cfg, results: computeResults(rows, cfg), participants: parts.rows, conflicts: conf.rows });
}));

app.delete('/api/admin/participants/:id', requireAdmin, wrap(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: 'invalid' });
  await pool.query('DELETE FROM participants WHERE id=$1', [req.params.id]);
  notify();
  res.json({ ok: true });
}));

app.patch('/api/admin/participants/:id', requireAdmin, wrap(async (req, res) => {
  const p = z.object({ name: nameSchema.optional(), movieIds: picksSchema.optional() }).safeParse(req.body);
  if (!p.success || !/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: 'invalid', message: 'Datos inválidos.' });
  if (p.data.name) await pool.query('UPDATE participants SET name=$1, name_norm=$2 WHERE id=$3', [p.data.name, normName(p.data.name), req.params.id]);
  if (p.data.movieIds) {
    const client = await pool.connect();
    try { await client.query('BEGIN'); await savePicks(client, req.params.id, p.data.movieIds); await client.query('COMMIT'); }
    catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  }
  notify();
  res.json({ ok: true });
}));

app.post('/api/admin/status', requireAdmin, wrap(async (req, res) => {
  const p = z.object({ status: z.enum(['open', 'closed']) }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'invalid' });
  await setSetting('status', p.data.status);
  if (p.data.status === 'open') {
    await setSetting('winner', null);
    const dl = await getSetting('deadline', null);
    if (dl && Date.now() > new Date(dl).getTime()) await setSetting('deadline', null); // fecha límite vencida: se quita para poder reabrir
  }
  notify();
  res.json({ ok: true });
}));

app.post('/api/admin/winner', requireAdmin, wrap(async (req, res) => {
  const p = z.object({ movieId: movieSchema }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'invalid' });
  await setSetting('winner', { movieId: p.data.movieId, byAdmin: true });
  await setSetting('status', 'closed');
  notify();
  res.json({ ok: true });
}));

app.post('/api/admin/deadline', requireAdmin, wrap(async (req, res) => {
  const p = z.object({ deadline: z.string().datetime({ offset: true }).nullable() }).safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: 'invalid', message: 'Fecha inválida.' });
  await setSetting('deadline', p.data.deadline);
  notify();
  res.json({ ok: true });
}));

app.post('/api/admin/reset', requireAdmin, wrap(async (req, res) => {
  if (req.body?.confirm !== 'REINICIAR') return res.status(400).json({ error: 'confirm', message: 'Falta la confirmación.' });
  await pool.query('TRUNCATE votes, conflicts, participants CASCADE');
  await setSetting('winner', null);
  await setSetting('status', 'open');
  notify();
  res.json({ ok: true });
}));

app.post('/api/admin/conflicts/:id', requireAdmin, wrap(async (req, res) => {
  const p = z.object({ action: z.enum(['approve', 'dismiss']) }).safeParse(req.body);
  if (!p.success || !/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: 'invalid' });
  const c = (await pool.query(`SELECT * FROM conflicts WHERE id=$1 AND status='pending'`, [req.params.id])).rows[0];
  if (!c) return res.status(404).json({ error: 'not_found' });
  if (p.data.action === 'dismiss') {
    await pool.query(`UPDATE conflicts SET status='dismissed' WHERE id=$1`, [c.id]);
  } else {
    const token = rand(24);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ins = await client.query(
        'INSERT INTO participants(name,name_norm,token_hash,device_hash) VALUES($1,$2,$3,$4) RETURNING id',
        [c.name, c.name_norm, sha(token), c.device_hash]
      );
      await savePicks(client, ins.rows[0].id, c.movie_ids?.length ? c.movie_ids : [c.movie_id]);
      await client.query(`UPDATE conflicts SET status='approved', participant_token=$2, participant_id=$3 WHERE id=$1`, [c.id, token, ins.rows[0].id]);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }
  notify();
  res.json({ ok: true });
}));

const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
app.get('/api/admin/export.csv', requireAdmin, wrap(async (_req, res) => {
  const fmt = new Intl.DateTimeFormat('es-DO', { timeZone: 'America/Santo_Domingo', dateStyle: 'short', timeStyle: 'medium' });
  const r = await pool.query(
    `SELECT p.name, COALESCE(array_agg(v.movie_id ORDER BY v.created_at) FILTER (WHERE v.movie_id IS NOT NULL), '{}') AS movie_ids,
            min(v.created_at) AS created_at, p.voted_updated_at AS updated_at
     FROM participants p LEFT JOIN votes v ON v.participant_id=p.id GROUP BY p.id ORDER BY p.created_at`
  );
  const title = Object.fromEntries(MOVIES.map((m) => [m.id, m.title]));
  const lines = [['Nombre', 'Peliculas elegidas', 'Fecha del voto', 'Ultima modificacion'].map(csvCell).join(',')];
  for (const x of r.rows)
    lines.push([x.name, x.movie_ids.map((m) => title[m]).join(' | '), x.created_at ? fmt.format(x.created_at) : '', x.updated_at ? fmt.format(x.updated_at) : ''].map(csvCell).join(','));
  lines.push('');
  lines.push(['Pelicula', 'Votos'].map(csvCell).join(','));
  const counts = {};
  r.rows.forEach((x) => x.movie_ids.forEach((m) => (counts[m] = (counts[m] || 0) + 1)));
  MOVIES.forEach((m) => lines.push([m.title, counts[m.id] || 0].map(csvCell).join(',')));
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="votos-cine-navideno.csv"' });
  res.send('﻿' + lines.join('\r\n'));
}));

app.use('/api', (_req, res) => res.status(404).json({ error: 'not_found' }));

// ---------- Frontend estático + Open Graph ----------
app.use(
  '/assets',
  express.static(path.join(DIST, 'assets'), { immutable: true, maxAge: '365d', fallthrough: true })
);
app.use('/posters', express.static(path.join(DIST, 'posters'), { maxAge: '30d' }));
app.use(express.static(DIST, { index: false, maxAge: '1h' }));

let indexHtml = null;
app.get('*', (req, res, next) => {
  if (req.method !== 'GET') return next();
  try {
    if (!indexHtml) indexHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
  } catch {
    return res.status(503).send('Aplicación en construcción');
  }
  const base = (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  res.set('Cache-Control', 'no-cache');
  res.type('html').send(indexHtml.replaceAll('__BASE_URL__', base));
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'server', message: 'Ocurrió un error. Inténtalo de nuevo.' });
});

await migrate();
app.listen(PORT, () => console.log(`Cine Navideño escuchando en :${PORT}`));
