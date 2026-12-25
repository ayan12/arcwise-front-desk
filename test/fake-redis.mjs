// In-memory stand-in for the database, for tests and local runs.
export function fakeRedis() {
  const db = new Map(), H = k => { if (!db.has(k)) db.set(k, new Map()); return db.get(k); }, A = k => { if (!db.has(k)) db.set(k, []); return db.get(k); };
  const run = ([c, k, ...a]) => {
    if (c === 'GET') return db.get(k) ?? null;
    if (c === 'SET') { if (a.includes('NX') && db.has(k)) return null; db.set(k, a[0]); return 'OK'; }
    if (c === 'DEL') return [k, ...a].reduce((n, x) => n + db.delete(x), 0);
    if (c === 'INCR') { const n = Number(db.get(k) || 0) + 1; db.set(k, String(n)); return n; }
    if (c === 'EXPIRE') return db.has(k) ? 1 : 0;
    if (c === 'HSET') { for (let i = 0; i < a.length; i += 2) H(k).set(a[i], a[i + 1]); return 1; }
    if (c === 'HSETNX') { if (H(k).has(a[0])) return 0; H(k).set(a[0], a[1]); return 1; }
    if (c === 'HGET') return db.get(k)?.get(a[0]) ?? null;
    if (c === 'HGETALL') return [...(db.get(k) || new Map())].flat();
    if (c === 'HDEL') return db.get(k)?.delete(a[0]) ? 1 : 0;
    if (c === 'LPUSH') { A(k).unshift(...a.reverse()); return 1; }
    if (c === 'RPUSH') { A(k).push(...a); return 1; }
    if (c === 'LTRIM') { db.set(k, A(k).slice(+a[0], +a[1] + 1 || undefined)); return 'OK'; }
    if (c === 'LRANGE') return (db.get(k) || []).slice(+a[0], +a[1] + 1 || undefined);
    throw new Error('fake redis: ' + c);
  };
  return { db, fetch: async (_, o) => Response.json(JSON.parse(o.body).map(c => ({ result: run(c) }))) };
}
