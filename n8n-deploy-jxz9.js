#!/usr/bin/env node
/**
 * Deploy workflow jxz9SUSNuV1mEHbW to local n8n.
 * Usage: N8N_API_KEY=xxx node n8n-deploy-jxz9.js
 * Optional: N8N_BASE_URL=http://127.0.0.1:5678
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

const WORKFLOW_ID = 'jxz9SUSNuV1mEHbW';
const BASE_URL = process.env.N8N_BASE_URL || 'http://127.0.0.1:5678';
const API_KEY = process.env.N8N_API_KEY || '';

const wfPath = path.join(__dirname, '🎬 批量AI视频生成 - seedance2.0 (Jul 7 at 16_24_47).json');
const parseSubmit = fs.readFileSync(path.join(__dirname, 'parse-submit.js'), 'utf8');
const ttsCode = fs.readFileSync(path.join(__dirname, 'tts.js'), 'utf8');

const SHEET_DOC = '1APPnk8iw4iu2HVxHmJll6VFR3zbF2FaMJJygqVDQZXs';
const SHEET_GID = '727875920';

function patchWorkflow(wf) {
  wf.id = WORKFLOW_ID;
  for (const n of wf.nodes) {
    if (n.name === '🔧 解析参数并提交') n.parameters.jsCode = parseSubmit;
    if (n.name === '🗣️ 火山TTS英文旁白') n.parameters.jsCode = ttsCode;
    if (n.type === 'n8n-nodes-base.googleSheets') {
      n.parameters.documentId = { __rl: true, mode: 'id', value: SHEET_DOC };
      n.parameters.sheetName = { __rl: true, mode: 'id', value: SHEET_GID };
    }
    if (n.name === '✅ 回写状态到Google表格') {
      n.parameters.columns.value['AI生成视频'] =
        "={{ 'https://drive.google.com/file/d/' + $json.id + '/edit' }}";
      n.parameters.columns.value['预计视频数'] = '1';
      n.parameters.columns.value['已生成视频数'] = '1';
      n.parameters.columns.value['视频生成计划'] =
        "={{ $('🔧 解析参数并提交').item.json.videoPlanNote || '手动模式：每行待处理仅生成1条' }}";
      const extraCols = ['预计视频数', '已生成视频数', '视频生成计划'];
      for (const col of extraCols) {
        if (!n.parameters.columns.schema.find((s) => s.id === col)) {
          n.parameters.columns.schema.push({
            canBeUsedToMatch: false,
            display: true,
            displayName: col,
            id: col,
            required: false,
            type: 'string',
          });
        }
      }
    }
  }
  return wf;
}

function request(method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlPath, BASE_URL);
    const lib = u.protocol === 'https:' ? https : http;
    const data = body ? JSON.stringify(body) : null;
    const req = lib.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(API_KEY ? { 'X-N8N-API-KEY': API_KEY } : {}),
          ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (d) => (raw += d));
        res.on('end', () => {
          try {
            const json = raw ? JSON.parse(raw) : {};
            if (res.statusCode >= 400) reject(new Error('HTTP ' + res.statusCode + ': ' + raw));
            else resolve(json);
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function refreshN8nEditorPage() {
  const url = BASE_URL + '/workflow/' + WORKFLOW_ID + '?reload=' + Date.now();
  console.log('[deploy] 请在浏览器打开以刷新编辑器:', url);
  return url;
}

async function main() {
  require('child_process').execSync('node ' + path.join(__dirname, 'patch-workflow.js'), {
    stdio: 'inherit',
  });
  let wf = JSON.parse(fs.readFileSync(wfPath, 'utf8'));

  if (!API_KEY) {
    console.log('[deploy] 无 N8N_API_KEY，已更新本地 JSON。设置 API Key 后重新运行以 PUT 到 n8n。');
    await refreshN8nEditorPage();
    return;
  }

  const payload = {
    name: wf.name,
    nodes: wf.nodes,
    connections: wf.connections,
    settings: wf.settings,
  };

  const existing = await request('GET', '/api/v1/workflows/' + WORKFLOW_ID).catch(() => null);
  if (existing) {
    await request('PUT', '/api/v1/workflows/' + WORKFLOW_ID, payload);
    console.log('[deploy] PUT 成功', WORKFLOW_ID);
    if (existing.active) {
      await request('POST', '/api/v1/workflows/' + WORKFLOW_ID + '/deactivate');
      await request('POST', '/api/v1/workflows/' + WORKFLOW_ID + '/activate');
      console.log('[deploy] deactivate + activate 完成');
    }
  } else {
    await request('POST', '/api/v1/workflows', { ...payload, id: WORKFLOW_ID });
    console.log('[deploy] POST 创建工作流', WORKFLOW_ID);
  }
  await refreshN8nEditorPage();
}

main().catch((e) => {
  console.error('[deploy] 失败:', e.message);
  process.exit(1);
});
