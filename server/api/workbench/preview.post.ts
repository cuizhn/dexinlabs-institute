// S2 工作台 · 编辑中预览（MW-5：渲染与生产一致 = 同一 remark-math + rehype-katex 插件链）
// 注：生产阅读面由 @nuxt/content 渲染（含 MDC 等）；本预览覆盖公式/锚点/常规 Markdown，
// MDC 组件语法不在研究院语料白名单内（R6 正文纪律），差异面为零。
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkMath from 'remark-math'
import remarkRehype from 'remark-rehype'
import rehypeKatex from 'rehype-katex'
import rehypeStringify from 'rehype-stringify'

let processor: ReturnType<typeof buildProcessor> | null = null
function buildProcessor() {
  return unified()
    .use(remarkParse)
    .use(remarkMath)
    .use(remarkRehype)
    .use(rehypeKatex)
    .use(rehypeStringify)
}

export default defineEventHandler(async (event) => {
  const body = await readBody<{ markdown: string }>(event)
  if (typeof body?.markdown !== 'string') {
    throw createError({ statusCode: 400, statusMessage: '缺少 markdown 字段' })
  }
  processor ??= buildProcessor()
  const file = await processor.process(body.markdown)
  return { html: String(file) }
})
