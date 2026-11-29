// Реферальний облік: хто прийшов за посиланням друга.
//   POST /api/ref {ref, v}  — новий відвідувач v прийшов за посиланням людини ref
//   GET  /api/ref?u=<id>    — скільки людей прийшло за посиланням u (без самого u)
// Зберігаємо лише випадкові id з браузера і хеші IP (sha256 з сіллю), ключі живуть 120 днів.
// База: Upstash Redis, підключений у Vercel → Storage (змінні KV_REST_API_URL / KV_REST_API_TOKEN).
import crypto from 'node:crypto';

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const SALT = process.env.REF_SALT || 'ration-builder-ref';
const TTL = 120 * 24 * 3600;
const ID = /^[a-z0-9]{6,16}$/;

async function redis(cmds) {
  const r = await fetch(URL_ + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: JSON.stringify(cmds) });
  if (!r.ok) throw new Error('redis ' + r.status);
  return (await r.json()).map((x) => x.result);
}
const ipHash = (req) => {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '';
  return crypto.createHash('sha256').update(SALT + ip).digest('hex').slice(0, 16);
};
async function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let s = ''; for await (const c of req) s += c; try { return JSON.parse(s || '{}'); } catch { return {}; }
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  if (!URL_ || !TOKEN) return res.status(503).json({ error: 'storage_not_configured' });
  try {
    if (req.method === 'POST') {
      const { ref, v } = await body(req);
      if (!ID.test(ref || '') || !ID.test(v || '') || ref === v) return res.status(400).json({ error: 'bad_id' });
      const h = ipHash(req);
      // Рахуємо унікальні пристрої (v) і окремо мережі (IP), щоб відсіяти «відкрив сам у іншому браузері».
      await redis([['SADD', `ref:v:${ref}`, v], ['SADD', `ref:ip:${ref}`, h], ['EXPIRE', `ref:v:${ref}`, TTL], ['EXPIRE', `ref:ip:${ref}`, TTL]]);
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'GET') {
      const u = String(req.query?.u || new URL(req.url, 'http://x').searchParams.get('u') || '');
      if (!ID.test(u)) return res.status(400).json({ error: 'bad_id' });
      const h = ipHash(req);
      const [, , diff, devices] = await redis([['SADD', `ref:own:${u}`, h], ['EXPIRE', `ref:own:${u}`, TTL], ['SDIFF', `ref:ip:${u}`, `ref:own:${u}`], ['SCARD', `ref:v:${u}`]]);
      // Друг зараховується, якщо прийшов з іншої мережі, ніж ті, з яких заходив сам запрошувач.
      return res.status(200).json({ n: (diff || []).length, devices: devices || 0 });
    }
    res.setHeader('allow', 'GET, POST');
    return res.status(405).json({ error: 'method' });
  } catch (e) {
    return res.status(502).json({ error: 'storage_error' });
  }
}
