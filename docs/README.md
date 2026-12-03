# 得心研究院 · 代码仓（`dexinlabs-institute`）

本仓承载研究院研究站的运行代码、内容与构建配置（**Nuxt 4 + Nuxt Content v3**，详见架构文档 §三），**并自 2026-12-03 起同时承载架构规范本体**。

## 架构规范的权威位置

架构规范住在本仓顶层目录 **`architecture/`**（00-INDEX 至 11 共 14 份 Markdown + `adr/ADR-001～008` 八项架构决定 + Q10–Q12 两份裁定记录，共 22 份）。

`architecture/` 是架构规范的**唯一权威来源**：规范修订直接改该目录内的文件，不在 `docs/` 或其他位置建立副本。

## 仓库关系（D0 于 2026-12-03 改裁为单仓）

| 位置 | 定位 | 权威 |
| --- | --- | --- |
| `architecture/`（本仓内） | 架构规范、ADR、裁定记录 | 唯一规范权威源 |
| 本仓其余目录（`app/` `content/` `server/` `scripts/`） | Nuxt 4 + Content v3 运行代码、内容、构建配置 | 运行与内容权威源 |

**改裁记录**：原独立仓 `dexinlabs-research-architecture` 于 2026-11-11 的 Owner 裁定 D0 = 方案 A（两仓分离）下承载规范；2026-12-03 Owner 改裁 D0 = 单仓，文档整体迁入本仓 `architecture/`，独立仓撤销删除。该仓的 12 个提交与 `v0.1.0-init` 标签**未随迁移保留**，`architecture/` 现为迁移时文件快照；裁定史口径见 `architecture/00-INDEX.md` 与 `architecture/10-P0仓库边界检查报告.md` 头部的第十批登记。

## 引用方式

本仓代码、README 与注释中引用架构规范时，一律以**本仓 `architecture/` 的文件/段落路径**引用，例如：

- 退出码契约 → `architecture/09-初始化执行计划与最终验收清单.md §三`
- 校验规则 → `architecture/adr/ADR-005-关联机制.md §3.3`
- 三集合内容模型 → `architecture/adr/ADR-003-研究内容模型与文档规范.md §3`

**不在 `docs/` 或其他目录复制规范正文**，`architecture/` 之外不维护第二份。

## 本仓 `docs/` 的范围

- 运行命令、开发回路、校验说明（`README.md`）
- 写作模板（`templates/`）与技术验证报告（`v-reports/`）
- 项目内部必要文档（如部署说明、团队协作约定）
- **不含架构规范、ADR、裁定记录**——这些一律放在 `architecture/` 并通过路径引用

## 运行命令

前提：Node `^22.22.3 || ^24.15.0 || >=26.0.0`（`engines` 已锁）、pnpm `>=11.9.0`（`packageManager` 已锁）。

```bash
pnpm install --frozen-lockfile   # 按 lockfile 精确安装
pnpm dev                         # 开发服务器（predev 先跑校验 + 建索引）
pnpm build                       # 生产构建（prebuild 先跑校验 + 建索引）
pnpm preview                     # 预览构建产物
pnpm validate                    # 只跑内容校验（scripts/validate-content.mjs）
pnpm index                       # 只重建静态索引（.index/refs.json）
```

`.index/`、`.data/`、`.nuxt/`、`.output/` 均为派生生成物，**不入库**（Q14）；删除后由 `predev` / `prebuild` 重建。

## 写作回路

1. **先登记 ID**：在 `content/registry.yaml` 追加条目（`id` / `type` / `title` / `created` / `path` / `retired`），取号只向未来取号，不回填退役编号（ADR-004 §3.2）。
2. **再复制模板**：从 `docs/templates/` 取对应模板（`research-template.md` / `finding-template.md` / `instructional-template.md`），保留全部二级标题。
3. **改 frontmatter**：`docId` 必须与注册表 `id` 一致（字段名 `docId`，F-1a）；`status` 必须取**本集合**枚举值。
4. **跑 dev**：`pnpm dev` 期间改文件即触发重建；校验失败会以非 0 退出码挡住构建。
5. **状态变更留痕**：`pending-validation → provisional` 由研究者自行升格并留痕；`provisional → confirmed` 须 Owner 显式裁定并引用出处（Q11）；`superseded` 必填 `superseded_by`；`retracted` 必留撤回原因。

## 校验说明

`scripts/validate-content.mjs` 的退出码契约以 `architecture/09-初始化执行计划与最终验收清单.md §三` 为唯一口径：

| 级别 | 规则 | 退出码 |
| --- | --- | --- |
| 错误级 | E1、E2、E3、E4、E5、E7、E9 | 非 0（阻断构建） |
| 警告级 | E10、W2、W3 | 0（不阻断，仅报告） |

- 规则定义与严重度以 `architecture/adr/ADR-005-关联机制.md §3.3` 为单一事实源。
- `E10`：`instructional.based_on` 指向 `pending-validation` 结论——报告含「未成立依据」字样，页面同时显示强警示，**不得**升级为阻断（R12）。
- E6（证据锚点存在性）与 E8（confirmed 裁定记录标记）**已于 2026-11-11 收口期间补全实现**（`scripts/validate-content.mjs`；见 `architecture/11-P7收口验收报告.md` §四 O-1/O-2）。原「尚未实现」过时句按第十六批 D7 裁定于 2026-12-03 修正。

## 架构规范引用总入口

见本仓 `architecture/00-INDEX.md`（交付索引）与 `architecture/adr/` 目录。规范修订直接改 `architecture/` 内文件，并在 `00-INDEX.md` 的修订批次链登记。
