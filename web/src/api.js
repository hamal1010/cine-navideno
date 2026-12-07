export const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  del: (k) => { try { localStorage.removeItem(k); } catch {} },
};

export async function api(path, { method = 'GET', body, admin } = {}) {
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  const voter = store.get('cn_voter');
  if (voter) headers['x-voter'] = voter;
  if (admin) headers.Authorization = `Bearer ${admin}`;
  let res;
  try {
    res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw Object.assign(new Error('Sin conexión. Revisa tu internet e inténtalo de nuevo.'), { code: 'network' });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || 'Ocurrió un error. Inténtalo de nuevo.'), { code: data.error, status: res.status });
  return data;
}
