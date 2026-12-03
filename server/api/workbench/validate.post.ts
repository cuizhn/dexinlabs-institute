// S2 工作台 · 保存前校验回显（D6=确认：从 GitHub API 拉工作副本，跑真实校验器）
// 单一事实源：scripts/validate-content.mjs（E1–E9 + E10 + W*，ADR-005 §3.3 严重度表，零新规则）。
// 做法：下载分支 tarball（1 次请求）→ 只取 content/**.md + registry.yaml → 临时目录叠加待提交文件 → spawn 校验器 → 解析输出。
import { execFile } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** 极简 tar 提取：只取匹配 keep() 的常规文件，返回 路径→Buffer */
function extractTar(buf: Buffer, keep: (p: string) => boolean): Map<string, Buffer> {
  const out = new Map<string, Buffer>()
  let off = 0
  while (off + 512 <= buf.length) {
    const header = buf.subarray(off, off + 512)
    if (header.every((b) => b === 0)) break // 结束块
    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '')
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '')
    const sizeStr = header.subarray(124, 136).toString('utf8').replace(/[\0 ].*$/, '').trim()
    const size = sizeStr ? parseInt(sizeStr, 8) : 0
    const typeflag = String.fromCharCode(header[156] ?? 0)
    const full = prefix ? `${prefix}/${name}` : name
    off += 512
    if (typeflag === '0' || typeflag === '\0') {
      const data = buf.subarray(off, off + size)
      if (keep(full)) out.set(full, Buffer.from(data))
    }
    off += Math.ceil(size / 512) * 512
  }
  return out
}

export default defineEventHandler(async (event) => {
  const cfg = wbConfig()
  const token = tokenFrom(event)
  const body = await readBody<{ files: { path: string; content: string | null }[] }>(event)
  const proposed = Array.isArray(body?.files) ? body.files : []

  const repoRoot = process.cwd()
  const scriptPath = path.join(repoRoot, 'scripts', 'validate-content.mjs')
  if (!existsSync(scriptPath)) {
    // 生产 materialization 属部署批（未授权部署）；此处显式报错而非静默跳过（R2）
    throw createError({
      statusCode: 501,
      statusMessage: '校验器脚本不在运行时文件系统中：生产环境的 scripts/ 物料化属部署批事项，当前仅支持本地/dev 运行'
    })
  }

  // 1. 拉分支 tarball（公开仓可匿名；带 token 提高限额）
  const tarRes = await ghFetch(token, repoPath(cfg, `/tarball/${cfg.branch}`), {})
  if (!tarRes.ok) await ghError(tarRes, '下载工作副本')
  const gz = Buffer.from(await tarRes.arrayBuffer())
  const tar = gunzipSync(gz)
  const entries = extractTar(tar, (p) => {
    // tarball 路径带顶层目录前缀 owner-repo-sha/
    const rel = p.replace(/^[^/]+\//, '')
    return (rel.startsWith('content/') && rel.endsWith('.md')) || rel === 'content/registry.yaml'
  })

  // 2. 临时目录落盘 + 叠加待提交文件
  const tmp = mkdtempSync(path.join(tmpdir(), 'dexin-wb-validate-'))
  try {
    for (const [p, data] of entries) {
      const rel = p.replace(/^[^/]+\//, '')
      const dest = path.join(tmp, rel)
      mkdirSync(path.dirname(dest), { recursive: true })
      writeFileSync(dest, data)
    }
    for (const f of proposed) {
      const dest = path.join(tmp, f.path)
      if (f.content === null) {
        rmSync(dest, { force: true })
        continue
      }
      mkdirSync(path.dirname(dest), { recursive: true })
      writeFileSync(dest, f.content, 'utf8')
    }

    // 3. spawn 真实校验器（cwd=tmp → 其 ROOT=tmp；schema 经脚本相对导入仍取仓内单一事实源）
    let stdout = ''
    let exitCode = 0
    try {
      const r = await execFileAsync(process.execPath, [scriptPath], {
        cwd: tmp,
        timeout: 60_000,
        maxBuffer: 8 * 1024 * 1024,
        env: { ...process.env }
      })
      stdout = r.stdout
    } catch (e) {
      const err = e as { code?: number; stdout?: string; stderr?: string; killed?: boolean }
      if (err.killed) {
        throw createError({ statusCode: 504, statusMessage: '校验器超时（60s）' })
      }
      if (typeof err.code === 'number') {
        exitCode = err.code
        stdout = err.stdout ?? ''
      } else {
        throw createError({
          statusCode: 500,
          statusMessage: `校验器执行失败：${err.stderr || err.message || String(err)}`
        })
      }
    }

    // 4. 解析输出行（"  E9 path → field: msg" / "  W3 ..."），严重度分类沿用 ADR-005 §3.3
    const errors: string[] = []
    const warnings: string[] = []
    for (const line of stdout.split('\n')) {
      const m = /^\s*(E\d+|W\d+)\s+(.*)$/.exec(line)
      if (!m) continue
      const [, code, msg] = m
      const text = `${code} ${msg}`.trim()
      if (code === 'E10' || code.startsWith('W')) warnings.push(text)
      else errors.push(text)
    }
    if (exitCode !== 0 && errors.length === 0) {
      // 退出码非 0 但没解析到规则行 → 校验器自身异常，显式上抛原文（不得静默）
      errors.push(`校验器异常退出（exit ${exitCode}）：${stdout.trim().slice(0, 2000) || '(无输出)'}`)
    }

    return { ok: errors.length === 0 && exitCode === 0, exitCode, errors, warnings }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
