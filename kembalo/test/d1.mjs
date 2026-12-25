// D1's interface on top of Node's own SQLite, so tests run on the same kind of database as the real thing.
import { DatabaseSync } from 'node:sqlite'; import { readFileSync } from 'node:fs';
export function fakeD1() {
  const d = new DatabaseSync(':memory:'); d.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const go = (q, a) => { const st = d.prepare(q), num = /\?\d/.test(q); const args = num ? [Object.fromEntries(a.map((v, i) => ['?' + (i + 1), v]))] : a;
    if (/^\s*(SELECT|WITH)|RETURNING/i.test(q)) return { results: st.all(...args).map(r => ({ ...r })), meta: { changes: 0 } }; return { results: [], meta: { changes: Number(st.run(...args).changes) } }; };
  const mk = (q, a = []) => ({ q, a, bind: (...b) => mk(q, b.map(v => v === undefined ? (() => { throw new Error('undefined bind: ' + q); })() : typeof v === 'boolean' ? +v : v)), all: async () => go(q, a), run: async () => go(q, a), first: async () => go(q, a).results[0] ?? null });
  return { raw: d, prepare: q => mk(q), batch: async l => { d.exec('BEGIN'); try { const r = l.map(x => go(x.q, x.a)); d.exec('COMMIT'); return r; } catch (e) { d.exec('ROLLBACK'); throw e; } } };
}
