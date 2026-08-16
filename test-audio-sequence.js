const fs=require('fs');
const vm=require('vm');

const code=fs.readFileSync('./parse-submit.js','utf8');
const fnBlock=code.replace(/const results=\[\];[\s\S]*$/,'');
const ctx={PROMPT_MAX_LENGTH:5000,items:[]};
vm.createContext(ctx);
vm.runInContext(fnBlock,ctx);

function loadParseFns(){
  const src=fnBlock+'\nthis.__exports={parsePromptAudioPlan,isFullScript,buildVideoPrompt};';
  const c={PROMPT_MAX_LENGTH:5000};
  vm.createContext(c);
  vm.runInContext(src,c);
  return c.__exports;
}

const fns=loadParseFns();
const {parsePromptAudioPlan,isFullScript}=fns;

const sample=`场景1（0-4s）：户外草坪儿童派对，皮纳塔悬挂。
画外音（场景1）："Ready for the smash? Let's go!"
动态特效字幕（0-4s）：SMASH TIME!
场景2（5-10s）：小孩蒙眼挥棒击打皮纳塔。
画外音（场景2）：Blindfold on — swing hard!
第12秒固定文字"Mionyl code SAVE20" 左下角始终固定。`;

const plan=parsePromptAudioPlan(sample,15);
console.log('[旁白解析] rawCpLen='+sample.length+' narrSeg='+plan.narration.length+' subs='+plan.subtitles.length);
console.log('narration:',JSON.stringify(plan.narration,null,2));
console.log('subtitles:',JSON.stringify(plan.subtitles,null,2));
console.log('fullScript:',isFullScript(sample));
if(plan.narration.length<2)process.exitCode=1;
