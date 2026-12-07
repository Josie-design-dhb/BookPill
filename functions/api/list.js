/**
 * BookPill 社区数据读取
 * GET /api/list?status=approved&limit=50
 * Binding: BOOKPILL_KV
 */
export async function onRequest(context) {
  const { request, env } = context;
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Content-Type': 'application/json'
  };
  if (request.method !== 'GET') return new Response('method not allowed', {status:405, headers: corsHeaders});
  if (!env.BOOKPILL_KV) return new Response(JSON.stringify({ok:false, error:'KV_NOT_BOUND'}), {status:503, headers: corsHeaders});

  const url = new URL(request.url);
  const status = url.searchParams.get('status');
  const limit = parseInt(url.searchParams.get('limit') || '100', 10);

  try {
    const idxRaw = await env.BOOKPILL_KV.get('sub:index');
    const ids = idxRaw ? JSON.parse(idxRaw) : [];
    if (!ids.length) {
      return new Response(JSON.stringify({ok:true, items:[], total:0, stats:{total:0, approved:0, contributors:[]}}), {headers: corsHeaders});
    }

    // 批量读每个投稿
    const items = await Promise.all(
      ids.slice(0, Math.min(limit * 3, 300)).map(async id => {
        const raw = await env.BOOKPILL_KV.get('sub:' + id);
        return raw ? JSON.parse(raw) : null;
      })
    );

    let results = items.filter(Boolean);
    if (status) results = results.filter(x => x.status === status);
    results.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    results = results.slice(0, limit);

    // 统计
    const statsRaw = await env.BOOKPILL_KV.get('sub:stats');
    const stats = statsRaw ? JSON.parse(statsRaw) : {
      total: results.length,
      approved: results.filter(x => x.status === 'approved').length,
      contributors: [...new Set(results.map(x => x.contributor).filter(Boolean))]
    };

    return new Response(JSON.stringify({ok:true, items:results, total:stats.total, stats}), {headers: corsHeaders});
  } catch (e) {
    return new Response(JSON.stringify({ok:false, error:String(e)}), {status:500, headers: corsHeaders});
  }
}
