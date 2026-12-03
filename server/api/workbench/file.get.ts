// S2 工作台 · 读单文件（Contents API：正文 + blob SHA + 当前 ref SHA）
export default defineEventHandler(async (event) => {
  const cfg = wbConfig()
  const token = tokenFrom(event)
  const query = getQuery(event)
  const path = String(query.path ?? '')
  const ref = String(query.ref ?? cfg.branch)
  if (!path) throw createError({ statusCode: 400, statusMessage: '缺少 path 参数' })

  const res = await ghFetch(token, repoPath(cfg, `/contents/${encodeURI(path)}?ref=${encodeURIComponent(ref)}`))
  if (res.status === 404) {
    throw createError({ statusCode: 404, statusMessage: `文件不存在：${path}@${ref}` })
  }
  if (!res.ok) await ghError(res, '读取文件')
  const data = (await res.json()) as { content: string; sha: string; size: number; encoding: string }

  // 编辑基线 ref SHA（乐观锁用）
  const refRes = await ghFetch(token, repoPath(cfg, `/git/ref/heads/${cfg.branch}`))
  if (!refRes.ok) await ghError(refRes, '读取分支引用')
  const refObj = (await refRes.json()) as { object: { sha: string } }

  return {
    path,
    content: Buffer.from(data.content, 'base64').toString('utf8'),
    blobSha: data.sha,
    size: data.size,
    refSha: refObj.object.sha
  }
})
