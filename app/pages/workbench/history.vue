<script setup lang="ts">
// S2 工作台 · 历史版本（MW-7：Git = 版本与审计权威；commits 列表 + diff 查看 + 旧版恢复为新提交，不改写历史）
definePageMeta({ ssr: false })

const route = useRoute()
const router = useRouter()
const docPath = computed(() => String(route.query.path ?? ''))

const identity = ref<WbIdentity | null>(null)
const commits = ref<{ sha: string; message: string; author: string; date: string }[]>([])
const current = ref('')
const refSha = ref('')
const selected = ref<{ sha: string; content: string } | null>(null)
const loadingOld = ref(false)
const error = ref('')
const restoring = ref(false)
const doneMsg = ref('')

onMounted(async () => {
  identity.value = wbGetIdentity()
  if (!identity.value || !wbGetPat()) {
    router.replace('/workbench')
    return
  }
  try {
    const [c, f, t] = await Promise.all([
      wbApi<{ commits: typeof commits.value }>(
        `/api/workbench/commits?path=${encodeURIComponent(docPath.value)}`
      ),
      wbApi<{ content: string; refSha: string }>(
        `/api/workbench/file?path=${encodeURIComponent(docPath.value)}`
      ),
      wbApi<{ refSha: string }>('/api/workbench/tree')
    ])
    commits.value = c.commits
    current.value = f.content
    refSha.value = t.refSha
  } catch (e) {
    error.value = wbErrMsg(e)
  }
})

async function viewVersion(sha: string) {
  loadingOld.value = true
  error.value = ''
  try {
    const r = await wbApi<{ content: string }>(
      `/api/workbench/file?path=${encodeURIComponent(docPath.value)}&ref=${sha}`
    )
    selected.value = { sha, content: r.content }
  } catch (e) {
    error.value = wbErrMsg(e)
  } finally {
    loadingOld.value = false
  }
}

async function restore() {
  if (!selected.value) return
  restoring.value = true
  error.value = ''
  doneMsg.value = ''
  try {
    const files = [{ path: docPath.value, content: selected.value.content }]
    const v = await wbApi<{ ok: boolean; errors: string[] }>('/api/workbench/validate', {
      method: 'POST',
      body: { files }
    })
    if (!v.ok) {
      error.value = `旧版内容未通过当前校验，已阻断恢复：\n${v.errors.join('\n')}`
      return
    }
    const t = await wbApi<{ refSha: string }>('/api/workbench/tree')
    const r = await wbApi<{ commitSha: string }>('/api/workbench/commit', {
      method: 'POST',
      body: {
        baseRefSha: t.refSha,
        message: `content: 恢复 ${docPath.value} 至 ${selected.value.sha.slice(0, 7)}（旧版内容新提交，不改写历史）`,
        files
      }
    })
    doneMsg.value = `已恢复为新提交 ${r.commitSha.slice(0, 7)}`
    current.value = selected.value.content
    const c = await wbApi<{ commits: typeof commits.value }>(
      `/api/workbench/commits?path=${encodeURIComponent(docPath.value)}`
    )
    commits.value = c.commits
  } catch (e) {
    error.value = wbErrMsg(e)
  } finally {
    restoring.value = false
  }
}
</script>

<template>
  <main class="wb-page">
    <header class="wb-head">
      <NuxtLink to="/workbench" class="wb-back">← 工作台</NuxtLink>
      <h1 class="wb-title">历史 <code>{{ docPath }}</code></h1>
    </header>

    <p v-if="error" class="wb-bad wb-pre">{{ error }}</p>
    <p v-if="doneMsg" class="wb-ok">{{ doneMsg }}</p>

    <div class="wb-cols">
      <section class="wb-card">
        <h2>提交记录（最近 50 条）</h2>
        <ul class="wb-commits">
          <li
            v-for="c in commits"
            :key="c.sha"
            :class="{ on: selected?.sha === c.sha }"
            @click="viewVersion(c.sha)"
          >
            <code>{{ c.sha.slice(0, 7) }}</code>
            <span class="msg">{{ c.message }}</span>
            <span class="meta">{{ c.author }} · {{ new Date(c.date).toLocaleString() }}</span>
          </li>
        </ul>
        <p v-if="loadingOld" class="wb-muted">读取旧版中…</p>
      </section>

      <section class="wb-card wb-diff">
        <h2>
          对照
          <span v-if="selected" class="wb-muted">左 = {{ selected.sha.slice(0, 7) }} 旧版，右 = 当前版</span>
        </h2>
        <template v-if="selected">
          <WorkbenchMonacoBox
            :model-value="current"
            :diff-original="selected.content"
            language="markdown"
            height="55vh"
          />
          <button class="wb-restore" :disabled="restoring" @click="restore">
            {{ restoring ? '恢复中…' : '恢复此版本（作为新提交，先校验）' }}
          </button>
        </template>
        <p v-else class="wb-muted">点击左侧提交查看该版本与当前版的差异。</p>
      </section>
    </div>
  </main>
</template>

<style scoped>
.wb-page { max-width: 1400px; margin: 0 auto; padding: 1.5rem 1rem 4rem; font-family: var(--font-ui); }
.wb-head { display: flex; align-items: center; gap: 1rem; margin-bottom: 1rem; }
.wb-title { font-size: 1.1rem; margin: 0; flex: 1; }
.wb-title code { font-size: .85rem; color: #4b5563; }
.wb-back { color: #1d4ed8; text-decoration: none; }
.wb-cols { display: grid; grid-template-columns: 380px 1fr; gap: 1rem; }
@media (max-width: 960px) { .wb-cols { grid-template-columns: 1fr; } }
.wb-card { border: 1px solid #e5e7eb; border-radius: 8px; padding: 1rem; background: #fff; }
.wb-card h2 { font-size: .95rem; margin: 0 0 .5rem; }
.wb-commits { list-style: none; margin: 0; padding: 0; max-height: 55vh; overflow: auto; }
.wb-commits li { padding: .4rem .5rem; border-bottom: 1px solid #f3f4f6; cursor: pointer; display: grid; gap: .1rem; }
.wb-commits li.on { background: #eff6ff; }
.wb-commits code { color: #1d4ed8; font-size: .8rem; }
.wb-commits .msg { font-size: .85rem; }
.wb-commits .meta { color: #6b7280; font-size: .75rem; }
.wb-restore { margin-top: .6rem; background: #b45309; color: #fff; border: 0; border-radius: 6px; padding: .45rem 1rem; cursor: pointer; }
.wb-restore:disabled { opacity: .5; }
.wb-muted { color: #6b7280; font-size: .85rem; }
.wb-ok { color: #15803d; }
.wb-bad { color: #b91c1c; }
.wb-pre { white-space: pre-wrap; }
</style>
