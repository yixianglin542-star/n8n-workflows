# n8n-workflows

批量 AI 视频生成（Seedance 2.0）工作流，ID：`jxz9SUSNuV1mEHbW`

## 表格

- 文档 ID：`1APPnk8iw4iu2HVxHmJll6VFR3zbF2FaMJJygqVDQZXs`
- Sheet gid：`727875920`
- 链接：https://docs.google.com/spreadsheets/d/1APPnk8iw4iu2HVxHmJll6VFR3zbF2FaMJJygqVDQZXs/edit?gid=727875920

## 规则摘要

| 来源 | 字段 |
|------|------|
| 表格 | 场景选择、具体地址、风格选择、产品/尺寸/填充物/人物线稿抹脸图、视频时长、分辨率、宽高比 |
| 自定义提示词 | 分镜、时间轴、击打顺序、旁白/字幕/派对细节 |
| 提示词上限 | 5000 字；完整脚本置顶，表格补充在 `[表格与参考]` |

每行「待处理」仅生成 1 条视频，成功后回写「已完成」。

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
