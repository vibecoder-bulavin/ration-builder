// Повні кроки приготування для тих, хто вже запросив друга.
//   GET /api/steps?u=<id>&t=<токен з /api/ref>
import fs from 'node:fs';
import path from 'node:path';
import { ready, verify, query } from './_lib.js';

// data/steps.json додається до функції через vercel.json → functions.includeFiles
let STEPS = null;
const load = () => STEPS || (STEPS = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'steps.json'), 'utf8')));

export default function handler(req, res) {
  res.setHeader('cache-control', 'private, no-store');
  if (!ready()) return res.status(503).json({ error: 'storage_not_configured' });
  if (!verify(query(req, 'u'), query(req, 't'))) return res.status(403).json({ error: 'locked' });
  try { return res.status(200).json(load()); } catch (e) { return res.status(500).json({ error: 'steps_unavailable' }); }
}
