/**
 * BookPill 社区投稿 → Cloudflare KV 存储
 * Binding: BOOKPILL_KV (需在 Pages Dashboard 手动绑定)
 * POST /api/submit  body: {title, author, domain, scene, insight, bookDesc, prescription, quote, audience, contributor, status}
 */
export default async function(req, env) {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json'
  };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!env.BOOKPILL_KV) return new Response(JSON.stringify({ok:false, error:'KV_NOT_BOUND'}), {status:503, headers: cors});
  if (req.method !== 'POST') return new Response(JSON.stringify({ok:false, error:'METHOD_NOT_ALLOWED'}), {status:405, headers: cors});

  try {
    const body = await req.json();
    const id = body.id || 'sub_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const now = body.createdAt || new Date().toISOString();
    const item = { ...body, id, createdAt: now };

    // 1. 写单个投稿
    await env.BOOKPILL_KV.put('sub:' + id, JSON.stringify(item));

    // 2. 更新 id 索引（只保留最近 500 条，避免无限增长）
    const idxRaw = await env.BOOKPILL_KV.get('sub:index');
    let ids = idxRaw ? JSON.parse(idxRaw) : [];
    // 去重（基于 id）
    ids = [id, ...ids.filter(x => x !== id)].slice(0, 500);
    await env.BOOKPILL_KV.put('sub:index', JSON.stringify(ids));

    // 3. 更新统计（异步，不阻塞响应）
    const statsRaw = await env.BOOKPILL_KV.get('sub:stats');
    const stats = statsRaw ? JSON.parse(statsRaw) : { total: 0, approved: 0, contributors: [] };
    stats.total = ids.length;
    stats.approved = stats.approved + (body.status === 'approved' ? 1 : 0);
    if (body.contributor && !stats.contributors.includes(body.contributor)) {
      stats.contributors.push(body.contributor);
    }
    await env.BOOKPILL_KV.put('sub:stats', JSON.stringify(stats));

    return new Response(JSON.stringify({ok: true, id}), { headers: cors });
  } catch (e) {
    return new Response(JSON.stringify({ok: false, error: String(e)}), {status: 500, headers: cors});
  }
}
