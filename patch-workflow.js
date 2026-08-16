#!/usr/bin/env node
/** Patch workflow JSON: embed code, sheet link, Drive share node */
const fs = require('fs');
const path = require('path');

const wfPath = path.join(__dirname, '🎬 批量AI视频生成 - seedance2.0 (Jul 7 at 16_24_47).json');
const SHEET_DOC = '1APPnk8iw4iu2HVxHmJll6VFR3zbF2FaMJJygqVDQZXs';
const SHEET_GID = '727875920';
const WORKFLOW_ID = 'jxz9SUSNuV1mEHbW';

const parseSubmit = fs.readFileSync(path.join(__dirname, 'parse-submit.js'), 'utf8');
const ttsCode = fs.readFileSync(path.join(__dirname, 'tts.js'), 'utf8');

const wf = JSON.parse(fs.readFileSync(wfPath, 'utf8'));
wf.id = WORKFLOW_ID;
wf.name = '🎬 批量AI视频生成 - seedance2.0';

const shareNode = {
  parameters: {
    operation: 'share',
    fileId: { __rl: true, mode: 'id', value: '={{ $json.id }}' },
    permissionsUi: {
      permissionsValues: [{ role: 'writer', type: 'anyone', allowFileDiscovery: false }],
    },
    options: {},
  },
  id: 'share_video',
  name: '🔓 设为所有人可编辑',
  type: 'n8n-nodes-base.googleDrive',
  typeVersion: 3,
  position: [2288, 208],
  credentials: {
    googleDriveOAuth2Api: { id: 'zIN9bBfLgmhd2vrO', name: 'Google Drive account' },
  },
};

if (!wf.nodes.find((n) => n.id === 'share_video')) {
  wf.nodes.push(shareNode);
  wf.connections['☁️ 上传视频到Drive'] = {
    main: [[{ node: '🔓 设为所有人可编辑', type: 'main', index: 0 }]],
  };
  wf.connections['🔓 设为所有人可编辑'] = {
    main: [[{ node: '✅ 回写状态到Google表格', type: 'main', index: 0 }]],
  };
}

for (const n of wf.nodes) {
  if (n.name === '🔧 解析参数并提交') n.parameters.jsCode = parseSubmit;
  if (n.name === '🗣️ 火山TTS英文旁白') n.parameters.jsCode = ttsCode;
  if (n.type === 'n8n-nodes-base.googleSheets') {
    n.parameters.documentId = { __rl: true, mode: 'id', value: SHEET_DOC };
    n.parameters.sheetName = { __rl: true, mode: 'id', value: SHEET_GID };
  }
  if (n.name === '✅ 回写状态到Google表格') {
    n.parameters.columns.value['AI生成视频'] =
      "={{ 'https://drive.google.com/file/d/' + $('☁️ 上传视频到Drive').item.json.id + '/edit' }}";
    n.parameters.columns.value['预计视频数'] = '1';
    n.parameters.columns.value['已生成视频数'] = '1';
    n.parameters.columns.value['视频生成计划'] =
      "={{ $('🔧 解析参数并提交').item.json.videoPlanNote || '手动模式：每行待处理仅生成1条' }}";
  }
}

fs.writeFileSync(wfPath, JSON.stringify(wf, null, 2));
console.log('[patch] workflow updated:', WORKFLOW_ID, SHEET_DOC, SHEET_GID);
