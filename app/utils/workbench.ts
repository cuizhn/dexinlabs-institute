// S2 工作台 · 客户端公共层（第十六批 D1–D8 落地）
// 纪律：正文字节直通（Monaco 文本 = 唯一权威，表单只是 frontmatter 的视图/控制器）；
//       registry.yaml 只做追加与单行改写（保留注释与既有字节）；一切失败显式呈现（R2）。
// 词表与枚举镜像 content.schema.mjs / StatusBadge.vue（单一事实源在 schema，此处漂移由 E9 兜底捕获）。
import YAML from 'yaml'

// ---------- 常量 ----------
export const WB_COLLECTION_LABELS: Record<string, string> = {
  research: '研究档案',
  findings: '研究结论',
  instructional: '教学设计'
}

export const WB_STATUS_LABELS: Record<string, Record<string, string>> = {
  research: { draft: '草稿', 'in-progress': '进行中', concluded: '已完成', archived: '已归档' },
  findings: {
    'pending-validation': '待验证',
    provisional: '暂定',
    confirmed: '已确认',
    superseded: '已取代',
    retracted: '已撤回'
  },
  instructional: {
    designing: '设计中',
    'ready-for-validation': '待教学验证',
    validated: '已验证',
    archived: '已归档'
  }
}

// 正文分节（Q7 软约定；镜像 content.schema.mjs sections）
export const WB_SECTIONS: Record<string, string[]> = {
  research: ['研究问题', '研究过程', '研究证据', '研究分析', '研究结论', '待解决问题', '关联研究'],
  findings: ['结论陈述', '研究依据', '推导过程', '适用范围', '限制与反例', '参考文献', '状态与修订记录'],
  instructional: ['设计目标', '设计依据', '教学结构']
}

export const WB_DOMAINS = ['textbook', 'pedagogy', 'structure', 'learning', 'diagnosis']
export const WB_ID_PREFIX: Record<string, string> = { research: 'R', findings: 'F', instructional: 'C' }
export const WB_ID_RE: Record<string, RegExp> = {
  research: /^R-\d{4}$/,
  findings: /^F-\d{4}$/,
  instructional: /^C-\d{4}$/
}

// ---------- PAT 与身份（D1：PAT 只存浏览器本地，随请求头透传，服务端不落盘） ----------
const WB_PAT_KEY = 'dexin.wb.pat'
const WB_IDENTITY_KEY = 'dexin.wb.identity'

export interface WbIdentity {
  login: string
  name: string
  isOwner: boolean
  repo: string
  branch: string
}

export function wbGetPat(): string | null {
  if (!import.meta.client) return null
  return localStorage.getItem(WB_PAT_KEY)
}
export function wbSetPat(token: string) {
  localStorage.setItem(WB_PAT_KEY, token)
}
export function wbClearPat() {
  localStorage.removeItem(WB_PAT_KEY)
  localStorage.removeItem(WB_IDENTITY_KEY)
}
export function wbGetIdentity(): WbIdentity | null {
  if (!import.meta.client) return null
  const raw = localStorage.getItem(WB_IDENTITY_KEY)
  return raw ? (JSON.parse(raw) as WbIdentity) : null
}
export function wbSetIdentity(id: WbIdentity | null) {
  if (id) localStorage.setItem(WB_IDENTITY_KEY, JSON.stringify(id))
  else localStorage.removeItem(WB_IDENTITY_KEY)
}

// ---------- API 包装 ----------
export async function wbApi<T>(
  url: string,
  opts: { method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<T> {
  const headers: Record<string, string> = {}
  const pat = wbGetPat()
  if (pat) headers['x-wb-token'] = pat
  return $fetch<T>(url, { method: opts.method ?? 'GET', body: opts.body, headers })
}

/** 显式错误文案（含服务端 statusMessage，不得静默） */
export function wbErrMsg(e: unknown): string {
  const err = e as { data?: { statusMessage?: string; message?: string }; message?: string }
  return err?.data?.statusMessage || err?.data?.message || err?.message || String(e)
}
export function wbErrStatus(e: unknown): number {
  const err = e as { status?: number; response?: { status?: number }; statusCode?: number }
  return err?.status ?? err?.response?.status ?? err?.statusCode ?? 0
}
export function wbErrData<T = Record<string, unknown>>(e: unknown): T | undefined {
  return (e as { data?: { data?: T } })?.data?.data
}

// ---------- frontmatter 文本操作（正文永不重序列化） ----------
export interface WbSplitDoc {
  hasFm: boolean
  fmRaw: string // 不含 --- 分隔线
  body: string // frontmatter 之后的正文（含前导换行）
}

export function wbSplitDoc(text: string): WbSplitDoc {
  const m = /^---\r?\n([\s\S]*?)\r?\n---(\r?\n?)/.exec(text)
  if (!m) return { hasFm: false, fmRaw: '', body: text }
  return { hasFm: true, fmRaw: m[1], body: text.slice(m[0].length) }
}

export function wbJoinDoc(fmRaw: string, body: string): string {
  return `---\n${fmRaw.replace(/\n+$/, '')}\n---\n${body.replace(/^\n/, '')}`
}

export function wbParseFm(fmRaw: string): Record<string, unknown> {
  const parsed = YAML.parse(fmRaw)
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
}

/** 重新序列化 frontmatter（键序 = 对象插入序 = 原文件序；仅表单实际变更时调用） */
export function wbStringifyFm(fm: Record<string, unknown>): string {
  return YAML.stringify(fm, { lineWidth: 0 }).replace(/\n+$/, '')
}

/** 把修改后的 fm 对象写回全文（body 原样保留） */
export function wbWithFm(text: string, fm: Record<string, unknown>): string {
  const { body } = wbSplitDoc(text)
  return wbJoinDoc(wbStringifyFm(fm), body)
}

export function wbToday(): string {
  return new Date().toISOString().slice(0, 10)
}

// ---------- registry.yaml 文本操作（保留注释：追加 / 单行改写） ----------
export interface WbRegistryEntry {
  id: string
  type: string
  title?: string
  created?: string
  path?: string
  retired?: boolean
}

export function wbParseRegistry(text: string): WbRegistryEntry[] {
  const parsed = YAML.parse(text) as { entries?: WbRegistryEntry[] } | null
  return Array.isArray(parsed?.entries) ? parsed!.entries : []
}

/** 取号只向未来（ADR-004 §3.2：退役编号不回收） */
export function wbNextId(entries: WbRegistryEntry[], collection: string): string {
  const prefix = WB_ID_PREFIX[collection]
  let max = 0
  for (const e of entries) {
    const m = new RegExp(`^${prefix}-(\\d{4})$`).exec(String(e.id ?? ''))
    if (m) max = Math.max(max, parseInt(m[1], 10))
  }
  return `${prefix}-${String(max + 1).padStart(4, '0')}`
}

function yamlStr(v: string): string {
  return JSON.stringify(v) // JSON 字符串是合法 YAML 双引号标量
}

/** 末尾追加新注册项（不触碰既有字节） */
export function wbAppendRegistryEntry(
  text: string,
  entry: { id: string; type: string; title: string; created: string; path: string }
): string {
  const base = text.endsWith('\n') ? text : `${text}\n`
  const block = [
    `  - id: ${entry.id}`,
    `    type: ${entry.type}`,
    `    title: ${yamlStr(entry.title)}`,
    `    created: ${yamlStr(entry.created)}`,
    `    path: ${entry.path}`,
    `    retired: false`,
    ``
  ].join('\n')
  return `${base}\n${block}`
}

/** 退役（D4）：条目块内 retired: false → true；缺行则补一行。永不物理删除记录 */
export function wbRetireRegistryEntry(text: string, id: string): string {
  const lines = text.split('\n')
  const start = lines.findIndex((l) => new RegExp(`^\\s*-\\s+id:\\s*${id}\\s*$`).test(l))
  if (start < 0) throw new Error(`registry 中未找到条目 ${id}`)
  let end = lines.length
  for (let i = start + 1; i < lines.length; i++) {
    if (/^\s*-\s+id:/.test(lines[i])) {
      end = i
      break
    }
  }
  let done = false
  for (let i = start; i < end; i++) {
    if (/^\s*retired:\s*false\s*$/.test(lines[i])) {
      lines[i] = lines[i].replace('false', 'true')
      done = true
      break
    }
    if (/^\s*retired:\s*true\s*$/.test(lines[i])) {
      done = true
      break
    }
  }
  if (!done) lines.splice(end, 0, `    retired: true`)
  return lines.join('\n')
}

// ---------- 新建模板 ----------
export function wbNewDocText(
  collection: string,
  o: { docId: string; title: string; description?: string; extra?: Record<string, unknown> }
): string {
  const fm: Record<string, unknown> = {
    docId: o.docId,
    title: o.title,
    description: o.description ?? '',
    created: wbToday(),
    ...(o.extra ?? {})
  }
  const defaults: Record<string, Record<string, unknown>> = {
    research: { domain: 'pedagogy', status: 'draft', findings: [], related: [], tags: [] },
    findings: {
      status: 'pending-validation',
      sources: [],
      evidence: [],
      scope: '',
      instructional: [],
      superseded_by: null,
      tags: []
    },
    instructional: { status: 'designing', based_on: [], research: [], tags: [] }
  }
  const full = { ...fm, ...defaults[collection] }
  // extra 覆盖 defaults（如新建时已选 domain/based_on）
  if (o.extra) Object.assign(full, o.extra)
  const body = [`# ${o.title}`, '', ...WB_SECTIONS[collection].flatMap((s) => [`## ${s}`, ''])].join('\n')
  return wbJoinDoc(wbStringifyFm(full), body)
}

/** 新建文件路径约定（Q8：findings 用 ID，research/instructional 用 slug） */
export function wbPathFor(collection: string, docId: string, slug?: string): string {
  if (collection === 'findings') return `content/findings/${docId}.md`
  const s = (slug ?? docId).trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')
  return `content/${collection}/${s || docId}.md`
}

// ---------- 草稿保护（D5=A：仅浏览器本地，非权威） ----------
export function wbSaveDraft(path: string, text: string) {
  if (!import.meta.client) return
  localStorage.setItem(`dexin.wb.draft.${path}`, JSON.stringify({ text, ts: Date.now() }))
}
export function wbLoadDraft(path: string): { text: string; ts: number } | null {
  if (!import.meta.client) return null
  const raw = localStorage.getItem(`dexin.wb.draft.${path}`)
  if (!raw) return null
  try {
    return JSON.parse(raw) as { text: string; ts: number }
  } catch {
    return null
  }
}
export function wbClearDraft(path: string) {
  if (!import.meta.client) return
  localStorage.removeItem(`dexin.wb.draft.${path}`)
}

// ---------- 状态变更留痕（Q10a append-only / Q10c / Q11 / E8） ----------
/** 向「## 状态与修订记录」节末尾追加一条记录；无该节则在文末创建 */
export function wbAppendStatusRecord(text: string, record: string): string {
  const heading = /^##\s+状态与修订记录\s*$/m
  const m = heading.exec(text)
  const line = `- ${record}`
  if (!m) {
    return `${text.replace(/\n*$/, '')}\n\n## 状态与修订记录\n\n${line}\n`
  }
  const start = m.index + m[0].length
  const rest = text.slice(start)
  const next = /\n##\s/.exec(rest)
  if (next) {
    const at = start + next.index
    const before = text.slice(0, at).replace(/\n*$/, '')
    return `${before}\n${line}\n${text.slice(at)}`
  }
  return `${text.replace(/\n*$/, '')}\n${line}\n`
}

export interface WbTransitionCheck {
  ok: boolean
  reason?: string
}

/**
 * 状态转换前置守卫（Q10c/Q11/D3；服务端 E7/E8/E9 仍兜底）：
 * - confirmed：仅 Owner（网页代录裁定 = 合法，人驱动留痕）
 * - designing → ready-for-validation：三节齐全 + 至少一条 based_on（转换前置条件，非构建硬约束）
 * - validated：validation_scope 四要素必填（Q10d=A）
 * - superseded：superseded_by 必填（E7）
 * - archived / retracted：须给原因（留痕）
 */
export function wbCheckTransition(
  collection: string,
  from: string,
  to: string,
  ctx: { fm: Record<string, unknown>; body: string; isOwner: boolean }
): WbTransitionCheck {
  if (from === to) return { ok: false, reason: '目标状态与当前状态相同' }

  if (collection === 'findings' && to === 'confirmed' && !ctx.isOwner) {
    return { ok: false, reason: 'confirmed 仅 Owner 账号可操作（R3：不得由 AI/脚本/研究者自动赋值）' }
  }
  if (collection === 'instructional' && to === 'ready-for-validation') {
    const missing = WB_SECTIONS.instructional.filter((s) => !new RegExp(`^#{2,3}\\s+${s}\\s*$`, 'm').test(ctx.body))
    if (missing.length) {
      return { ok: false, reason: `转换前置条件不满足（Q10c）：缺少「${missing.join('」「')}」节` }
    }
    const basedOn = (ctx.fm.based_on as string[] | undefined) ?? []
    if (basedOn.length < 1) {
      return { ok: false, reason: '转换前置条件不满足（Q10c）：至少需要一条完整 based_on 引用' }
    }
  }
  if (collection === 'instructional' && to === 'validated') {
    const vs = ctx.fm.validation_scope as Record<string, string> | undefined
    const keys = ['audience', 'content', 'method', 'outcome']
    if (!vs || keys.some((k) => !String(vs[k] ?? '').trim())) {
      return { ok: false, reason: '进入 validated 必须填写验证范围四要素（Q10d：教学对象/教学内容/测量方式/结果与局限）' }
    }
  }
  if (collection === 'findings' && to === 'superseded' && !String(ctx.fm.superseded_by ?? '').trim()) {
    return { ok: false, reason: 'superseded 必须填写 superseded_by（E7）' }
  }
  return { ok: true }
}
