/**
 * BookPill 社区数据读取 —— GitHub Files API 后端
 * GET /api/list?status=approved&limit=50
 * Secret: GITHUB_TOKEN (Pages Settings → Variables and secrets)
 * Repo: Josie-design-dhb/BookPill, 文件: data/community-submissions.json
 */

const REPO = 'Josie-design-dhb/BookPill';
const FILE_PATH = 'data/community-submissions.json';
const BRANCH = 'main';

function fromBase64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function githubGet(env) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/contents/${FILE_PATH}?ref=${BRANCH}`, {
    headers: {
      'Authorization': `Bearer ${env.GITHUB_TOKEN}`,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'BookPill'
    }
  });
  if (res.status === 404) return { sha: null, content: [] };  // 文件还不存在，第一次访问
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  const data = await res.json();
  const content = fromBase64(data.content);
  return { sha: data.sha, content };
}

async function githubPut(env, newContent, sha) {
  const body = {
    message: `[BookPill] 更新社区数据 (${new Date().toISOString()})`,
    content: btoa(JSON.stringify(newContent, null, 2)),
    branch: BRANCH
  };
  if (sha) body.sha = sha;
  const res = await fetch(`https://api.github.com/repos/${REPO}/contents/${FILE_PATH}`, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${env.GITHUB_TOKEN}`,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'BookPill',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`GitHub PUT ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function onRequest(context) {
  const { request, env } = context;
  const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };

  if (request.method !== 'GET') return new Response('method not allowed', {status:405, headers: corsHeaders});
  if (!env.GITHUB_TOKEN) return new Response(JSON.stringify({ok:false, error:'NO_GITHUB_TOKEN', hint:'在 Pages Settings → Variables and secrets 里添加 GITHUB_TOKEN'}), {status:503, headers: corsHeaders});

  try {
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const limit = parseInt(url.searchParams.get('limit') || '100', 10);

    const { content } = await githubGet(env);
    let results = content || [];
    if (status) results = results.filter(x => x.status === status);
    results.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    results = results.slice(0, limit);

    const all = content || [];
    const stats = {
      total: all.length,
      approved: all.filter(x => x.status === 'approved').length,
      contributors: [...new Set(all.map(x => x.contributor).filter(Boolean))]
    };

    return new Response(JSON.stringify({ok:true, items:results, total:stats.total, stats}), {headers: corsHeaders});
  } catch (e) {
    return new Response(JSON.stringify({ok:false, error:String(e)}), {status:500, headers: corsHeaders});
  }
}

// Redeploy triggered: GITHUB_TOKEN should now be available
