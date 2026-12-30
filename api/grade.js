// GradeLab's assistant server, for Vercel (or any host that runs a Node handler(req, res)).
// It holds the AI Pipe token in the AIPIPE_TOKEN environment variable, so the token never reaches the browser,
// sends only GradeLab's own prompt, and keeps visitors within simple limits.
//
// Settings (environment variables):
//   AIPIPE_TOKEN     required. Your AI Pipe token from https://aipipe.org/login. It lasts 7 days, then paste a new one.
//   PER_HOUR         requests one visitor may make in an hour (default 12; one "Ask" uses up to 2)
//   PER_DAY          requests for everyone together in a day, UTC (default 300)
//   ALLOWED_ORIGINS  comma-separated sites that may call it (default https://sujalpradhan.github.io)
//   MODEL            default gpt-5.4-mini
// The counts live in memory, so a restart of the server resets them. AI Pipe's own weekly budget on the token is the hard stop.
import {SYSTEM} from '../prompt.js';

const HOUR = 36e5, seen = new Map();
let today = {day: '', count: 0};
const num = (v, d) => Number.isFinite(+v) && +v > 0 ? +v : d;

/** Seconds until this visitor may ask again, or 0 if they may now. Counts the request when allowed. */
export function take(ip, now = Date.now(), perHour = num(process.env.PER_HOUR, 12), perDay = num(process.env.PER_DAY, 300)) {
  const day = new Date(now).toISOString().slice(0, 10);
  if (today.day !== day) today = {day, count: 0};
  if (today.count >= perDay) return {wait: Math.ceil((Date.parse(day) + 864e5 - now) / 1000), why: 'day'};
  const mine = (seen.get(ip) || []).filter(t => t > now - HOUR);
  if (mine.length >= perHour) return {wait: Math.ceil((mine[0] + HOUR - now) / 1000), why: 'hour'};
  mine.push(now); seen.set(ip, mine); today.count++;
  if (seen.size > 5000) for (const [k, v] of seen) if (!v.some(t => t > now - HOUR)) seen.delete(k);
  return {wait: 0};
}
export function resetLimits() { seen.clear(); today = {day: '', count: 0}; }

/** The request must look like one from GradeLab's page: some text and at most one JPEG still. */
export function check(body) {
  if (!body || typeof body !== 'object') return 'no body';
  if (typeof body.text !== 'string' || !body.text.trim() || body.text.length > 12000) return 'bad text';
  if (body.image != null && (typeof body.image !== 'string' || !body.image.startsWith('data:image/jpeg;base64,') || body.image.length > 3e6)) return 'bad image';
  return '';
}

/** Seconds since 1970 when an AI Pipe token stops working, or null if it does not say. */
export function expiry(token) {
  try { const p = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()); return typeof p.exp === 'number' ? p.exp : null; } catch { return null; }
}

const allowed = (origin, host) => {
  const list = (process.env.ALLOWED_ORIGINS || 'https://sujalpradhan.github.io').split(',').map(s => s.trim()).filter(Boolean);
  return list.includes(origin) || origin === `https://${host}` || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
};

export default async function handler(req, res) {
  const origin = req.headers.origin || '', send = (code, body) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)); };
  if (origin && allowed(origin, req.headers.host)) { res.setHeader('access-control-allow-origin', origin); res.setHeader('vary', 'origin'); res.setHeader('access-control-allow-headers', 'content-type'); res.setHeader('access-control-allow-methods', 'POST'); }
  if (req.method === 'OPTIONS') return send(204, {});
  if (req.method !== 'POST') return send(405, {error: 'post only'});
  // a page on this same host sends no Origin, only Sec-Fetch-Site; other callers must be a listed site
  const sameSite = !origin && req.headers['sec-fetch-site'] === 'same-origin';
  if (!sameSite && !(origin && allowed(origin, req.headers.host))) return send(403, {error: 'not from GradeLab'});
  const token = (process.env.AIPIPE_TOKEN || '').trim();
  if (!token) return send(503, {error: 'AIPIPE_TOKEN is not set', say: 'resting'});
  const exp = expiry(token);
  if (exp && exp * 1000 < Date.now()) return send(503, {error: 'AIPIPE_TOKEN has expired: paste a new one', say: 'resting'});
  let body = req.body;
  if (typeof body === 'string') try { body = JSON.parse(body); } catch { body = null; }
  const bad = check(body);
  if (bad) return send(400, {error: bad});
  const ip = String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || req.socket?.remoteAddress || '').split(',')[0].trim();
  const t = take(ip);
  if (t.wait) { res.setHeader('retry-after', String(t.wait)); return send(429, {error: 'limit: ' + t.why, say: t.why === 'day' ? 'busy' : 'limit'}); }
  const content = [{type: 'text', text: body.text}, ...(body.image ? [{type: 'image_url', image_url: {url: body.image}}] : [])];
  let r;
  try {
    r = await fetch('https://aipipe.org/openai/v1/chat/completions', {method: 'POST', headers: {'content-type': 'application/json', authorization: 'Bearer ' + token},
      body: JSON.stringify({model: process.env.MODEL || 'gpt-5.4-mini', response_format: {type: 'json_object'}, messages: [{role: 'system', content: SYSTEM}, {role: 'user', content}]})});
  } catch { return send(502, {error: 'AI Pipe could not be reached', say: 'resting'}); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 || r.status === 403) return send(503, {error: 'AI Pipe refused AIPIPE_TOKEN: it may have expired', say: 'resting'});
  if (r.status === 402 || r.status === 429) return send(429, {error: "AI Pipe budget or rate limit reached", say: 'busy'});
  if (!r.ok) return send(502, {error: 'AI Pipe answered ' + r.status, say: 'resting'});
  const text = j.choices?.[0]?.message?.content;
  return text ? send(200, {content: text}) : send(502, {error: 'empty answer', say: 'resting'});
}
