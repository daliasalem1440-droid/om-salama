const crypto = require('crypto');
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const ADMIN = process.env.ADMIN_PASSWORD || 'salama1447';
const KEY = 'idpd:responses';

async function redis(cmd) {
  const r = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  if (!r.ok) throw new Error('redis ' + r.status);
  return (await r.json()).result;
}

function isAdmin(req) {
  const given = Buffer.from(String(req.headers['x-admin-password'] || ''));
  const real = Buffer.from(ADMIN);
  return given.length === real.length && crypto.timingSafeEqual(given, real);
}

const str = (v, n) => String(v ?? '').trim().slice(0, n);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!URL_ || !TOKEN) return res.status(503).json({ error: 'storage not configured' });
  try {
    if (req.method === 'POST') {
      let b = req.body;
      if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = null; } }
      if (!b || typeof b !== 'object') return res.status(400).json({ error: 'bad body' });
      const total = Math.min(20, Math.max(1, parseInt(b.total, 10) || 6));
      const item = {
        name: str(b.name, 80), role: str(b.role, 30), cls: str(b.cls, 40),
        score: Math.min(total, Math.max(0, parseInt(b.score, 10) || 0)), total,
        ans: (Array.isArray(b.ans) ? b.ans : []).slice(0, 20).map(x => (x === 1 ? 1 : 0)),
        t: Date.now(),
      };
      if (!item.name) return res.status(400).json({ error: 'name required' });
      await redis(['RPUSH', KEY, JSON.stringify(item)]);
      return res.status(201).json({ ok: true });
    }
    if (!isAdmin(req)) return res.status(401).json({ error: 'unauthorized' });
    if (req.method === 'GET') {
      const raw = (await redis(['LRANGE', KEY, '0', '-1'])) || [];
      const items = raw.map(x => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean);
      return res.status(200).json({ items });
    }
    if (req.method === 'DELETE') {
      await redis(['DEL', KEY]);
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: 'server error' });
  }
};
