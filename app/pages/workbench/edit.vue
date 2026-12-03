<script setup lang="ts">
// S2 工作台 · 编辑页（MW-3/4/5/6）
// 架构纪律：Monaco 文本 = 唯一权威（字节直通）；表单只是 frontmatter 的视图/控制器；
// 正文永不经富文本重序列化（S1 报告 14 证伪 Studio 路线的根因，本实现从结构上排除）。
// 保存流程（守卫先行）：校验 E1–E9（错误阻断）→ 原子提交（baseRefSha 乐观锁）→ 失败/冲突显式呈现。
definePageMeta({ ssr: false })

const route = useRoute()
const router = useRouter()
const docPath = computed(() => String(route.query.path ?? ''))

const identity = ref<WbIdentity | null>(null)
const loading = ref(true)
const loadError = ref('')
const text = ref('')
const savedText = ref('') // 最近一次与远端一致的文本
const baseRefSha = ref('')
const blobSha = ref('')

const collection = computed(() => {
  const m = /^content\/(research|findings|instructional)\//.exec(docPath.value)
  return m ? m[1] : ''
})
const fm = computed(() => wbParseFm(wbSplitDoc(text.value).fmRaw))
const docId = computed(() => String(fm.value.docId ?? ''))

// ---------- 草稿保护（D5=A） ----------
const draftBanner = ref<{ text: string; ts: number } | null>(null)
let draftTimer: ReturnType<typeof setTimeout> | null = null
watch(text, (v) => {
  if (!docPath.value || loading.value) return
  if (draftTimer) clearTimeout(draftTimer)
  draftTimer = setTimeout(() => {
    if (v !== savedText.value) wbSaveDraft(docPath.value, v)
  }, 800)
})
function restoreDraft() {
  if (draftBanner.value) text.value = draftBanner.value.text
  draftBanner.value = null
}
function discardDraft() {
  wbClearDraft(docPath.value)
  draftBanner.value = null
}

// ---------- 表单字段描述（镜像 content.schema.mjs；漂移由 E9 兜底） ----------
interface FieldDef {
  key: string
  label: string
  type: 'text' | 'textarea' | 'list' | 'select' | 'readonly'
  options?: string[]
  required?: boolean
  nested?: string // target.* / validation_scope.*
}
const FIELDS: Record<string, FieldDef[]> = {
  research: [
    { key: 'docId', label: '文档 ID', type: 'readonly' },
    { key: 'title', label: '标题', type: 'text', required: true },
    { key: 'description', label: '摘要', type: 'text' },
    { key: 'domain', label: '研究领域', type: 'select', options: WB_DOMAINS },
    { key: 'findings', label: '关联结论（F-NNNN，逗号分隔）', type: 'list' },
    { key: 'related', label: '关联文档（逗号分隔）', type: 'list' },
    { key: 'tags', label: '标签（逗号分隔）', type: 'list' },
    { key: 'created', label: '创建日期', type: 'readonly' }
  ],
  findings: [
    { key: 'docId', label: '文档 ID', type: 'readonly' },
    { key: 'title', label: '标题', type: 'text', required: true },
    { key: 'description', label: '摘要', type: 'text' },
    { key: 'sources', label: '研究依据（R-NNNN 或 R-NNNN#ev-01，逗号分隔）', type: 'list', required: true },
    { key: 'evidence', label: '证据引用（逗号分隔）', type: 'list' },
    { key: 'scope', label: '适用范围（必填）', type: 'textarea', required: true },
    { key: 'instructional', label: '关联教学设计（C-NNNN，逗号分隔）', type: 'list' },
    { key: 'superseded_by', label: '被取代为（F-NNNN，仅 superseded 时必填）', type: 'text' },
    { key: 'tags', label: '标签（逗号分隔）', type: 'list' },
    { key: 'created', label: '创建日期', type: 'readonly' }
  ],
  instructional: [
    { key: 'docId', label: '文档 ID', type: 'readonly' },
    { key: 'title', label: '标题', type: 'text', required: true },
    { key: 'description', label: '摘要', type: 'text' },
    { key: 'based_on', label: '依据结论（F-NNNN，逗号分隔，至少一条）', type: 'list', required: true },
    { key: 'research', label: '关联研究档案（R-NNNN，逗号分隔）', type: 'list' },
    { key: 'target.topic', label: '定位 · 专题', type: 'text', nested: 'target' },
    { key: 'target.chapter', label: '定位 · 章节', type: 'text', nested: 'target' },
    { key: 'target.lesson', label: '定位 · 课时', type: 'text', nested: 'target' },
    { key: 'validation_scope.audience', label: '验证范围 · 教学对象', type: 'text', nested: 'validation_scope' },
    { key: 'validation_scope.content', label: '验证范围 · 教学内容', type: 'text', nested: 'validation_scope' },
    { key: 'validation_scope.method', label: '验证范围 · 测量方式', type: 'text', nested: 'validation_scope' },
    { key: 'validation_scope.outcome', label: '验证范围 · 结果与局限', type: 'textarea', nested: 'validation_scope' },
    { key: 'tags', label: '标签（逗号分隔）', type: 'list' },
    { key: 'created', label: '创建日期', type: 'readonly' }
  ]
}
const fields = computed(() => FIELDS[collection.value] ?? [])

function fieldVal(f: FieldDef): string {
  const src = f.nested ? ((fm.value[f.nested] ?? {}) as Record<string, unknown>) : fm.value
  const v = src[f.key.includes('.') ? f.key.split('.')[1]! : f.key]
  if (Array.isArray(v)) return v.join(', ')
  return v == null ? '' : String(v)
}
function setField(f: FieldDef, raw: string) {
  const next = JSON.parse(JSON.stringify(fm.value)) as Record<string, unknown>
  const leaf = f.key.includes('.') ? f.key.split('.')[1]! : f.key
  const target = f.nested ? (((next[f.nested] ?? {}) as Record<string, unknown>)) : next
  if (f.nested) next[f.nested] = target
  if (f.type === 'list') {
    target[leaf] = raw.split(/[,，\n]/).map((s) => s.trim()).filter(Boolean)
  } else {
    target[leaf] = raw
  }
  text.value = wbWithFm(text.value, next)
}

// ---------- 预览 ----------
const tab = ref<'form' | 'preview' | 'validation' | 'status'>('form')
const previewHtml = ref('')
const previewLoading = ref(false)
watch(
  [tab, text],
  async ([t]) => {
    if (t !== 'preview') return
    previewLoading.value = true
    try {
      const body = wbSplitDoc(text.value).body
      const r = await wbApi<{ html: string }>('/api/workbench/preview', {
        method: 'POST',
        body: { markdown: body }
      })
      previewHtml.value = r.html
    } catch (e) {
      previewHtml.value = `<p class="wb-error">预览失败：${wbErrMsg(e)}</p>`
    } finally {
      previewLoading.value = false
    }
  },
  { immediate: false }
)

// ---------- 校验回显（D6） ----------
const validation = ref<{ ok: boolean; errors: string[]; warnings: string[] } | null>(null)
const validating = ref(false)
async function runValidation(content: string) {
  validating.value = true
  try {
    validation.value = await wbApi('/api/workbench/validate', {
      method: 'POST',
      body: { files: [{ path: docPath.value, content }] }
    })
    return validation.value!
  } catch (e) {
    validation.value = { ok: false, errors: [`校验服务失败：${wbErrMsg(e)}`], warnings: [] }
    return validation.value
  } finally {
    validating.value = false
  }
}

// ---------- 状态变更（MW-6） ----------
const statusOptions = computed(() => Object.keys(WB_STATUS_LABELS[collection.value] ?? {}))
const transition = ref({
  to: '',
  ruling: '', // confirmed：Owner 裁定表述
  reason: '', // archived / retracted：原因
  vs: { audience: '', content: '', method: '', outcome: '' } // validated：四要素
})
const transitionError = ref('')

function applyTransition() {
  transitionError.value = ''
  const to = transition.value.to
  if (!to) return
  const from = String(fm.value.status ?? '')
  const next = JSON.parse(JSON.stringify(fm.value)) as Record<string, unknown>
  const bodyNow = wbSplitDoc(text.value).body

  // validated：先把四要素写入 fm（Q10d=A）
  if (collection.value === 'instructional' && to === 'validated') {
    next.validation_scope = { ...transition.value.vs }
  }
  const check = wbCheckTransition(collection.value, from, to, {
    fm: next,
    body: bodyNow,
    isOwner: identity.value?.isOwner ?? false
  })
  if (!check.ok) {
    transitionError.value = check.reason ?? '转换被拒绝'
    return
  }
  if (collection.value === 'findings' && to === 'confirmed' && !transition.value.ruling.trim()) {
    transitionError.value = 'confirmed 必须填写 Owner 裁定表述（E8：留裁定出处）'
    return
  }
  if (['archived', 'retracted'].includes(to) && !transition.value.reason.trim()) {
    transitionError.value = `转 ${to} 必须记录原因（Q10c：日期与原因，不得静默）`
    return
  }

  next.status = to
  if (collection.value === 'findings' && to === 'confirmed' && transition.value.ruling) {
    // scope 必填已由 schema 管住；此处允许同批更新
    next.updated = wbToday()
  }
  let newText = wbWithFm(text.value, next)
  const d = wbToday()
  let record = `${d} 状态 ${from} → ${to}`
  if (to === 'confirmed') {
    record = `${d} Owner 裁定升格：${from} → confirmed。裁定表述：「${transition.value.ruling.trim()}」（网页代录，裁定人：${identity.value?.login}；scope 见 frontmatter）`
  } else if (to === 'validated') {
    record = `${d} 状态 ${from} → validated。验证范围：对象「${transition.value.vs.audience}」内容「${transition.value.vs.content}」方式「${transition.value.vs.method}」结果与局限「${transition.value.vs.outcome}」`
  } else if (['archived', 'retracted'].includes(to)) {
    record = `${d} 状态 ${from} → ${to}。原因：${transition.value.reason.trim()}`
  }
  newText = wbAppendStatusRecord(newText, record)
  text.value = newText
  transition.value = { to: '', ruling: '', reason: '', vs: { audience: '', content: '', method: '', outcome: '' } }
}

// ---------- 保存（校验前置 → 原子提交 → 显式失败） ----------
function reloadKeepDraft() {
  window.location.reload()
}
const commitMsg = ref('')
const saveState = ref<'idle' | 'validating' | 'saving' | 'saved' | 'blocked' | 'error' | 'conflict'>('idle')
const saveError = ref('')
const conflictRemote = ref('')
let lastSavedSha = ''

async function doSave(rebaseSha?: string) {
  if (!docPath.value) return
  saveState.value = 'validating'
  saveError.value = ''

  // 保存时同步 updated（frontmatter 变更留痕）
  const next = JSON.parse(JSON.stringify(fm.value)) as Record<string, unknown>
  next.updated = wbToday()
  const outgoing = wbWithFm(text.value, next)

  const v = await runValidation(outgoing)
  if (!v.ok) {
    saveState.value = 'blocked'
    saveError.value = `校验未通过（${v.errors.length} 项错误），已阻断保存。请修正后重试。`
    return
  }

  saveState.value = 'saving'
  try {
    const r = await wbApi<{ commitSha: string; refSha: string }>('/api/workbench/commit', {
      method: 'POST',
      body: {
        baseRefSha: rebaseSha ?? baseRefSha.value,
        message: commitMsg.value.trim() || `content(${collection.value}): 更新 ${docId.value}`,
        files: [{ path: docPath.value, content: outgoing }]
      }
    })
    text.value = outgoing
    savedText.value = outgoing
    baseRefSha.value = r.refSha
    lastSavedSha = r.commitSha
    wbClearDraft(docPath.value)
    draftBanner.value = null
    saveState.value = 'saved'
  } catch (e) {
    if (wbErrStatus(e) === 409) {
      // 冲突：拉远端最新版呈现 diff，由用户选择（不静默覆盖）
      saveState.value = 'conflict'
      saveError.value = wbErrMsg(e)
      try {
        const remote = await wbApi<{ content: string; refSha: string }>(
          `/api/workbench/file?path=${encodeURIComponent(docPath.value)}`
        )
        conflictRemote.value = remote.content
        baseRefSha.value = remote.refSha
      } catch {
        conflictRemote.value = '(远端版本获取失败)'
      }
    } else {
      saveState.value = 'error'
      saveError.value = wbErrMsg(e)
    }
  }
}

// ---------- 加载 ----------
onMounted(async () => {
  identity.value = wbGetIdentity()
  if (!identity.value || !wbGetPat()) {
    router.replace('/workbench')
    return
  }
  try {
    const r = await wbApi<{ content: string; blobSha: string; refSha: string }>(
      `/api/workbench/file?path=${encodeURIComponent(docPath.value)}`
    )
    text.value = r.content
    savedText.value = r.content
    blobSha.value = r.blobSha
    baseRefSha.value = r.refSha
    commitMsg.value = `content(${collection.value}): 更新 ${wbParseFm(wbSplitDoc(r.content).fmRaw).docId ?? docPath.value}`
    const d = wbLoadDraft(docPath.value)
    if (d && d.text !== r.content) draftBanner.value = d
  } catch (e) {
    loadError.value = wbErrMsg(e)
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <main class="wb-page">
    <header class="wb-head">
      <NuxtLink to="/workbench" class="wb-back">← 工作台</NuxtLink>
      <h1 class="wb-title">
        编辑 <code>{{ docPath }}</code>
        <StatusBadge
          v-if="collection && fm.status"
          :collection="(collection as any)"
          :status="String(fm.status)"
        />
      </h1>
      <div class="wb-identity" v-if="identity">
        {{ identity.login }}<span v-if="identity.isOwner" class="wb-owner">Owner</span>
      </div>
    </header>

    <p v-if="loadError" class="wb-error">加载失败：{{ loadError }}</p>
    <p v-else-if="loading" class="wb-muted">加载中…</p>

    <template v-else>
      <div v-if="draftBanner" class="wb-banner">
        检测到本地未保存草稿（{{ new Date(draftBanner.ts).toLocaleString() }}）。
        <button @click="restoreDraft">恢复草稿</button>
        <button @click="discardDraft">丢弃</button>
      </div>

      <nav class="wb-tabs">
        <button :class="{ on: tab === 'form' }" @click="tab = 'form'">表单</button>
        <button :class="{ on: tab === 'preview' }" @click="tab = 'preview'">预览</button>
        <button :class="{ on: tab === 'validation' }" @click="tab = 'validation'">
          校验<span v-if="validation" :class="validation.ok ? 'wb-ok' : 'wb-bad'">
            {{ validation.ok ? ' ✓' : ` ${validation.errors.length}✗` }}
          </span>
        </button>
        <button :class="{ on: tab === 'status' }" @click="tab = 'status'">状态变更</button>
      </nav>

      <section v-show="tab === 'form'" class="wb-form">
        <div v-for="f in fields" :key="f.key" class="wb-field">
          <label>{{ f.label }}<span v-if="f.required" class="wb-req">*</span></label>
          <input
            v-if="f.type === 'readonly'"
            :value="fieldVal(f)"
            readonly
            class="wb-readonly"
          />
          <textarea
            v-else-if="f.type === 'textarea'"
            :value="fieldVal(f)"
            rows="2"
            @change="setField(f, ($event.target as HTMLTextAreaElement).value)"
          />
          <select
            v-else-if="f.type === 'select'"
            :value="fieldVal(f)"
            @change="setField(f, ($event.target as HTMLSelectElement).value)"
          >
            <option v-for="o in f.options" :key="o" :value="o">{{ o }}</option>
          </select>
          <input
            v-else
            :value="fieldVal(f)"
            @change="setField(f, ($event.target as HTMLInputElement).value)"
          />
        </div>
        <p class="wb-muted">
          状态（{{ fm.status }}）请在「状态变更」页操作；表单只改写 frontmatter，正文由编辑器字节直通。
        </p>
      </section>

      <section v-if="tab === 'preview'" class="wb-preview">
        <p v-if="previewLoading" class="wb-muted">渲染中…</p>
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div v-else class="wb-preview-body" v-html="previewHtml" />
      </section>

      <section v-if="tab === 'validation'" class="wb-validation">
        <button :disabled="validating" @click="runValidation(text)">
          {{ validating ? '校验中…' : '对当前文本执行 E1–E9 校验' }}
        </button>
        <template v-if="validation">
          <p :class="validation.ok ? 'wb-ok' : 'wb-bad'">
            {{ validation.ok ? '校验通过（保存不会被阻断）' : `存在 ${validation.errors.length} 项错误（保存将被阻断）` }}
          </p>
          <ul v-if="validation.errors.length" class="wb-errors">
            <li v-for="(e, i) in validation.errors" :key="i">{{ e }}</li>
          </ul>
          <ul v-if="validation.warnings.length" class="wb-warnings">
            <li v-for="(w, i) in validation.warnings" :key="i">{{ w }}（警告不阻断）</li>
          </ul>
        </template>
      </section>

      <section v-if="tab === 'status'" class="wb-status">
        <p>
          当前状态：<strong>{{ fm.status }}</strong>
          （{{ WB_STATUS_LABELS[collection]?.[String(fm.status)] ?? '' }}）
        </p>
        <div class="wb-field">
          <label>目标状态</label>
          <select v-model="transition.to">
            <option value="" disabled>选择…</option>
            <option v-for="s in statusOptions.filter((x) => x !== fm.status)" :key="s" :value="s">
              {{ s }}（{{ WB_STATUS_LABELS[collection]?.[s] }}）
            </option>
          </select>
        </div>
        <div v-if="transition.to === 'confirmed'" class="wb-field">
          <label>Owner 裁定表述（必填，写入状态记录，E8）</label>
          <textarea v-model="transition.ruling" rows="2" />
        </div>
        <div v-if="['archived', 'retracted'].includes(transition.to)" class="wb-field">
          <label>原因（必填，留痕）</label>
          <textarea v-model="transition.reason" rows="2" />
        </div>
        <div v-if="collection === 'instructional' && transition.to === 'validated'" class="wb-vs">
          <p class="wb-muted">验证范围四要素（Q10d=A，写入 frontmatter `validation_scope`）：</p>
          <div class="wb-field"><label>教学对象</label><input v-model="transition.vs.audience" /></div>
          <div class="wb-field"><label>教学内容</label><input v-model="transition.vs.content" /></div>
          <div class="wb-field"><label>测量方式</label><input v-model="transition.vs.method" /></div>
          <div class="wb-field"><label>结果与局限</label><textarea v-model="transition.vs.outcome" rows="2" /></div>
        </div>
        <p v-if="transitionError" class="wb-bad">{{ transitionError }}</p>
        <button :disabled="!transition.to" @click="applyTransition">应用状态变更（写入文本，仍需保存提交）</button>
        <p class="wb-muted">
          变更只修改本地文本（frontmatter.status + 「状态与修订记录」追加留痕），点击上方保存后才提交。
        </p>
      </section>

      <WorkbenchMonacoBox v-model="text" language="markdown" height="56vh" />

      <footer class="wb-savebar">
        <input v-model="commitMsg" class="wb-msg" placeholder="提交说明（conventional + 中文）" />
        <button class="wb-save" :disabled="['validating', 'saving'].includes(saveState)" @click="doSave()">
          {{ saveState === 'validating' ? '校验中…' : saveState === 'saving' ? '提交中…' : '校验并提交' }}
        </button>
        <span v-if="saveState === 'saved'" class="wb-ok">已提交 {{ lastSavedSha.slice(0, 7) }}</span>
        <span v-else-if="text !== savedText" class="wb-muted">有未保存修改（草稿已本地保护）</span>
      </footer>

      <p v-if="saveError" :class="saveState === 'blocked' ? 'wb-warn' : 'wb-bad'">{{ saveError }}</p>
      <ul v-if="saveState === 'blocked' && validation" class="wb-errors">
        <li v-for="(e, i) in validation.errors" :key="i">{{ e }}</li>
      </ul>

      <div v-if="saveState === 'conflict'" class="wb-conflict">
        <p class="wb-bad">远端已前进。左侧 = 远端最新版，右侧 = 你的本地版。请选择：</p>
        <WorkbenchMonacoBox
          :model-value="text"
          :diff-original="conflictRemote"
          language="markdown"
          height="40vh"
        />
        <div class="wb-actions">
          <button @click="doSave(baseRefSha)">以我的内容继续提交（覆盖差异已在上方呈现）</button>
          <button @click="reloadKeepDraft">放弃本地，重载远端（草稿仍保留）</button>
        </div>
      </div>
    </template>
  </main>
</template>

<style scoped>
.wb-page { max-width: 1200px; margin: 0 auto; padding: 1.5rem 1rem 4rem; font-family: var(--font-ui); }
.wb-head { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
.wb-title { font-size: 1.05rem; margin: 0; display: flex; align-items: center; gap: .5rem; flex: 1; }
.wb-title code { font-size: .85rem; color: #4b5563; }
.wb-back { color: #1d4ed8; text-decoration: none; }
.wb-identity { font-size: .85rem; color: #4b5563; }
.wb-owner { margin-left: .35rem; background: #dcfce7; color: #15803d; border-radius: 4px; padding: 0 .35rem; font-size: .75rem; }
.wb-tabs { display: flex; gap: .25rem; margin: .75rem 0; }
.wb-tabs button { padding: .3rem .8rem; border: 1px solid #d1d5db; background: #fff; border-radius: 6px 6px 0 0; cursor: pointer; }
.wb-tabs button.on { background: #eff6ff; border-color: #3b82f6; color: #1d4ed8; font-weight: 600; }
.wb-form, .wb-status, .wb-validation { border: 1px solid #e5e7eb; padding: 1rem; border-radius: 0 6px 6px 6px; margin-bottom: 1rem; background: #fafafa; }
.wb-field { margin-bottom: .6rem; }
.wb-field label { display: block; font-size: .8rem; color: #374151; margin-bottom: .15rem; }
.wb-field input, .wb-field textarea, .wb-field select { width: 100%; padding: .35rem .5rem; border: 1px solid #d1d5db; border-radius: 4px; font: inherit; box-sizing: border-box; }
.wb-readonly { background: #f3f4f6; color: #6b7280; }
.wb-req { color: #dc2626; margin-left: .2rem; }
.wb-muted { color: #6b7280; font-size: .85rem; }
.wb-ok { color: #15803d; } .wb-bad { color: #b91c1c; } .wb-warn { color: #c2410c; }
.wb-errors li { color: #b91c1c; font-size: .85rem; margin: .2rem 0; }
.wb-warnings li { color: #c2410c; font-size: .85rem; margin: .2rem 0; }
.wb-banner { background: #fef3c7; border: 1px solid #f59e0b; border-radius: 6px; padding: .5rem .75rem; margin-bottom: .75rem; font-size: .9rem; }
.wb-banner button { margin-left: .5rem; }
.wb-savebar { display: flex; gap: .5rem; align-items: center; margin-top: .75rem; }
.wb-msg { flex: 1; padding: .4rem .6rem; border: 1px solid #d1d5db; border-radius: 4px; }
.wb-save { background: #1d4ed8; color: #fff; border: 0; border-radius: 6px; padding: .5rem 1.2rem; cursor: pointer; }
.wb-save:disabled { opacity: .5; cursor: default; }
.wb-conflict { margin-top: 1rem; border: 2px solid #f59e0b; border-radius: 8px; padding: .75rem; }
.wb-actions { display: flex; gap: .5rem; margin-top: .5rem; }
.wb-actions button { padding: .4rem .8rem; cursor: pointer; }
.wb-preview-body { border: 1px solid #e5e7eb; border-radius: 6px; padding: 1.5rem; background: #fff; margin-bottom: 1rem; }
.wb-preview-body :deep(h1), .wb-preview-body :deep(h2), .wb-preview-body :deep(h3) { margin-top: 1.2em; }
.wb-preview-body :deep(.katex) { font-size: 1.05em; }
</style>
