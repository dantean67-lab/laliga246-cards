// AI helper for the card maker: reads 365 screenshots, turns news text into a card + post,
// and polishes post text. Runs on Vercel AI Gateway (OIDC auth, no API key in the repo).
// Every call needs the team code (env GALLERY_CODE) in the x-team-code header.
import { getVercelOidcToken } from '@vercel/oidc';

const MODEL = process.env.AI_MODEL || 'google/gemini-3-flash';
// Provider, first one configured wins:
// GROQ_API_KEY (free Groq key, same as Eitan's other apps) -> GEMINI_API_KEY -> Vercel AI Gateway (OIDC).
const GROQ = process.env.GROQ_API_KEY || '';
const GEMINI = process.env.GEMINI_API_KEY || '';
let visionModel = 'qwen/qwen3.8-27b';
// Groq renames models often: when the vision model is gone, pick the newest qwen model it lists.
async function refreshVisionModel() {
  try {
    const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { authorization: `Bearer ${GROQ}` } });
    const ids = ((await r.json()).data || []).map(m => m.id).filter(id => /qwen|llama-4|vision|scout|maverick/i.test(id)).sort().reverse();
    if (ids[0]) { visionModel = ids.find(i => /qwen/i.test(i)) || ids[0]; return true }
  } catch (e) {}
  return false;
}
function provider(vision) {
  if (GROQ) return { name: 'groq', url: 'https://api.groq.com/openai/v1/chat/completions',
    model: vision ? (process.env.GROQ_VISION_MODEL || visionModel) : (process.env.GROQ_TEXT_MODEL || 'openai/gpt-oss-120b') };
  if (GEMINI) return { name: 'google', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: process.env.GEMINI_MODEL || 'gemini-2.5-flash' };
  return { name: 'gateway', url: 'https://ai-gateway.vercel.sh/v1/chat/completions', model: MODEL };
}
async function llm(messages, maxTokens, vision = false, retry = true) {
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
  if (!r.ok && retry && vision && p.name === 'groq' && /model_not_found|does not exist/i.test(text) && !process.env.GROQ_VISION_MODEL && await refreshVisionModel()) return llm(messages, maxTokens, vision, false);
  const out = String(data?.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  return { ok: r.ok, status: r.status, via: p.name, model: p.model, err, text: out, raw: r.ok ? '' : text.slice(0, 300) };
}

const LINK = 'https://whatsapp.com/channel/0029Vb6BUM39xVJbDG2nGo1w';

const STYLE = `You write for "לה ליגה 24/6", a Hebrew WhatsApp channel about La Liga and Spanish clubs in Europe.
Hebrew style rules (follow every one):
- Simple, short Hebrew. Neutral tone, not a fan of any club.
- Club names in full: אתלטיקו מדריד, אתלטיק בילבאו, דפורטיבו לה קורוניה, ראיו וייקאנו, רסינג סנטנדר, ריאל סוסיאדד, ריאל בטיס, סלטה ויגו.
- Agreed spellings: ויאריאל, ימאל, רפיניה, גרימלדו, קאנג־אין לי, חוליאן אלברס, הנצ'קו, קוקורייה, מארק רוקה, קרלוס אספי.
- Minutes in words: "בדקה 15", never 15'. Two goals = "צמד" (never x2), three = "שלושער".
- Scores: "ברצלונה 2 – 1 ריאל מדריד" (team, its goals, en dash, other goals, other team). Never 2:1.
- Never use the 📅 emoji. Use ⏰ or 🗓️ for times. Times are Israel time.
- Quotes are paraphrased without quote marks.
- "ה־VAR" with a maqaf and no space.
- NEVER invent facts, numbers, minutes or names. Use only what the input shows. If the source says something is not official, write "לפי הדיווחים".
- A post: first line is an emoji and a *bold* headline. Then 2-5 short paragraphs, each starting with an emoji, separated by blank lines. WhatsApp bold is *text*. An asterisk is never glued to a Hebrew prefix letter (write *לברצלונה* or ל־ברצלונה without bold, never ל*ברצלונה*).
- The post ALWAYS ends with: a blank line, a bold question to the followers ending with " 🤔", a blank line, "📲 לה ליגה 24/6:", a new line, ${LINK}`;

const TASKS = {
  shot: `Read the attached screenshot(s) from the 365Scores app (usually Hebrew, right-to-left) and return ONLY a JSON object.
In Hebrew 365 screens the HOME team is on the RIGHT side of the header and the AWAY team on the LEFT; each score digit sits next to its team.
JSON shape:
{"kind": "goal" | "final" | "lineup" | "results" | "fixtures" | "news",
 "home": "home team in Hebrew", "away": "away team in Hebrew", "home_en": "home team in English", "away_en": "away team in English",
 "hs": home goals or null, "as": away goals or null,
 "goal": {"side": "home" | "away", "scorer": "Hebrew surname as shown", "minute": "23" or "90+2", "pen": true/false, "assist": "Hebrew name or empty"},
 "scorers": {"home": ["name, בדקה 23"], "away": []},
 "lineup": {"team": "home" | "away", "formation": "4-3-3", "captain": "shirt number of the player marked C, or empty",
            "rows": [[{"n": "1", "name": "goalkeeper"}], [defenders...], [midfielders...], [attackers...]]},
 "rows": [{"home": "", "away": "", "hs": null, "as": null, "time": "22:00"}],
 "title": "short Hebrew title for the card, or empty",
 "facts": "for kind news: everything the screen shows, as short Hebrew lines (teams, players and the reason each is missing, numbers, dates). Nothing invented."}
- kind "goal": the screen announces a goal or the score changed during a live match; describe the newest goal in "goal".
- kind "final": the match is over; list every scorer in "scorers".
- kind "lineup" ONLY when the screen shows a starting eleven placed on a pitch in a formation (11 players in rows). A list of injured, suspended or missing players is NOT a lineup.
- kind "news": anything else worth a post: missing or injured players, standings, stats, a transfer, a quote, an announcement. Fill "facts" and leave the match fields empty unless the screen shows them.
- lineup details: "rows" go from the goalkeeper (first) to the attack (last); inside each row list the players from LEFT to RIGHT exactly as they appear on the screen. Use the Hebrew names as shown. Several screenshots may show each team; then return the first team here and also add "lineup2" with the other team in the same shape.
- kind "results" or "fixtures": a list of matches.
Write every name in Hebrew letters only, the way Israeli sports sites write it (ימאל, רפיניה, דה יונג). Never output Arabic letters.
Leave out fields you cannot read. Do not guess names or minutes.`,
  news: `Turn the news text below (any language, maybe a post from another channel) into a card and a ready post for the channel. Return ONLY a JSON object:
{"title": "headline for the card, up to 34 characters", "sub": "one line under it, up to 55 characters", "pill": "small tag like רשמי or לפי הדיווחים, up to 18 characters",
 "team": "the main club in Hebrew, or empty", "team_en": "the main club in English, or empty", "post": "the full post"}
Keep only facts from the text. If the text is a rumour, say "לפי הדיווחים".`,
  post: `Rewrite the draft post below into a better post for the channel, using only its facts plus the admin's notes. Keep scores, names and minutes exactly. Return ONLY a JSON object: {"post": "the full post"}`,
};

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
  if (GROQ && new URL(request.url).searchParams.get('models')) {
    const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { authorization: `Bearer ${GROQ}` } });
    const d = await r.json().catch(() => ({}));
    return json({ status: r.status, models: (d.data || []).map(m => m.id).sort() });
  }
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
  if (task === 'shot' && (out.kind === 'news' || out.kind === 'other' || !out.kind) && (out.facts || out.title)) {
    const facts = [out.title, out.facts, out.home && `קבוצה: ${out.home}`, out.away && `יריבה: ${out.away}`].filter(Boolean).join('\n');
    try {
      const w = await llm([{ role: 'system', content: STYLE }, { role: 'user', content: TASKS.news + `\n\n---\nמידע מצילום מסך של אפליקציית 365:\n${facts}` }], 2500);
      const news = w.ok ? parse(w.text) : null;
      if (news) { out.kind = 'news'; out.news = news }
    } catch (e) { console.error('ai news step', e) }
  }
  return json({ ok: true, result: out });
}
