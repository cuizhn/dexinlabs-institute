// S2 工作台 · 原子提交（Git Data API，照报告 14 §二.3 取证序列）
// GET ref（比对 baseRefSha → 不符即 409，拒绝静默覆盖）→ POST blobs → GET commit tree →
// POST trees(base_tree) → POST commits → PATCH ref（force:false，二次竞态保护）
// D4：文件删除（content:null）与 registry 修改在同一 tree/commit，天然原子。
interface CommitFile {
  path: string
  /** null = 从仓库删除该文件（仅用于退役语义，registry 记录永不物理删除） */
  content: string | null
}

export default defineEventHandler(async (event) => {
  const token = tokenFrom(event)
  if (!token) {
    throw createError({ statusCode: 401, statusMessage: '缺少 PAT：写操作必须以你的 GitHub 身份提交（D1）' })
  }
  const cfg = wbConfig()
  const body = await readBody<{ baseRefSha?: string; message: string; files: CommitFile[] }>(event)

  if (!body?.message?.trim()) {
    throw createError({ statusCode: 400, statusMessage: '缺少提交说明 message' })
  }
  if (!Array.isArray(body.files) || body.files.length === 0) {
    throw createError({ statusCode: 400, statusMessage: '缺少待提交文件 files' })
  }
  for (const f of body.files) {
    if (!f.path || f.path.includes('..')) {
      throw createError({ statusCode: 400, statusMessage: `非法文件路径：${f.path}` })
    }
    // 写路径白名单：只允许内容文件与 registry（不得经工作台改代码/架构文档）
    const allowed =
      (f.path.startsWith('content/') && f.path.endsWith('.md')) || f.path === 'content/registry.yaml'
    if (!allowed) {
      throw createError({ statusCode: 400, statusMessage: `工作台写路径仅限 content/**.md 与 registry.yaml：${f.path}` })
    }
  }

  // 1. 当前 ref（乐观锁基线）
  const refRes = await ghFetch(token, repoPath(cfg, `/git/ref/heads/${cfg.branch}`))
  if (!refRes.ok) await ghError(refRes, '读取分支引用')
  const ref = (await refRes.json()) as { object: { sha: string } }
  const headSha = ref.object.sha

  if (body.baseRefSha && body.baseRefSha !== headSha) {
    throw createError({
      statusCode: 409,
      statusMessage: `冲突：远端 ${cfg.branch} 已前进（基线 ${body.baseRefSha.slice(0, 7)} → 当前 ${headSha.slice(0, 7)}）。请先比对差异再决定，不做静默覆盖。`,
      data: { currentRefSha: headSha }
    })
  }

  // 2. blobs（保留文件才建 blob；删除项直接进 tree）
  const treeEntries: { path: string; mode: '100644'; type: 'blob'; sha: string | null }[] = []
  for (const f of body.files) {
    if (f.content === null) {
      treeEntries.push({ path: f.path, mode: '100644', type: 'blob', sha: null })
      continue
    }
    const blobRes = await ghFetch(token, repoPath(cfg, '/git/blobs'), {
      method: 'POST',
      body: { content: Buffer.from(f.content, 'utf8').toString('base64'), encoding: 'base64' }
    })
    if (!blobRes.ok) await ghError(blobRes, `创建 blob（${f.path}）`)
    const blob = (await blobRes.json()) as { sha: string }
    treeEntries.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha })
  }

  // 3. base_tree（当前 HEAD commit 的树）
  const headRes = await ghFetch(token, repoPath(cfg, `/git/commits/${headSha}`))
  if (!headRes.ok) await ghError(headRes, '读取 HEAD commit')
  const head = (await headRes.json()) as { tree: { sha: string } }

  const treeRes = await ghFetch(token, repoPath(cfg, '/git/trees'), {
    method: 'POST',
    body: { base_tree: head.tree.sha, tree: treeEntries }
  })
  if (!treeRes.ok) await ghError(treeRes, '创建树')
  const tree = (await treeRes.json()) as { sha: string }

  // 4. commit
  const commitRes = await ghFetch(token, repoPath(cfg, '/git/commits'), {
    method: 'POST',
    body: { message: body.message.trim(), tree: tree.sha, parents: [headSha] }
  })
  if (!commitRes.ok) await ghError(commitRes, '创建提交')
  const commit = (await commitRes.json()) as { sha: string }

  // 5. 更新 ref（非 force：若竞态期间又前进，GitHub 拒绝 → 显式 409）
  const updRes = await ghFetch(token, repoPath(cfg, `/git/refs/heads/${cfg.branch}`), {
    method: 'PATCH',
    body: { sha: commit.sha, force: false }
  })
  if (updRes.status === 409 || updRes.status === 422) {
    await ghError(updRes, '更新分支引用（竞态：远端在本次提交期间又前进，未覆盖任何内容，请重试）')
  }
  if (!updRes.ok) await ghError(updRes, '更新分支引用')

  return { commitSha: commit.sha, refSha: commit.sha, files: body.files.map((f) => f.path) }
})
