import {Learning,judgmentSchedule,seededRandom,shuffle,sameSelection,cleanRows,passingRows,payload,csv,validateContent} from './core.mjs?v=ng4_web_v34_zh_CN_four_blocks_bonus';

const $=selector=>document.querySelector(selector);
const content=$('#content'),footer=$('#footer'),notes=$('#notes'),root=$('#experiment');
const params=new URLSearchParams(location.search);
const LOCAL=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
const credentials=['experiment_id','participant_id'].map(k=>params.get(k));
const ROUTED=credentials.every(v=>v&&v!=='NONE');
const PREVIEW=!ROUTED&&(LOCAL||params.get('preview')==='1');
let spec,meta,learning,rows=[],answers={},activeKeys=null,started=false,finished=false,uploading=false,submitted=false;
let timing=null,pageEpoch=0;
const held=new Set();
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function rich(s){return esc(s).replace(/\b(Pog|Gom|Jop|Zok|Lod|Powers?|powers?)\b/gi,'<strong class="power">$1</strong>')
  .replace(/\b(Fim|Miv|Digits?|digits?)\b/gi,'<strong class="digit">$1</strong>').replace(/\bRight Key\b/g,'<strong>Right Key</strong>').replace(/(C for No|\/ for Yes)/g,'<strong>$1</strong>');}
const prose=(s,styled=true)=>String(s).split(/\n\s*\n/).map(p=>'<p>'+(styled?rich(p):esc(p)).replaceAll('\n','<br>')+'</p>').join('');
const keyLegend=(magnitude=false)=>'<div class="response-keys"><span><kbd>C</kbd> '+'否'+'</span><span><kbd>/</kbd> '+'是'+'</span></div>';
const magnitudeInstructionKeys=()=>'<div class="response-keys instruction-key-icons"><span>按 <kbd>C</kbd> 键选择<strong>否</strong>。</span><span>按 <kbd>/</kbd> 键选择<strong>是</strong>。</span></div>';
const feedbackSlot=()=>'<div class="feedback-slot" aria-live="polite"></div>';
const nextLabel='（按右方向键继续）',backLabel='（按左方向键返回）';

document.addEventListener('keydown',event=>{
  const key=event.key.toLowerCase();
  if(event.repeat||held.has(key))return;
  held.add(key);
  if(activeKeys&&activeKeys(event,key))event.preventDefault();
});
document.addEventListener('keyup',e=>held.delete(e.key.toLowerCase()));
window.addEventListener('blur',()=>{held.clear();if(timing)timing.focus_losses++;});
document.addEventListener('visibilitychange',()=>{
  held.clear();if(timing&&document.hidden){timing.hidden_during_trial=true;timing.rt_valid=false;}
});
window.addEventListener('beforeunload',event=>{
  if(started&&!submitted){event.preventDefault();event.returnValue='';}
});

function draw(html,{note='',keys='',footerHTML=''}={}){
  pageEpoch++;activeKeys=null;root.classList.remove('correct','response-trial','comprehension-trial');
  content.innerHTML=html;notes.hidden=!note;$('#notes-content').innerHTML=rich(note);
  footer.innerHTML=keys+footerHTML;root.dataset.stage='page';
}
function navigate({back=false,label=nextLabel}={}){
  return '<div class="navigation">'+(back?'<button class="back" type="button">'+backLabel+'</button>':'')+
    '<button class="next" type="button">'+label+'</button></div>';
}
function page(html,{note='',back=false,keys='',afterNote=''}={}){
  draw(html,{note,keys,footerHTML:(afterNote?'<div class="after-notes">'+prose(afterNote)+'</div>':'')+navigate({back})});
  return new Promise(resolve=>{
    const done=value=>{activeKeys=null;resolve(value);};
    $('.next').onclick=()=>done('right');
    if(back)$('.back').onclick=()=>done('left');
    activeKeys=(_,key)=>{if(key==='arrowright'||(back&&key==='arrowleft')){done(key==='arrowright'?'right':'left');return true;}return false;};
  });
}
async function pages(items){
  let index=0;
  while(index<items.length){const item=items[index];
    const body=item.body.replace('按 / 键选择“是”，按 C 键选择“否”。','').trim();
    let instructionHTML=prose(body,item.semantic_colors!==false).replace(rich('按 C 键选择“否”，按 / 键选择“是”。'),rich('按 C 键选择“否”，按 / 键选择“是”。')+magnitudeInstructionKeys());
    instructionHTML=instructionHTML.replace(prose('按 C 键选择“否”。')+prose('按 / 键选择“是”。'),magnitudeInstructionKeys());
    instructionHTML=instructionHTML.replace('<p>'+rich('Pog < Gom')+'</p>','<p class="instruction-example">'+rich('Pog < Gom')+'</p>');
    for(const sentence of item.emphasize??[])instructionHTML=instructionHTML.replace(rich(sentence),'<strong>'+rich(sentence)+'</strong>');
    if(item.celebration)instructionHTML='<div class="celebration"><span class="celebration-icon" aria-hidden="true">👍</span><p>做得很好！</p></div>';
    const direction=await page(instructionHTML,{note:item.notes??'',back:index>0,
      keys:item.body.includes('按 / 键选择“是”，按 C 键选择“否”。')?keyLegend():'',afterNote:item.after_notes??''});
    index=direction==='left'?Math.max(0,index-1):index+1;
  }
}
async function comprehension(){
  let number=0;
  for(let i=0;i<spec.comprehension.length;i++){
    const q=spec.comprehension[i];let correct=false;
    while(!correct){
      const multiple=q.correct.length>1;
      draw(prose(q.prompt,false)+'<div class="choices">'+q.options.map((option,j)=>
        '<label class="choice"><span class="option-number">'+(j+1)+'</span><input type="'+(multiple?'checkbox':'radio')+
        '" name="answer" value="'+j+'">'+esc(option)+'</label>').join('')+'</div>'+feedbackSlot(),
        {footerHTML:'<p class="hint">用数字键选择'+(multiple?'所有符合的选项':'')+'；按右方向键提交。</p>'+navigate()});
      root.classList.add('comprehension-trial');root.dataset.stage='comprehension';const onset=performance.now();
      const selection=await new Promise(resolve=>{
        const finish=()=>{const selected=new Set([...document.querySelectorAll('input:checked')].map(el=>Number(el.value)));
          if(!selected.size)return;activeKeys=null;resolve(selected);};
        $('.next').onclick=finish;
        const update=()=>document.querySelectorAll('.choice').forEach(label=>label.classList.toggle('selected',label.querySelector('input').checked));
        document.querySelectorAll('input').forEach(el=>el.onchange=update);
        activeKeys=(_,key)=>{if(key==='arrowright'){finish();return true;}
          const index=Number(key)-1;if(/^[1-7]$/.test(key)&&index<q.options.length){
            const el=document.querySelector('input[value="'+index+'"]');
            if(!multiple)document.querySelectorAll('input').forEach(other=>other.checked=false);
            el.checked=multiple?!el.checked:true;update();return true;}return false;};
      });
      correct=sameSelection(selection,q.correct);
      record({phase:'comprehension',trial_id:'Q'+(i+1),presentation_order:++number,stimulus:q.prompt,
        condition:'instruction_check',correct_key:q.correct.map(j=>q.options[j]).join('; '),
        response:[...selection].sort((a,b)=>a-b).map(j=>q.options[j]).join('; '),correct:Number(correct),
        rt_seconds:(performance.now()-onset)/1000});
      await trialFeedback(correct,'comprehension',!correct&&i>=2?spec.comprehension_category_notes:'');
    }
  }
}
function persist(){
  try{sessionStorage.setItem('ng4-active-session-zh-CN-v34',JSON.stringify({meta,rows,answers,
    learning:learning?{block:learning.block,attempts:learning.attempts,failed:learning.failed,errors:learning.errors,requiredCorrect:learning.requiredCorrect,minAccuracy:learning.minAccuracy,passed:learning.passed,fixedBlocks:learning.fixedBlocks}:null}));}
  catch(error){console.warn('Session backup unavailable:',error.name);}
}
function record(row){rows.push(row);persist();}
async function wait(ms,fixation=false){draw(fixation?'<div class="fixation">+</div>':'');root.dataset.stage='fixation';await sleep(ms);}
function timedQuestion(trial){
  const judgment=trial.phase==='judgment'||trial.phase==='english_judgment';
  draw(judgment?prose(trial.phase==='english_judgment'?spec.english_prompt:spec.judgment_prompt)+'<div class="stimulus">'+rich(trial.stimulus)+'</div>':
    '<div class="comparison">'+rich(trial.stimulus)+'</div>',{keys:keyLegend(!judgment)});
  content.insertAdjacentHTML('beforeend',feedbackSlot());root.classList.add('response-trial');
  root.dataset.stage=judgment?trial.phase:'learning';
  return new Promise(resolve=>{
    timing={onset_ms:null,focus_losses:0,hidden_during_trial:document.hidden,rt_valid:!document.hidden};
    // The rAF immediately preceding the stimulus paint defines browser stimulus onset.
    // Response handling only starts here, after the preceding fixation/blank has ended.
    requestAnimationFrame(()=>{
      timing.onset_ms=performance.now();
      activeKeys=(event,key)=>{
        const positive='/';
        if(key!==positive&&key!=='c')return false;
        const now=performance.now();const eventTime=event.timeStamp;
        const responseTime=eventTime>=timing.onset_ms&&eventTime<=now+2?eventTime:now;
        const result={response:key,rt_seconds:(responseTime-timing.onset_ms)/1000,...timing};
        result.rt_valid=result.rt_valid&&result.focus_losses===0;
        timing=null;activeKeys=null;root.dataset.stage='responded';resolve(result);return true;
      };
    });
  });
}
async function trialFeedback(correct,phase,notesText=''){
  activeKeys=null;
  const row=rows.at(-1);
  if(!row||row.phase!==phase)throw new Error('Feedback must follow its response row.');
  const slot=$('.feedback-slot');
  document.querySelectorAll('#content input,#footer button').forEach(el=>el.disabled=true);
  slot.innerHTML='<div class="feedback-box '+(correct?'feedback-correct':'feedback-incorrect')+'"><p class="feedback-label">'+(correct?'正确':'错误')+'</p>'+
    (notesText?'<div class="feedback-notes">'+rich(notesText).replaceAll('\n','<br>')+'</div>':'')+'<span class="feedback-countdown">按任意键继续</span></div>';
  root.dataset.stage='feedback';root.dataset.feedback=correct?'correct':'incorrect';root.dataset.feedbackPhase=phase;
  let focusLosses=0,hidden=document.hidden;
  const blur=()=>{focusLosses++;};
  const visibility=()=>{if(document.hidden)hidden=true;};
  window.addEventListener('blur',blur);document.addEventListener('visibilitychange',visibility);
  try{
    const result=await new Promise(resolve=>requestAnimationFrame(()=>{
      const onset=performance.now();
      root.dataset.feedbackStartedAt=String(onset);root.dataset.feedbackReady='true';
      activeKeys=(event,key)=>{
        const now=performance.now(),stamp=event.timeStamp;
        const end=stamp>=onset&&stamp<=now+2?stamp:now;
        activeKeys=null;
        resolve({feedback_view_seconds:(end-onset)/1000,feedback_key:key,
          feedback_focus_losses:focusLosses,feedback_hidden:hidden,
          feedback_time_valid:focusLosses===0&&!hidden});
        return true;
      };
    }));
    Object.assign(row,result);persist();
  }finally{
    window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',visibility);
    delete root.dataset.feedback;delete root.dataset.feedbackPhase;delete root.dataset.feedbackReady;
  }
}

async function learn(){
  learning=new Learning(spec.comparisons,seededRandom(meta.seed^0x4E4734),spec.config);
  while(!learning.passed){
    const trial=learning.current();await wait(spec.config.fixation_seconds*1000,true);
    const response=await timedQuestion(trial);const row=learning.answer(response.response);
    record({...row,...response});
    await trialFeedback(row.correct,'learning',spec.magnitude_hint);
    if(!learning.passed)await wait(spec.config.intertrial_seconds*1000);
  }
  persist();
}
async function judgments(){
  const order=judgmentSchedule(spec.judgments,seededRandom(meta.seed^0x6A756467));
  for(let i=0;i<order.length;i++){
    const trial=order[i];await wait(spec.config.fixation_seconds*1000,true);
    const response=await timedQuestion(trial);
    const correct=Number(response.response===trial.correct_key);
    record({...trial,...response,presentation_order:i+1,correct});
    await trialFeedback(correct,trial.phase,spec.numeron_judgment_hint);
    if(i<order.length-1)await wait(spec.config.intertrial_seconds*1000);
  }
}

function fieldFor(q){
  if(q.type==='choice')return '<div class="choices">'+q.options.map(([code,label])=>
    '<label class="choice"><input type="radio" name="demographic" value="'+code+'">'+esc(label)+'</label>').join('')+
    '</div>'+(q.other_code?'<input class="field" id="other" aria-label="请说明" placeholder="请说明" hidden>':'');
  if(q.type==='dropdown')return '<select class="field" id="answer" aria-label="'+esc(q.prompt)+'"><option value="">请选择答案</option>'+
    q.options.map(([code,label])=>'<option value="'+code+'">'+esc(label)+'</option>').join('')+'</select>';
  if(q.type==='longtext')return '<textarea class="field" id="answer" aria-label="'+esc(q.prompt)+'"></textarea>';
  return '<input class="field" id="answer" '+(q.type==='integer'?'type="number" min="1" step="1"':'type="text"')+
    ' aria-label="'+esc(q.prompt)+'">';
}
async function demographics(){
  await page(prose(spec.demographics.intro));
  for(const q of spec.demographics.questions){
    const required=q.required!==false&&q.id!=='major';
    draw(prose(q.prompt)+'<form id="demographic-form">'+fieldFor(q)+'<p class="error" id="validation" role="alert"></p>'+
      '<div class="form-actions">'+(required?'':'<button id="skip" type="button">跳过</button>')+'<button type="submit">继续 →</button></div></form>');
    root.dataset.stage='demographics';
    const answer=await new Promise(resolve=>{
      if($('#skip'))$('#skip').onclick=()=>resolve({status:'skipped',value:'',code:'',other:''});
      document.querySelectorAll('input[name="demographic"]').forEach(el=>el.onchange=()=>{
        if($('#other'))$('#other').hidden=Number(el.value)!==q.other_code;
        document.querySelectorAll('.choice').forEach(label=>label.classList.toggle('selected',label.querySelector('input').checked));
      });
      $('#demographic-form').onsubmit=event=>{
        event.preventDefault();let code='',value='',other='';
        if(['choice','dropdown'].includes(q.type)){
          const selected=q.type==='choice'?document.querySelector('input[name="demographic"]:checked'):$('#answer');
          if(!selected||!selected.value){$('#validation').textContent='请选择一个答案。';return;}
          code=Number(selected.value);value=q.options.find(([k])=>k===code)[1];
          if(code===q.other_code){other=$('#other').value.trim();if(!other){$('#validation').textContent=q.other_required_message||'请说明你使用的语言。';return;}}
        }else{
          value=$('#answer').value.trim();
          if(required&&!value){$('#validation').textContent='请先回答本题再继续。';return;}
          if(value&&q.type==='integer'){
            if(!/^\d+$/.test(value)||Number(value)<1){$('#validation').textContent='请输入你的周岁年龄（整数）。';return;}
            value=Number(value);
          }
        }
        resolve({status:value===''?'skipped':'answered',value,code,other});
      };
    });answers[q.id]=answer;persist();
  }
}
function download(name,data,type='application/json'){
  const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function finalPayload(){return payload(rows,meta,answers,learning);}
function recoveryButtons(){
  return '<div class="download-actions"><button id="download-backup" type="button">保存回答备份</button>'+
    (PREVIEW?'<button id="download-results" type="button">下载 results.csv</button><button id="download-passed" type="button">下载 magnitude_correct.csv</button>':'')+'</div>';
}
function bindDownloads(){
  $('#download-backup').onclick=()=>download(meta.session+'.json',JSON.stringify(finalPayload(),null,2));
  if(PREVIEW){$('#download-results').onclick=()=>download('results.csv',csv(cleanRows(rows,meta,answers)),'text/csv;charset=utf-8');
    $('#download-passed').onclick=()=>download('magnitude_correct.csv',csv(cleanRows(rows.filter(r=>r.phase==='learning'&&r.correct===1),meta,answers)),'text/csv;charset=utf-8');}
}
function showUploadError(message){
  uploading=false;draw('<p>'+esc(message)+'</p><p>你的回答仍保存在此标签页中。请重试。如果问题持续，请保存备份并通过 Prolific 联系研究人员。</p>'+
    '<button id="retry" type="button">重新上传</button>'+recoveryButtons());
  root.dataset.stage='upload-error';$('#retry').onclick=submit;bindDownloads();
}
function submit(){
  if(uploading||submitted)return;
  if(!ROUTED){showUploadError('本次实验并非通过 Proliferate 启动。');return;}
  if(!window.proliferate||!window.jQuery){showUploadError('无法加载数据上传服务。');return;}
  window.jQuery.ajaxSetup({timeout:30000});
  uploading=true;draw('<div id="thanks"><p>正在保存你的回答，请保持本页打开。</p></div>');root.dataset.stage='uploading';
  // Use the official library. Only its successful server response can authorize completion.
  window.proliferate.submit(finalPayload(),response=>{
    uploading=false;
    let url;
    try{url=new URL(response.completion_URL);
      if(url.protocol!=='https:'||url.hostname!=='app.prolific.com'&&url.hostname!=='app.prolific.co'||
        url.pathname!=='/submissions/complete'||!url.searchParams.get('cc'))throw new Error();
    }catch{showUploadError('你的回答已收到，但完成链接缺失或无效。关闭本页前请联系研究人员。');return;}
    submitted=true;try{sessionStorage.removeItem('ng4-active-session-zh-CN-v34');}catch{/* Upload already succeeded. */}
    draw('<p>谢谢！你的回答已保存。</p><p><a id="completion-link" href="'+esc(url.href)+'">返回 Prolific</a></p>');
    root.dataset.stage='submitted';setTimeout(()=>location.assign(url.href),1500);
  },()=>showUploadError('上传未成功。'));
}
async function finish(){
  finished=true;meta.completed_at=new Date().toISOString();meta.duration_seconds=(Date.now()-Date.parse(meta.started_at))/1000;persist();
  if(PREVIEW){draw('<p>预览已完成。回答未发送至 Proliferate。</p>'+recoveryButtons());root.dataset.stage='preview-complete';bindDownloads();}
  else submit();
}
async function accuracySummary(){
  const trials=rows.filter(r=>r.phase==='judgment');
  if(trials.length!==160)throw new Error('Incomplete judgment task.');
  const correct=trials.reduce((n,r)=>n+Number(r.correct),0);
  const eligible=correct*10>trials.length*9;
  Object.assign(meta,{judgment_correct_count:correct,judgment_accuracy_percent:100*correct/trials.length,bonus_eligible:eligible,bonus_amount_usd:eligible?1:0});persist();
  await page('<p>你在数字词判断任务中的总体正确率为 <strong>'+(100*correct/trials.length).toFixed(1)+'%</strong>。</p>'+
    (eligible?'<p>你的正确率超过了 90%，将获得额外 <strong>1 美元</strong>的奖励。</p>':'')+'<p>请按右方向键继续。</p>');
}
async function run(){
  started=true;meta.started_at=new Date().toISOString();persist();
  try{if(document.documentElement.requestFullscreen){await document.documentElement.requestFullscreen();meta.fullscreen_entered=!!document.fullscreenElement;}}
  catch{/* The participant can still run without fullscreen; its state is recorded. */}
  await pages([...spec.instruction_pages,{body:spec.comprehension_intro}]);
  await comprehension();
  await pages(spec.magnitude_instruction_pages);
  await learn();await pages(spec.task_pages);await judgments();await accuracySummary();await demographics();await finish();
}
function showRecoveredBackup(backup){
  let saved;try{saved=JSON.parse(backup);}catch{saved=null;}
  if(saved?.meta?.completed_at&&saved.learning?.passed&&saved.meta.participant===(ROUTED?credentials[1]:'PREVIEW')&&saved.meta.content_sha256===spec.content_sha256){
    ({meta,rows,answers,learning}=saved);started=true;finished=true;
    draw('<p>本标签页中保存有你已完成的回答。</p><button id="recover-upload" type="button">'+(PREVIEW?'显示预览结果':'上传回答')+'</button>');
    $('#recover-upload').onclick=()=>PREVIEW?finish():submit();return;
  }
  draw('<p>本标签页中的上一次实验已中断。重新开始前，请先保存原有回答。如果这是通过 Prolific 参加的实验，请联系研究人员。</p>'+
    '<div class="download-actions"><button id="save-interrupted">保存中断的实验</button><button id="restart">开始新实验</button></div>');
  $('#save-interrupted').onclick=()=>download('ng4-interrupted-session.json',backup);
  $('#restart').onclick=()=>{try{sessionStorage.removeItem('ng4-active-session-zh-CN-v34');}catch{}location.reload();};
}
async function init(){
  const response=await fetch('experiment.json',{cache:'no-store'});if(!response.ok)throw new Error('Experiment content could not be loaded.');
  spec=validateContent(await response.json());
  if(!ROUTED&&!PREVIEW){draw('<p>请通过 Prolific 上的研究链接打开本实验。</p>');return;}
  if((credentials.some(Boolean)&&!ROUTED)){draw('<p>研究链接不完整，请从 Prolific 重新打开。</p>');return;}
  if(/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)||innerWidth<850){draw('<p>请使用配有键盘的台式或笔记本电脑完成本实验。</p>');return;}
  let backup;try{backup=sessionStorage.getItem('ng4-active-session-zh-CN-v34');}catch{/* Browser storage can be disabled. */}
  if(backup){showRecoveredBackup(backup);return;}
  const seed=crypto.getRandomValues(new Uint32Array(1))[0];
  meta={magnitude_response_labels:'yes_no',proliferate_experiment_id:credentials[0]??'',judgment_trials_per_block:spec.judgments.length,judgment_trial_count:spec.judgment_trial_count,judgment_blocks:spec.config.judgment_blocks,judgment_conditions:spec.config.judgment_conditions,version:spec.version,content_sha256:spec.content_sha256,session:'NG4_'+new Date().toISOString().replace(/[:.]/g,'_')+'_'+seed,
    participant:ROUTED?credentials[1]:'PREVIEW',seed,questionnaire_version:spec.demographics.questionnaire_version,experiment_language:'zh-CN',
    browser:navigator.userAgent,screen:innerWidth+'x'+innerHeight};
  $('#preview-banner').hidden=!PREVIEW;
  const form=spec.consent_form;
  draw('<section class="consent-form"><h1>'+esc(form.title)+'</h1><div class="consent-reader" tabindex="0" aria-label="知情同意书正文">'+
    form.paragraphs.map(text=>'<p>'+esc(text).replaceAll('\n','<br>')+'</p>').join('')+'</div>'+
    '<label class="consent-choice"><input type="checkbox" id="consent-accept"> '+esc(form.accept_label)+'</label>'+
    '<button id="begin" type="button" disabled>继续</button><p class="hint">请先勾选“同意”，再按右方向键或点击“继续”。</p></section>');
  root.dataset.stage='consent';
  $('#consent-accept').onchange=()=>$('#begin').disabled=!$('#consent-accept').checked;
  const accept=()=>{
    if(started||!$('#consent-accept').checked)return;
    activeKeys=null;
    meta.consent={accepted:true,choice:form.accept_label,choice_code:form.accept_code,form_version:form.version,text_sha256:form.text_sha256,accepted_at:new Date().toISOString()};
    run().catch(fatal);
  };
  $('#begin').onclick=accept;
  activeKeys=(_,key)=>{if(key==='arrowright') {accept();return true;}return false;};
}
function fatal(error){console.error(error);timing=null;activeKeys=null;persist();
  draw('<p>实验无法继续。请保持此标签页打开，并通过 Prolific 联系研究人员。</p>'+
    '<button id="save-error">保存回答备份</button>');root.dataset.stage='error';
  $('#save-error').onclick=()=>download('ng4-interrupted-session.json',JSON.stringify({meta,rows,answers},null,2));
}
init().catch(fatal);
