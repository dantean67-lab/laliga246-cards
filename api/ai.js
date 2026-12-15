// AI helper for the card maker: reads 365 screenshots, turns news text into a card + post,
// and polishes post text. Runs on Vercel AI Gateway (OIDC auth, no API key in the repo).
// Every call needs the team code (env GALLERY_CODE) in the x-team-code header.
import { getVercelOidcToken } from '@vercel/oidc';

const MODEL = process.env.AI_MODEL || 'google/gemini-3-flash';
// Provider, first one configured wins:
// GROQ_API_KEY (free Groq key, same as Eitan's other apps) -> GEMINI_API_KEY -> Vercel AI Gateway (OIDC).
const GROQ = process.env.GROQ_API_KEY || '';
const GEMINI = process.env.GEMINI_API_KEY || '';
function provider(vision) {
  if (GROQ) return { name: 'groq', url: 'https://api.groq.com/openai/v1/chat/completions',
    model: vision ? (process.env.GROQ_VISION_MODEL || 'qwen/qwen3.6-27b') : (process.env.GROQ_TEXT_MODEL || 'openai/gpt-oss-120b') };
  if (GEMINI) return { name: 'google', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: process.env.GEMINI_MODEL || 'gemini-2.5-flash' };
  return { name: 'gateway', url: 'https://ai-gateway.vercel.sh/v1/chat/completions', model: MODEL };
}
async function llm(messages, maxTokens, vision = false) {
  const p = provider(vision);
  const key = p.name === 'groq' ? GROQ : p.name === 'google' ? GEMINI : await getVercelOidcToken();
  const extra = p.name === 'gateway' ? { reasoning: { effort: 'low' } }
    : p.name === 'google' ? { reasoning_effort: 'low' }
    : /gpt-oss/.test(p.model) ? { reasoning_effort: 'low' } : {};
  const r = await fetch(p.url, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: p.model, temperature: 0.3, max_tokens: maxTokens, ...extra, messages }),
  });
  const text = await r.text();
  let data = null; try { data = JSON.parse(text) } catch (e) {}
  const err = r.ok ? '' : (/customer_verification|credit card/i.test(text) ? 'setup' : r.status === 401 ? 'setup' : r.status === 402 || r.status === 429 || /credit|quota|rate limit|exhaust/i.test(text) ? 'credits' : 'ai');
  const out = String(data?.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  return { ok: r.ok, status: r.status, via: p.name, model: p.model, err, text: out, raw: r.ok ? '' : text.slice(0, 300) };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}

function allowed(request) {
  const want = process.env.GALLERY_CODE || '';
  const got = (request.headers.get('x-team-code') || '').trim();
  if (!want || got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

function parse(text) {
  const t = String(text || '').replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(t) } catch (e) {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)) } catch (e) {} }
  return null;
}

// Health check for the team: GET /api/ai?code=<team code> asks the model for one word.
export async function GET(request) {
  const code = new URL(request.url).searchParams.get('code') || '';
  const fake = new Request(request.url, { headers: { 'x-team-code': code } });
  if (!allowed(fake)) return json({ error: 'code' }, 401);
  try {
    const r = await llm([{ role: 'user', content: 'Reply with the single word: מוכן' }], 400);
    return json({ status: r.status, model: r.model, via: r.via, reply: r.ok ? r.text : r.raw, err: r.err }, r.ok ? 200 : 502);
  } catch (e) { return json({ error: String(e).slice(0, 200) }, 500) }
}

export async function POST(request) {
  if (!allowed(request)) return json({ error: 'code' }, 401);
  let body;
  try { body = await request.json() } catch (e) { return json({ error: 'bad request' }, 400) }
  const task = body.task;
  if (!TASKS[task]) return json({ error: 'bad task' }, 400);
  const images = (Array.isArray(body.images) ? body.images : []).filter(u => typeof u === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(u)).slice(0, 3);
  if (task === 'shot' && !images.length) return json({ error: 'no image' }, 400);
  const text = String(body.text || '').slice(0, 8000);
  if (task !== 'shot' && !text.trim()) return json({ error: 'no text' }, 400);

  const content = [{ type: 'text', text: TASKS[task] + (text ? `\n\n---\n${text}` : '') }];
  images.forEach(url => content.push({ type: 'image_url', image_url: { url } }));

  let res;
  try { res = await llm([{ role: 'system', content: STYLE }, { role: 'user', content }], 3000, images.length > 0) } catch (e) { console.error('ai', e); return json({ error: 'ai' }, 502) }
  if (!res.ok) { console.error('ai', res.status, res.raw); return json({ error: res.err }, 502) }
  const out = parse(res.text);
  if (!out) return json({ error: 'parse' }, 502);
  return json({ ok: true, result: out });
}
