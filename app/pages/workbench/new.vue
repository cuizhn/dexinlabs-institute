<script setup lang="ts">
// S2 工作台 · 新建文档（MW-2：选集合 → 自动取号写 registry → 模板骨架 → 同一 commit 落库）
// 取号只向未来（ADR-004 §3.2）；registry 追加采用文本尾部追加（保留注释字节）；
// S1/T3 证实 Studio 新建绕过 registry —— 本实现把 doc + registry 强制绑进同一原子提交。
definePageMeta({ ssr: false })

const router = useRouter()
const identity = ref<WbIdentity | null>(null)
const step = ref<'form' | 'working' | 'done'>('form')
const error = ref('')

const collection = ref<'research' | 'findings' | 'instructional'>('research')
const title = ref('')
const description = ref('')
const slug = ref('') // research / instructional 路径用
const domain = ref('pedagogy')
const basedOn = ref('') // instructional：F-NNNN 逗号分隔（schema min 1）
const sources = ref('') // findings：R-NNNN[#ev-NN] 逗号分隔（schema min 1）

const entries = ref<WbRegistryEntry[]>([])
const refSha = ref('')
const nextId = computed(() => wbNextId(entries.value, collection.value))
const filePath = computed(() => wbPathFor(collection.value, nextId.value, slug.value || title.value))
const needSlug = computed(() => collection.value !== 'findings')

onMounted(async () => {
  identity.value = wbGetIdentity()
  if (!identity.value || !wbGetPat()) {
    router.replace('/workbench')
    return
  }
  await reload()
})

async function reload() {
  try {
    const tree = await wbApi<{ refSha: string; files: { path: string }[] }>('/api/workbench/tree')
    refSha.value = tree.refSha
    const r = await wbApi<{ content: string }>(
      `/api/workbench/file?path=${encodeURIComponent('content/registry.yaml')}`
    )
    registryRaw.value = r.content
    entries.value = wbParseRegistry(r.content)
  } catch (e) {
    error.value = wbErrMsg(e)
  }
}
const registryRaw = ref('')

function splitList(raw: string): string[] {
  return raw.split(/[,，\n]/).map((s) => s.trim()).filter(Boolean)
}

async function create() {
  error.value = ''
  if (!title.value.trim()) {
    error.value = '标题必填'
    return
  }
  if (collection.value === 'instructional' && splitList(basedOn.value).length < 1) {
    error.value = '教学设计至少需要一条 based_on 结论引用（schema 硬校验，E9 会阻断）'
    return
  }
  if (collection.value === 'findings' && splitList(sources.value).length < 1) {
    error.value = '研究结论至少需要一条 sources 研究依据（schema 硬校验，E9 会阻断）'
    return
  }
  if (entries.value.some((e) => e.path === filePath.value)) {
    error.value = `路径已被占用：${filePath.value}`
    return
  }

  step.value = 'working'
  try {
    const extra: Record<string, unknown> = {}
    if (collection.value === 'research') extra.domain = domain.value
    if (collection.value === 'instructional') extra.based_on = splitList(basedOn.value)
    if (collection.value === 'findings') extra.sources = splitList(sources.value)

    const docText = wbNewDocText(collection.value, {
      docId: nextId.value,
      title: title.value.trim(),
      description: description.value.trim(),
      extra
    })
    const newRegistry = wbAppendRegistryEntry(registryRaw.value, {
      id: nextId.value,
      type: collection.value,
      title: title.value.trim(),
      created: wbToday(),
      path: filePath.value
    })
    const files = [
      { path: filePath.value, content: docText },
      { path: 'content/registry.yaml', content: newRegistry }
    ]

    const v = await wbApi<{ ok: boolean; errors: string[] }>('/api/workbench/validate', {
      method: 'POST',
      body: { files }
    })
    if (!v.ok) {
      step.value = 'form'
      error.value = `校验未通过，已阻断创建：\n${v.errors.join('\n')}`
      return
    }

    const tree = await wbApi<{ refSha: string }>('/api/workbench/tree')
    const r = await wbApi<{ commitSha: string }>('/api/workbench/commit', {
      method: 'POST',
      body: {
        baseRefSha: tree.refSha,
        message: `content(${collection.value}): 新建 ${nextId.value}「${title.value.trim()}」（含 registry 登记，同一提交）`,
        files
      }
    })
    step.value = 'done'
    setTimeout(() => router.push(`/workbench/edit?path=${encodeURIComponent(filePath.value)}&sha=${r.commitSha.slice(0, 7)}`), 800)
  } catch (e) {
    step.value = 'form'
    error.value = wbErrMsg(e)
  }
}
</script>

<template>
  <main class="wb-page">
    <header class="wb-head">
      <NuxtLink to="/workbench" class="wb-back">← 工作台</NuxtLink>
      <h1 class="wb-title">新建文档</h1>
    </header>

    <p v-if="step === 'done'" class="wb-ok">已创建并提交（doc + registry 同一 commit）。正在进入编辑器…</p>
    <p v-else-if="step === 'working'" class="wb-muted">校验 → 提交中…</p>

    <section v-else class="wb-card">
      <div class="wb-field">
        <label>集合</label>
        <select v-model="collection">
          <option value="research">研究档案（R-NNNN）</option>
          <option value="findings">研究结论（F-NNNN）</option>
          <option value="instructional">教学设计（C-NNNN）</option>
        </select>
      </div>
      <div class="wb-field">
        <label>自动取号（只向未来，退役编号不回收）</label>
        <input :value="nextId" readonly class="wb-readonly" />
      </div>
      <div class="wb-field">
        <label>标题 *</label>
        <input v-model="title" />
      </div>
      <div class="wb-field">
        <label>摘要</label>
        <input v-model="description" />
      </div>
      <div v-if="needSlug" class="wb-field">
        <label>路径 slug（小写字母/数字/连字符；用于 URL）</label>
        <input v-model="slug" placeholder="例如 fraction-meaning" />
      </div>
      <div v-if="collection === 'research'" class="wb-field">
        <label>研究领域</label>
        <select v-model="domain">
          <option v-for="d in WB_DOMAINS" :key="d" :value="d">{{ d }}</option>
        </select>
      </div>
      <div v-if="collection === 'findings'" class="wb-field">
        <label>研究依据 sources *（R-NNNN 或 R-NNNN#ev-01，逗号分隔）</label>
        <input v-model="sources" />
      </div>
      <div v-if="collection === 'instructional'" class="wb-field">
        <label>依据结论 based_on *（F-NNNN，逗号分隔）</label>
        <input v-model="basedOn" />
      </div>
      <p class="wb-muted">
        将创建：<code>{{ filePath }}</code> + registry 追加 <code>{{ nextId }}</code>（两文件同一原子提交，先校验后提交）。
      </p>
      <p v-if="error" class="wb-bad wb-pre">{{ error }}</p>
      <button class="wb-primary" @click="create">校验并创建</button>
    </section>
  </main>
</template>

<style scoped>
.wb-page { max-width: 760px; margin: 0 auto; padding: 1.5rem 1rem 4rem; font-family: var(--font-ui); }
.wb-head { display: flex; align-items: center; gap: 1rem; margin-bottom: 1rem; }
.wb-title { font-size: 1.2rem; margin: 0; flex: 1; }
.wb-back { color: #1d4ed8; text-decoration: none; }
.wb-card { border: 1px solid #e5e7eb; border-radius: 8px; padding: 1rem; background: #fff; }
.wb-field { margin-bottom: .7rem; }
.wb-field label { display: block; font-size: .8rem; color: #374151; margin-bottom: .15rem; }
.wb-field input, .wb-field select { width: 100%; padding: .4rem .55rem; border: 1px solid #d1d5db; border-radius: 4px; font: inherit; box-sizing: border-box; }
.wb-readonly { background: #f3f4f6; color: #6b7280; }
.wb-primary { background: #1d4ed8; color: #fff; border: 0; border-radius: 6px; padding: .5rem 1.2rem; cursor: pointer; }
.wb-muted { color: #6b7280; font-size: .85rem; }
.wb-ok { color: #15803d; }
.wb-bad { color: #b91c1c; }
.wb-pre { white-space: pre-wrap; }
</style>
