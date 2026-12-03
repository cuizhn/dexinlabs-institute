<script setup lang="ts">
// S2 工作台 · 首页（MW-1 登录 / MW-2 入口 / D4 退役）
// D1：PAT 即凭据即身份（浏览器本地保存，随请求头透传，服务端不落盘）
definePageMeta({ ssr: false })

const patInput = ref('')
const identity = ref<WbIdentity | null>(null)
const authError = ref('')
const authing = ref(false)

const entries = ref<WbRegistryEntry[]>([])
const treeFiles = ref<{ path: string; sha: string }[]>([])
const refSha = ref('')
const listError = ref('')
const loadingList = ref(false)
const retiring = ref('')

onMounted(() => {
  identity.value = wbGetIdentity()
  if (identity.value) loadList()
})

async function login() {
  authing.value = true
  authError.value = ''
  const t = patInput.value.trim()
  if (!t) {
    authError.value = '请输入 fine-grained PAT（Contents: write）'
    authing.value = false
    return
  }
  wbSetPat(t)
  try {
    const id = await wbApi<WbIdentity>('/api/workbench/identity', { method: 'POST' })
    identity.value = id
    wbSetIdentity(id)
    patInput.value = ''
    await loadList()
  } catch (e) {
    authError.value = `验证失败：${wbErrMsg(e)}`
    wbClearPat()
  } finally {
    authing.value = false
  }
}

function logout() {
  wbClearPat()
  identity.value = null
  entries.value = []
  treeFiles.value = []
}

async function loadList() {
  loadingList.value = true
  listError.value = ''
  try {
    const tree = await wbApi<{ refSha: string; files: { path: string; sha: string }[] }>(
      '/api/workbench/tree'
    )
    refSha.value = tree.refSha
    treeFiles.value = tree.files
    const regFile = tree.files.find((f) => f.path === 'content/registry.yaml')
    if (regFile) {
      const r = await wbApi<{ content: string }>(
        `/api/workbench/file?path=${encodeURIComponent('content/registry.yaml')}`
      )
      entries.value = wbParseRegistry(r.content)
    }
  } catch (e) {
    listError.value = wbErrMsg(e)
  } finally {
    loadingList.value = false
  }
}

/** 未被 registry 登记的内容文件（T3 缺口的工作台侧显式呈现，不静默） */
const unregistered = computed(() => {
  const known = new Set(entries.value.map((e) => e.path).filter(Boolean))
  return treeFiles.value
    .filter((f) => f.path.endsWith('.md') && f.path.startsWith('content/') && !known.has(f.path))
    .map((f) => f.path)
})

async function retire(entry: WbRegistryEntry) {
  if (!entry.path) return
  const reason = window.prompt(
    `退役 ${entry.id}「${entry.title}」：文件将从仓库移除，registry 记录永久保留（retired: true），ID 不复用。请输入退役原因（必填，留痕）：`
  )
  if (reason === null) return
  if (!reason.trim()) {
    window.alert('原因必填（不得静默退役）')
    return
  }
  retiring.value = entry.id
  try {
    const reg = await wbApi<{ content: string }>(
      `/api/workbench/file?path=${encodeURIComponent('content/registry.yaml')}`
    )
    const newReg = wbRetireRegistryEntry(reg.content, entry.id)
    const d = wbToday()
    const files = [
      { path: 'content/registry.yaml', content: newReg },
      { path: entry.path, content: null }
    ]
    const v = await wbApi<{ ok: boolean; errors: string[] }>('/api/workbench/validate', {
      method: 'POST',
      body: { files }
    })
    if (!v.ok) {
      window.alert(`校验未通过，已阻断退役：\n${v.errors.join('\n')}`)
      return
    }
    const tree = await wbApi<{ refSha: string }>('/api/workbench/tree')
    await wbApi('/api/workbench/commit', {
      method: 'POST',
      body: {
        baseRefSha: tree.refSha,
        message: `content: 退役 ${entry.id}（${reason.trim()}）`,
        files
      }
    })
    await loadList()
  } catch (e) {
    window.alert(`退役失败：${wbErrMsg(e)}`)
  } finally {
    retiring.value = ''
  }
}

function byType(t: string) {
  return entries.value.filter((e) => e.type === t)
}
</script>

<template>
  <main class="wb-page">
    <header class="wb-head">
      <NuxtLink to="/" class="wb-back">← 阅读面</NuxtLink>
      <h1 class="wb-title">研究工作台</h1>
      <div v-if="identity" class="wb-identity">
        {{ identity.login }}<span v-if="identity.isOwner" class="wb-owner">Owner</span>
        <button class="wb-link" @click="logout">退出</button>
      </div>
    </header>

    <section v-if="!identity" class="wb-card">
      <h2>登录（D1：fine-grained PAT）</h2>
      <p class="wb-muted">
        输入你的 GitHub fine-grained PAT（本仓库 Contents: write 权限）。令牌只保存在本机浏览器，
        随请求透传给 GitHub；服务端不落盘。身份 = 令牌对应的 GitHub 账号；confirmed 状态仅 Owner 名单可操作（D3）。
      </p>
      <input
        v-model="patInput"
        type="password"
        placeholder="github_pat_…"
        autocomplete="off"
        @keyup.enter="login"
      />
      <button :disabled="authing" @click="login">{{ authing ? '验证中…' : '验证并进入' }}</button>
      <p v-if="authError" class="wb-bad">{{ authError }}</p>
    </section>

    <template v-else>
      <p v-if="listError" class="wb-bad">清单加载失败：{{ listError }}<button @click="loadList">重试</button></p>
      <p v-else-if="loadingList" class="wb-muted">加载中…</p>

      <template v-else>
        <div class="wb-toolbar">
          <NuxtLink to="/workbench/new" class="wb-primary">＋ 新建文档</NuxtLink>
          <button @click="loadList">刷新</button>
          <span class="wb-muted">基线 {{ refSha.slice(0, 7) }} · 分支 {{ identity.branch }}</span>
        </div>

        <div v-if="unregistered.length" class="wb-banner">
          发现 {{ unregistered.length }} 个未登记 registry 的内容文件（不静默）：
          <code v-for="p in unregistered" :key="p">{{ p }}</code>
        </div>

        <section v-for="t in ['research', 'findings', 'instructional']" :key="t" class="wb-card">
          <h2>{{ WB_COLLECTION_LABELS[t] }}（{{ t }}）</h2>
          <table class="wb-table">
            <thead>
              <tr><th>ID</th><th>标题</th><th>状态</th><th>文件</th><th>操作</th></tr>
            </thead>
            <tbody>
              <tr v-for="e in byType(t)" :key="e.id" :class="{ retired: e.retired }">
                <td><code>{{ e.id }}</code></td>
                <td>{{ e.title }}</td>
                <td>—</td>
                <td class="wb-path">{{ e.path }}</td>
                <td class="wb-ops">
                  <template v-if="!e.retired && e.path">
                    <NuxtLink :to="`/workbench/edit?path=${encodeURIComponent(e.path)}`">编辑</NuxtLink>
                    <NuxtLink :to="`/workbench/history?path=${encodeURIComponent(e.path)}`">历史</NuxtLink>
                    <button class="wb-link" :disabled="retiring === e.id" @click="retire(e)">
                      {{ retiring === e.id ? '退役中…' : '退役' }}
                    </button>
                  </template>
                  <span v-else class="wb-muted">已退役（记录永久保留）</span>
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      </template>
    </template>
  </main>
</template>

<style scoped>
.wb-page { max-width: 1100px; margin: 0 auto; padding: 1.5rem 1rem 4rem; font-family: var(--font-ui); }
.wb-head { display: flex; align-items: center; gap: 1rem; margin-bottom: 1rem; flex-wrap: wrap; }
.wb-title { font-size: 1.2rem; margin: 0; flex: 1; }
.wb-back { color: #1d4ed8; text-decoration: none; }
.wb-identity { font-size: .85rem; color: #4b5563; display: flex; gap: .5rem; align-items: center; }
.wb-owner { background: #dcfce7; color: #15803d; border-radius: 4px; padding: 0 .35rem; font-size: .75rem; }
.wb-card { border: 1px solid #e5e7eb; border-radius: 8px; padding: 1rem; margin-bottom: 1rem; background: #fff; }
.wb-card h2 { font-size: 1rem; margin: 0 0 .5rem; }
.wb-card input[type='password'] { width: 100%; max-width: 420px; padding: .45rem .6rem; border: 1px solid #d1d5db; border-radius: 6px; margin-right: .5rem; }
.wb-card button, .wb-toolbar button { padding: .4rem .9rem; border: 1px solid #d1d5db; background: #fff; border-radius: 6px; cursor: pointer; }
.wb-toolbar { display: flex; gap: .75rem; align-items: center; margin-bottom: 1rem; }
.wb-primary { background: #1d4ed8; color: #fff !important; padding: .45rem 1rem; border-radius: 6px; text-decoration: none; }
.wb-table { width: 100%; border-collapse: collapse; font-size: .88rem; }
.wb-table th, .wb-table td { text-align: left; padding: .35rem .5rem; border-bottom: 1px solid #f3f4f6; }
.wb-table tr.retired { opacity: .55; }
.wb-path { color: #6b7280; font-size: .8rem; }
.wb-ops { display: flex; gap: .6rem; }
.wb-ops a { color: #1d4ed8; text-decoration: none; }
.wb-link { background: none; border: 0; color: #b91c1c; cursor: pointer; padding: 0; font-size: .85rem; }
.wb-muted { color: #6b7280; font-size: .85rem; }
.wb-bad { color: #b91c1c; }
.wb-banner { background: #fef3c7; border: 1px solid #f59e0b; border-radius: 6px; padding: .5rem .75rem; margin-bottom: 1rem; font-size: .85rem; }
.wb-banner code { margin-right: .5rem; }
</style>
