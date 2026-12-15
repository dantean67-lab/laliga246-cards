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

const GLOSSARY = `How to read 365Scores screens (Hebrew app):
- Menu and tab labels are NOT news: משחק, באזז, המלצות, פרטים, הרכבים, חיסורים, סטטיסטיקה, ראש בראש, טבלה. Ignore them.
- "חיסורים" or "לא ישחקו" = the players listed below will NOT play in the upcoming match (usually injured). A post about it lists every player by name, exactly as written.
- "הופעות (15/17)", "שערים (12)", "בישולים (11)" are the player's season stats; "מלך הבישולים" = top assister.
- "הסטט' נלקחו מהלה ליגה" is only a footnote saying the stats come from La Liga. Ignore it.
- A countdown like 8:25:02 is the time left until kick-off.
- Two team names or crests at the top = the upcoming match between them.
Write ONLY what the text says. Never claim anything about leagues, titles, transfers, sackings or bans unless those exact words appear. If the text is unclear, keep the post short and factual.`;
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
 "transcript": "EVERY line of text visible in the screenshot, copied exactly as written (same language and letters), top to bottom, one per line. No explanations."}
- kind "goal": the screen announces a goal or the score changed during a live match; describe the newest goal in "goal".
- kind "final": the match is over; list every scorer in "scorers".
- kind "lineup" ONLY when the screen shows a starting eleven placed on a pitch in a formation (11 players in rows). A list of injured, suspended or missing players is NOT a lineup.
- kind "news": anything else worth a post: missing or injured players, standings, stats, a transfer, a quote, an announcement. Leave the match fields empty unless the screen shows them; "transcript" matters most here.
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
  if (new URL(request.url).searchParams.get('vision')) {
    const img = 'data:image/png;base64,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';
    const r = await llm([{ role: 'user', content: [{ type: 'text', text: 'Copy every line of text in this image exactly, nothing else.' }, { type: 'image_url', image_url: { url: img } }] }], 300, true);
    return json({ model: r.model, via: r.via, status: r.status, reply: r.ok ? r.text : r.raw });
  }
  if (GROQ && new URL(request.url).searchParams.get('search')) {
    const t0 = Date.now();
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${GROQ}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', reasoning_effort: 'low', max_tokens: 1500, tools: [{ type: 'browser_search' }], tool_choice: 'required',
        messages: [{ role: 'user', content: 'Search the web: what was the score of the most recent Copa del Rey match of FC Barcelona, and who scored? Answer in one short Hebrew sentence and give the date and the source site.' }] }) });
    const d = await r.json().catch(() => ({}));
    return json({ status: r.status, ms: Date.now() - t0, reply: d?.choices?.[0]?.message?.content || '', tools: (d?.choices?.[0]?.message?.executed_tools || []).length, err: r.ok ? '' : JSON.stringify(d).slice(0, 400) });
  }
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
  const transcript = String(out.transcript || out.facts || '').trim();
  if (task === 'shot' && (out.kind === 'news' || out.kind === 'other' || !out.kind)) {
    if (transcript.replace(/\s/g, '').length < 15) return json({ error: 'unreadable' }, 422);
    try {
      const w = await llm([{ role: 'system', content: STYLE }, { role: 'user', content: TASKS.news + `\n\n${GLOSSARY}\n\n---\nThe exact text that appears on the 365Scores screen, line by line:\n${transcript}` }], 2500);
      const news = w.ok ? parse(w.text) : null;
      if (news) { out.kind = 'news'; out.news = news }
    } catch (e) { console.error('ai news step', e) }
  }
  return json({ ok: true, result: out });
}
