# ADR-002：MVP 技术栈与 Nuxt Content 选型

**状态**：提案（Proposed）· **Q3/Q4/Q16/Q17 = 已由 Owner 确认（第七批 R13）**；Q15 属**待技术验证**
**日期**：2026-11-10 · **修订**：2026-11-10 综合审阅回写（07 裁定记录第三批）→ 2026-11-11 状态标注同步（Q3/Q4/Q16/Q17 由「本轮建议」改为 R13 已裁，技术内容未改）
**证据**：调查报告 §1（主仓栈）、§4（外部核实）；推导 D-1/D-2/D-3/D-5
**待裁定**：Q15（搜索，本 ADR 只给候选；裁定在 ADR-007，V-1～V-5 后定案）

---

## 1. 背景与问题

研究院第一阶段需求：研究文档的读取、解析、渲染、元数据查询、目录导航、全文搜索、关联索引；本地 dev 写作预览；Git 版本历史；后续 Vercel 部署。约束：原则上不引入数据库、Directus、独立 API 与复杂后台，除非有明确必要性证据。

关键事实前提（不是假设）：

- 主项目是 Nuxt 4.4.8 + Vue 3.5.41 + TS 6.0.3，但**不使用 Nuxt Content**（lockfile 无此包；渲染走课程 AST Block）。研究院是生态内首个 Content 项目（D-1）。
- Nuxt Content v3（现 3.16.2）提供 collections + Zod schema + 类型安全查询 + ContentRenderer/MDC + 导航/相邻查询 + 内置 FTS5 搜索；客户端 SQLite WASM、服务端 node-sqlite（调查报告 §4.2，tarball 实读）。
- 内置 FTS5 无显式分词器（默认 unicode61）、查询按空白切词 → 中文能力存疑（D-3，待 spike V-1）。

## 2. 可选方案

| 方案 | 形态 | 适配点 | 不适配点 |
| --- | --- | --- | --- |
| A **Nuxt 4 + Nuxt Content v3** | 全栈框架 + 文件 CMS | 与主仓同生态；collections/schema 类型安全；MDC 可嵌关联面板组件；dev 热更；Vercel 成熟 | 生态内首个项目无内部经验；SQLite WASM 客户端体积；中文搜索需另裁 |
| B Astro + 自管 Markdown | SSG + 内容集合 | 静态性能极佳；内容集合概念相似 | 生态分裂（主仓 Nuxt、工坊 Vue+Vite，团队心智第三套）；交互面板需 islands；团队无 Astro 经验事实 |
| C VitePress | 文档站生成器 | 开箱即用、搜索内置 | 定制关联面板/状态模型受主题框架约束；元数据 schema 校验弱；定位是文档站不是研究管理系统 |
| D Directus/Strapi + 前端 | Headless CMS + DB | 在线编辑、工作流现成 | 违反「无必要性证据不引入 DB/后台」原则；单作者阶段纯增运维面；内容离开 Git 文本形态 |
| E 纯 Markdown 仓 + 自制解析 | 脚本 + 任意渲染 | 完全可控 | 解析/查询/导航/搜索全部自建 = 把 Nuxt Content 重写一遍，违背「渲染/解析是 commodity」的既有口径 |

## 3. 推荐方案

**方案 A**（Q3 已由 Owner 确认，第七批 R13），具体组合：

- Nuxt 4（实施时取当时 stable，registry 现 4.6.4）+ `@nuxt/content` v3（现 3.16.2）+ Vue 3 + TypeScript。
- 内容源 = `content/` 下 Markdown + YAML frontmatter；`content.config.ts` 定义三个 collection —— `research`（研究档案）/ `findings`（研究结论）/ `instructional`（教学设计），正式名称 = 裁定 R8（细则见 ADR-003 §3），Zod schema 即元数据契约。**Zod 的职责边界**：只负责**单文件 frontmatter 的结构校验**（字段存在性、类型、枚举取值）；**跨文档一致性**（ID 唯一、引用目标存在、证据锚点闭合、取代链完整）由 ADR-005 §3.3 的构建期校验器负责。两者互补，不可互相替代，也不得把跨文档规则塞进 schema 冒充已实现。
- **Nuxt Content 不是在线编辑器**：它负责解析、查询、渲染与索引；在线写作/编辑面属 Nuxt Studio（ADR-008 阶段 2，触发条件见 Q18）。选型 Nuxt Content 不等于获得了编辑能力。
- 公式（**候选组合，非已验证兼容**）：remark-math + rehype-katex，经 `content.build.markdown.remarkPlugins/rehypePlugins` 配置面接入。证据分档：配置面**存在**=模块源码实读；源码注释提及 rehype-katex 兼容=**文档证据**；**待验证行为清单（V-6，即原 V-3）**= ① 行内公式 ② 独立公式 ③ 与 MDC 组件混排 ④ 与中文正文混排 ⑤ 复制/选中行为（公式源码是否泄漏进纯文本）。**五项全部实测通过前不得表述为已兼容。**
- Git = 版本管理 + 内容历史；不另建版本表。
- 部署目标 Vercel；**部署方式（Q16）与渲染形态（Q17）分开裁定，互不为前提**：Q16 = Vercel Git 集成云构建（推仓即部署，研究院无随仓制品链与本地专属步骤）；Q17 = SSR（方向性裁定，**不是技术验证结论**）。搜索方案不绑定 SSG（裁定 R1）；Pagefind 在 SSR 形态下的兼容性属待验证（见 ADR-007 §3、07 第三批 V 编号映射）。
- **不引入**：数据库、Directus、独立 API 服务、状态管理库之外的额外运行时依赖。搜索附加库（MiniSearch 或 Pagefind）是唯一可能的额外依赖，由 Q15 裁定。**边界澄清**：Nuxt Content 内部使用的 SQLite（客户端 WASM / 服务端 node-sqlite）是该模块的**实现细节与构建期索引载体**，**不等于独立业务数据库**，不触发 ADR-008 阶段 3；Markdown + Git 仍是唯一权威源。

版本策略（Q4，已由 Owner 确认 R13）：精确 pin + lockfile（工坊先例：Tiptap 全家精确 pin，「锁文件即版本事实」）——全部依赖写死精确版本，`package-lock.json` 为版本事实源，任何升级走独立批次。TS 与主仓对齐 **6.0.3 只作为候选起点**，不是已确认的版本裁定：以「与 Nuxt 4 + Content v3 组合的兼容性验证通过」为准（registry latest 已是 7.0.2，跨大版本未验证，不冒进）。

## 4. 推荐理由

1. **需求覆盖**：第一阶段全部需求（读取/解析/渲染/元数据/导航/搜索候选/dev 预览/Git 历史）在 Nuxt Content v3 能力面内，无需自建解析链（方案 E 的成本无收益）。
2. **生态一致**：与主仓同框架代际（Nuxt 4），部署经验（Vercel/nitro）可借鉴；团队 Vue 心智复用。注意 D-2：渲染管线不同，不预期复用主仓渲染代码，也不复用其课程 AST。
3. **类型安全契约**：Zod schema 使 frontmatter 成为可校验契约，直接服务 ADR-005 的构建时校验与 ADR-008 的「schema → 未来表结构」演进。
4. **无 DB 必要性证据**（D-5）：单作者、数十篇量级、无运行时写、无多用户查询——方案 D 的收益不存在，运维成本真实。
5. **退出成本可控**：内容本体是 Markdown + YAML（方案 B/C/E 也能读），框架选择错了内容不陪葬（ADR-008）。

## 5. 优缺点

优点：开发速度快；查询/导航/渲染开箱即用；schema 类型安全；MDC 允许在正文嵌自定义关联组件；dev 模式文件监听热更（chokidar 依赖实读，体验待 V-5）。

缺点与风险：

- 中文搜索不能默认依赖内置 FTS5（D-3）→ Q15 必须经 spike 定案，这是本选型最大的未闭合点（**待技术验证**，V-1～V-5）。
- SQLite WASM 进客户端 bundle，体积与首屏成本未实测（**V-4**）。
- Nuxt Content 版本迭代快（3.x 活跃），精确 pin 可防漂移，升级需独立批次。
- 生态内无先例，坑要自己踩 → 实施首里程碑设为最小 spike（V-1～V-5），通过后才铺功能。

## 6. 对现有项目的影响

零。主仓与工坊不加依赖、不改配置。研究院不 import 两仓任何代码（MVP）；KaTeX 版本对齐（0.18.x）只是口径一致，不是共享依赖。

## 7. 后续演进路径

- 在线编辑需求出现 → Nuxt Studio 模块（官方免费开源，Git 原生提交；调查报告 §4.4），技术栈不变（ADR-008 阶段 2）。**触发条件成立只说明该阶段进入评估，不等于自动获得实施授权。**
- 数据库触发条件成立 → collections schema 平移为表结构，Nuxt Content 可退为渲染层或被替换，内容源形态不变（ADR-008 阶段 3）。**阶段 3 的边界由 R6 固定：数据库承担查询、关系分析与工作流状态，Markdown + Git 仍是权威源；权威源变更须单独 ADR 由 Owner 裁定。**
- 若 spike 证伪 Nuxt Content 关键能力（如 MDC 与公式冲突无法调和）→ 回到本 ADR §2 方案 B/C 重议，Markdown 内容无损迁移。

## 8. 待裁定事项

- **Q3（已由 Owner 确认，第七批 R13）**：技术栈组合确认（Nuxt 4 + Content v3 + MD/YAML + Git + TS/Vue + Vercel）。随 Q3 一并确认的两条边界澄清：Zod 只管 frontmatter 结构校验、Content 内部 SQLite 不算独立业务数据库；以及「Nuxt Content ≠ 在线编辑器」。
- **Q4（已由 Owner 确认，第七批 R13）**：版本策略 = 精确 pin + lockfile；TS 6.0.3 为**候选起点**，以兼容性验证为准。
- **Q15（待技术验证）**：搜索方案（本 ADR 仅登记候选与证据，裁定在 ADR-007；V-1～V-5 完成前不定案）。
- **Q16（已由 Owner 确认，第七批 R13）**：Vercel Git 集成云构建。
- **Q17（已由 Owner 确认，第七批 R13）**：渲染形态 = SSR。**这是方向裁定而非技术验证结论**，且与 Q16 分开裁定、与搜索方案（R1）互不为前提。