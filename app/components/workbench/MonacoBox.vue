<script setup lang="ts">
// S2 工作台 · Monaco 封装（F3=A：源码级编辑，字节直通，无重序列化）
// 两种模式：普通编辑（v-model）与 diff 对照（冲突呈现 / 历史对比，MW-7）
// 仅客户端渲染；worker 走 Vite ?worker 打包，不依赖任何 CDN（ADR-006 §3.4 禁外部 CDN 同源纪律）
const props = withDefaults(
  defineProps<{
    modelValue?: string
    language?: string
    /** 非 null 时进入 diff 模式：original = 远端/旧版，modelValue = 本地/新版 */
    diffOriginal?: string | null
    readOnly?: boolean
    height?: string
  }>(),
  { modelValue: '', language: 'markdown', diffOriginal: null, readOnly: false, height: '60vh' }
)
const emit = defineEmits<{ (e: 'update:modelValue', v: string): void }>()

const host = ref<HTMLElement | null>(null)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let monacoNs: any = null
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let instance: any = null
let internalChange = false

async function mount() {
  if (!host.value) return
  monacoNs = await import('monaco-editor')
  // @ts-expect-error Vite worker import
  // monaco 0.58 的 exports 映射：'./*' → './esm/vs/*.js'，子路径不带 esm/vs 前缀
  const editorWorker = await import('monaco-editor/editor/editor.worker.js?worker')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(self as any).MonacoEnvironment = {
    getWorker: () => new editorWorker.default()
  }

  if (props.diffOriginal != null) {
    instance = monacoNs.editor.createDiffEditor(host.value, {
      theme: 'vs',
      readOnly: true,
      renderSideBySide: true,
      automaticLayout: true,
      fontSize: 13
    })
    instance.setModel({
      original: monacoNs.editor.createModel(props.diffOriginal, props.language),
      modified: monacoNs.editor.createModel(props.modelValue, props.language)
    })
    return
  }

  instance = monacoNs.editor.create(host.value, {
    value: props.modelValue,
    language: props.language,
    theme: 'vs',
    readOnly: props.readOnly,
    automaticLayout: true,
    fontSize: 14,
    wordWrap: 'on',
    minimap: { enabled: false },
    scrollBeyondLastLine: false
  })
  instance.onDidChangeModelContent(() => {
    if (internalChange) return
    emit('update:modelValue', instance.getValue())
  })
}

watch(
  () => props.modelValue,
  (v) => {
    if (!instance || props.diffOriginal != null) return
    if (instance.getValue() === v) return
    internalChange = true
    instance.setValue(v)
    internalChange = false
  }
)

onMounted(mount)
onBeforeUnmount(() => {
  instance?.dispose?.()
  instance = null
})
</script>

<template>
  <ClientOnly>
    <div ref="host" class="wb-monaco" :style="{ height: props.height }" />
    <template #fallback>
      <div class="wb-monaco-fallback" :style="{ height: props.height }">编辑器加载中…（仅客户端渲染）</div>
    </template>
  </ClientOnly>
</template>

<style scoped>
.wb-monaco {
  width: 100%;
  border: 1px solid var(--color-border-default, #e5e7eb);
  border-radius: 6px;
  overflow: hidden;
}
.wb-monaco-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  color: #6b7280;
  border: 1px dashed #d1d5db;
  border-radius: 6px;
}
</style>
