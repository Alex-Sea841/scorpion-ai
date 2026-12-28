// Scorpion's server. Your keys live in Cloudflare Secrets, never in this file.
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
const PER_MINUTE = 20, PER_DAY = 200; // requests per person
const MAX_BODY = 20 * 1024 * 1024;
const hits = new Map(); // basic limit: Cloudflare can reset it at any time

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};
const fail = (status, message, code) => Response.json({ error: { message, status: code } }, { status, headers: cors });

function overLimit(who) {
  const now = Date.now();
  const list = (hits.get(who) || []).filter(t => now - t < 86400000);
  if (list.length >= PER_DAY || list.filter(t => now - t < 60000).length >= PER_MINUTE) return true;
  list.push(now);
  hits.set(who, list);
  return false;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'POST') return fail(405, 'Scorpion server is running.');
    const size = Number(request.headers.get('content-length'));
    if (!size || size > MAX_BODY) return fail(413, 'That message is too big.');
    if (overLimit(request.headers.get('CF-Connecting-IP'))) return fail(429, 'Too many messages. Try again later.', 'APP_LIMIT');

    const model = new URL(request.url).pathname.replace('/gemini/', '');
    if (!MODELS.includes(model)) return fail(404, 'Not found.');
    if (!env.GEMINI_KEY) return fail(401, 'The server has no GEMINI_KEY secret.');
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY.trim() },
        body: await request.text()
      });
      return new Response(await res.text(), { status: res.status, headers: { ...cors, 'Content-Type': 'application/json' } });
    } catch (e) {
      return fail(502, 'Server problem: ' + e.message);
    }
  }
};
