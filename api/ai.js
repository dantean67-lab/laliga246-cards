// AI engine for the card maker (Groq, free key in GROQ_API_KEY).
// Screenshots: a vision model copies the text exactly, then a reasoning model decides what it means.
// Web search (Groq browser_search on gpt-oss-120b): "what's new", fact checks, filling in details.
// Every call needs the team code (env GALLERY_CODE) in the x-team-code header.
import { getVercelOidcToken } from '@vercel/oidc';
import { put, list } from '@vercel/blob';

const GROQ = process.env.GROQ_API_KEY || '';
const GEMINI = process.env.GEMINI_API_KEY || '';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const TEXT_MODEL = process.env.GROQ_TEXT_MODEL || 'openai/gpt-oss-120b';
const SEARCH_MODEL = process.env.GROQ_SEARCH_MODEL || 'openai/gpt-oss-20b';
// Each Groq model has its own free per-minute budget: when one is busy, the other gpt-oss model takes over.
const OTHER = m => m === 'openai/gpt-oss-120b' ? 'openai/gpt-oss-20b' : m === 'openai/gpt-oss-20b' ? 'openai/gpt-oss-120b' : '';
let visionModel = 'qwen/qwen3.8-27b';
const PROBE_IMG = 'data:image/png;base64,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';

// Groq renames models often: when the vision model is gone, pick the newest qwen model it lists.
async function refreshVisionModel() {
  try {
    const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { authorization: `Bearer ${GROQ}` } });
    const ids = ((await r.json()).data || []).map(m => m.id).filter(id => /qwen|llama-4|vision|scout|maverick/i.test(id)).sort().reverse();
    if (ids[0]) { visionModel = ids.find(i => /qwen/i.test(i)) || ids[0]; return true }
  } catch (e) {}
  return false;
}
// Google retires model names and some are closed to new keys: unless GEMINI_MODEL is set, take the newest
// "flash" model the key lists (then the "flash-lite" ones), and move on to the next one when Google refuses a model.
let geminiModel = process.env.GEMINI_MODEL || '';
let gList = null, gCool = 0; const gBad = new Set();  // gCool: after Google failed, skip it for 2 minutes so the backup answers fast
const GONE = /not.?found|no longer available|not supported|deprecat|retired|limit: 0\b|is not available/i;
async function geminiList() {
  if (gList && gList.length) return gList;
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/models', { headers: { authorization: `Bearer ${GEMINI}` }, signal: AbortSignal.timeout(8000) });
    const ids = ((await r.json()).data || []).map(m => String(m.id).replace(/^models\//, ''));
    const ver = id => parseFloat((id.match(/^gemini-([\d.]+)-/) || [])[1] || 0);
    const by = re => ids.filter(id => re.test(id)).sort((a, b) => ver(b) - ver(a));
    gList = [...by(/^gemini-[\d.]+-flash$/), ...by(/^gemini-[\d.]+-flash-lite$/)];
  } catch (e) { gList = [] }
  return gList;
}
async function pickGemini() {
  if (process.env.GEMINI_MODEL) return false;
  if (geminiModel) gBad.add(geminiModel);
  const next = (await geminiList()).find(id => !gBad.has(id)) || (!gBad.has('gemini-3.5-flash-lite') && !gList.length ? 'gemini-3.5-flash-lite' : '');
  if (next) { geminiModel = next; return true }
  return false;
}
const GOOGLE = () => ({ name: 'google', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: geminiModel });
function provider(vision, noGoogle) {
  // With a free Gemini key, Gemini reads screenshots and writes Hebrew far better than the free Groq models: it goes first, Groq is the backup.
  if (GEMINI && !noGoogle && Date.now() > gCool) return GOOGLE();
  if (GROQ) return { name: 'groq', url: GROQ_URL, model: vision ? (process.env.GROQ_VISION_MODEL || visionModel) : TEXT_MODEL };
  if (GEMINI) return GOOGLE();
  return { name: 'gateway', url: 'https://ai-gateway.vercel.sh/v1/chat/completions', model: process.env.AI_MODEL || 'google/gemini-3-flash' };
}
const errOf = (r, text) => r.ok ? '' : (/customer_verification|credit card/i.test(text) || r.status === 401 ? 'setup'
  : /per day|\(TPD\)|\(RPD\)/i.test(text) ? 'quota'
  : r.status === 402 || r.status === 413 || r.status === 429 || /credit|quota|rate.?limit|exhaust|too large|tokens per/i.test(text) ? 'busy' : 'ai');
const clean = t => String(t || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/【[^】]*】/g, '').trim();

const sleep = ms => new Promise(r => setTimeout(r, ms));
// Groq free tier: on 429 wait what it asks (up to 15s) and try once more.
async function post429(url, init, maxWait = 8, limit = 25000) {
  const go = async () => { try { return await fetch(url, { ...init, signal: AbortSignal.timeout(limit) }) } catch (e) { return new Response(JSON.stringify({ error: { message: 'timeout: no answer in time' } }), { status: 504 }) } };
  let r = await go();
  if (r.status === 429) {
    const t = await r.clone().text();
    if (/limit: 0\b/.test(t)) return r;  // this model has no free quota at all: waiting won't help
    const sec = Number(r.headers.get('retry-after')) || Number((t.match(/try again in ([\d.]+)s/i) || [])[1]) || 6;
    if (sec <= maxWait) { await sleep(sec * 1000 + 300); r = await go() }
  }
  return r;
}
async function llm(messages, { maxTokens = 2500, vision = false, effort = 'low', json = false, retry = true, model = '', noGoogle = false, gTry = 0, gAlt = '' } = {}) {
  if (GEMINI && !noGoogle && !geminiModel) await pickGemini();
  const p = provider(vision, noGoogle); if (gAlt && p.name === 'google') p.model = gAlt; if (model && p.name === 'groq') p.model = model;
  const key = p.name === 'groq' ? GROQ : p.name === 'google' ? GEMINI : await getVercelOidcToken();
  const extra = p.name === 'gateway' ? { reasoning: { effort } } : /gpt-oss/.test(p.model) || p.name === 'google' ? { reasoning_effort: effort } : {};
  if (json && p.name === 'groq' && /gpt-oss/.test(p.model)) extra.response_format = { type: 'json_object' };
  // The screenshot reader has no second model on Groq, so it may wait longer for its per-minute budget.
  const r = await post429(p.url, {
    method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: p.model, temperature: vision ? 0 : 0.3, max_tokens: p.name === 'google' ? maxTokens + 2048 : maxTokens, ...extra, messages }),
  }, vision ? 30 : 15, p.name === 'google' ? (gTry ? 15000 : 30000) : 22000);
  const text = await r.text();
  let data = null; try { data = JSON.parse(text) } catch (e) {}
  if (!r.ok) console.error('llm', p.name, p.model, r.status, text.slice(0, 300));
  // JSON mode fails when the answer is cut off: try once more without it (the parser handles plain text).
  if (!r.ok && retry && json && /json_validate_failed/.test(text)) return llm(messages, { maxTokens, vision, effort: 'low', json: false, retry: false, model: p.name === 'groq' ? p.model : '', noGoogle });
  if (!r.ok && p.name === 'google' && GONE.test(text) && gTry < 3 && await pickGemini()) return llm(messages, { maxTokens, vision, effort, json, retry, noGoogle, gTry: gTry + 1 });
  // A model that is overloaded right now (503 "high demand"): try the next Gemini model for this call, keep ours for later calls.
  if (!r.ok && p.name === 'google' && (r.status === 503 || /high demand|overloaded|UNAVAILABLE/.test(text)) && gTry < 2) {
    const ls = (await geminiList()).filter(id => !gBad.has(id) && id !== p.model);
    const alt = gTry === 0 ? ls.find(id => /-lite$/.test(id)) || ls[0] : ls.find(id => !/-lite$/.test(id) && id !== geminiModel);
    if (alt) return llm(messages, { maxTokens, vision, effort, json, retry, noGoogle, gTry: gTry + 1, gAlt: alt });
  }
  if (!r.ok && p.name === 'google' && GROQ) { if (r.status >= 500 || r.status === 429) gCool = Date.now() + 120000; return llm(messages, { maxTokens: vision ? 1000 : maxTokens, vision, effort, json, retry, noGoogle: true }); }
  if (!r.ok && retry && vision && p.name === 'groq' && /model_not_found|does not exist|decommission/i.test(text) && !process.env.GROQ_VISION_MODEL && await refreshVisionModel())
    return llm(messages, { maxTokens, vision, effort, json, retry: false });
  if (!r.ok && retry && !vision && p.name === 'groq' && /busy|quota/.test(errOf(r, text)) && OTHER(p.model)) return llm(messages, { maxTokens, vision, effort, json, retry: false, model: OTHER(p.model) });
  return { ok: r.ok, status: r.status, via: p.name, model: p.model, err: errOf(r, text), text: clean(data?.choices?.[0]?.message?.content), raw: r.ok ? '' : text.slice(0, 300) };
}

// One web-search call (Groq runs the searches itself). Returns the model's final text.
async function web(prompt, maxTokens = 3000, model = SEARCH_MODEL, retry = true, { ms = 45000, effort = 'medium', sys = '' } = {}) {
  if (!GROQ) return { ok: false, err: 'setup', text: '' };
  const t0 = Date.now(), ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
  let r;
  try { r = await post429(GROQ_URL, {
    method: 'POST', signal: ctl.signal, headers: { authorization: `Bearer ${GROQ}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model, reasoning_effort: effort, max_tokens: maxTokens, tools: [{ type: 'browser_search' }], tool_choice: 'required', messages: [...(sys ? [{ role: 'system', content: sys }] : []), { role: 'user', content: prompt }] }),
  }) } catch (e) { clearTimeout(timer); return { ok: false, err: 'slow', text: '' } }
  const text = await r.text().catch(() => ''); clearTimeout(timer);
  let data = null; try { data = JSON.parse(text) } catch (e) {}
  if (!r.ok) console.error('web', model, r.status, text.slice(0, 300));
  if (!r.ok && retry && (errOf(r, text) === 'busy' || errOf(r, text) === 'quota') && OTHER(model)) return web(prompt, maxTokens, OTHER(model), false, { ms: Math.max(8000, ms - (Date.now() - t0) - 1000), effort, sys });
  return { ok: r.ok, err: errOf(r, text), text: clean(data?.choices?.[0]?.message?.content) };
}

const LINK = 'https://whatsapp.com/channel/0029Vb6BUM39xVJbDG2nGo1w';
const today = () => {
  const d = new Date();
  return `${d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' })} (${d.toLocaleDateString('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'long' })}), ${d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' })} Israel time`;
};

const STYLE = `You write for "לה ליגה 24/6", a Hebrew WhatsApp channel about La Liga and Spanish clubs in Europe (most followers are Barcelona fans, but the tone is neutral).
Hebrew style rules (follow every one):
- Simple, short, lively Hebrew. Neutral tone, never a fan of any club.
- Club names in full and spelled exactly so: ברצלונה, ריאל מדריד, אתלטיקו מדריד, אתלטיק בילבאו, ריאל סוסיאדד, ריאל בטיס, סביליה, ולנסיה, ויאריאל, סלטה ויגו, אספניול, חירונה, אוסאסונה, מיורקה, ראיו וייקאנו, אלאבס, חטאפה, לבאנטה, אלצ'ה, ריאל אוביידו, מאלגה, ריאל סרגוסה, לגאנס, אלמריה, גרנדה, קאדיס, לאס פלמאס, ריאל ויאדוליד, ספורטינג חיחון, דפורטיבו לה קורוניה, רסינג סנטנדר.
- Agreed player spellings: לאמין ימאל, ראפיניה, לבנדובסקי, פדרי, גאבי, פרנקי דה יונג, פאו קובארסי, פרמין לופס, פראן טורס, דני אולמו, ז'ול קונדה, אלחנדרו באלדה, ז'ואאו קנסלו, מרקוס רשפורד, ז'ואן גרסיה, פליק, קיליאן אמבפה, ויניסיוס, ג'וד בלינגהאם, פדה ואלוורדה, ארדה גולר, רודריגו, אנטוניו רודיגר, טיבו קורטואה, ז'וליאן אלברס, גריזמן, סימאונה, גרימלדו, קאנג־אין לי, דויד האנצקו, מרקוס יורנטה, קוטי רומרו, ג'ונתן דייוויד, קוקורייה, מארק רוקה, קרלוס אספי.
- Natural Israeli sports Hebrew. For missing players say "בחוץ", "לא ישחקו", "נעדרים" (never "תיפטר"). For a goal: "כובש", "מבקיע", "בישול של".
- Minutes in words: "בדקה 15", never 15'. Mention an assist only when you know who gave it. Two goals = "צמד" (never x2), three = "שלושער".
- Scores: "ברצלונה 2 – 1 ריאל מדריד" (team, its goals, en dash, other goals, other team). Never 2:1. The score line ALWAYS puts the HOME team first (סלטה ויגו 0 – 2 אתלטיקו מדריד when Celta played at home). Never put a bare score like 2–0 inside a sentence or a headline: a score appears only as that full score line. Say a win in words: *ניצחון לאתלטיקו מדריד בוויגו*.
- A club is feminine in Hebrew: ברצלונה ניצחה, אתלטיקו מדריד מנצחת, ריאל מדריד הפסידה, סביליה חוזרת (never ניצח / מנצח / הפסיד for a club).
- Never use the 📅 emoji. Use ⏰ or 🗓️ for times. Times are Israel time.
- Quotes are paraphrased without quote marks.
- "ה־VAR" with a maqaf and no space.
- NEVER invent facts, numbers, minutes, records or names. Never mention a streak, a record or a run of results unless a fact you were given states it for this season and is dated in the last 3 days. Use only the facts you were given. Anything not official is written with "לפי הדיווחים".
- A post: first line is an emoji and a *bold* headline. Then 2-5 short paragraphs, each starting with an emoji, separated by blank lines. WhatsApp bold is *text*. An asterisk is never glued to a Hebrew prefix letter (write *לברצלונה* or ל־ברצלונה without bold, never ל*ברצלונה*).
- Write only what matters to fans. Never mention app details: clock times of the phone, countdowns, "net playing time", tab names, the round number unless relevant.
- The post ALWAYS ends with: a blank line, a bold question to the followers ending with " 🤔", a blank line, "📲 להצטרפות לערוץ 👇", a new line, ${LINK}`;

const EXAMPLES = `Example posts in the channel's style (copy the shape and tone, never the facts):

⚽ *גול לברצלונה!*

🎯 פרמין לופס כובש בדקה 15, אחרי בישול של ראפיניה.

📊 מאלגה 0 – 1 ברצלונה

*מי יבקיע את הבא?* 🤔

📲 להצטרפות לערוץ 👇
${LINK}

---
🩹 *החסרים של ברצלונה מול סרגוסה*

ברצלונה פותחת הערב את הדרך בגביע המלך מול ריאל סרגוסה, ומגיעה עם כמה חסרים:

❌ לאמין ימאל
❌ פדרי
❌ פרנקי דה יונג

⏰ שריקת הפתיחה ב־22:00.

*מי צריך להוביל את ברצלונה הערב?* 🤔

📲 להצטרפות לערוץ 👇
${LINK}

---
🏆 *קובארסי הוא הגולדן בוי של 2026*

פאו קובארסי קיבל אמש את הפרס לשחקן הטוב באירופה עד גיל 21, בטקס שנערך בטורינו.

🔵🔴 הוא הזוכה החמישי של ברצלונה, אחרי מסי, פדרי, גאבי וימאל.

*מי יהיה הגולדן בוי הבא של ברצלונה?* 🤔

📲 להצטרפות לערוץ 👇
${LINK}`;

const READ = `You are an exact OCR reader for football screenshots (mostly the Hebrew 365Scores app, right-to-left).
For EACH attached image, in the given order, return one entry. Return ONLY JSON:
{"images":[{"i":0,
 "kind":"screenshot" or "photo",
 "screen":"up to 8 English words, e.g. live match page / starting lineup on a pitch / list of missing players / match over / fixtures list / results list / league table / news article / social media post / photo of a player celebrating",
 "header":{"right_team":"","right_score":"","left_team":"","left_score":"","status":"minute like 23' or 90+2', or a word like סיום, or a kick-off time"},
 "events":[{"minute":"23","player":"","second_line":"the smaller grey name under it, or empty","column":"right" or "left","icon":"goal" | "penalty" | "own goal" | "red card" | "yellow card" | "sub" | "other"}],
 "lines":["every OTHER line of text, top to bottom, copied exactly as written; when several items sit on the same visual row, join them with ' | ' in visual order from RIGHT to LEFT"],
 "pitch":[["number name","number name"]]}]}
Rules:
- "photo" = a real camera photo with no app interface. For a photo give "lines": [] and describe it in "screen".
- "header" only for a match page that shows two teams with a score or a time at the top; otherwise leave its fields empty. right_team is the team whose crest and name are in the RIGHT half of the screen (the side of the share and bell icons); left_team is in the LEFT half (the side of the back arrow). right_score is the big number on the right side of the dash, left_score the one on the left side.
- "events" only for a list of match events (goals, cards): one entry per row, "column" = the half of the screen where the player's name is. Otherwise "events": [].
- "pitch" only when players are drawn on a football pitch in a formation: one array per row, from the GOALKEEPER row to the ATTACK row, each row listed from LEFT to RIGHT as seen. Mark the captain by adding " (C)" to that player. Otherwise "pitch": [].
- Keep it short (the free reader has a small budget): "lines" never repeats what is already in "header", "events" or "pitch", and skips the phone status bar, the app's tabs and menus (משחק, באזז, המלצות, פרטים, הרכבים, סטטיסטיקה, טבלה, ראש בראש, חיסורים, מרכזיים, הצג הכל) and the bottom navigation.
- Copy, never translate. Do not guess: write ? for unreadable characters. Never add text that is not in the image.`;

const GLOSSARY = `How to read 365Scores screens (Hebrew app):
- In the match header the HOME team is on the RIGHT and the AWAY team on the LEFT; each score belongs to the team next to it (right_score = home goals).
- The copied text lists items of one visual row from RIGHT to LEFT: a result row "A | x - y | B" means A is the RIGHT team = HOME with x goals, B is the LEFT team = AWAY with y goals. So it becomes "A x – y B" (never "B y – x A"). A name in bold is the winner.
- Tabs and menus are not news: משחק, באזז, המלצות, פרטים, הרכבים, חיסורים, סטטיסטיקה, ראש בראש, טבלה, תחזית.
- "חיסורים" / "לא ישחקו" = players who will NOT play in the upcoming match (injured or suspended). This is never a lineup.
- "הרכבים" with players on a pitch = the starting eleven. "הרכב משוער" = a PREDICTED lineup, not the official one: say so in the post ("ההרכב המשוער") and in "doubts". "ספסל" = bench.
- A minute in the header (23', 45+2') = live match. "סיום" / "הסתיים" / "FT" = the match is over. A clock time (22:00) or a countdown (8:25:02) = not started yet.
- Goal events show a ball icon with a minute and the scorer; the newest goal has the highest minute. The smaller grey name right under a scorer is the player who gave the assist: use it in the post ("אחרי בישול של ..."). "פנדל" = penalty, "שער עצמי" = own goal, "בישול" = assist.
- "המשחק הבא" lists each team's NEXT match: a date like 3.1 (= 3 January, never a score) and a kick-off time. It is not a result: leave it out of a post about a finished match.
- Club names are often misread by OCR: "אתלטיק מדריד" is always אתלטיקו מדריד (there is no club by that name); always write clubs exactly as in the channel's list.
- "הופעות", "שערים", "בישולים" are season stats. "הסטט' נלקחו מהלה ליגה" is only a footnote about where stats come from: ignore it.`;

const SCHEMA = `Return ONLY a JSON object of this shape:
{"kind": "goal" | "final" | "lineup" | "results" | "fixtures" | "news",
 "home": "home team in Hebrew", "away": "away team in Hebrew", "home_en": "home team in English", "away_en": "away team in English",
 "hs": home goals or null, "as": away goals or null,
 "goal": {"side": "home" | "away", "scorer": "Hebrew surname", "minute": "23" or "90+2", "pen": false, "assist": ""},
 "scorers": {"home": ["ימאל, בדקה 23"], "away": []},
 "lineup": {"team": "home" | "away", "predicted": true when the screen says "הרכב משוער" (else false), "formation": "4-3-3", "captain": "shirt number or empty", "rows": [[{"n": "1", "name": "goalkeeper"}], [...defenders], [...midfield], [...attack]]},
 "lineup2": same shape for the other team, or null,
 "rows": [{"home": "", "away": "", "home_en": "", "away_en": "", "hs": null, "as": null, "time": "22:00"}],
 "title": "short Hebrew card title or empty",
 "news": {"title": "card headline, up to 34 characters", "sub": "one line under it, up to 55 characters", "pill": "tag like רשמי or לפי הדיווחים, up to 18 characters", "team": "main club in Hebrew", "team_en": "main club in English"},
 "post": "the full WhatsApp post",
 "titles": ["three different short Hebrew headline ideas for the card, up to 34 characters each"],
 "doubts": ["short Hebrew notes about anything unclear, missing or worth checking before publishing; empty list if all is clear"],
 "photo": index of an attached image that is a real photo to put on the card, or null}
How to choose "kind":
- "goal": a goal was just scored in a live match (describe the newest goal in "goal"; hs/as = the score after it).
- "final": the match is over (list all scorers in "scorers").
- "lineup": ONLY a starting eleven in a formation (from "pitch" rows). Rows go from the goalkeeper to the attack, each row left to right exactly as given. Two teams = "lineup" + "lineup2".
- "results": several finished matches. "fixtures": several upcoming matches with times. Keep ONLY Spanish clubs (La Liga, Copa del Rey, Spanish lower leagues, Spanish clubs in Europe): skip the Premier League, Serie A and every other league.
- "news": everything else (missing players, transfers, quotes, awards, stats, previews). Fill "news".
Write every name in Hebrew letters only: no Arabic and no Latin letters (Pol Fernández = פול פרננדס, Sergi Casals = סרג'י קסאלס).
"hs" and "as" come ONLY from the match header: hs = right_score (home), as = left_score (away). Ignore other numbers (event scores, dates, stats). In "events", column "right" = the home team, "left" = the away team: use it to put each scorer in the right team.
Clubs you do not know (lower divisions, foreign clubs) keep their name exactly as read: never turn them into a La Liga club that shares a word (ראוס דפורטיבו / Reus Deportiu is Reus, NOT דפורטיבו לה קורוניה).
If the screen shows a competition other than La Liga (גביע המלך, ליגת האלופות, הליגה האירופית, ליגת הקונפרנס), name it in the post. When the post says how many players are missing, count the names you listed. Use only facts that appear in the input; leave unknown fields empty. The "post" follows the channel style and the example posts exactly; goals are listed in time order.
OCR repair: the screenshot text was read by OCR and Hebrew letters are often misread (ל/ו/ן, ה/ח/ת, ר/ד, ס/ם, י/ו). ALWAYS repair names: for each player, think who wears that shirt number at that club this season; if the OCR letters look like a garbled version of his name, write his standard Hebrew name. Examples: Barcelona 10 "לקיני איאקאל" = לאמין ימאל; Barcelona 8 "פדרו" = פדרי; Real Madrid 1 "קורואבה" = קורטואה; Real Madrid 22 "וודריגו" = רודיגר; Real Madrid 8 "וולארדה" = ואלוורדה; Real Madrid 6 "קמביווארה" = קמאבינגה; "מלגאה" = מאלגה. Repair a name ONLY into a player of THAT club who wears THAT shirt number; never into a coach, a player of another club or a famous name that merely looks similar (Barcelona 12 "צ'אבי אספס" must NOT become צ'אבי אלונסו, who is a coach and not a Barcelona player). Event lists (goals, cards) show no shirt numbers: there, repair a name when the letters are a near-miss of a well-known player of THAT club (Atlético "דידי הנקו" = דויד האנצקו and "בנואנן דייויד" = ג'ונתן דייוויד, because ו/י and ג'/ב are easily confused). If you do not know who wears that number now (new or young players), keep the name exactly as read and add a doubt like "לבדוק את האיות של צ'אבי אספס". Fix obvious typos in ordinary words too. Do not list names you repaired confidently. Every "doubts" item is a short, clear Hebrew sentence.
"titles", "title" and "news.title" are short card headlines built ONLY from the facts (never invent VAR decisions, records or drama). They never contain a score or goal numbers: the card already shows the score big.`

const TASKS = {
  shot: 'The admin sent screenshots. Below is the exact text the reader copied from them.',
  make: 'The admin wants a card and a post. Below is what the admin wrote and, if any, the exact text copied from attached screenshots.',
};

// Deterministic fixes the model sometimes misses: clubs are feminine, and a winner's score comes first.
const CLUBS = ['ברצלונה','ריאל מדריד','אתלטיקו מדריד','אתלטיקו','אתלטיק בילבאו','ריאל סוסיאדד','ריאל בטיס','סביליה','ולנסיה','ויאריאל','סלטה ויגו','סלטה','אספניול','חירונה','אוסאסונה','מיורקה','ראיו וייקאנו','ראיו','אלאבס','חטאפה','לבאנטה','אלצ\'ה','ריאל אוביידו','מאלגה','ריאל סרגוסה','דפורטיבו לה קורוניה','דפורטיבו','רסינג סנטנדר','ריאל','בארסה'];
const FEM = { 'ניצח': 'ניצחה', 'מנצח': 'מנצחת', 'הפסיד': 'הפסידה', 'מפסיד': 'מפסידה', 'חוזר': 'חוזרת', 'ממשיך': 'ממשיכה', 'נשאר': 'נשארת', 'מוביל': 'מובילה', 'סוגר': 'סוגרת', 'עלה': 'עלתה', 'ירד': 'ירדה', 'השווה': 'השוותה' };
const CLUB_RE = new RegExp(`(${CLUBS.map(c => c.replace(/[.*+?^${}()|[\]\\']/g, '\\$&')).sort((a, b) => b.length - a.length).join('|')}) (${Object.keys(FEM).join('|')})(?=[\\s.,!?:*]|$)`, 'g');
const AR = { 'ا': 'א', 'أ': 'א', 'إ': 'א', 'آ': 'א', 'ب': 'ב', 'ت': 'ת', 'ث': 'ת', 'ج': 'ג', 'ح': 'ח', 'خ': 'ח', 'د': 'ד', 'ذ': 'ד', 'ر': 'ר', 'ز': 'ז', 'س': 'ס', 'ش': 'ש', 'ص': 'צ', 'ض': 'ד', 'ط': 'ט', 'ظ': 'ז', 'ع': 'ע', 'غ': 'ג', 'ف': 'פ', 'ق': 'ק', 'ك': 'כ', 'ل': 'ל', 'م': 'מ', 'ن': 'נ', 'ه': 'ה', 'ة': 'ה', 'و': 'ו', 'ي': 'י', 'ى': 'י', 'ء': '' };
const LAT = { a: 'א', b: 'ב', c: 'ק', d: 'ד', e: 'ה', f: 'פ', g: 'ג', h: 'ה', i: 'י', j: 'ח', k: 'ק', l: 'ל', m: 'מ', n: 'נ', o: 'ו', p: 'פ', q: 'ק', r: 'ר', s: 'ס', t: 'ט', u: 'ו', v: 'ו', w: 'ו', x: 'קס', y: 'י', z: 'ז' };
// A team field that holds only a short or 365-style name gets the channel's full name.
const SHORT = { 'סרגוסה': 'ריאל סרגוסה', 'סראגוסה': 'ריאל סרגוסה', "סרג'אוסה": 'ריאל סרגוסה', 'סוסיאדד': 'ריאל סוסיאדד', 'בטיס': 'ריאל בטיס', 'אתלטיקו': 'אתלטיקו מדריד', 'ראיו': 'ראיו וייקאנו', 'ראיו ואייקנו': 'ראיו וייקאנו', 'ראיו ואיקנו': 'ראיו וייקאנו', 'סלטה': 'סלטה ויגו', 'דפורטיבו': 'דפורטיבו לה קורוניה', 'דפורטיבו אה קורוניה': 'דפורטיבו לה קורוניה', 'רסינג': 'רסינג סנטנדר', 'ראסינג סנטנדר': 'רסינג סנטנדר', 'אתלטיק': 'אתלטיק בילבאו', 'אתלטיק קלאב': 'אתלטיק בילבאו', 'ריאל': 'ריאל מדריד', 'מלאגה': 'מאלגה', 'בארסה': 'ברצלונה', 'ברסה': 'ברצלונה', 'ספורטינג': 'ספורטינג חיחון', 'אוביידו': 'ריאל אוביידו', 'וילארריאל': 'ויאריאל', 'אלצ׳ה': "אלצ'ה", 'אלצה': "אלצ'ה", 'חספה': 'חטאפה', 'גטאפה': 'חטאפה', 'גירונה': 'חירונה', 'סביליא': 'סביליה', 'ולנסייה': 'ולנסיה' };
const CANON = ['ברצלונה','ריאל מדריד','אתלטיקו מדריד','אתלטיק בילבאו','ריאל סוסיאדד','ריאל בטיס','סביליה','ולנסיה','ויאריאל','סלטה ויגו','אספניול','חירונה','אוסאסונה','מיורקה','ראיו וייקאנו','אלאבס','חטאפה','לבאנטה',"אלצ'ה",'ריאל אוביידו','מאלגה','ריאל סרגוסה','לגאנס','אלמריה','גרנדה','קאדיס','לאס פלמאס','ריאל ויאדוליד','ספורטינג חיחון','דפורטיבו לה קורוניה','רסינג סנטנדר'];
const fullClub = t => {
  const k = fixHe(String(t || '').trim());
  if (SHORT[k] || CANON.includes(k)) return SHORT[k] || k;
  // An OCR near-miss of a known club (חספה -> חטאפה, אוסמסונה -> אוסאסונה).
  if (/\s(ב['׳]|B|II|U19|U21)$/.test(k)) return k; // reserve and youth teams are different clubs
  const len = x => x.replace(/[^א-ת]/g, '').length;
  let best = '', bs = 0; for (const c of CANON) { const v = Math.abs(len(k) - len(c)) <= 2 ? sim(k, c) : 0; if (v > bs) { bs = v; best = c } }
  return bs >= 0.6 ? best : k;
};
function fixHe(t) {
  return String(t || '').replace(/[\u0600-\u06FF]/g, c => AR[c] ?? '')
    .replace(/[א-ת][a-z]+|[a-z]+(?=[א-ת])/gi, m => m.replace(/[a-z]/gi, c => LAT[c.toLowerCase()] || '')).replace(/אתלטיק מדריד/g, 'אתלטיקו מדריד').replace(/(רייסינג|ראסינג|רסינג)(\s+סנט[א]?נדר)?/g, 'רסינג סנטנדר')
    .replace(CLUB_RE, (m, club, verb) => `${club} ${FEM[verb]}`)
    .replace(/(ניצחה|מנצחת|ניצח|מנצח|ניצחון)(\s+)(\d+)\s*[–-]\s*(\d+)/g, (m, w, sp, a, b) => Number(a) < Number(b) ? `${w}${sp}${b}–${a}` : m);
}
// The score line always starts with the home team, whatever order the model chose.
function homeFirst(t, o) {
  const { home: h, away: a, hs, as } = o || {};
  if (!h || !a || hs === null || hs === undefined || as === null || as === undefined) return t;
  const esc = x => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  t = String(t || '').replace(new RegExp(`${esc(a)}\\s*(\\d+)\\s*[–-]\\s*(\\d+)\\s*${esc(h)}`, 'g'), (m, x, y) => `${h} ${y} – ${x} ${a}`);
  // A line that is only a score line is rebuilt with the full names, home team first.
  return t.split('\n').map(line => {
    const m = line.match(/^((?:\p{Extended_Pictographic}|\uFE0F)*\s*)([^\d\n]{2,30}?)\s(\d+)\s*[–-]\s*(\d+)\s([^\d\n]{2,30})$/u);
    if (!m || line.includes('*')) return line;
    const st = sim(m[2], h) + sim(m[5], a), cr = sim(m[2], a) + sim(m[5], h);
    if (Math.max(st, cr) < 0.8) return line;
    const x = +m[3], y = +m[4], sameOrder = st >= cr;
    if ((sameOrder && x === +hs && y === +as) || (!sameOrder && x === +as && y === +hs)) return `${m[1]}${h} ${hs} – ${as} ${a}`;
    return line;
  }).join('\n');
}
// Players the channel writes about most, in the channel's spelling. A name the reader garbled slightly is repaired to these.
const ROSTER = ['ז\'ואן גרסיה','קונדה','קובארסי','אריק גרסיה','ג\'רארד מרטין','באלדה','פדרי','דה יונג','גאבי','אולמו','פרמין','ימאל','ראפיניה','לבנדובסקי','ראשפורד','קנסלו','גורדון','רודרי','אדיימי','בארדגי','אספרט','כריסטנסן','פראן טורס','קסאדו','שצ\'סני',
  'קורטואה','קונאטה','קוקורייה','בלינגהאם','ואלוורדה','אמבפה','ויניסיוס','צ\'ואמני','קמאבינגה','גולר','אנדריק','ברהים','אספי','דיומנדה','הויסן','אסנסיו','רודריגו','רודיגר','קרבחאל','מנדי','אלאבה','טרנט','לונין',
  'אובלאק','יורנטה','רומרו','האנצקו','גרימלדו','ג\'וליאנו','קרדוזו','קוקה','בארייוס','ארנאו אורטיס','דייוויד','אלברס','באנה','סורלות\'','לוקמן','גלאגר','לה נורמן','חימנס','מולינה',
  'אויארסבאל','ברנגר','סנסט','ויליאמס','גוריס','איסי פאלאסון','דה פרוטוס','אוסקארסון','מוריקי','מיקאוטדזה','ז\'ראר מורנו','פרפאן','אספס','בוריה איגלסיאס','אורוס','בודימיר','מאיורל','ארמבורו'];
// Full names as 365 writes them -> the channel's spelling (also matched loosely).
const FULL = [['דויד הנקו', 'דויד האנצקו'], ['דויד האנצקו', 'דויד האנצקו'], ['כריסטיאן רומרו', 'קוטי רומרו'], ['מרקוס יורנטה', 'מרקוס יורנטה'], ["ג'ונאתן דייויד", "ג'ונתן דייוויד"], ["ג'ונתן דייוויד", "ג'ונתן דייוויד"],
  ['ג\'וליאנו סימאונה', 'ג\'וליאנו סימאונה'], ['קאנג אין לי', 'קאנג־אין לי'], ['למין ימאל', 'לאמין ימאל'], ['לאמין ימאל', 'לאמין ימאל'], ['פרמין לופס', 'פרמין לופס'], ['פאו קובארסי', 'פאו קובארסי'], ['ז\'ול קונדה', 'ז\'ול קונדה'], ['פרנקי דה יונג', 'פרנקי דה יונג'],
  ['קיליאן אמבפה', 'קיליאן אמבפה'], ['ויניסיוס ג\'וניור', 'ויניסיוס'], ['ג\'וד בלינגהאם', 'ג\'וד בלינגהאם'], ['פדה ואלוורדה', 'פדה ואלוורדה'], ['טיבו קורטואה', 'טיבו קורטואה'], ['אורליאן צ\'ואמני', 'אורליאן צ\'ואמני'], ['דין הויסן', 'דין הויסן']];
function fixName(n) {
  const t = String(n || '').trim(); if (!t || ROSTER.includes(t)) return t;
  const parts = t.split(' '), last = parts[parts.length - 1];
  let best = '', bs = 0;
  if (parts.length > 1) for (const [form, res] of FULL) {
    let v = Math.abs(t.length - form.length) <= 3 ? sim(t, form) : 0;
    if (form.split(' ').pop() === last && sim(parts[0], form.split(' ')[0]) >= 0.25) v = Math.max(v, 0.75); // same surname, first name close
    if (v > bs) { bs = v; best = res }
  }
  for (const c of ROSTER) {
    const cl = c.split(' ').pop();
    // Whole name against a whole roster name, or the surname alone (then the first name stays as written).
    const tries = [[t, c, c], [last, cl, parts.slice(0, -1).concat(cl).join(' ')]];
    for (const [a, b, res] of tries) { const v = Math.abs(a.length - b.length) <= 2 ? sim(a, b) : 0; if (v > bs) { bs = v; best = res } }
  }
  return bs >= 0.7 ? best : t;
}

// Similarity of two Hebrew names (0..1), to match the model's teams to the header the reader saw.
function sim(a, b) {
  const A = String(a || '').replace(/[^א-ת]/g, ''), B = String(b || '').replace(/[^א-ת]/g, '');
  if (A.length < 2 || B.length < 2) return 0;
  const bg = t => { const m = new Map(); for (let i = 0; i < t.length - 1; i++) { const k = t.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1) } return m };
  const x = bg(A), y = bg(B); let n = 0; for (const [k, v] of x) n += Math.min(v, y.get(k) || 0);
  return 2 * n / (A.length + B.length - 2);
}
function alignHeader(out, list) {
  if (!['goal', 'final'].includes(out.kind)) return false;
  const hs = list.map(m => m.header).filter(h => h && h.right_team && h.left_team);
  if (hs.length !== 1) return false;
  const h = hs[0], rs = parseInt(h.right_score, 10), ls = parseInt(h.left_score, 10);
  let changed = false;
  const swap = () => {
    [out.home, out.away] = [out.away, out.home]; [out.home_en, out.away_en] = [out.away_en, out.home_en]; [out.hs, out.as] = [out.as, out.hs];
    if (out.scorers) [out.scorers.home, out.scorers.away] = [out.scorers.away, out.scorers.home];
    if (out.goal && out.goal.side) out.goal.side = out.goal.side === 'home' ? 'away' : 'home';
  };
  if (sim(out.home, h.left_team) + sim(out.away, h.right_team) > sim(out.home, h.right_team) + sim(out.away, h.left_team) + 0.2) { swap(); changed = true }
  if (Number.isFinite(rs) && Number.isFinite(ls) && (Number(out.hs) !== rs || Number(out.as) !== ls)) {
    out.hs = rs; out.as = ls; changed = true;
    const sc = out.scorers || {}, nh = (sc.home || []).length, na = (sc.away || []).length;
    if (nh !== na && nh === ls && na === rs) [sc.home, sc.away] = [sc.away, sc.home];
  }
  return changed;
}
function fixPost(p) {
  let t = String(p || '').replace(/📅/g, '🗓️').replace(/【[^】]*】/g, '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (!t) return t;
  t = fixHe(t).replace(/,?\s*(אחרי|לאחר) בישול של\s*(?=[.!,\n]|$)/g, '').replace(/(^|[\s(🕒⏱️])(\d{1,3}(?:\+\d{1,2})?)['′](?![א-ת])/gm, (m, a, n) => `${a}בדקה ${n}`);
  t = t.replace(/\*([^*\n]+?)\s*🤔\s*\*/g, '*$1* 🤔');
  // The same paragraph twice (e.g. the score line with two different emojis) stays once.
  const seenP = new Set();
  t = t.split(/\n{2,}/).filter(par => { const k = par.replace(/[^\p{L}\p{N}]/gu, ''); if (k && seenP.has(k)) return false; seenP.add(k); return true }).join('\n\n');
  t = t.replace(/📲[^\n]*\n(?=\s*https:\/\/whatsapp\.com\/channel)/, '📲 להצטרפות לערוץ 👇\n');
  if (!t.includes(LINK)) t = t.replace(/\n*📲[^\n]*\n?\s*$/, '') + `\n\n📲 להצטרפות לערוץ 👇\n${LINK}`;
  return t;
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

// When the reader's answer was cut off, keep the image entries that are complete.
function salvage(text) {
  const t = String(text || ''), a = t.indexOf('['), out = [];
  if (a < 0) return null;
  let depth = 0, start = -1, str = false, esc = false;
  for (let i = a + 1; i < t.length; i++) {
    const c = t[i];
    if (str) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') str = false; continue }
    if (c === '"') { str = true; continue }
    if (c === '{') { if (depth === 0) start = i; depth++ }
    else if (c === '}') { depth--; if (depth === 0 && start >= 0) { try { out.push(JSON.parse(t.slice(start, i + 1))) } catch (e) {} start = -1 } }
    else if (c === ']' && depth === 0) break;
  }
  return out.length ? { images: out } : null;
}

// Step 1 for screenshots: copy what is on the screen, nothing more.
async function readImages(images) {
  const content = [{ type: 'text', text: `${READ}\nThere ${images.length === 1 ? 'is exactly 1 image' : `are exactly ${images.length} images`}: return exactly ${images.length} entr${images.length === 1 ? 'y' : 'ies'}, then stop.` }];
  images.forEach(url => content.push({ type: 'image_url', image_url: { url } }));
  // Free Groq reader: at most 1000 output tokens per minute, and a request asking for more is refused outright.
  const r = await llm([{ role: 'user', content }], { maxTokens: GEMINI ? 2500 : 1000, vision: true });
  if (!r.ok) return { err: r.err || 'ai' };
  const d = parse(r.text) || salvage(r.text);
  const seenKeys = new Set();
  const list = (Array.isArray(d?.images) ? d.images : []).filter(m => { const k = JSON.stringify([m.lines, m.pitch, m.header]); if (seenKeys.has(k)) return false; seenKeys.add(k); return true }).slice(0, images.length);
  if (!list.length && r.text.trim()) return { list: [{ i: 0, kind: 'screenshot', screen: '', lines: r.text.split('\n'), pitch: [] }] };
  return { list };
}
const asText = list => list.map((m, k) => {
  const h = m.header || {}, i = Number.isInteger(m.i) ? m.i : k;
  const head = (h.right_team || h.left_team) ? `match header: right (home) = ${h.right_team} ${h.right_score ?? ''} | left (away) = ${h.left_team} ${h.left_score ?? ''} | status: ${h.status || ''}\n` : '';
  const pitch = Array.isArray(m.pitch) && m.pitch.length ? `pitch rows (goalkeeper first, each row left to right):\n${m.pitch.map(r => (Array.isArray(r) ? r : [r]).flatMap(x => String(x).split('|')).map(x => x.trim()).filter(Boolean).join(' / ')).join('\n')}\n` : '';
  const lines = (Array.isArray(m.lines) ? m.lines : []).map(String).filter(Boolean).join('\n');
  const ev = (Array.isArray(m.events) ? m.events : []).filter(e => e && e.player);
  const evs = ev.length ? `events (column right = home team, left = away team):\n${ev.map(e => `${e.minute || ''}' | ${e.player} | ${e.second_line || ''} | ${e.column === 'left' ? 'away' : e.column === 'right' ? 'home' : '?'} | ${e.icon || ''}`).join('\n')}\n` : '';
  return `### image ${i} (${m.kind || 'screenshot'}): ${m.screen || ''}\n${head}${pitch}${evs}${lines ? 'text:\n' + lines : ''}`;
}).join('\n\n');

async function make({ text, images, webOn }) {
  let seen = '', list = [];
  if (images.length) {
    const rd = await readImages(images);
    if (rd.err) return { err: rd.err };
    list = rd.list;
    seen = asText(list);
    const shots = list.filter(m => m.kind !== 'photo');
    const chars = shots.map(m => (m.lines || []).join('') + JSON.stringify(m.header || {}) + JSON.stringify(m.pitch || [])).join('').replace(/[\s"{}:,\[\]|]/g, '').length;
    if (shots.length && chars < 12 && !text.trim()) return { err: 'unreadable' };
  }
  let found = '';
  const ask = text.trim() || (seen ? `Text copied from a 365Scores screenshot the admin sent:\n${seen.slice(0, 1500)}` : '');
  if (webOn && ask) {
    const w = await web(`Today is ${today()}. A Hebrew La Liga news channel admin sent this (it is current and correct):\n"""${ask}"""\nSearch the web for reliable, recent details that complete this item (exact score, minute, players, official status, a relevant record or stat). Prefer club sites, laliga.com, Marca, AS, Mundo Deportivo, Sport, ESPN, The Athletic. Ignore anything older than 3 days unless it is background (a record, a stat).\nReturn ONLY JSON: {"facts": [{"fact": "one fact in English", "date": "YYYY-MM-DD or empty", "source": "site domain", "official": true}], "conflicts": ["any place where the sources disagree with the admin's text"]}`, 2000, SEARCH_MODEL, true, { ms: images.length ? 15000 : 20000, effort: 'low' });
    const d = w.ok ? parse(w.text) : null;
    if (d && Array.isArray(d.facts) && d.facts.length) found = d.facts.map(f => `- ${f.fact}${f.date ? ` (${f.date})` : ''}${f.source ? ` [${f.source}${f.official === false ? ', reports' : ''}]` : ''}`).join('\n') + (d.conflicts?.length ? `\nConflicts to mention in "doubts": ${d.conflicts.join('; ')}` : '');
  }
  const prompt = `${TASKS[images.length && !text.trim() ? 'shot' : 'make']}\nToday is ${today()}.\n\n${GLOSSARY}\n\n${SCHEMA}\n\n---\n${text.trim() ? `What the admin wrote (the main source, current and correct):\n${text.trim()}\n\n` : ''}${seen ? `Exact text copied from the attached images:\n${seen}\n\n` : ''}${found ? `Facts found on the web (background only; never let them override the admin or the screenshots; mention the source type in the post only as "לפי הדיווחים" when not official):\n${found}\n` : ''}`;
  const r = await llm([{ role: 'system', content: STYLE + '\n\n' + EXAMPLES }, { role: 'user', content: prompt }], { maxTokens: 3200, effort: 'low', json: true });
  if (!r.ok) return { err: r.err || 'ai' };
  const out = parse(r.text);
  if (!out) return { err: 'parse' };
  for (const k of ['home', 'away']) if (out[k]) out[k] = fullClub(out[k]);
  if (Array.isArray(out.rows)) out.rows.forEach(r => { if (r) { r.home = fullClub(r.home); r.away = fullClub(r.away) } });
  const fixed = {};
  const fixN = n => { const r = fixName(n); if (r && r !== n) fixed[n] = r; return r };
  for (const L of [out.lineup, out.lineup2]) if (L && Array.isArray(L.rows)) L.rows.forEach(r => Array.isArray(r) && r.forEach(p => { if (p && p.name) p.name = fixN(fixHe(p.name)) }));
  if (out.scorers) for (const k of ['home', 'away']) if (Array.isArray(out.scorers[k])) out.scorers[k] = out.scorers[k].map(x => { const [nm, ...rest] = String(x).split(','); return [fixN(fixHe(nm.trim())), ...rest].join(',') });
  if (out.goal && out.goal.scorer) out.goal.scorer = fixN(fixHe(out.goal.scorer));
  if (out.post) for (const [a, b] of Object.entries(fixed)) out.post = out.post.split(a).join(b);
  if (alignHeader(out, list) && out.post) {
    const facts = { competition_text: list.map(m => (m.lines || []).slice(0, 4).join(' ')).join(' '), home: out.home, away: out.away, home_goals: out.hs, away_goals: out.as, home_scorers: out.scorers?.home || [], away_scorers: out.scorers?.away || [], newest_goal: out.kind === 'goal' ? out.goal : null };
    const fx = await llm([{ role: 'system', content: STYLE }, { role: 'user', content: `The draft post below has the wrong teams or score. Rewrite it so it matches these facts EXACTLY (home team first in the score line, goals in time order). If competition_text shows a competition other than La Liga (גביע המלך, ליגת האלופות...), name it. Keep its style. Also write a short card title and three headline ideas without numbers. Return ONLY JSON: {"post": "...", "title": "...", "titles": ["", "", ""]}\nFacts: ${JSON.stringify(facts)}\n\nDraft:\n${out.post}` }], { maxTokens: 2000, json: true });
    const d = fx.ok ? parse(fx.text) : null;
    if (d?.post) { out.post = d.post; out.title = typeof d.title === 'string' ? d.title : ''; out.titles = Array.isArray(d.titles) ? d.titles : [] }
    out.doubts = [...(Array.isArray(out.doubts) ? out.doubts : []), 'תיקנתי את הקבוצות או התוצאה לפי הכותרת בצילום. בדקו שזה נכון.'];
  }
  out.post = homeFirst(fixPost(out.post || ''), out);
  if (out.kind === 'news' || !out.kind) { out.kind = 'news'; out.news = { ...(out.news || {}), post: out.post } }
  out.transcript = list.filter(m => m.kind !== 'photo').map(m => [m.header?.right_team && `${m.header.right_team} ${m.header.right_score ?? ''} – ${m.header.left_score ?? ''} ${m.header.left_team}`, ...(m.lines || [])].filter(Boolean).join('\n')).join('\n');
  const ph = list.find(m => m.kind === 'photo'), idx = m => Number.isInteger(m.i) ? m.i : list.indexOf(m);
  if (Number.isInteger(out.photo) && !list.some(m => m.kind === 'photo' && idx(m) === out.photo)) out.photo = null;
  if ((out.photo === null || out.photo === undefined) && ph) out.photo = idx(ph);
  if (!Array.isArray(out.titles)) out.titles = [];
  out.titles = out.titles.map(fixHe).filter(x => x && !/\d/.test(x));
  if (out.title) out.title = fixHe(out.title);
  if (out.news) { if (out.news.title) out.news.title = fixHe(out.news.title); if (out.news.sub) out.news.sub = fixHe(out.news.sub) }
  if (!Array.isArray(out.doubts)) out.doubts = [];
  if (found) out.web = true;
  return { out };
}

// English club name -> the channel's Hebrew spelling (results headlines are built from this, not written by the model).
const CLUB_HE = {
  'barcelona': 'ברצלונה', 'real madrid': 'ריאל מדריד', 'atletico madrid': 'אתלטיקו מדריד', 'atletico': 'אתלטיקו מדריד',
  'athletic club': 'אתלטיק בילבאו', 'athletic bilbao': 'אתלטיק בילבאו', 'athletic': 'אתלטיק בילבאו', 'real sociedad': 'ריאל סוסיאדד',
  'real betis': 'ריאל בטיס', 'betis': 'ריאל בטיס', 'sevilla': 'סביליה', 'valencia': 'ולנסיה', 'villarreal': 'ויאריאל',
  'celta vigo': 'סלטה ויגו', 'celta': 'סלטה ויגו', 'espanyol': 'אספניול', 'girona': 'חירונה', 'osasuna': 'אוסאסונה',
  'mallorca': 'מיורקה', 'rayo vallecano': 'ראיו וייקאנו', 'rayo': 'ראיו וייקאנו', 'alaves': 'אלאבס', 'deportivo alaves': 'אלאבס',
  'getafe': 'חטאפה', 'levante': 'לבאנטה', 'elche': "אלצ'ה", 'real oviedo': 'ריאל אוביידו', 'oviedo': 'ריאל אוביידו',
  'malaga': 'מאלגה', 'racing santander': 'רסינג סנטנדר', 'racing': 'רסינג סנטנדר', 'deportivo la coruna': 'דפורטיבו לה קורוניה',
  'deportivo': 'דפורטיבו לה קורוניה', 'real zaragoza': 'ריאל סרגוסה', 'zaragoza': 'ריאל סרגוסה', 'leganes': 'לגאנס',
  'almeria': 'אלמריה', 'granada': 'גרנדה', 'cadiz': 'קאדיס', 'las palmas': 'לאס פלמאס', 'real valladolid': 'ריאל ויאדוליד',
  'valladolid': 'ריאל ויאדוליד', 'sporting gijon': 'ספורטינג חיחון',
};
const clubHe = n => {
  const k = String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ')
    .replace(/\b(fc|cf|rcd|rc|ud|cd|sd|sad|club de futbol|de futbol)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (CLUB_HE[k]) return CLUB_HE[k];
  // Otherwise the longest known name inside it ("rc celta de vigo" -> celta, "ca osasuna" -> osasuna).
  const hit = Object.keys(CLUB_HE).filter(c => (' ' + k + ' ').includes(' ' + c + ' ')).sort((x, y) => y.length - x.length)[0];
  return hit ? CLUB_HE[hit] : '';
};

// What's new is shared by all admins: keep the last answer for 15 minutes (saves the daily search budget).
async function cachedNews(fresh) {
  const key = 'cache/whatsnew-v2.json';
  if (!fresh && process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      const { blobs } = await list({ prefix: key, limit: 1 });
      const b = blobs[0];
      if (b && Date.now() - new Date(b.uploadedAt).getTime() < 15 * 60e3) {
        const r = await fetch(`${b.url}?t=${Date.now()}`);
        if (r.ok) { const d = await r.json(); if (d?.out?.items?.length) return { ...d, cached: true } }
      }
    } catch (e) { console.error('news cache read', e?.message) }
  }
  const res = await whatsnew();
  if (res.out && process.env.BLOB_READ_WRITE_TOKEN) {
    try { await put(key, JSON.stringify(res), { access: 'public', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60 }) } catch (e) { console.error('news cache write', e?.message) }
  }
  return res;
}

async function whatsnew(model = SEARCH_MODEL) {
  // Step 1: the search model finds the news and reports it in English (it writes poor Hebrew).
  const w = await web(`Today is ${today()}. You are the news desk of a Hebrew WhatsApp channel about La Liga and Spanish clubs in Europe.
Search the web for the most important news of the LAST 24 HOURS. First every La Liga match that ended in the last 24 hours (one item per match, with the final score), then: injuries and missing players, official transfers and strong transfer reports, coach news, awards, matches still to come today. Cover all of La Liga, not only Barcelona and Real Madrid. Prefer laliga.com, club sites, Marca, AS, Mundo Deportivo, Sport, ESPN, The Athletic, Fabrizio Romano.
Return ONLY JSON: {"items": [{"type": "result" | "news", "match": {"home": "home club in English", "away": "away club in English", "home_goals": 0, "away_goals": 0} or null, "facts": "2-4 English sentences with the exact facts from the source (scorers with minutes for a result)", "official": true or false, "date": "YYYY-MM-DD, the day it HAPPENED", "source": "site domain", "url": "link"}]}
Up to 10 items, most important first. Skip anything older than 48 hours. Never invent anything: every fact must appear in the source you link. Use full English club names.`, 4000, model, true, { ms: 44000 });
  if (!w.ok) return { err: w.err || 'ai' };
  const d = parse(w.text);
  const old = Date.now() - 3 * 864e5;
  const items = (Array.isArray(d?.items) ? d.items : []).filter(x => x && x.facts && (!x.date || isNaN(Date.parse(x.date)) || Date.parse(x.date) >= old)).slice(0, 10);
  if (!items.length) return { err: 'empty' };
  // Step 2: results get a fixed headline in the channel's spelling, home team first.
  items.forEach(x => {
    const m = x.match, h = m && clubHe(m.home), a = m && clubHe(m.away);
    if (h && a && Number.isFinite(+m.home_goals) && Number.isFinite(+m.away_goals) && m.home_goals !== null && m.away_goals !== null) x.headline_he = `${h} ${+m.home_goals} – ${+m.away_goals} ${a}`;
  });
  // Step 3: the writing model writes the other headlines in good Hebrew.
  const need = items.map((x, i) => x.headline_he ? null : { i, facts: x.facts, official: x.official !== false }).filter(Boolean);
  if (need.length) {
    const r = await llm([{ role: 'system', content: STYLE }, { role: 'user', content: `Write a short Hebrew headline (up to 60 characters) for each news item. Simple, correct Hebrew in the channel's spellings; full club names; names of people in their usual Hebrew spelling (Manuel Pellegrini = מנואל פלגריני). Never add facts. Items that are not official start with "לפי הדיווחים: ". Return ONLY JSON: {"h": [{"i": 0, "he": "..."}]}\n\n${JSON.stringify(need)}` }], { maxTokens: 1500, json: true });
    const hd = r.ok ? parse(r.text) : null;
    (Array.isArray(hd?.h) ? hd.h : []).forEach(o => { if (items[o.i] && o.he) items[o.i].headline_he = o.he });
  }
  const out = items.filter(x => x.headline_he).map(x => ({ ...x, headline_he: fixHe(x.headline_he) }));
  return out.length ? { out: { items: out } } : { err: 'empty' };
}

async function check(text) {
  const w = await web(`Today is ${today()}. Fact-check this Hebrew WhatsApp post about football before it is published:\n"""${text}"""\nSearch the web and check every factual claim (scores, minutes, scorers, dates, times, names, injuries, transfers, records, numbers).
Return ONLY JSON: {"claims": [{"claim": "the claim in short Hebrew", "verdict": "ok" | "wrong" | "unclear", "note": "short Hebrew explanation, with the correct fact when wrong", "source": "site domain"}]}
Check at most 8 claims, most important first. "unclear" when you cannot find a reliable source. Write all Hebrew simply.`, 3500, SEARCH_MODEL, true, { sys: STYLE });
  if (!w.ok) return { err: w.err || 'ai' };
  const d = parse(w.text);
  if (!Array.isArray(d?.claims)) return { err: 'parse' };
  return { out: { claims: d.claims.slice(0, 8) } };
}

async function rewrite(text) {
  const r = await llm([{ role: 'system', content: STYLE }, { role: 'user', content: `Rewrite the draft post below for the channel, following the admin's request. Use only its facts plus anything the admin adds. Keep scores, names and minutes exactly. Return ONLY JSON: {"post": "the full post"}\n\n---\n${text}` }], { maxTokens: 1800, json: true });
  const d = r.ok ? parse(r.text) : null;
  return d?.post ? { out: { post: fixPost(d.post) } } : { err: r.err || 'parse' };
}

// Health checks for the team: GET /api/ai?code=<team code> [&vision=1 | &search=1 | &models=1]
export async function GET(request) {
  const u = new URL(request.url), code = u.searchParams.get('code') || '';
  if (!allowed(new Request(request.url, { headers: { 'x-team-code': code } }))) return json({ error: 'code' }, 401);
  const t0 = Date.now();
  if (u.searchParams.get('vision')) {
    const r = await llm([{ role: 'user', content: [{ type: 'text', text: 'Copy every line of text in this image exactly, nothing else.' }, { type: 'image_url', image_url: { url: PROBE_IMG } }] }], { maxTokens: 300, vision: true });
    return json({ model: r.model, ms: Date.now() - t0, status: r.status, reply: r.ok ? r.text : r.raw });
  }
  if (u.searchParams.get('test')) {
    const names = u.searchParams.get('test').split(',').filter(n => /^[a-zA-Z0-9]+$/.test(n)).slice(0, 4);
    const images = [];
    for (const n of names) { const r = await fetch(`${u.origin}/t/${n}.jpg`); if (r.ok) images.push('data:image/jpeg;base64,' + Buffer.from(await r.arrayBuffer()).toString('base64')) }
    const res = await make({ text: u.searchParams.get('text') || '', images, webOn: !!u.searchParams.get('web') });
    return json({ ms: Date.now() - t0, n: images.length, ...res });
  }
  if (u.searchParams.get('textonly')) {
    const res = await make({ text: u.searchParams.get('textonly'), images: [], webOn: !!u.searchParams.get('web') });
    return json({ ms: Date.now() - t0, ...res });
  }
  if (u.searchParams.get('gw')) {
    // Does the Vercel AI Gateway answer for this project (free monthly credits)? Tries one tiny vision request.
    const key = await getVercelOidcToken().catch(() => '');
    const r = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: u.searchParams.get('gw'), max_tokens: 200, messages: [{ role: 'user', content: [{ type: 'text', text: 'Copy every line of text in this image exactly, nothing else.' }, { type: 'image_url', image_url: { url: PROBE_IMG } }] }] }) });
    return json({ ms: Date.now() - t0, status: r.status, body: (await r.text()).slice(0, 600) });
  }
  if (u.searchParams.get('rewrite')) { const res = await rewrite(u.searchParams.get('rewrite')); return json({ ms: Date.now() - t0, ...res }) }
  if (u.searchParams.get('check')) return json({ ms: Date.now() - t0, ...(await check(u.searchParams.get('check'))) });
  if (u.searchParams.get('news')) { const res = u.searchParams.get('m') ? await whatsnew(u.searchParams.get('m') === '120' ? 'openai/gpt-oss-120b' : SEARCH_MODEL) : await cachedNews(!!u.searchParams.get('fresh')); return json({ ms: Date.now() - t0, ...res }) }
  if (u.searchParams.get('search')) {
    const r = await web(`Today is ${today()}. Search the web: what is the next match of FC Barcelona and when does it start (Israel time)? Answer in one short Hebrew sentence with the source site.`, 1500);
    return json({ ms: Date.now() - t0, ok: r.ok, err: r.err, reply: r.text });
  }
  if (u.searchParams.get('gmodels')) { if (GEMINI && !geminiModel) await pickGemini(); return json({ key: !!GEMINI, using: geminiModel, candidates: await geminiList(), refused: [...gBad] }) }
  if (GROQ && u.searchParams.get('models')) {
    const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { authorization: `Bearer ${GROQ}` } });
    const d = await r.json().catch(() => ({}));
    return json({ status: r.status, models: (d.data || []).map(m => m.id).sort() });
  }
  const r = await llm([{ role: 'user', content: 'Reply with the single word: מוכן' }], { maxTokens: 400 });
  return json({ status: r.status, model: r.model, via: r.via, ms: Date.now() - t0, reply: r.ok ? r.text : r.raw, err: r.err }, r.ok ? 200 : 502);
}

export async function POST(request) {
  if (!allowed(request)) return json({ error: 'code' }, 401);
  let body;
  try { body = await request.json() } catch (e) { return json({ error: 'bad request' }, 400) }
  const task = body.task === 'news' ? 'make' : body.task;
  const images = (Array.isArray(body.images) ? body.images : []).filter(u => typeof u === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(u)).slice(0, 4);
  const text = String(body.text || '').slice(0, 8000);
  let res;
  try {
    if (task === 'shot' || task === 'make') {
      if (!images.length && !text.trim()) return json({ error: 'empty' }, 400);
      res = await make({ text, images, webOn: !!body.web });
    } else if (task === 'whatsnew') res = await cachedNews(!!body.fresh);
    else if (task === 'check') { if (!text.trim()) return json({ error: 'empty' }, 400); res = await check(text) }
    else if (task === 'post') {
      if (!text.trim()) return json({ error: 'empty' }, 400);
      res = await rewrite(text);
    } else return json({ error: 'bad task' }, 400);
  } catch (e) { console.error('ai', task, e); return json({ error: 'ai' }, 502) }
  if (res.err) { console.error('ai', task, res.err); return json({ error: res.err }, res.err === 'unreadable' ? 422 : res.err === 'empty' ? 404 : 502) }
  return json({ ok: true, result: res.out });
}
