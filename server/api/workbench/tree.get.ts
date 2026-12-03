// S2 工作台 · 内容树（content/** + registry.yaml + 当前 ref SHA，供乐观锁基线）
export default defineEventHandler(async (event) => {
  const cfg = wbConfig()
  const token = tokenFrom(event)

  const refRes = await ghFetch(token, repoPath(cfg, `/git/ref/heads/${cfg.branch}`))
  if (!refRes.ok) await ghError(refRes, '读取分支引用')
  const ref = (await refRes.json()) as { object: { sha: string } }

  const treeRes = await ghFetch(
    token,
    repoPath(cfg, `/git/trees/${ref.object.sha}?recursive=1`)
  )
  if (!treeRes.ok) await ghError(treeRes, '读取仓库树')
  const tree = (await treeRes.json()) as {
    tree: { path: string; type: string; sha: string; size?: number }[]
  }

  const files = tree.tree
    .filter((t) => t.type === 'blob')
    .filter((t) => (t.path.startsWith('content/') && t.path.endsWith('.md')) || t.path === 'content/registry.yaml')
    .map((t) => ({ path: t.path, sha: t.sha, size: t.size ?? 0 }))

  return { refSha: ref.object.sha, branch: cfg.branch, files }
})
