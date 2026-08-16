# n8n-workflows

批量 AI 视频生成（Seedance 2.0）工作流，ID：`jxz9SUSNuV1mEHbW`

## 表格

- 文档 ID：`1APPnk8iw4iu2HVxHmJll6VFR3zbF2FaMJJygqVDQZXs`
- Sheet gid：`727875920`
- 链接：https://docs.google.com/spreadsheets/d/1APPnk8iw4iu2HVxHmJll6VFR3zbF2FaMJJygqVDQZXs/edit?gid=727875920

## 表格规格（gid=727875920）

链接：https://docs.google.com/spreadsheets/d/1APPnk8iw4iu2HVxHmJll6VFR3zbF2FaMJJygqVDQZXs/edit?gid=727875920

### 表格字段 → 工作流

| 列名（含别名） | 用途 |
|----------------|------|
| 产品图（原始）/ 产品图 / 主图 | 必填参考图 |
| 产品尺寸图 / 尺寸图 | 可选参考图 |
| 人物线稿 / 人物线稿抹脸图 | 角色线稿 |
| 人物合照-抹脸 / 人物合照 | 角色合照 |
| 场景选择、具体地址、风格选择、填充物 | 写入 `[表格与参考]` |
| 视频时长、分辨率、宽高比 | Seedance 参数 |
| 自定义提示词 | 完整分镜+旁白+字幕（≥120字不拆分） |
| 音频链接 / BGM链接 | 外部 BGM |
| Voice / 音色 | TTS 音色 |
| BGM来源 / BGM模式 | seedance 或 synth |
| AI视频生成状态 | 筛选「待处理」，回写「已完成」 |
| AI生成视频 | 回写 Drive `/edit` 链接 |
| 预计视频数 / 已生成视频数 / 视频生成计划 | 手动模式回写 |

### 规则

- 表格字段优先；分镜/旁白/字幕来自 **完整** `自定义提示词`
- 提示词上限 5000；每行待处理只生成 1 条视频
- 上传 Drive 后设为 **所有人可编辑**

## 本地部署

```bash
# 模拟旁白/字幕解析
node test-audio-sequence.js

# 更新 workflow JSON 并 PUT 到 n8n（需 API Key）
export N8N_API_KEY=your_key
node n8n-deploy-jxz9.js
```

部署后打开：`http://127.0.0.1:5678/workflow/jxz9SUSNuV1mEHbW?reload=<timestamp>` 刷新编辑器。

## 文件

- `🎬 批量AI视频生成 - seedance2.0 (Jul 7 at 16_24_47).json` — 工作流导出
- `parse-submit.js` — 解析参数并提交（Code 节点源码）
- `tts.js` — 火山 TTS 旁白（adelay + atrim 时间轴）
- `n8n-deploy-jxz9.js` — 部署脚本
