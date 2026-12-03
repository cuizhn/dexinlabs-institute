// S2 工作台 · GitHub API 公共层（第十六批 D1/D3/D6）
// 提交序列照报告 14 §二.3 取证：GET ref → POST blobs → POST trees(base_tree) → POST commits → PATCH ref（非 force = 乐观锁）
// PAT 只经请求头透传，不落盘、不记日志（D1：fine-grained PAT，Owner infra 发放）

export interface WbConfig {
  repoOwner: string
  repoName: string
  branch: string
  ownerLogins: string[]
}

export function wbConfig(): WbConfig {
  const rc = useRuntimeConfig()
  const wb = (rc.workbench ?? {}) as Record<string, string>
  return {
    repoOwner: wb.repoOwner || 'cuizhn',
    repoName: wb.repoName || 'dexinlabs-institute',
    branch: wb.branch || 'main',
    ownerLogins: String(wb.ownerLogins || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  }
}

/** 读操作 token 可选（公开仓匿名可读，限额 60/h）；写操作必须带 token */
export async function ghFetch(
  token: string | undefined | null,
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'dexin-institute-workbench'
  }
  if (token) headers.Authorization = `Bearer ${token}`
  const fetchInit: RequestInit = { method: init.method ?? 'GET', headers }
  if (init.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    fetchInit.body = JSON.stringify(init.body)
  }
  return fetch(`https://api.github.com${path}`, fetchInit)
}

/** 把 GitHub API 的非 2xx 转成带上下文的显式错误（R2：不得静默） */
export async function ghError(res: Response, action: string): Promise<never> {
  let detail = ''
  try {
    const j = (await res.json()) as { message?: string; errors?: unknown[] }
    detail = j?.message ? `：${j.message}` : ''
  } catch {
    /* 无 JSON body 时只留状态码 */
  }
  throw createError({
    statusCode: res.status >= 400 && res.status < 500 ? res.status : 502,
    statusMessage: `GitHub ${action} 失败（HTTP ${res.status}）${detail}`
  })
}

export function repoPath(cfg: WbConfig, p: string): string {
  return `/repos/${cfg.repoOwner}/${cfg.repoName}${p}`
}

/** 从请求头取 PAT（浏览器 localStorage → 每请求携带；服务端不保存） */
export function tokenFrom(event: Parameters<typeof getHeader>[0]): string | undefined {
  const h = getHeader(event, 'x-wb-token')
  return h && h.length > 0 ? h : undefined
}
