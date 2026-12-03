// S2 工作台 · 身份验证（D1：PAT 即凭据即身份；D3：Owner 名单）
export default defineEventHandler(async (event) => {
  const token = tokenFrom(event)
  if (!token) {
    throw createError({ statusCode: 400, statusMessage: '缺少 PAT（x-wb-token）' })
  }
  const res = await ghFetch(token, '/user')
  if (!res.ok) await ghError(res, '身份验证')
  const user = (await res.json()) as { login: string; name?: string }
  const cfg = wbConfig()
  return {
    login: user.login,
    name: user.name ?? user.login,
    isOwner: cfg.ownerLogins.includes(user.login),
    repo: `${cfg.repoOwner}/${cfg.repoName}`,
    branch: cfg.branch
  }
})
