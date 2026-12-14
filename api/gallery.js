// Shared photo gallery for the three channel admins.
// Photos live in Vercel Blob under g/<id>/full.jpg and g/<id>/thumb.jpg.
// Every call needs the team code (env GALLERY_CODE) in the x-team-code header.
import { put, list, del } from '@vercel/blob';

const ID = /^[a-z0-9-]{6,40}$/;
const MAX = 4 * 1024 * 1024;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function allowed(request) {
  const want = process.env.GALLERY_CODE || '';
  const got = (request.headers.get('x-team-code') || '').trim();
  if (!want || got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

async function allBlobs(prefix) {
  const out = [];
  let cursor;
  do {
    const r = await list({ prefix, limit: 1000, cursor });
    out.push(...r.blobs);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return out;
}

export async function GET(request) {
  if (!allowed(request)) return json({ error: 'code' }, 401);
  const url = new URL(request.url);
  if (url.searchParams.get('action') === 'check') return json({ ok: true });
  const blobs = await allBlobs('g/');
  const items = {};
  for (const b of blobs) {
    const m = b.pathname.match(/^g\/([a-z0-9-]+)\/(full|thumb)\.jpg$/);
    if (!m) continue;
    const it = (items[m[1]] = items[m[1]] || { id: m[1], at: 0 });
    it[m[2]] = '/gimg/' + b.pathname;
    it.at = Math.max(it.at, new Date(b.uploadedAt).getTime());
  }
  const list_ = Object.values(items).filter(i => i.full).sort((a, b) => b.at - a.at);
  return json({ items: list_ });
}

export async function POST(request) {
  if (!allowed(request)) return json({ error: 'code' }, 401);
  const url = new URL(request.url);
  const id = url.searchParams.get('id') || '';
  const kind = url.searchParams.get('kind');
  if (!ID.test(id) || !['full', 'thumb'].includes(kind)) return json({ error: 'bad request' }, 400);
  const body = await request.arrayBuffer();
  if (!body.byteLength || body.byteLength > MAX) return json({ error: 'size' }, 413);
  const head = new Uint8Array(body, 0, 3);
  if (!(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) return json({ error: 'jpeg only' }, 415);
  const b = await put(`g/${id}/${kind}.jpg`, body, {
    access: 'public', contentType: 'image/jpeg', addRandomSuffix: false, allowOverwrite: true,
    cacheControlMaxAge: 31536000,
  });
  return json({ ok: true, path: '/gimg/' + b.pathname });
}

export async function DELETE(request) {
  if (!allowed(request)) return json({ error: 'code' }, 401);
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!ID.test(id)) return json({ error: 'bad request' }, 400);
  const blobs = await allBlobs(`g/${id}/`);
  if (blobs.length) await del(blobs.map(b => b.url));
  return json({ ok: true, removed: blobs.length });
}
