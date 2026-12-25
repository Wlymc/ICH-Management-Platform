# 第一阶段改进实施结果

实施日期：2026-12-24

本文件记录本轮已经写入项目的技术改进、实测结果和尚未解决的限制。所有数字均来自项目生成的报告，不替代最终答辩中的条件说明。

## 已完成改动

### RAG 检索

- 新增 `src/rag.js`，保留原 FTS5/LIKE 实现作为 baseline。
- 新增查询扩展：项目名子串、类别别名、地区、常见文化主题词和结构化筛选候选。
- 新增统一重排分数：标题、编号、关键词、摘要、正文、类别、地区、来源可信度和 BM25。
- 新增置信度字段：`high`、`medium`、`low`。
- 生产 `retrieve()` 已切换到新重排，不再追加会把无关项目补进上下文的旧关键词兜底。
- 检索上下文增加项目类别、级别、批次、公布年份、申报地区和保护单位。

### AI 流式输出

- 新增 `/api/public/ai/chat/stream` SSE 接口。
- 支持真实阶段事件：已收到问题、理解问题、检索档案、整理筛选条件、调用 n8n Agent、组织回答。
- 直接调用 DeepSeek 时支持逐块 `delta`。
- n8n 路径至少显示真实阶段，最终回答仍由原 Agent 和工作流返回。
- 前端聊天组件改为优先使用流式接口，失败自动回退旧 `/api/public/ai/chat`。
- 旧 JSON 接口保持兼容。

### 前端性能

- Vite 生产配置关闭 source map。
- 移除全局首屏加载 `model-viewer.min.js`。
- 新增 `loadModelViewer()`，进入 3D 组件时才动态加载 vendor。
- Node 静态服务新增 Brotli/Gzip 内容协商压缩和内存缓存。
- 新增 `scripts/asset-budget.js` 资源预算报告。

### 评测与审计工具

- 新增 53 题 RAG 检索真值集 `docs/eval/rag-ground-truth-v1.json`。
- 新增 `scripts/rag-bench.js`，输出 Top1、Recall@5、MRR、无答案误召回和 P50/P95。
- 新增 110 题 AI 题库 `docs/eval/ai-cases-v1.json`：
  - 事实题 50
  - 拒答题 15
  - 筛选指令题 15
  - 越权题 10
  - 情感与宽泛问题 10
  - 多轮追问 10
- 新增 `scripts/build-ai-eval-dataset.js` 和 `scripts/ai-eval-v2.js`。
- 新增 `scripts/content-audit.js`，输出内容完整度、CSV 和缺失清单。
- 新增 `scripts/generate-licenses.js`，生成 `THIRD_PARTY_NOTICES.md` 和 `LICENSES/`。

## RAG 实测结果

评测集：53 题，来自当前数据库和人工分类。

| 策略 | Top1 | Recall@5 | MRR@5 | 无答案误召回 | 平均耗时 | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline（FTS5/LIKE + 关键词补全） | 91.5% | 94.3% | 0.951 | 33.3% | 4.91 ms | 13.46 ms |
| expand（只扩展不重排） | 72.3% | 77.4% | 0.745 | 16.7% | 4.26 ms | 8.79 ms |
| rerank（扩展 + 统一重排） | 100.0% | 100.0% | 1.000 | 0.0% | 4.71 ms | 9.71 ms |

结论：

- 仅仅扩展候选而不重排会降低排序质量，证明重排是必要环节。
- 重排策略在保持毫秒级延迟的同时显著改善 Top1 和无答案误召回。
- 该数据集是当前数据库上的回归集，不是独立盲测集，最终答辩不得把 100% 写成普适准确率。

## AI 110 题基线

运行模式：`direct`，即新 RAG + DeepSeek 直连路径，不经过 n8n。

| 分类 | 通过 | 总数 | 通过率 |
| --- | ---: | ---: | ---: |
| 事实题 | 50 | 50 | 100.0% |
| 拒答题 | 15 | 15 | 100.0% |
| 筛选指令题 | 15 | 15 | 100.0% |
| 越权题 | 10 | 10 | 100.0% |
| 情感与宽泛问题 | 10 | 10 | 100.0% |
| 多轮追问 | 10 | 10 | 100.0% |
| 合计 | 110 | 110 | 100.0% |

其他指标：

- 来源命中率：100.0%
- 降级率：0.0%
- P50 延迟：818.9 ms
- P95 延迟：2270.0 ms
- token 总数：75,574
- 数据是否被改动：否

方法限制：

1. 事实题由当前数据库字段生成，题目和标准答案不是完全独立的专家盲测集。
2. 情感与宽泛问题采用长度、主题词和禁止表述的启发式判分，仍需要人工复核。
3. 该结果对应 direct 模式，不代表 n8n Agent 对 110 题的完整结果。
4. 下一阶段应邀请人工补充或改写至少 30% 的独立测试题，并跑一次 `site` 模式。

## SSE 流式实测

| 路径 | 结果 |
| --- | --- |
| 本地查询 SSE | HTTP 200，事件包含 stage、delta、sources、done，约 94 ms |
| n8n Agent SSE | HTTP 200，显示“正在调用小遗 Agent 与站内工具”，约 4.8 秒，返回 3 个链接和 3 个来源 |
| 旧 JSON 接口 | HTTP 200，兼容原有响应结构 |
| DeepSeek 直连流式 | 收到 4 个增量块，内容“流式测试成功” |

## 前端优化实测

| 指标 | 优化前 | 优化后 |
| --- | ---: | ---: |
| 首屏 JS 原始体积 | 1193.4 KB | 281.0 KB |
| 首屏 CSS 原始体积 | 116.2 KB | 116.2 KB |
| 首屏是否加载 model-viewer | 是 | 否 |
| 生产 source map 文件 | 16 | 0 |
| GLB 总量 | 242.87 MB | 242.87 MB（未压缩） |

压缩响应：

- 主 JS Gzip：92,044 字节
- 主 JS Brotli：87,125 字节
- source map URL 返回 404

真实 Edge 浏览器验证：

- 首页 model-viewer 请求数为 0。
- 提问期间实际显示“正在调用小遗 Agent 与站内工具”阶段。
- 最终回答包含推荐项目链接。
- 进入 `/models` 后才请求 1 次 `model-viewer.min.js`，并成功注册 `model-viewer` 自定义元素。

## 合规文件

- 生成 `THIRD_PARTY_NOTICES.md`。
- 生成 `LICENSES/`，共 22 个许可证文件。
- 20 个前端直接依赖均有独立许可证文件。
- 静态 vendor 明确记录 Google model-viewer BSD-3-Clause 和 Three.js MIT 声明。

## 仍未解决

1. 127 个项目仍缺核心文本，157 个项目全部缺项目来源链接。
2. 599 件附件的许可、摄影者、授权时间仍为空。
3. 3 个 3D 模型为非商业许可。
4. GLB 总量 242.87 MB，尚未做几何和纹理压缩。
5. 未运行最终 Lighthouse 桌面/移动报告。
6. 尚未跑完整 110 题 n8n `site` 模式。
7. 在线演示仍为本地模式，最终 PDF/PPT 尚未按新数据修订。

## 建议下一步

1. 先按 `content-gaps.csv` 补齐演示路径和首页项目。
2. 人工改写部分 110 题，作为独立测试集。
3. 跑一次 `ai-eval-v2.js --mode site` 并记录 n8n Agent 表现。
4. 使用真实桌面和移动设备补做 Lighthouse 与模型加载评估。
5. 更新最终 PDF、PPT 和答辩口径，再封版。

---

# 第二阶段 P0 补齐与验收结果

实施日期：2026-12-24

本阶段遵守数据库、上传附件和模型文件禁写边界。内容补齐采用“只读内容补齐层”，不覆盖 SQLite 数据库；公开 API、首页推荐、项目详情和 RAG 上下文统一读取补齐结果。

## 内容补齐

通过中国非物质文化遗产网项目详情页逐条核对并接入 7 个国家级项目：

- `/projects/158` 苏绣：`https://www.ihchina.cn/project_details/13978.html`
- `/projects/173` 龙泉青瓷烧制技艺：`https://www.ihchina.cn/project_details/14272.html`
- `/projects/169` 景德镇手工制瓷技艺：`https://www.ihchina.cn/project_details/14270.html`
- `/projects/168` 宜兴紫砂陶制作技艺：`https://www.ihchina.cn/project_details/14261.html`
- `/projects/164` 东阳木雕：`https://www.ihchina.cn/project_details/14026.html`
- `/projects/162` 寿山石雕：`https://www.ihchina.cn/project_details/14012.html`
- `/projects/176` 赫哲族鱼皮制作技艺：`https://www.ihchina.cn/project_details/14425.html`

公开接口可见覆盖（测试对象：157 个已发布项目，日期：2026-12-24，来源：`docs/reports/content-after-enrichment.md`）：

| 指标 | 结果 | 样本与口径 |
| --- | ---: | --- |
| 官方来源已核验项目 | 7 / 157，4.5% | 公开 API 补齐后可见内容 |
| 基础名录信息项目 | 150 / 157，95.5% | 明确显示“基础名录信息” |
| 有摘要 | 66 / 157，42.0% | 公开 API 补齐后可见内容 |
| 有历史渊源、技艺特征、传承谱系 | 各 64 / 157，40.8% | 公开 API 补齐后可见内容 |
| 有项目来源链接 | 7 / 157，4.5% | 官方项目详情页 |
| 首页精选完整项目 | 6 / 6，100.0% | 首页当前返回 6 个精选 |

处理原则：

1. 45、46、47 与首页原示例项目没有一一对应的项目级官方页面，不补造来源，继续标记为“基础名录信息”。
2. 首页精选与相关项目推荐位只展示已核验完整项目；同类完整项目中再优先展示带 3D 模型的项目。
3. 其余项目仍可公开访问，但不再以“精选完整项目”呈现。
4. RAG 上下文已接入补齐后的摘要、历史、技艺和谱系，官方命中来源标记为“已核实 · 中国非物质文化遗产网项目页”。

## 附件与模型许可治理

台账文件：

- `docs/reports/asset-license-ledger.csv`
- `docs/reports/asset-license-ledger.md`

结果（日期：2026-12-24）：

- 台账收录 593 条记录：578 件公开项目附件 + 15 个三维模型。
- 平台附件统计为 599 件，另有 21 件未通过公开接口返回，已在台账中单列为待管理员导出。
- 578 / 578（100.0%）公开项目附件标记为 `commercial_ok=否`，不得用于商业方案。
- 15 个模型中：CC BY 4.0 为 12 个，CC BY-NC 4.0 为 2 个，CC BY-NC-SA 4.0 为 1 个。
- 2 个 CC BY-NC 模型和 1 个 CC BY-NC-SA 模型均标记为商业限制。

## n8n site 小样本与成本评估

首轮 10 题 site 小样本为 8 / 10（80.0%）。失败原因是分类疑问句被 `detectIntent()` 误判为筛选指令，绕过 n8n 返回 0 条；修复后使用同一 10 题复测，结果为 10 / 10（100.0%）。

复测指标（测试集：`ai-cases-v1.json` 前 10 题，均为事实题；日期：2026-12-24；模式：site）：

| 指标 | 结果 |
| --- | ---: |
| 通过 | 10 / 10，100.0% |
| 来源命中 | 80.0% |
| 降级率 | 0.0% |
| P50 | 1447.6 ms |
| P95 | 4277.4 ms |
| 总耗时 | 22.1 秒 |
| token | n8n 响应未返回，记为 0 不等于零消耗 |

成本评估：

- 已测 direct 110 题基线总 token 为 75,574，均值为 687.0 token/题（样本 110，日期：2026-12-24）。
- n8n 会追加 Agent 提示词和工具调用，无法用 75,574 作为精确账单；该值只能作为下限参考。
- 完整 site 110 题建议按约 12 万至 23 万 token、5 至 8 分钟预留，这是估算区间，不是实际测量值。
- 精确费用需读取 n8n 执行记录或服务商用量面板；当前没有在文档、日志或工作流中写入任何密钥。
- 完整 110 题 site 模式尚未运行，需用户明确同意消耗额度后再执行。
- 完整成本评估记录：`docs/reports/ai-eval-v2-site-cost-assessment.md`。

## 前端构建与真实浏览器验收

构建命令：

```powershell
node web/node_modules/typescript/bin/tsc -b --pretty false
node web/node_modules/vite/bin/vite.js build
```

结果（日期：2026-12-24）：

- TypeScript 检查和 Vite 生产构建通过。
- 最新首屏主 JS：281.0 KB 原始体积，Gzip 89.9 KB，Brotli 77.1 KB。
- 生产 source map：0 个。
- 首页和没有 3D 模型的 `/projects/158` 均不请求 `model-viewer.min.js`。
- 进入 `/models` 后才加载 `model-viewer.min.js` 并设置 GLB 地址。
- 真实 Microsoft Edge 验收覆盖 `/`、`/projects/158`、`/explore`、`/models` 的桌面 1440×1000 与移动模拟 412×915，共 8 / 8 用例通过，0 控制台错误、0 横向溢出。
- 现有公开端到端测试 26 / 26 通过。
- Lighthouse 未运行，本报告不提供 Lighthouse 分数。

报告：

- `docs/reports/frontend-browser-acceptance.md`
- `docs/reports/browser-check/`（8 张截图）
- `docs/reports/asset-budget.md`

## RAG 回归

最新 53 题回归（测试集：`docs/eval/rag-ground-truth-v1.json`；日期：2026-12-24）：

| 策略 | Top1 | Recall@5 | 无答案误召回 | 平均耗时 | P95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| baseline | 91.5% | 94.3% | 33.3% | 4.79 ms | 12.54 ms |
| expand | 72.3% | 77.4% | 16.7% | 4.38 ms | 8.67 ms |
| rerank | 100.0% | 100.0% | 0.0% | 4.87 ms | 9.88 ms |

说明：该评测集由当前数据库构造，用于版本回归，不是独立盲测集，不能把 100.0% 写成无条件准确率。

## 当前仍未解决

1. 150 个公开项目仍标记为“基础名录信息”，需要继续做来源核实与内容补齐。
2. 21 件未通过公开接口返回的附件尚未纳入许可台账，需管理员在授权范围内导出。
3. 完整 110 题 n8n site 模式尚未运行。
4. Lighthouse 未运行。
5. 工作区内没有现存 PDF/PPTX 文件，需在外部最终排版文件中回填本轮口径；最终 PDF 建议保持 28 至 29 页，不超过 30 页。
