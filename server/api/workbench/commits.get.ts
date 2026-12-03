// S2 工作台 · 单文件提交历史（MW-7：Git = 版本与审计权威，不另建版本表）
export default defineEventHandler(async (event) => {
  const cfg = wbConfig()
  const token = tokenFrom(event)
  const query = getQuery(event)
  const path = String(query.path ?? '')
  if (!path) throw createError({ statusCode: 400, statusMessage: '缺少 path 参数' })

  const res = await ghFetch(
    token,
    repoPath(cfg, `/commits?path=${encodeURIComponent(path)}&per_page=50`)
  )
  if (!res.ok) await ghError(res, '读取提交历史')
  const commits = (await res.json()) as {
    sha: string
    commit: {
      message: string
      author: { name: string; date: string }
    }
  }[]

  return {
    path,
    commits: commits.map((c) => ({
      sha: c.sha,
      message: c.commit.message.split('\n')[0],
      author: c.commit.author?.name ?? '',
      date: c.commit.author?.date ?? ''
    }))
  }
})
