/**
 * BookPill 社区投稿 —— GitHub Files API 后端
 * POST /api/submit  body: {title, author, domain, scene, insight, bookDesc, prescription, quote, audience, contributor, status}
 * Secret: GITHUB_TOKEN
 * Repo: Josie-design-dhb/BookPill, 文件: data/community-submissions.json
 */

const REPO = 'Josie-design-dhb/BookPill';
const FILE_PATH = 'data/community-submissions.json';
const BRANCH = 'main';
const MAX_RETRIES = 3;

// UTF-8 safe base64 (Workers 原生 btoa 只支持 Latin1)
function toBase64(obj) {
  const json = JSON.stringify(obj, null, 2);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach(b => bin += String.fromCharCode(b));
  return btoa(bin);
}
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
      'User-Agent': 'BookPill'
    }
  });
  if (res.status === 404) return { sha: null, content: [] };
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  const data = await res.json();
  return { sha: data.sha, content: fromBase64(data.content) };
}

async function githubPut(env, newContent, sha) {
  const body = {
    message: `[BookPill] 更新社区数据 (${new Date().toISOString()})`,
    content: toBase64(newContent),
    branch: BRANCH
  };
  if (sha) body.sha = sha;
  const res = await fetch(`https://api.github.com/repos/${REPO}/contents/${FILE_PATH}`, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${env.GITHUB_TOKEN}`,
      'Accept': 'application/vnd.github+json',
      'User-Agent': 'BookPill',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`GitHub PUT ${res.status}`);
  return res.json();
}

export async function onRequest(context) {
  const { request, env } = context;
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json'
  };
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (!env.GITHUB_TOKEN) return new Response(JSON.stringify({ok:false, error:'NO_GITHUB_TOKEN', hint:'Pages Settings → Variables and secrets → 添加 GITHUB_TOKEN'}), {status:503, headers: corsHeaders});
  if (request.method !== 'POST') return new Response(JSON.stringify({ok:false, error:'METHOD_NOT_ALLOWED'}), {status:405, headers: corsHeaders});

  try {
    const body = await request.json();
    const id = body.id || 'sub_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const now = body.createdAt || new Date().toISOString();
    const newItem = { ...body, id, createdAt: now };

    // 乐观锁：读 → 追加 → 写；如果 409 Conflict（别人先写了），重试
    let lastErr;
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      try {
        const { sha, content } = await githubGet(env);
        const arr = Array.isArray(content) ? content : [];
        // 去重：同 id 覆盖
        const existIdx = arr.findIndex(x => x.id === id);
        if (existIdx >= 0) arr[existIdx] = newItem;
        else arr.push(newItem);
        await githubPut(env, arr, sha);
        return new Response(JSON.stringify({ok: true, id}), { headers: corsHeaders });
      } catch (e) {
        lastErr = e;
        if (!String(e).includes('409') && !String(e).includes('422')) throw e;
        // 冲突，等 50ms 重试
        await new Promise(r => setTimeout(r, 50));
      }
    }
    throw lastErr;
  } catch (e) {
    return new Response(JSON.stringify({ok: false, error: String(e)}), {status: 500, headers: corsHeaders});
  }
}
