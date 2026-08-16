const https=require('https');const fs=require('fs');const path=require('path');const os=require('os');const {execSync}=require('child_process');
const TTS_API_KEY='48e844c6-b69b-46bc-9dc0-783e663cfef8';
const FFMPEG='/usr/local/bin/ffmpeg';
const submitJson=$('🔧 解析参数并提交').item.json;
const duration=submitJson.duration||15;
let speaker=submitJson.ttsSpeaker||'en_female_dacey_uranus_bigtts';
let segments=submitJson.narrationSegments||[];
const narrationText=(submitJson.narrationText||'').trim();

if(!segments.length&&narrationText){
  segments=[{text:narrationText,start:0,end:Math.min(6,duration)}];
}
if(!segments.length){
  console.log('[TTS] 提示词中无旁白，跳过');
  return[{json:{...submitJson,hasNarration:false}}];
}

console.log('[音频时间轴] 按提示词时间同步 段数='+segments.length+' 全长='+duration+'s');

function stripEmoji(t){return t.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu,'').trim();}

function resolveResourceId(spk){
  if(spk.startsWith('S_'))return'seed-icl-2.0';
  if(spk.startsWith('BV'))return'seed-tts-1.0';
  if(spk.includes('_uranus_')||spk.startsWith('saturn_'))return'seed-tts-2.0';
  if(spk.includes('_mars_')||spk.includes('_moon_'))return'seed-tts-1.0';
  return'seed-tts-2.0';
}

function buildAttempts(spk){
  const list=[{resource:resolveResourceId(spk),speaker:spk}];
  if(spk!=='en_female_dacey_uranus_bigtts')list.push({resource:'seed-tts-2.0',speaker:'en_female_dacey_uranus_bigtts'});
  const seen=new Set();
  return list.filter(x=>{const k=x.resource+'|'+x.speaker;if(seen.has(k))return false;seen.add(k);return true;});
}

async function ttsOne(text,attempt){
  const requestId=require('crypto').randomUUID();
  const bodyObj={user:{uid:'n8n-tts'},req_params:{text:stripEmoji(text),speaker:attempt.speaker,audio_params:{format:'mp3',sample_rate:24000,speech_rate:12}}};
  const bodyStr=JSON.stringify(bodyObj);
  return new Promise((resolve,reject)=>{
    const req=https.request({hostname:'openspeech.bytedance.com',path:'/api/v3/tts/unidirectional',method:'POST',family:4,timeout:60000,headers:{'X-Api-Key':TTS_API_KEY,'X-Api-Resource-Id':attempt.resource,'X-Api-Request-Id':requestId,'Content-Type':'application/json','Content-Length':Buffer.byteLength(bodyStr)}},res=>{
      let raw='';res.on('data',d=>{raw+=d.toString();});res.on('end',()=>{
        try{
          const chunks=[];let errMsg='';
          for(const line of raw.split('\n')){const t=line.trim();if(!t)continue;try{const obj=JSON.parse(t);if(obj.header&&obj.header.code&&obj.header.code!==0)errMsg=obj.header.message||('code '+obj.header.code);if(obj.code===0&&obj.data)chunks.push(Buffer.from(obj.data,'base64'));}catch(e){}}
          if(!chunks.length)return reject(new Error(errMsg||('TTS empty: '+raw.substring(0,300))));
          resolve({buf:Buffer.concat(chunks),attempt});
        }catch(e){reject(e);}
      });
    });
    req.on('timeout',()=>{req.destroy();reject(new Error('TTS timeout'));});
    req.on('error',reject);req.write(bodyStr);req.end();
  });
}

const attempts=buildAttempts(speaker);
const ts=Date.now();
const tmpDir=os.tmpdir();
const segPaths=[];
const filters=[];
let usedAttempt=null;
let lastErr=null;

for(let i=0;i<segments.length;i++){
  const seg=segments[i];
  const segDur=Math.max(0.3,(seg.end||duration)-(seg.start||0));
  let result=null;
  for(const attempt of attempts){
    try{result=await ttsOne(seg.text,attempt);usedAttempt=attempt;speaker=attempt.speaker;break;}
    catch(e){lastErr=e;console.log('[TTS] seg '+i+' '+attempt.resource+'/'+attempt.speaker+' failed: '+e.message);}
  }
  if(!result){
    const msg='TTS失败: '+(lastErr?lastErr.message:'unknown');
    console.log('[TTS] 全部尝试失败，跳过旁白。'+msg);
    return[{json:{...submitJson,hasNarration:false,ttsSkipped:true,ttsError:msg}}];
  }
  const p=path.join(tmpDir,'tts_seg_'+ts+'_'+i+'.mp3');
  fs.writeFileSync(p,result.buf);
  segPaths.push(p);
  const ms=Math.max(0,Math.round((seg.start||0)*1000));
  filters.push('['+i+':a]adelay='+ms+'|'+ms+',atrim=0:'+segDur.toFixed(3)+',asetpts=PTS-STARTPTS[a'+i+']');
  console.log('[TTS] 同步 seg '+i+' start='+(seg.start||0)+' dur='+segDur.toFixed(2)+' via '+result.attempt.resource+'/'+result.attempt.speaker);
}

const narrationPath=path.join(tmpDir,'nar_'+ts+'.mp3');
const inputs=segPaths.map(p=>'-i "'+p+'"').join(' ');
const mixInputs=segPaths.map((_,i)=>'[a'+i+']').join('');
const fc=filters.join(';')+';'+mixInputs+'amix=inputs='+segPaths.length+':duration=longest:dropout_transition=0,volume=1.2[aout]';
execSync(FFMPEG+' -y '+inputs+' -filter_complex "'+fc+'" -map "[aout]" -t '+duration+' "'+narrationPath+'"',{timeout:120000});
const narrationBase64=fs.readFileSync(narrationPath).toString('base64');
for(const p of segPaths.concat([narrationPath])){try{fs.unlinkSync(p);}catch(e){}}
return[{json:{...submitJson,hasNarration:true,ttsSpeakerUsed:speaker,ttsResourceUsed:usedAttempt?usedAttempt.resource:''},binary:{narration:{data:narrationBase64,mimeType:'audio/mpeg',fileExtension:'mp3',fileName:'narration.mp3'}}}];
