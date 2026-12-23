// Experiment rules and data transformations, independent of the browser UI.
export const CLEAN_FIELDS = ['session','participant','experiment_version','engine','counterbalance_condition','comparison_operator','yes_key','no_key','correct_key','response_key','phase','trial_id','expression_word_count','initial_digit',
  'trial_number','block_number','trial_in_block','presentation_number','stimulus','condition','distance','correct_response','response','correct','rt_seconds','feedback_view_seconds','feedback_time_valid','judgment_accuracy_percent','judgment_correct_count','bonus_eligible','bonus_amount_usd',
  'age','gender','native_language','second_language','other_number_languages','major','math_courses','aid_use','aid_details','strategy','comments'];
export const DEMOGRAPHIC_MAP = {age:'age',gender:'gender',language:'native_language',
  second_language:'second_language',other_language:'other_number_languages',major:'major',math:'math_courses',
  aid_use:'aid_use',strategy:'strategy',comments:'comments'};

export function seededRandom(seed) {
  let state=seed>>>0;
  return () => { state+=0x6D2B79F5; let t=state; t=Math.imul(t^(t>>>15),t|1);
    t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; };
}
export function shuffle(items,rng=Math.random) {
  const result=items.map(x=>({...x}));
  for(let i=result.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[result[i],result[j]]=[result[j],result[i]];}
  return result;
}
export class Learning {
  constructor(pool,rng=Math.random,minAccuracy=.9) {
    if(pool.length!==20||new Set(pool.map(t=>t.trial_id)).size!==20)
      throw new Error('Magnitude learning requires all 20 unique comparisons.');
    this.fixedBlocks=typeof minAccuracy==='object'&&minAccuracy?.learning_pass_rule==='fixed_four_blocks'?minAccuracy.learning_blocks:null;
    if(this.fixedBlocks!==null&&this.fixedBlocks!==4)throw new Error('Expected four complete magnitude blocks.');
    if(this.fixedBlocks!==null)minAccuracy=null;
    if(this.fixedBlocks===null&&(typeof minAccuracy!=='number'||!(minAccuracy>0&&minAccuracy<=1)))throw new Error('Invalid accuracy threshold.');
    this.pool=pool;this.rng=rng;this.block=0;this.attempts=0;this.failed=0;this.errors=0;this.passed=false;
    this.minAccuracy=minAccuracy;this.requiredCorrect=this.fixedBlocks?null:Math.ceil(20*minAccuracy);this.newBlock();
  }
  newBlock(){this.block++;this.position=0;this.blockCorrect=0;this.order=shuffle(this.pool,this.rng);}
  current(){return this.order[this.position];}
  answer(key){
    if(this.passed)throw new Error('Learning is already complete.');
    const trial=this.current();const correct=key===trial.correct_key;
    const result={...trial,phase:'learning',presentation_order:++this.attempts,
      learning_cycle:this.block,learning_block_trial:this.position+1,block_number:this.block,trial_in_block:this.position+1,presentation_number:this.block,response:key,correct:Number(correct)};
    this.blockCorrect+=Number(correct);this.errors+=Number(!correct);this.position++;
    if(this.position===20){
      if(this.fixedBlocks){if(this.block===this.fixedBlocks)this.passed=true;else this.newBlock();}
      else if(this.blockCorrect>=this.requiredCorrect)this.passed=true;
      else{this.failed++;this.newBlock();}
    }
    return result;
  }
}
export function judgmentSchedule(pool,rng=Math.random){
  if(pool.length!==40||new Set(pool.map(t=>t.trial_id)).size!==40)throw new Error('Expected 40 unique Numeron expressions.');
  for(const condition of ['syntax_packing','no_packing'])if(pool.filter(t=>t.condition===condition).length!==20)throw new Error('Expected 20 expressions per retained condition.');
  return [1,2,3,4].flatMap(block=>shuffle(pool,rng).map((t,i)=>({...t,block_number:block,trial_in_block:i+1,presentation_number:block})));
}

export function responseText(key,trial={},magnitudeLabels=null,mapping=null){
  if(mapping&&[mapping.yes_key,mapping.no_key].includes(key))return key===mapping.yes_key?'Yes':'No';
  const statement=['learning','comparison'].includes(trial.phase)&&/^\w+ < \w+$/.test(trial.stimulus??'');
  return (statement&&magnitudeLabels!=='yes_no'?{'/':'Correct',c:'Incorrect',j:'Correct',s:'Correct',k:'Incorrect'}:{'/':'Yes',c:'No',j:'Yes',s:'Yes',k:'No'})[key]??key;
}
export function sameSelection(selection,expected){
  return selection.size===expected.length&&expected.every(i=>selection.has(i));
}
export function cleanRows(rows,meta,answers={}){
  const judgment=rows.filter(r=>r.phase==='judgment');
  const judgmentCorrect=judgment.reduce((n,r)=>n+Number(r.correct),0);
  const complete=judgment.length===160;
  const bonusEligible=complete&&judgmentCorrect*10>judgment.length*9;
  const accuracy={};
  for(const phase of ['judgment','english_judgment']){const task=rows.filter(r=>r.phase===phase);if(task.length)accuracy[phase]=Math.round(10000*task.reduce((n,r)=>n+Number(r.correct),0)/task.length)/100;}
  return rows.map(row=>{
    const result=Object.fromEntries(CLEAN_FIELDS.map(field=>[field,'']));
    Object.assign(result,{session:meta.session,participant:meta.participant,experiment_version:meta.version,
      engine:'browser',counterbalance_condition:meta.counterbalance_condition??'',comparison_operator:meta.comparison_operator??'',yes_key:meta.yes_key??'/',no_key:meta.no_key??'c',correct_key:row.correct_key,response_key:row.response,phase:row.phase,trial_id:row.trial_id,trial_number:row.presentation_order,
      block_number:row.block_number??row.learning_cycle??'',trial_in_block:row.trial_in_block??row.learning_block_trial??'',presentation_number:row.presentation_number??'',
      stimulus:row.stimulus,expression_word_count:row.expression_word_count??'',initial_digit:row.initial_digit??'',condition:row.condition,distance:row.distance??'',
      correct_response:responseText(row.correct_key,row,meta.magnitude_response_labels,meta),response:responseText(row.response,row,meta.magnitude_response_labels,meta),
      correct:row.correct,rt_seconds:row.rt_seconds,feedback_view_seconds:row.feedback_view_seconds??'',feedback_time_valid:row.feedback_time_valid??'',judgment_accuracy_percent:accuracy.judgment??'',judgment_correct_count:judgment.length?judgmentCorrect:'',bonus_eligible:complete?bonusEligible:'',bonus_amount_usd:complete?(bonusEligible?1:0):''});
    for(const [id,field] of Object.entries(DEMOGRAPHIC_MAP)){
      const answer=answers[id];
      result[field]=answer?.status==='answered'?(id==='aid_use'?(answer.value??''):(answer.other||(answer.value??''))):'';
    }
    result.aid_details=answers.aid_use?.other??'';
    return result;
  });
}
export function passingRows(rows,learning){
  if(!learning?.passed||learning.fixedBlocks)return [];
  const result=rows.filter(r=>r.phase==='learning'&&r.learning_cycle===learning.block);
  if(result.length!==20||new Set(result.map(r=>r.trial_id)).size!==20||result.reduce((n,r)=>n+Number(r.correct),0)<(learning.fixedBlocks?null:learning.requiredCorrect??20))
    throw new Error('The passing block must contain 20 unique comparisons meeting its accuracy threshold.');
  return result;
}
export function payload(rows,meta,answers,learning){
  const clean=cleanRows(rows,meta,answers);
  const passed=passingRows(rows,learning);
  // "condition" is reserved by Proliferate's own export; retain the experimental condition separately.
  const trials=clean.map(({condition,...row})=>({...row,trial_condition:condition}));
  const demographics=Object.fromEntries(Object.entries(DEMOGRAPHIC_MAP).map(([id,field])=>{
    const a=answers[id];return [field,a?.status==='answered'?(id==='aid_use'?(a.value??''):(a.other||(a.value??''))):''];
  }));
  demographics.aid_details=answers.aid_use?.other??'';
  return {trials,subject_information:{judgment_accuracy_percent:clean[0]?.judgment_accuracy_percent??'',judgment_correct_count:clean[0]?.judgment_correct_count??'',bonus_eligible:clean[0]?.bonus_eligible??'',bonus_amount_usd:clean[0]?.bonus_amount_usd??'',expression_word_count:meta.expression_word_count??3,counterbalance_condition:meta.counterbalance_condition,comparison_operator:meta.comparison_operator,yes_key:meta.yes_key,no_key:meta.no_key,consent_json:JSON.stringify(meta.consent??null),magnitude_response_labels:meta.magnitude_response_labels,...demographics,session:meta.session,experiment_version:meta.version,
    experiment_language:meta.experiment_language??'zh-CN',content_sha256:meta.content_sha256,seed:meta.seed,started_at:meta.started_at,completed_at:meta.completed_at,
    duration_seconds:meta.duration_seconds,questionnaire_version:meta.questionnaire_version,
    proliferate_experiment_id:meta.proliferate_experiment_id??'',judgment_trials_per_block:meta.judgment_trials_per_block??40,judgment_trial_count:meta.judgment_trial_count??160,judgment_blocks:meta.judgment_blocks??4,judgment_conditions:JSON.stringify(meta.judgment_conditions??['syntax_packing','no_packing']),
    learning_blocks:learning.block,learning_failures:learning.failed,learning_errors:learning.errors,learning_passed_block:learning.fixedBlocks?'':learning.block,learning_completed:learning.passed,
    learning_pass_rule:learning.fixedBlocks?'fixed_four_blocks':learning.minAccuracy!=null?'complete_block_accuracy':'restart_on_error_perfect_block',
    learning_required_correct:learning.fixedBlocks?null:learning.requiredCorrect??20,learning_required_accuracy:learning.fixedBlocks?null:learning.minAccuracy??1,
    passed_trial_numbers:JSON.stringify(passed.map(r=>r.presentation_order)),
    timing_details_json:JSON.stringify(rows.map(r=>({phase:r.phase,trial_number:r.presentation_order,
      learning_block:r.learning_cycle??null,block_position:r.learning_block_trial??null,
      focus_losses:r.focus_losses??0,hidden_during_trial:r.hidden_during_trial??false,
      rt_valid:r.rt_valid??true,onset_ms:r.onset_ms??null,feedback_key:r.feedback_key??null,
      feedback_focus_losses:r.feedback_focus_losses??null,feedback_hidden:r.feedback_hidden??null,feedback_time_valid:r.feedback_time_valid??null}))),
    browser:meta.browser,screen:meta.screen,fullscreen_entered:meta.fullscreen_entered??false}};
}
export function csv(rows,fields=CLEAN_FIELDS){
  const escape=value=>'"'+String(value??'').replaceAll('"','""')+'"';
  return '\uFEFF'+[fields.map(escape).join(','),...rows.map(row=>fields.map(f=>escape(row[f])).join(','))].join('\r\n');
}
export function validateContent(content){
  const order=['Pog','Gom','Jop','Zok','Lod'];
  if(JSON.stringify(content.powers)!==JSON.stringify(order))throw new Error('Unexpected Power ordering.');
  if(content.comparisons.length!==20||content.judgments.length!==40||!Number.isInteger(content.english_trial_count)||content.english_judgments.length!==content.english_trial_count)throw new Error('Trial counts are incorrect.');
  if(content.config.learning_block_size!==20||(content.config.learning_pass_rule==='fixed_four_blocks'?content.config.learning_blocks!==4||content.config.judgment_blocks!==4||content.english_trial_count!==0:content.config.learning_min_accuracy!==.9||content.config.learning_pass_rule!=='complete_block_accuracy'))
    throw new Error('Incorrect learning criterion.');
  if(content.judgment_trial_count!==160||content.config.judgment_trials_per_block!==40||JSON.stringify(content.config.judgment_conditions)!==JSON.stringify(['syntax_packing','no_packing']))throw new Error('Incorrect two-condition schedule.');
  for(const c of ['syntax_packing','no_packing'])if(content.judgments.filter(t=>t.condition===c).length!==20)throw new Error('Unexpected judgment condition balance.');
  for(const trial of content.comparisons){
    const [,a,op,b]=trial.stimulus.match(/^(\w+) ([<>]) (\w+)$/)||[];
    const cb=content.counterbalance;
    if(!cb||op!==cb.comparison_operator||![cb.yes_key,cb.no_key].includes(trial.correct_key))throw new Error('Invalid counterbalance configuration.');
    const truth=op==='<'?order.indexOf(a)<order.indexOf(b):order.indexOf(a)>order.indexOf(b);
    if(!order.includes(a)||!order.includes(b)||a===b||trial.distance!==Math.abs(order.indexOf(a)-order.indexOf(b))||
      trial.correct_key!==(truth?cb.yes_key:cb.no_key))throw new Error('Invalid comparison: '+trial.trial_id);
  }

  const cb=content.counterbalance;
  if(content.expression_word_count!==3 || cb.yes_key!=='/' || cb.no_key!=='c' ||
    !['c1_lt_left_no','c2_gt_left_no'].includes(cb.id) ||
    cb.comparison_operator!==(cb.id==='c1_lt_left_no'?'<':'>'))throw new Error('Invalid v37 condition or response mapping.');
  if(new Set(content.judgments.map(t=>t.stimulus)).size!==40)throw new Error('Duplicate three-word expressions.');
  for(const t of content.judgments){
    const words=t.stimulus.split(' ');
    const [digit,a,b]=words;
    const truth=order.indexOf(a)<order.indexOf(b);
    if(words.length!==3 || !['Fim','Miv'].includes(digit) || !order.includes(a) || !order.includes(b) || a===b ||
      t.expression_word_count!==3 || t.initial_digit!==digit || 'digit_order' in t ||
      t.distance!==Math.abs(order.indexOf(a)-order.indexOf(b)) ||
      t.condition!==(truth?'syntax_packing':'no_packing') || t.correct_key!==(truth?cb.yes_key:cb.no_key))
      throw new Error('Invalid three-word judgment: '+t.trial_id);
  }
  return content;
}
