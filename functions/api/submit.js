/**
 * BookPill 社区投稿 → Cloudflare KV 存储
 * Binding: BOOKPILL_KV (需在 Pages Dashboard 手动绑定)
 * POST /api/submit  body: {title, author, domain, scene, insight, bookDesc, prescription, quote, audience, contributor, status}
 */
export async function onRequest(context) {
  const { request, env } = context;
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json'
  };
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (!env.BOOKPILL_KV) return new Response(JSON.stringify({ok:false, error:'KV_NOT_BOUND'}), {status:503, headers: corsHeaders});
  if (request.method !== 'POST') return new Response(JSON.stringify({ok:false, error:'METHOD_NOT_ALLOWED'}), {status:405, headers: corsHeaders});

  try {
    const body = await request.json();
    const id = body.id || 'sub_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const now = body.createdAt || new Date().toISOString();
    const item = { ...body, id, createdAt: now };

    await env.BOOKPILL_KV.put('sub:' + id, JSON.stringify(item));

    const idxRaw = await env.BOOKPILL_KV.get('sub:index');
    let ids = idxRaw ? JSON.parse(idxRaw) : [];
    ids = [id, ...ids.filter(x => x !== id)].slice(0, 500);
    await env.BOOKPILL_KV.put('sub:index', JSON.stringify(ids));

    // 更新统计
    const statsRaw = await env.BOOKPILL_KV.get('sub:stats');
    const stats = statsRaw ? JSON.parse(statsRaw) : { total: 0, approved: 0, contributors: [] };
    stats.total = ids.length;
    stats.approved += (body.status === 'approved' ? 1 : 0);
    if (body.contributor && !stats.contributors.includes(body.contributor)) stats.contributors.push(body.contributor);
    await env.BOOKPILL_KV.put('sub:stats', JSON.stringify(stats));

    return new Response(JSON.stringify({ok: true, id}), { headers: corsHeaders });
  } catch (e) {
    return new Response(JSON.stringify({ok: false, error: String(e)}), {status:500, headers: corsHeaders});
  }
}
