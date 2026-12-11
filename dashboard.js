(function(root){
  'use strict';
  const round=(value,digits=2)=>Number(Number(value).toFixed(digits));
  function filterExceptions(data,filters={}){
    const term=String(filters.search||'').trim().toLowerCase();
    return data.exceptions.filter(e=>(!filters.bureau||e.bureau===filters.bureau)
      &&(!filters.column||e.column===filters.column)
      &&(!filters.dimension||e.dimension===filters.dimension)
      &&(!filters.rule||e.rule===filters.rule)
      &&(!filters.weight||String(e.severity)===String(filters.weight))
      &&(!term||[e.institution_id,e.observed_value].some(v=>String(v).toLowerCase().includes(term))));
  }
  function recordOutcomes(data,rowNumber){
    const record=data.records.find(r=>Number(r.row_number)===Number(rowNumber));
    if(!record)return null;
    const failures=data.exceptions.filter(e=>Number(e.row_number)===Number(rowNumber));
    return {record,rules:data.summary.rule_catalog.map(r=>({...r,observed:record[r.column],outcome:failures.some(e=>e.rule===r.rule)?'Failed':'Passed'}))};
  }
  function csvCell(value){
    let text=String(value??'');
    if(/^[=+\-@\t\r]/.test(text.trimStart()))text="'"+text;
    return '"'+text.replaceAll('"','""')+'"';
  }
  function exportCSV(rows){
    const fields=['row_number','institution_id','bureau','rule_id','rule','column','dimension','observed_value','expected','severity','action'];
    return [fields.map(csvCell).join(','),...rows.map(r=>fields.map(k=>csvCell(r[k])).join(','))].join('\r\n');
  }
  function demoScenario(data,rowNumber=12,correctedEmail='contact12@example.org'){
    const record=data.records.find(r=>Number(r.row_number)===Number(rowNumber));
    if(!record)return null;
    const failures=data.exceptions.filter(e=>Number(e.row_number)===Number(rowNumber));
    const emailFailure=failures.find(e=>e.rule==='valid_email');
    if(!emailFailure||failures.length!==1)return null;
    const summary=data.summary,passedChecks=Number(summary.passed_checks)+1,ruleChecks=Number(summary.rule_checks);
    return {rowNumber:Number(record.row_number),institutionId:record.institution_id,
      before:{email:record.email,status:'Failed',failures:Number(record.failures),score:Number(record.quality_score)},
      after:{email:correctedEmail,status:'Passed',failures:0,score:100},
      impact:{failedChecksBefore:Number(summary.exceptions),failedChecksAfter:Number(summary.exceptions)-1,
        affectedRecordsBefore:Number(summary.failed_records),affectedRecordsAfter:Number(summary.failed_records)-1,
        passRateBefore:Number(summary.pass_rate),passRateAfter:round(100*passedChecks/ruleChecks)}};
  }
  function demoCorrectedData(data,rowNumber=12,correctedEmail='contact12@example.org'){
    if(!demoScenario(data,rowNumber,correctedEmail))return null;
    const records=data.records.map(r=>Number(r.row_number)===Number(rowNumber)?{...r,email:correctedEmail,failures:0,quality_score:100}:{...r});
    const exceptions=data.exceptions.filter(e=>!(Number(e.row_number)===Number(rowNumber)&&e.rule==='valid_email')).map(e=>({...e}));
    const base=data.summary;
    const ruleCatalog=base.rule_catalog.map(rule=>{
      const failed=exceptions.filter(e=>e.rule===rule.rule).length,passed=Number(rule.checked)-failed;
      return {...rule,failed,passed,pass_rate:round(100*passed/Number(rule.checked)),status:failed?'Failed':'Passed'};
    });
    const dimensionResults=base.dimension_results.map(dimension=>{
      const failures=exceptions.filter(e=>e.dimension===dimension.dimension),failed=failures.length,passed=Number(dimension.checked)-failed;
      return {...dimension,failed,passed,affected_records:new Set(failures.map(e=>e.row_number)).size,pass_rate:round(100*passed/Number(dimension.checked))};
    });
    const columnProfiles=base.column_profiles.map(profile=>{
      const values=records.map(r=>String(r[profile.column]??'')),failures=exceptions.filter(e=>e.column===profile.column),failedChecks=failures.length;
      return {...profile,missing:values.filter(v=>!v.trim()).length,distinct:new Set(values).size,failed_checks:failedChecks,
        affected_records:new Set(failures.map(e=>e.row_number)).size,
        pass_rate:Number(profile.rule_checks)?round(100*(Number(profile.rule_checks)-failedChecks)/Number(profile.rule_checks)):null};
    });
    const byBureau=base.by_bureau.map(group=>{
      const groupRecords=records.filter(r=>r.bureau===group.bureau);
      return {...group,records:groupRecords.length,score:round(groupRecords.reduce((sum,r)=>sum+Number(r.quality_score),0)/groupRecords.length)};
    });
    const failedRecords=new Set(exceptions.map(e=>e.row_number)).size;
    const summary={...base,exceptions:exceptions.length,failed_records:failedRecords,passed_records:records.length-failedRecords,
      passed_checks:Number(base.rule_checks)-exceptions.length,pass_rate:round(100*(Number(base.rule_checks)-exceptions.length)/Number(base.rule_checks)),
      weighted_quality_score:round(records.reduce((sum,r)=>sum+Number(r.quality_score),0)/records.length),
      by_rule:Object.fromEntries(ruleCatalog.map(r=>[r.rule,r.failed])),rule_catalog:ruleCatalog,dimension_results:dimensionResults,
      column_profiles:columnProfiles,by_bureau:byBureau,rules_failed:ruleCatalog.filter(r=>r.failed).length,rules_passed:ruleCatalog.filter(r=>!r.failed).length};
    return {summary,records,exceptions};
  }
  const api={filterExceptions,recordOutcomes,exportCSV,demoScenario,demoCorrectedData};
  if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
  root.DQDashboard=api;
  const originalData=JSON.parse(document.getElementById('dq-data').textContent);
  let currentData=originalData,currentSummary=originalData.summary,openRowNumber=null;
  const byId=id=>document.getElementById(id),fmt=n=>Number(n).toLocaleString(undefined,{maximumFractionDigits:2});
  function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
  function cell(tr,text,cls){const td=el('td',cls,text);tr.append(td);return td;}
  function badge(status){return el('span',status==='Failed'?'failed':status==='Passed'?'passed':'context',status);}
  const baseSummary=originalData.summary;
  byId('data-type').textContent=baseSummary.data_type;
  byId('as-of').textContent='Evaluation date: '+baseSummary.as_of;
  byId('runtime').textContent='Python '+baseSummary.platform.python+' · Pandas '+baseSummary.platform.pandas+' · Policy '+baseSummary.platform.policy_version;
  byId('provenance').textContent='Source: '+(baseSummary.source_name||'deterministic synthetic sample')+' · Normalized dataset SHA-256: '+baseSummary.platform.dataset_fingerprint.slice(0,16)+'… · Input fields are normalized to strings; schema presence is checked before evaluation.';
  function renderOverview(s){
    const metrics=[[s.records,'Input records',s.passed_records+' pass all rules'],[s.input_columns,'Input columns',s.evaluated_columns+' evaluated · '+(s.input_columns-s.evaluated_columns)+' context only'],[s.rules_total,'Defined rules',s.rules_failed+' with violations · '+s.rules_passed+' fully pass'],[s.rule_checks,'Evaluated checks',s.passed_checks+' passed checks'],[s.exceptions,'Failed checks',s.failed_records+' distinct records affected'],[s.pass_rate+'%','Check pass rate','Weighted quality score: '+s.weighted_quality_score+' / 100']];
    const container=byId('metrics');container.replaceChildren();
    metrics.forEach(([value,label,note])=>{const card=el('div','metric');card.append(el('strong','',typeof value==='number'?fmt(value):value),el('span','',label),el('small','',note));container.append(card);});
    byId('reconciliation').textContent=`${fmt(s.rule_checks)} checks = ${fmt(s.passed_checks)} passed + ${fmt(s.exceptions)} failed. ${fmt(s.records)} records = ${fmt(s.passed_records)} with no failures + ${fmt(s.failed_records)} with one or more failures. A failed check is not the same as a failed record.`;
  }
  function renderDimensions(s){
    const container=byId('dimension-grid');container.replaceChildren();
    s.dimension_results.forEach(d=>{const card=el('div','dimension');card.append(el('h3','',d.dimension),el('strong','',fmt(d.failed)),el('p','','failed of '+fmt(d.checked)+' checks · '+d.pass_rate+'% pass'));const track=el('div','track'),fill=el('div','fill');fill.style.width=d.pass_rate+'%';track.append(fill);card.append(track,el('p','',d.affected_records+' affected records · '+d.rules+' rule'+(d.rules===1?'':'s')));container.append(card);});
  }
  function renderRules(s){
    const tbody=byId('rule-table');tbody.replaceChildren();
    s.rule_catalog.forEach(r=>{const tr=el('tr'),name=cell(tr,r.rule_id+' · '+r.title),details=el('details','logic');details.append(el('summary','','Inspect logic & platform'),el('p','',r.expected),el('pre','',r.logic),el('p','',r.platform+' · '+r.implementation),el('p','','Next action: '+r.action));name.append(details);cell(tr,r.column);cell(tr,r.dimension);cell(tr,r.weight);cell(tr,fmt(r.checked));cell(tr,fmt(r.passed));const failureCell=cell(tr,''),button=el('button','text-button',fmt(r.failed));button.type='button';button.disabled=!r.failed;button.setAttribute('aria-label','Inspect '+r.failed+' failures for '+r.rule_id);button.addEventListener('click',()=>{resetFilters();byId('filter-rule').value=r.rule;renderQueue();byId('exceptions').scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});});failureCell.append(button);cell(tr,r.pass_rate+'%');cell(tr,'').append(badge(r.status));tbody.append(tr);});
  }
  function renderColumns(s){const tbody=byId('column-table');tbody.replaceChildren();s.column_profiles.forEach(c=>{const tr=el('tr');cell(tr,c.column);cell(tr,c.missing);cell(tr,c.distinct);cell(tr,c.rules.join(', ')||'—');cell(tr,fmt(c.rule_checks));cell(tr,fmt(c.failed_checks));cell(tr,c.affected_records);cell(tr,c.pass_rate===null?'—':c.pass_rate+'%');cell(tr,'').append(badge(c.rules.length?'Evaluated':'Not assessed'));tbody.append(tr);});}
  function options(id,items,label){const select=byId(id),all=el('option','',label);all.value='';select.append(all);items.forEach(item=>{const o=el('option','',typeof item==='string'?item:item.label);o.value=typeof item==='string'?item:item.value;select.append(o);});}
  options('filter-bureau',[...new Set(originalData.records.map(r=>r.bureau))].sort(),'All bureaus');options('filter-column',baseSummary.column_profiles.map(c=>c.column),'All columns');options('filter-dimension',baseSummary.dimension_results.map(d=>d.dimension),'All dimensions');options('filter-rule',baseSummary.rule_catalog.map(r=>({value:r.rule,label:r.rule_id+' · '+r.rule})),'All rules');options('filter-weight',[...new Set(baseSummary.rule_catalog.map(r=>String(r.weight)))].sort(),'All weights');
  function filters(){return {bureau:byId('filter-bureau').value,column:byId('filter-column').value,dimension:byId('filter-dimension').value,rule:byId('filter-rule').value,weight:byId('filter-weight').value,search:byId('filter-search').value};}
  function resetFilters(){['bureau','column','dimension','rule','weight','search'].forEach(k=>byId('filter-'+k).value='');}
  function renderQueue(){
    const rows=filterExceptions(currentData,filters()),tbody=byId('exception-table');tbody.replaceChildren();
    byId('queue-status').textContent=rows.length+' of '+currentSummary.exceptions+' failed checks shown · '+new Set(rows.map(r=>r.row_number)).size+' distinct source rows';byId('export').disabled=!rows.length;
    if(!rows.length){const tr=el('tr'),td=cell(tr,'No failed checks match these filters.','empty');td.colSpan=10;tbody.append(tr);return;}
    rows.forEach(r=>{const tr=el('tr');cell(tr,r.row_number);cell(tr,r.institution_id||'(blank)');cell(tr,r.bureau);cell(tr,r.column);cell(tr,r.observed_value===''?'(blank)':r.observed_value,'observed');cell(tr,r.expected,'expected');cell(tr,r.rule_id);cell(tr,r.severity);cell(tr,r.action,'expected');const td=cell(tr,''),button=el('button','text-button','Inspect row');button.type='button';button.setAttribute('aria-label','Inspect source row '+r.row_number);button.addEventListener('click',()=>showRecord(r.row_number));td.append(button);tbody.append(tr);});
  }
  function showRecord(rowNumber){
    const detail=recordOutcomes(currentData,rowNumber);if(!detail)return;openRowNumber=Number(rowNumber);
    byId('record-title').textContent='Source row '+rowNumber+' · '+(detail.record.institution_id||'(blank ID)');byId('record-score').textContent=detail.record.failures+' failed rules · Weighted score '+detail.record.quality_score+' / 100';
    const fields=byId('record-fields');fields.replaceChildren();currentSummary.column_profiles.forEach(c=>{const field=el('div','record-field');field.append(el('span','',c.column+(c.rules.length?'':' · context only')),el('strong','',detail.record[c.column]===''?'(blank)':detail.record[c.column]));fields.append(field);});
    const rules=byId('record-rules');rules.replaceChildren();detail.rules.forEach(r=>{const tr=el('tr');cell(tr,r.rule_id+' · '+r.title);cell(tr,r.column);cell(tr,r.observed===''?'(blank)':r.observed);cell(tr,'').append(badge(r.outcome));cell(tr,r.expected);rules.append(tr);});if(!byId('record-dialog').open)byId('record-dialog').showModal();
  }
  function renderDashboard(view){currentData=view;currentSummary=view.summary;renderOverview(currentSummary);renderDimensions(currentSummary);renderRules(currentSummary);renderColumns(currentSummary);renderQueue();if(byId('record-dialog').open&&openRowNumber!==null)showRecord(openRowNumber);}
  const demo=demoScenario(originalData),correctedData=demoCorrectedData(originalData);
  function renderDemo(applied){
    if(!demo||!correctedData){byId('demo-panel').hidden=true;return;}const state=applied?demo.after:demo.before;
    byId('demo-record').textContent='Source row '+demo.rowNumber+' · '+demo.institutionId;byId('demo-email').textContent=state.email;byId('demo-status').replaceChildren(badge(state.status));byId('demo-failures').textContent=state.failures;byId('demo-score').textContent=state.score+' / 100';byId('demo-panel').classList.toggle('demo-applied',applied);document.body.classList.toggle('demo-mode',applied);byId('demo-mode-badge').hidden=!applied;byId('apply-demo').disabled=applied;byId('reset-demo').disabled=!applied;
    byId('demo-impact').textContent=applied?`Dashboard updated: failed checks ${demo.impact.failedChecksBefore} → ${demo.impact.failedChecksAfter}; affected records ${demo.impact.affectedRecordsBefore} → ${demo.impact.affectedRecordsAfter}; check pass rate ${demo.impact.passRateBefore}% → ${demo.impact.passRateAfter}%.`:'Ready: correct the malformed email and update every dashboard view with the what-if result.';renderDashboard(applied?correctedData:originalData);
  }
  ['bureau','column','dimension','rule','weight'].forEach(k=>byId('filter-'+k).addEventListener('change',renderQueue));byId('filter-search').addEventListener('input',renderQueue);byId('reset').addEventListener('click',()=>{resetFilters();renderQueue();});byId('apply-demo').addEventListener('click',()=>renderDemo(true));byId('reset-demo').addEventListener('click',()=>renderDemo(false));byId('close-dialog').addEventListener('click',()=>{byId('record-dialog').close();openRowNumber=null;});
  byId('export').addEventListener('click',()=>{const csv=exportCSV(filterExceptions(currentData,filters())),url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'})),link=el('a');link.href=url;link.download='banking-quality-filtered-exceptions.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),0);});
  renderDemo(false);
})(typeof globalThis!=='undefined'?globalThis:this);
