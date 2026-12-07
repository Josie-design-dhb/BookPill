/**
 * BookPill 社区数据读取
 * GET /api/list?status=approved&limit=50
 * Binding: BOOKPILL_KV
 */
export default async function(req, env) {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Content-Type': 'application/json'
  };
  if (req.method !== 'GET') return new Response('method not allowed', {status:405, headers: cors});
  if (!env.BOOKPILL_KV) return new Response(JSON.stringify({ok:false, error:'KV_NOT_BOUND'}), {status:503, headers: cors});

  const url = new URL(req.url);
  const status = url.searchParams.get('status');      // approved | pending | null(全部)
  const limit = parseInt(url.searchParams.get('limit') || '100', 10);

  try {
    // 1. 拿 id 索引
    const idxRaw = await env.BOOKPILL_KV.get('sub:index');
    const ids = idxRaw ? JSON.parse(idxRaw) : [];
    if (!ids.length) return new Response(JSON.stringify({ok:true, items:[], total:0, stats:{total:0, approved:0, contributors:[]}}), {headers: cors});

    // 2. 批量读每个投稿（KV 不支持 batch get，但 Workers 并发可以接受）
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

    // 3. 读统计
    const statsRaw = await env.BOOKPILL_KV.get('sub:stats');
    const stats = statsRaw ? JSON.parse(statsRaw) : {
      total: results.length,
      approved: results.filter(x => x.status === 'approved').length,
      contributors: [...new Set(results.map(x => x.contributor).filter(Boolean))]
    };

    return new Response(JSON.stringify({ok:true, items:results, total: stats.total, stats}), {headers: cors});
  } catch (e) {
    return new Response(JSON.stringify({ok:false, error:String(e)}), {status:500, headers: cors});
  }
}
