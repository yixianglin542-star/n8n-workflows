function imageUrl(url){
  if(!url)return null;
  url=url.trim();
  if(!url.startsWith('http'))return null;
  const m=url.match(/drive\.google\.com\/file\/d\/([^/?]+)/);
  if(m)return 'https://lh3.googleusercontent.com/d/'+m[1];
  return url;
}

/** 表格规格 1APPnk8iw4iu2HVxHmJll6VFR3zbF2FaMJJygqVDQZXs gid=727875920 */
function col(row,...keys){
  for(const k of keys){
    const v=row[k];
    if(v!=null&&String(v).trim()!=='')return String(v).trim();
  }
  return '';
}

function resolveCustomPrompt(row){
  const cp=col(row,'自定义提示词');
  if(isFullScript(cp)||cp.length>=120)return cp;
  return cp;
}

function audioUrl(url){
  if(!url)return null;
  url=url.trim();
  if(!url.startsWith('http'))return null;
  if(url.includes('export=download'))return url;
  const m=url.match(/drive\.google\.com\/file\/d\/([^/?]+)/);
  if(m)return 'https://drive.google.com/uc?export=download&id='+m[1];
  const m2=url.match(/drive\.google\.com\/uc\?.*id=([^&]+)/);
  if(m2)return 'https://drive.google.com/uc?export=download&id='+m2[1];
  return url;
}

function stripEmoji(t){
  return t.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu,'').replace(/\s+/g,' ').trim();
}

function cleanPrompt(text){
  return text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g,'').replace(/\s+/g,' ').trim();
}

function isFullScript(cp){
  if(!cp||cp.length<120)return false;
  return /场景\s*[123一二三]/.test(cp)&&(/画外音|动态特效字幕/.test(cp));
}

function parseTimeToken(tok){
  const parts=String(tok||'0').split(':').map(x=>parseInt(x,10)||0);
  if(parts.length>=2)return parts[0]*60+parts[1];
  return parts[0];
}

function parseTimeRange(text,duration){
  const m=text.match(/(?:第)?0[:：](\d{1,2})(?:[:：](\d{1,2}))?\s*秒?(?:至|到|~|-)\s*(?:第)?0[:：](\d{1,2})(?:[:：](\d{1,2}))?\s*秒?/);
  if(m){
    const start=parseTimeToken('0:'+m[1]+(m[2]?':'+m[2]:''));
    const end=parseTimeToken('0:'+m[3]+(m[4]?':'+m[4]:''));
    return{start,end:Math.min(duration,Math.max(start+0.5,end))};
  }
  const m2=text.match(/(\d+)\s*[–—-]\s*(\d+)\s*s/i);
  if(m2)return{start:parseInt(m2[1],10)||0,end:Math.min(duration,parseInt(m2[2],10)||duration)};
  const m3=text.match(/(?:第)?(\d+)\s*秒/);
  if(m3){
    const start=parseInt(m3[1],10)||0;
    return{start,end:Math.min(duration,start+5)};
  }
  const m4=text.match(/0:(\d+)(?:至0:(\d+))?秒/);
  if(m4){
    const start=parseTimeToken('0:'+m[4][1]);
    const end=m4[2]!=null?parseTimeToken('0:'+m4[2]):start+5;
    return{start,end:Math.min(duration,end)};
  }
  return null;
}

function dedupePush(list,item,keyFn){
  const key=keyFn(item);
  if(list.some(x=>keyFn(x)===key))return;
  list.push(item);
}

function finalizeSubtitleSegments(subtitles,duration){
  const narration=subtitles.filter(s=>!s.fixed&&!s.persistent);
  const persistent=subtitles.filter(s=>s.persistent);
  const fixed=subtitles.filter(s=>s.fixed);
  const busy=narration.map(s=>({start:s.start,end:s.end}));
  function subtractRanges(start,end,occupied){
    let windows=[{start,end}];
    for(const o of occupied){
      const next=[];
      for(const w of windows){
        if(o.end<=w.start||o.start>=w.end){next.push(w);continue;}
        if(o.start>w.start)next.push({start:w.start,end:Math.min(o.start,w.end)});
        if(o.end<w.end)next.push({start:Math.max(o.end,w.start),end:w.end});
      }
      windows=next.filter(w=>w.end-w.start>=0.4);
    }
    return windows;
  }
  let result=[...narration];
  for(const p of persistent){
    const gaps=subtractRanges(0,duration,busy);
    for(const g of gaps){
      result.push({text:p.text,start:g.start,end:g.end,align:1,promo:true});
    }
  }
  for(const f of fixed){
    let start=Math.max(0,f.start), end=Math.min(duration,f.end);
    const narrOverlap=busy.filter(o=>!(end<=o.start||start>=o.end));
    if(narrOverlap.length)start=Math.max(start,...narrOverlap.map(o=>o.end));
    if(start+0.3>=end)continue;
    const clipped=[];
    for(const r of result){
      if(!r.promo||r.end<=start||r.start>=end){clipped.push(r);continue;}
      if(r.start<start)clipped.push({...r,end:start});
      if(r.end>end)clipped.push({...r,start:end});
    }
    result=clipped;
    result.push({...f,start,end});
    busy.push({start,end});
  }
  return result.sort((a,b)=>a.start-b.start);
}

function parsePromptAudioPlan(cp,duration){
  const narration=[];
  const subtitles=[];
  if(!cp)return{narration,subtitles,bgmPrompt:''};

  const lines=cp.split(/\n/);
  let sceneRange=null;
  for(const line of lines){
    const trimmed=line.trim();
    if(!trimmed)continue;

    const sceneM=trimmed.match(/场景\s*\d+[（(]\s*(\d+)\s*[–—-]\s*(\d+)\s*s?\s*[）)]/i);
    if(sceneM){
      sceneRange={start:parseInt(sceneM[1],10)||0,end:Math.min(duration,parseInt(sceneM[2],10)||duration)};
    }

    if(/固定文字|始终固定|Mionyl code/i.test(trimmed)&&!/画外音/.test(trimmed))continue;

    let text='';
    let range=sceneRange?{...sceneRange}:null;

    const qm=trimmed.match(/[\u201c\u201d\u2018\u2019""「」『』]([^\u201c\u201d\u2018\u2019""「」『』\n]{4,300})[\u201c\u201d\u2018\u2019""「」『』]/);
    if(qm)text=stripEmoji(qm[1]);

    const voM=trimmed.match(/画外音[（(][^）)]*[）)]\s*[：:]\s*(.+)$/);
    if(voM&&!text)text=stripEmoji(voM[1].replace(/^[\u201c\u201d\u2018\u2019""「」『』]|[\u201c\u201d\u2018\u2019""「」『』]$/g,''));

    const dynM=trimmed.match(/动态特效字幕[（(][^）)]*[）)]\s*[：:]\s*(.+)$/);
    if(dynM){
      text=stripEmoji(dynM[1]);
      range=parseTimeRange(trimmed,duration)||sceneRange||{start:0,end:Math.min(4,duration)};
      if(/[a-zA-Z]{3,}/.test(text)){
        dedupePush(subtitles,{text,...range,align:1},s=>s.text+'|'+s.start);
      }
      continue;
    }

    if(!text||!/[a-zA-Z]{3,}/.test(text))continue;

    if(!range)range=parseTimeRange(trimmed,duration);
    if(!range&&/画外音/.test(trimmed))range=sceneRange||{start:0,end:Math.min(5,duration)};
    if(!range)range={start:0,end:Math.min(5,duration)};

    dedupePush(narration,{text,...range},n=>n.text+'|'+n.start);
    dedupePush(subtitles,{text,...range,align:1},s=>s.text+'|'+s.start);
  }

  if(!narration.length){
    const reRange=/0:(\d+)(?:至0:(\d+))?秒[\s\S]{0,260}?[\u201c\u201d\u2018\u2019""「」『』]([^\u201c\u201d\u2018\u2019""「」『』\n]+)[\u201c\u201d\u2018\u2019""「」『』]/g;
    let m;
    while((m=reRange.exec(cp))!==null){
      const start=parseTimeToken('0:'+m[1]);
      const end=Math.min(duration,m[2]!=null?parseTimeToken('0:'+m[2]):start+5);
      const text=stripEmoji(m[3]);
      if(/[a-zA-Z]{3,}/.test(text))dedupePush(narration,{text,start,end},n=>n.text);
    }
    const rePoint=/在第(\d+)秒[\s\S]{0,260}?[\u201c\u201d\u2018\u2019""「」『』]([^\u201c\u201d\u2018\u2019""「」『』\n]+)[\u201c\u201d\u2018\u2019""「」『』]/g;
    while((m=rePoint.exec(cp))!==null){
      const start=parseInt(m[1],10)||0;
      const end=Math.min(duration,start+5);
      const text=stripEmoji(m[2]);
      if(/[a-zA-Z]{3,}/.test(text))dedupePush(narration,{text,start,end},n=>n.text);
    }
    for(const line of lines){
      const voM=line.match(/画外音[（(][^）)]*[）)]\s*[：:]\s*(.+)$/);
      if(!voM)continue;
      const text=stripEmoji(voM[1]);
      if(/[a-zA-Z]{3,}/.test(text)){
        const range=parseTimeRange(line,duration)||{start:0,end:Math.min(5,duration)};
        dedupePush(narration,{text,...range},n=>n.text);
        dedupePush(subtitles,{text,...range,align:1},s=>s.text+'|'+s.start);
      }
    }
  }

  narration.sort((a,b)=>a.start-b.start);
  subtitles.sort((a,b)=>a.start-b.start);

  const fixedM=cp.match(/旁白结束后三秒[\s\S]{0,120}?固定文字[\u201c\u201d\u2018\u2019""「」『』]([^\u201c\u201d\u2018\u2019""「」『』]+)[\u201c\u201d\u2018\u2019""「」『』]/);
  if(fixedM){
    const text=stripEmoji(fixedM[1]);
    const lastEnd=narration.length?Math.max(...narration.map(n=>n.end)):8;
    const start=Math.min(duration-1,lastEnd+3);
    subtitles.push({text,start:Math.max(0,start),end:duration,align:1,fixed:true});
  }

  const persistPatterns=[
    /[左下][角边][\s\S]{0,80}?[\u201c\u201d\u2018\u2019""「」『』](Mionyl code [^\u201c\u201d\u2018\u2019""「」『』]+)[\u201c\u201d\u2018\u2019""「」『』][^。]{0,40}始终固定/g,
    /显示着[\u201c\u201d\u2018\u2019""「」『』](Mionyl code [^\u201c\u201d\u2018\u2019""「」『』]+)[\u201c\u201d\u2018\u2019""「」『』]/g
  ];
  let m;
  for(const re of persistPatterns){
    while((m=re.exec(cp))!==null){
      const text=stripEmoji(m[1]);
      if(text&&!subtitles.find(s=>s.text===text&&s.persistent)){
        subtitles.push({text,start:0,end:duration,align:1,persistent:true});
      }
    }
  }

  return{narration,subtitles:finalizeSubtitleSegments(subtitles,duration)};
}

function buildCompactCharacterLock(charCode){
  if(!charCode)return '';
  const brief=charCode.split('\n').filter(l=>l.trim()).slice(0,8)
    .map(l=>l.split(/[，,]/)[0].trim()).join('; ');
  return '[CHAR LOCK]: '+brief.substring(0,220)+' — identical faces/outfits every frame. ';
}

function buildCharacterImageLock(hasSketch,hasGroup){
  let lock='';
  if(hasSketch)lock+='[CHARACTER LINE ART - HIGH PRIORITY]: Match all characters exactly to the line art reference image. ';
  if(hasGroup)lock+='[CHARACTER GROUP REFERENCE]: Use the group photo for character styling and outfits. ';
  return lock;
}

function buildImageRefPrompt(hasSize,hasSketch,hasGroup){
  const parts=['[Image1] main product reference — match product shape, colors and accessories exactly.'];
  let idx=2;
  if(hasSize){parts.push('[Image'+idx+'] product size/bundle photo.');idx++;}
  if(hasSketch){parts.push('[Image'+idx+'] character line art — match outfits.');idx++;}
  if(hasGroup){parts.push('[Image'+idx+'] character group photo for styling.');idx++;}
  return parts.join(' ');
}

function detectSceneProfile(pn,cp,scene,style){
  const src=(pn||'')+' '+(cp||'')+' '+(scene||'')+' '+(style||'');
  const s=src.toLowerCase();
  if(/game controller|gamepad|游戏手柄|video game|gamer|电竞/.test(s))return'gamer';
  if(/mermaid|美人鱼|ocean|海洋|underwater|pool party/.test(s))return'ocean';
  if(/cow|奶牛|farm animal|barn|farm/.test(s))return'farm';
  if(/居家|室内|living room|home interior/.test(s)||scene==='居家')return'home';
  if(/温馨|warm|cozy/.test(style+s))return'warm';
  if(/电影|cinematic|写实|拟真|8k/.test(style+s))return'cinematic';
  if(/户外|草坪|backyard|sunny|岗上|儿童派对/.test(scene+s)||/草地|草坪|lawn|backyard/.test(cp))return'kids-outdoor';
  if(/节日|狂欢|派对|party|fiesta|celebration/.test(s))return'festive';
  return'festive';
}

function buildAudioInstruction(bgmPrompt,profile){
  const mood={
    gamer:'upbeat electronic synth gamer party music',
    ocean:'dreamy tropical ocean ukulele seaside music',
    farm:'playful country barn hoedown music',
    home:'warm cozy acoustic home birthday music',
    warm:'soft warm acoustic family music',
    cinematic:'subtle cinematic ambient music',
    'kids-outdoor':'cheerful sunny kids backyard party music',
    festive:'festive upbeat celebration party music'
  };
  const m=mood[profile]||mood.festive;
  return '[AUDIO REQUIREMENT]: Generate '+m+' matching "'+bgmPrompt+'". Cheerful instrumental BGM synced to visual rhythm. No spoken dialogue, no character speech, no narration in audio track.';
}

function extractBgmPrompt(cp,style,scene,pn){
  const profile=detectSceneProfile(pn,cp,scene,style);
  const profileTags={
    gamer:'electronic gamer party upbeat synth energetic',
    ocean:'dreamy ocean tropical calm ukulele seaside',
    farm:'country barn hoedown playful acoustic',
    home:'warm cozy home party light acoustic',
    warm:'warm cozy family soft acoustic guitar',
    cinematic:'cinematic ambient polished subtle',
    'kids-outdoor':'kids outdoor backyard party cheerful sunny playful',
    festive:'festive party celebration upbeat happy'
  };
  const tags=[profileTags[profile]||'upbeat party celebration'];
  const src=(cp||'')+' '+(style||'')+' '+(scene||'')+' '+(pn||'');
  if(/背景音乐|BGM|配乐|音乐风格|music style|soundtrack/i.test(src)){
    const bm=src.match(/(?:背景音乐|BGM|配乐|音乐)[：:为是]?[^，。]{0,40}([\u4e00-\u9fa5a-zA-Z\s]{2,30})/i);
    if(bm)tags.push(bm[1].trim());
  }
  if(/节日狂欢|狂欢|fiesta/i.test(src))tags.push('festive fiesta celebration');
  if(/TikTok|商业广告|commercial|广告|种草/i.test(src))tags.push('upbeat TikTok commercial');
  return [...new Set(tags)].join(', ')+' instrumental background music, no vocals';
}

function buildTableSupplement(row,scene,location,style,pn,fillMaterial,duration,ratio,playRes){
  const parts=[];
  if(scene)parts.push('场景选择='+scene);
  if(location)parts.push('具体地址='+location);
  if(style)parts.push('风格选择='+style);
  if(pn)parts.push('产品名称='+pn);
  if(fillMaterial)parts.push('填充物='+fillMaterial);
  if(duration)parts.push('视频时长='+duration+'s');
  if(ratio)parts.push('宽高比='+ratio);
  if(playRes)parts.push('分辨率='+playRes);
  return parts.length?' [表格与参考] '+parts.join('; ')+'.':'';
}

function buildVideoPrompt(cp,pn,scene,location,style,charCode,hasSketch,hasGroup,hasSize,fillMaterial,duration,ratio,playRes){
  if(!cp)return buildTikTokPrompt(pn,scene,location,style,charCode);
  const mainBody=cleanPrompt(cp);
  const suffix=buildTableSupplement(null,scene,location,style,pn,fillMaterial,duration,ratio,playRes)
    +buildCompactCharacterLock(charCode)
    +buildCharacterImageLock(hasSketch,hasGroup)
    +buildImageRefPrompt(hasSize,hasSketch,hasGroup);
  const budget=Math.max(800,PROMPT_MAX_LENGTH-suffix.length-20);
  let prompt=mainBody.length>budget?mainBody.substring(0,budget):mainBody;
  prompt=cleanPrompt(prompt+suffix);
  return prompt.substring(0,PROMPT_MAX_LENGTH);
}

function buildTikTokPrompt(pn,scene,location,style,charCode){
  const sceneMap={'开屏':'opening reveal','居家':'cozy home interior','宗宾':'party celebration','户外':'outdoor sunny backyard','唤居':'lifestyle','娱乐':'fun party','岗上':'kids party','儿童派对':'kids party'};
  const styleMap={'拟真与写实':'cinematic realistic','拟真与写实风':'cinematic realistic','动漫':'vibrant animated','电影感':'cinematic film','快活':'energetic upbeat','温馨':'warm cozy'};
  const sceneDesc=sceneMap[scene]||scene||'party celebration';
  const styleDesc=styleMap[style]||style||'cinematic';
  const locationDesc=location?'at '+location:'';
  const charDesc=charCode?'with '+charCode:'';
  const hook='HOOK (0-3s): Extreme close-up of the product filling the entire frame, sharp product detail shot showing texture and colors, dynamic lighting. Immediately grab attention.';
  const body='SHOWCASE (3-10s): '+styleDesc+' camera pull back to reveal full product '+locationDesc+' '+charDesc+', '+sceneDesc+' atmosphere, smooth tracking shot around the product showing all angles and details.';
  const ending='ENDING (10-15s): Wide shot showing product in use '+(charDesc||'at the party')+', excited reactions, confetti or movement energy, ends on a high-energy freeze-frame or slow-motion moment.';
  let prompt='TikTok vertical short video for e-commerce product: "'+pn.substring(0,80)+'". '+hook+' '+body+' '+ending+' ';
  prompt+='Style: '+styleDesc+', vibrant saturated colors, professional product photography lighting. Keep product as the HERO throughout.';
  return prompt.substring(0,PROMPT_MAX_LENGTH);
}

function parsePlayRes(resRaw,ratioRaw){
  const res=(resRaw||'').trim();
  const ratio=(ratioRaw||'9:16').trim();
  const landscape=ratio==='16:9';
  if(/1080|1920|1080p/i.test(res))return landscape?'1920x1080':'1080x1920';
  if(/720|1280|720p/i.test(res))return landscape?'1280x720':'720x1280';
  return landscape?'1280x720':'720x1280';
}

const PROMPT_MAX_LENGTH=5000;
const SHEET_DOC_ID='1APPnk8iw4iu2HVxHmJll6VFR3zbF2FaMJJygqVDQZXs';
const SHEET_GID='727875920';
const results=[];

for(const item of items){
  const row=item.json;
  const img1=imageUrl(col(row,'产品图（原始）','产品图','产品图片','主图'));if(!img1)continue;
  const img2=imageUrl(col(row,'产品尺寸图','尺寸图'));
  const imgCharSketch=imageUrl(col(row,'人物线稿','人物线稿图片','人物线稿抹脸图','人物线稿抹脸'));
  const imgCharGroup=imageUrl(col(row,'人物合照-抹脸','人物合照','人物合照抹脸'));
  const audioRaw=col(row,'音频链接','背景音乐链接','BGM链接');
  const aud=audioUrl(audioRaw);
  const pn=col(row,'产品名称')||'product';
  const scene=col(row,'场景选择','场景');
  const location=col(row,'具体地址','具体地点','地址');
  const style=col(row,'风格选择','风格');
  const fillMaterial=col(row,'填充物','填充');
  const charCode=col(row,'人物代码');
  const cp=resolveCustomPrompt(row);
  const voiceRaw=col(row,'Voice','音色','TTS音色');
  const bgmVolRaw=parseFloat(col(row,'BGM音量')||'0.2');
  const bgmVolume=isNaN(bgmVolRaw)?0.2:Math.min(1,Math.max(0,bgmVolRaw));
  const bgmMode=col(row,'BGM来源','BGM Mode','BGM模式').toLowerCase()||'seedance';

  const ratioRaw=col(row,'宽高比')||'9:16';
  const ratio=(ratioRaw==='16:9')?'16:9':'9:16';
  const playRes=parsePlayRes(col(row,'分辨率'),ratioRaw);
  const durRaw=parseInt(String(col(row,'视频时长')||'15').replace(/[^0-9]/g,''),10);
  const duration=[5,10,15].includes(durRaw)?durRaw:15;
  const rn=row['row_number']||row['_rowNumber']||0;
  if(!rn){console.log('[跳过] 缺少 row_number，无法回写表格: '+pn);continue;}

  const audioPlan=parsePromptAudioPlan(cp,duration);
  const narrationSegments=audioPlan.narration;
  const subtitleSegments=audioPlan.subtitles;
  const narrationText=narrationSegments.map(s=>s.text).join(' ');
  const hasNarration=!!narrationText;
  const bgmPrompt=extractBgmPrompt(cp,style,scene,pn);
  const sceneProfile=detectSceneProfile(pn,cp,scene,style);
  const hasAudio=!!aud;
  const usePromptBgm=!hasAudio;
  const useSeedanceBgm=usePromptBgm&&bgmMode!=='synth'&&bgmMode!=='合成';
  const useSynthBgm=usePromptBgm&&!useSeedanceBgm;

  console.log('[旁白解析] rawCpLen='+cp.length+' narrSeg='+narrationSegments.length+' subs='+subtitleSegments.length+' fullScript='+isFullScript(cp));

  const hasCharSketch=!!imgCharSketch;
  const hasCharGroup=!!imgCharGroup;
  const imgUrls=[img1,img2,imgCharSketch,imgCharGroup].filter(u=>!!u);

  let prompt=buildVideoPrompt(cp,pn,scene,location,style,charCode,hasCharSketch,hasCharGroup,!!img2,fillMaterial,duration,ratio,playRes);
  if(useSeedanceBgm){
    const audioHint=buildAudioInstruction(bgmPrompt,sceneProfile);
    prompt=(audioHint+' '+prompt).substring(0,PROMPT_MAX_LENGTH);
  }
  const originalLength=prompt.length;
  const wasTruncated=originalLength>=PROMPT_MAX_LENGTH;
  if(wasTruncated)prompt=prompt.substring(0,PROMPT_MAX_LENGTH);
  console.log('[表格] row='+rn+' sheet='+SHEET_DOC_ID+' gid='+SHEET_GID+' 场景='+scene+' 风格='+style);
  console.log('[视频] 提示词长度='+prompt.length+' 截断='+wasTruncated+' 完整脚本='+isFullScript(cp));
  console.log('[音频计划] BGM模式='+(hasAudio?'表格链接':useSeedanceBgm?'Seedance原生配乐':useSynthBgm?'FFmpeg合成备用':'无'));

  const content=[{type:'text',text:prompt}];
  for(const u of imgUrls)content.push({type:'image_url',image_url:{url:u},role:'reference_image'});

  const bodyObj={model:'doubao-seedance-2-0-260128',content:content,ratio:ratio,duration:duration,watermark:false,generate_audio:useSeedanceBgm};
  let resp=null,lastErr=null;
  for(let attempt=1;attempt<=3;attempt++){
    try{
      resp=await this.helpers.httpRequest({method:'POST',url:'https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks',headers:{'Authorization':'Bearer ark-21bdc304-f97b-4fbd-8b5e-20f91df1af8c-2c179','Content-Type':'application/json'},body:bodyObj,json:true,timeout:120000});
      break;
    }catch(e){lastErr=e;console.log('[Seedance] attempt '+attempt+' failed: '+e.message);if(attempt<3)await new Promise(r=>setTimeout(r,2000*attempt));}
  }
  if(!resp)throw new Error('Seedance API failed: '+(lastErr?lastErr.message:'unknown'));
  if(resp.error)throw new Error(JSON.stringify(resp.error));
  if(!resp.id)throw new Error('No task id: '+JSON.stringify(resp));

  results.push({json:{
    taskId:resp.id,rowNumber:rn,productName:pn,sceneProfile,scene,location,style,playRes,ratio,
    audioUrl:aud||'',hasAudio,usePromptBgm,useSeedanceBgm,useSynthBgm,bgmMode,bgmPrompt,
    retryCount:0,narrationText,narrationSegments,hasNarration,subtitleSegments,duration,
    ttsSpeaker:voiceRaw||'en_female_dacey_uranus_bigtts',bgmVolume,
    videoPlanNote:'手动模式：每行待处理仅生成1条视频，完成后回写已完成',
    debugPromptLength:originalLength,debugPromptTruncated:wasTruncated,debugPromptContent:prompt
  }});
  break;
}
return results;
