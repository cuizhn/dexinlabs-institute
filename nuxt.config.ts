// 架构依据：
// - 技术栈与渲染形态：architecture/adr/ADR-002-技术栈与Nuxt-Content选型.md §3
// - 页面结构与阅读体验：architecture/adr/ADR-006-页面结构与阅读体验.md
// 本文件只做运行配置，不复制规范正文。
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',

  // Q17 已裁方向：SSR（不是技术验证结论，最终取值随 Q15 spike 审视）
  ssr: true,

  modules: ['@nuxt/content'],

  // 公式渲染已落地（V-6 已验证 Content v3 兼容）
  // Content v3 的插件配置在 content.build.markdown，且为 name → options 映射
  content: {
    build: {
      markdown: {
        remarkPlugins: { 'remark-math': {} },
        rehypePlugins: { 'rehype-katex': {} }
      }
    }
  },

  css: ['~/assets/css/main.css', 'katex/dist/katex.min.css'],

  // 字体：全站系统字体栈（2026-12-03 Owner 裁定去自托管）；仍禁外部字体 CDN（ADR-006 §3.4）
  app: {
    head: {
      htmlAttrs: { lang: 'zh-CN' },
      title: '得心研究院',
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }]
    }
  },

  // 阶段 2（研究工作台 S2）已于 2026-12-03 第十六批获 Owner 实施授权：
  // 自建最小编辑面 = Monaco 源码编辑 + schema 表单 + GitHub Git Data API 原子提交（报告 12 §四.3 / 报告 14 F3=A）。
  // 仍禁止：独立业务数据库 / 独立 API 服务；写路径只有 Git（D6/R6 不变）。
  runtimeConfig: {
    // 工作台仓库与身份配置（D1/D3）；生产可用 NUXT_WORKBENCH_* 环境变量覆盖
    workbench: {
      repoOwner: 'cuizhn',
      repoName: 'dexinlabs-institute',
      branch: 'main',
      ownerLogins: 'cuizhn' // 逗号分隔；confirmed 网页操作仅此名单（D3=R3）
    }
  },

  // 部署：Vercel Git 集成构建，Nitro 自动识别，不写 vercel.json（09 §5.3）
})
