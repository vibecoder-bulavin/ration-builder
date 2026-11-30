// Спільне для /api/ref і /api/steps. Файли з «_» Vercel не публікує як окремі адреси.
import crypto from 'node:crypto';

export const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
export const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
// Секрет для підпису токенів: окремий REF_SECRET або, якщо його немає, похідний від ключа бази (він і так секретний).
const SECRET = process.env.REF_SECRET || (KV_TOKEN ? crypto.createHash('sha256').update('ration-ref:' + KV_TOKEN).digest('hex') : '');
export const ID = /^[a-z0-9]{6,16}$/;
export const ready = () => !!(KV_URL && KV_TOKEN && SECRET);

export async function redis(cmds) {
  const r = await fetch(KV_URL + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + KV_TOKEN, 'content-type': 'application/json' }, body: JSON.stringify(cmds) });
  if (!r.ok) throw new Error('redis ' + r.status);
  return (await r.json()).map((x) => x.result);
}
export const sign = (u) => crypto.createHmac('sha256', SECRET).update('unlock:' + u).digest('base64url').slice(0, 22);
export const verify = (u, t) => { if (!SECRET || !ID.test(u || '') || typeof t !== 'string' || t.length !== 22) return false; const a = Buffer.from(sign(u)), b = Buffer.from(t); return a.length === b.length && crypto.timingSafeEqual(a, b); };
export const ipHash = (req) => {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '';
  return crypto.createHash('sha256').update((process.env.REF_SALT || 'ration-builder-ref') + ip).digest('hex').slice(0, 16);
};
export const query = (req, k) => String((req.query && req.query[k]) || new URL(req.url, 'http://x').searchParams.get(k) || '');
export async function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let s = ''; for await (const c of req) s += c; try { return JSON.parse(s || '{}'); } catch { return {}; }
}
