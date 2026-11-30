// Повні кроки приготування для тих, хто вже запросив друга.
//   GET /api/steps?u=<id>&t=<токен з /api/ref>
import { createRequire } from 'node:module';
import { ready, verify, query } from './_lib.js';

const STEPS = createRequire(import.meta.url)('../data/steps.json');

export default function handler(req, res) {
  res.setHeader('cache-control', 'private, no-store');
  if (!ready()) return res.status(503).json({ error: 'storage_not_configured' });
  if (!verify(query(req, 'u'), query(req, 't'))) return res.status(403).json({ error: 'locked' });
  return res.status(200).json(STEPS);
}
