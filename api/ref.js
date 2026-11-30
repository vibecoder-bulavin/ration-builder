// Реферальний облік.
//   GET  /api/ref?u=<id>    — запрошувач питає, чи прийшов хтось за його посиланням. Якщо так, отримує токен для /api/steps.
//   POST /api/ref {ref, v}  — новий відвідувач v, який прийшов за посиланням ref і справді спробував сервіс.
// Зберігаємо лише випадкові id з браузера і хеші IP (sha256 з сіллю). Ключі живуть 120 днів.
// Захист від накруток:
//  - зараховується лише id, який сам хоч раз відкривав сайт (є ref:own:<id>), випадкові id відкидаються;
//  - друг з тієї ж мережі (IP), з якої заходив запрошувач, не рахується;
//  - з однієї IP-адреси не більше 5 зарахувань на добу, кожен пристрій зараховується лише один раз за все життя.
import { ready, redis, sign, ipHash, query, body, ID } from './_lib.js';

const TTL = 120 * 24 * 3600;

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  if (!ready()) return res.status(503).json({ error: 'storage_not_configured' });
  try {
    if (req.method === 'POST') {
      const { ref, v } = await body(req);
      if (!ID.test(ref || '') || !ID.test(v || '') || ref === v) return res.status(400).json({ error: 'bad_id' });
      const h = ipHash(req);
      const [own, rl, used] = await redis([['EXISTS', `ref:own:${ref}`], ['INCR', `ref:rl:${h}`], ['SISMEMBER', 'ref:visitors', v], ['EXPIRE', `ref:rl:${h}`, 86400]]);
      if (!own) return res.status(404).json({ error: 'unknown_ref' });
      if (rl > 5) return res.status(429).json({ error: 'rate_limited' });
      if (used) return res.status(200).json({ ok: true, dup: true });
      await redis([['SADD', 'ref:visitors', v], ['SADD', `ref:v:${ref}`, v], ['SADD', `ref:ip:${ref}`, h], ['EXPIRE', `ref:v:${ref}`, TTL], ['EXPIRE', `ref:ip:${ref}`, TTL]]);
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'GET') {
      const u = query(req, 'u');
      if (!ID.test(u)) return res.status(400).json({ error: 'bad_id' });
      const h = ipHash(req);
      const [, , diff] = await redis([['SADD', `ref:own:${u}`, h], ['EXPIRE', `ref:own:${u}`, TTL], ['SDIFF', `ref:ip:${u}`, `ref:own:${u}`]]);
      const n = (diff || []).length;
      return res.status(200).json(n > 0 ? { n, t: sign(u) } : { n: 0 });
    }
    res.setHeader('allow', 'GET, POST');
    return res.status(405).json({ error: 'method' });
  } catch (e) {
    return res.status(502).json({ error: 'storage_error' });
  }
}
