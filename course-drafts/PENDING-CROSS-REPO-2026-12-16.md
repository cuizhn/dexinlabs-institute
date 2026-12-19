# 跨仓待办：汉字 slug / URL 命名落地

生成于 2026-12-16｜来源：R-0003、F-0002 第四轮裁定（Owner 已定）｜目标读者：切到 `dexinlabs-studio`（工坊）或 `dexinlabs`（主仓）session 时的执行代理

## 一、命名裁定（背景，勿改）

Owner 2026-12-16 四轮裁定确立：

1. **概念表条目**（研究院 `content/concepts/`）走**汉字 ID**——同时是文件名、docId、URL 段、课时引用锚。已落盘：算式、等式、式、数。
2. **主仓 lesson / chapter / topic 也走汉字 slug**——URL 形如 `/courses/一元一次方程/等式的性质`、`/glossary/算式`。
3. **研究院自身的 R-xxxx / F-xxxx / C-xxxx 保持英文数字 ID**——内部工作产物，不上线。
4. **跨仓引用继续用 ID**（ADR-004 §3.1）：课时正文写 `[[算式]]`，工坊解析后 URL 层用 `/glossary/算式`。ID 是稳定锚，URL 是展示层。
5. 项目未上线，无旧链接兼容负担。

## 二、dexinlabs-studio（工坊）待办

### 2.1 taxonomy.json 改汉字 slug

**文件**：`C:\Users\cui\Documents\www\dexinlabs-studio\taxonomy.json`

现在每条 `{ "slug": "linear-equation-with-one-unknown", "title": "一元一次方程", ... }` 有英文 slug + 中文 title。

**改法**（推荐甲）：直接把 `slug` 字段值改成与 `title` 一致的汉字。例如：

```json
{ "slug": "一元一次方程", "title": "一元一次方程", "topic_slug": "代数", "order": 2 }
```

**topic 也一起改**：`"slug": "algebra"` → `"slug": "代数"`；`"slug": "function"` → `"slug": "函数"`；等等。

**course 也改**：`"slug": "junior-math"` → `"slug": "初中数学"`。

### 2.2 lesson slug 从哪里来

**待查**：`tools/import-lessons.ts` 和 `tools/create-draft.ts` 里如何决定 lesson 的 slug。目前看 `DRAFT-LINEAR-EQUATION-01` 顶部的 "目标草稿：`drafts/algebra--linear-equation-with-one-unknown--from-arithmetic-to-equation.json`"，说明是**源稿自己声明**的 slug。

**改法**：源稿声明的目标 slug 也改成汉字（例如 `drafts/代数--一元一次方程--从算式到方程.json`），或者干脆删掉 slug 字段、工坊按 lesson title 派生。**具体方案待切工坊 session 时结合代码实态再定**，不要盲改。

### 2.3 build-package.ts 与产物目录结构

`tools/build-package.ts` 用 taxonomy.json 生成 manifest 与产物目录路径。改完 taxonomy 后**需要重新跑一次** `pnpm build-package`（或对应 npm script），把 `app/content/artifacts/lessons/` 从英文目录结构刷新成汉字目录结构。

### 2.4 概念条目的处理

**现状**：概念条目在 `dexinlabs-institute/content/concepts/*.md`（汉字文件名）。工坊当前不处理 concepts 集合。

**待加**：让工坊能读 concepts，生成对应制品到主仓。具体：

- 决定制品格式：JSON AST 还是原样 Markdown 拷贝？
- 决定路径：`app/content/artifacts/glossary/算式.json` 或 `.md`？
- 决定 manifest：现有 `manifest.json` 是 lessons/exercises 索引，glossary 是并入还是独立清单？

**倾向**（未裁定）：concepts 保持第 0 层 Markdown 直通，不进课程 AST。工坊只做**文件搬运**，不做转换。这样跟"概念表条目不进工坊流水线"的 F-0002 结论一致。

## 三、dexinlabs（主仓）待办

### 3.1 路由代码

**文件**：`app/pages/courses/[chapterSlug]/[lessonSlug].vue`

**结论**：**不用改代码**。`[chapterSlug]` 和 `[lessonSlug]` 是动态参数，值从 manifest 读。工坊重推 manifest 后 URL 自动是汉字。

**验证方式**：工坊 build-package 重跑 + 主仓 `pnpm dev` 启动后，直接访问 `/courses/一元一次方程/等式的性质`（percent-encoded 是 `%E4%B8%80%E5%85%83...`，浏览器地址栏会显示汉字）。

### 3.2 新增 concept 页面

**待加**：`app/pages/glossary/index.vue` 和 `app/pages/glossary/[conceptSlug].vue`

- `index.vue` 列表页：读工坊推过来的 concept 制品清单，按 title 汉字排序（`localeCompare(b, 'zh-Hans-CN')`），显示 title + basicity + domain 摘要
- `[conceptSlug].vue` 详情页：读对应 concept 制品，按「定义 / 本质 / 要素 / 特点 / 示例 / 应用场景 / 相关概念」分节渲染

**约定**：URL 是 `/glossary/{汉字概念名}`。这是 Owner 已裁的，直接照做。

**首页导航**：暂时**不加**（Owner 已裁「首页上暂时不增加对外路由」）。概念页存在但只能通过直接 URL 或课时里的 `[[算式]]` 链接进入。

### 3.3 课时正文的 `[[概念名]]` 解析

**当前状态**：主仓读工坊制品，工坊把源稿 Markdown 转成 JSON AST。课时正文里的 `[[算式]]` 双括号引用**目前工坊不识别**（会当纯文本处理）。

**需要做的**（工坊端）：`tools/import-markdown.ts` 加一条解析规则——识别 `[[\u4e00-\u9fff...]]` 模式，转成语义节点 `{type: "concept_ref", docId: "算式", display: "算式", href: "/glossary/算式"}`。

**需要做的**（主仓端）：`app/components/content/` 或 renderer 里加一个 `concept_ref` 节点的渲染分支，输出 `<a class="concept-link" href="/glossary/算式">算式</a>`。样式建议：虚线下划线 + hover 出小卡片（可选，v1 可以先只做链接）。

### 3.4 搜索索引重建

**文件**：ADR-007 定义的反向索引 / 搜索索引构建脚本（具体位置待主仓 session 时定位）

**触发条件**：所有 slug 从英文改汉字之后，索引里的 docId / slug 字段值全变。老索引失效。

**处理**：跑一次索引重建。如果有 `pnpm reindex` 之类的脚本直接用；没有就找到 ADR-007 里的具体脚本路径跑。

## 四、验证清单（切 session 时按顺序跑）

### 工坊 session

- [ ] `taxonomy.json` 全部 slug 字段改为汉字
- [ ] 决定 lesson 目标 slug 策略（源稿声明汉字 / 或工坊按 title 派生）
- [ ] 跑 `pnpm build-package`（或对应命令），产物 `manifest.json` 里所有 slug 字段是汉字
- [ ] 产物目录路径：`lessons/代数/一元一次方程/等式的性质.json`（或对应文件名）—— 检查目录树已重排
- [ ] `git status` 确认改动范围只在预期文件内

### 主仓 session

- [ ] 从工坊拉最新制品（或本地链接：`tools/link-main-repo.mjs` 是工坊那边把制品拷过来的脚本，具体调用方式看它顶部注释）
- [ ] `pnpm dev` 启动，访问 `/courses/一元一次方程/等式的性质` —— 能打开，标题正确
- [ ] `/courses/` 列表页显示汉字 slug —— 能显示、能点进
- [ ] 新增 `/glossary/` 页面，列出四条概念，按中文排序
- [ ] 访问 `/glossary/算式` —— 词条页正确渲染
- [ ] 课时正文里的 `[[算式]]` 引用 —— 工坊重推之后能渲染成 `<a href="/glossary/算式">算式</a>`
- [ ] 搜索索引重建后，`/search?q=算式` 能查到概念页

## 五、顺路提醒

- **提交纪律**：Owner 2026-12-07 常设指令——**任何 session 完成改动后不得自行提交**，必须 Owner 过目产物（打开浏览器看 URL 是不是汉字、概念页能不能进、课时里链接能不能点）。他不点头就挂在未提交状态。
- **单仓改动**：本文件只登记"研究院已裁定、待跨仓执行"的事。**不要在工坊 session 里顺手改研究院、也不要在主仓 session 里顺手改工坊**。跨仓动作分开做，各自可单独 revert。
- **回退方案**：如果工坊汉字 slug 遇到某个具体工具不支持（比如某些 JSON schema 强制 ASCII），停下来回研究院 session 讨论，别自己发明 workaround。

## 六、这份文档的退役条件

工坊和主仓两条 session 各跑一遍第四节的清单全绿之后，本文件可以删除或标 `retired: true` 归档。留久了没用。
