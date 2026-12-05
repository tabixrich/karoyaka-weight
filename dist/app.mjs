import {chartModel,nearestChartDate,chartValuesAt,shiftMonth} from './chart-model.mjs';
import {dateKey,shiftDay,deltaFor,feedback,validateEntry,cleanRecords,makeDemo,periodRecords,csvFor} from './core.mjs';
const $ = id => document.getElementById(id);
const STORAGE_KEY = 'karoyaka-weight-v1';
let today = dateKey(), records = {}, demo = false, demoRecords = {}, view = 'home', period = 'month', month = new Date(`${today.slice(0,7)}-01T12:00:00`), selectedReasons = [], pendingDelete = null, toastTimer;
let storageWarning = ''; let profiles=[], activePerson='0', roomKey='', formBase=null, pendingRecordDate=null, savingRecord=false;
const data = () => demo?demoRecords:records;
const everyone = () => activePerson==='all'&&!demo;
let currentChart=null, inspectedDate=null, chartWidth=700, selectedMonth=today.slice(0,7);
const chartSpan = () => chartWidth-70;
const chartX = key => 52+(new Date(key+'T12:00:00')-new Date(currentChart.start+'T12:00:00'))/Math.max(86400000,new Date(currentChart.end+'T12:00:00')-new Date(currentChart.start+'T12:00:00'))*chartSpan();
const chartY = weight => 20+(currentChart.max-weight)/(currentChart.max-currentChart.min)*185;
const fmt = (key,options={month:'long',day:'numeric'}) => new Date(`${key}T12:00:00`).toLocaleDateString('ja-JP',options);
const signed = num => (num>0?'+':'')+num.toFixed(2);
const escapeHTML = value => String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
function toast(message) { clearTimeout(toastTimer); $('toast').textContent=message; $('toast').hidden=false; toastTimer=setTimeout(()=>$('toast').hidden=true,4500); }
async function persist(next) {
 if(demo){demoRecords=next;return true;}
 if(!profiles.length){toast('共有ルームに参加してください。');return false;}
 if(everyone()){toast('記録する人を選んでください。');return false;}
 const keys=[...new Set([...Object.keys(records),...Object.keys(next)])];
 const changes=keys.filter(key=>JSON.stringify(records[key])!==JSON.stringify(next[key])).map(date=>({profileId:activePerson,date,entry:next[date]??null,expected:date===$('record-date').value?formBase:records[date]??null}));
 if(!changes.length)return true;
 try{const result=await roomRequest('PATCH',{changes});applyRoom(result);return true;}catch(error){$('form-error').textContent=error.message;saveStatus(error.message,'error');return false;}
}
function refreshToday() {
  today=dateKey();$('record-date').max=today;
  $('today-label').textContent=new Date().toLocaleDateString('ja-JP',{year:'numeric',month:'long',day:'numeric',weekday:'short'});
}
function renderSummary() {
  const entries=Object.entries(data()).filter(([key])=>key<=today).sort(([a],[b])=>a.localeCompare(b));
  const latest=entries.at(-1); const delta=latest?deltaFor(data(),latest[0]):null;
  $('latest-weight').textContent=latest?latest[1].weight.toFixed(2):'—';
  $('latest-date').textContent=latest?`${fmt(latest[0],{year:'numeric',month:'long',day:'numeric'})} の記録`:'最初の記録をはじめましょう';
  $('difference').innerHTML=`<span>${delta===null?'—':signed(delta)}</span><small>kg</small>`;
  $('difference').className='stat-number '+(delta<0?'decrease':delta>0?'increase':'');
  $('difference-caption').textContent=delta===null?'前日の記録があると比較できます':delta<0?'コツコツ記録していて、すごい！':delta>0?'気づきをメモして、また明日。':'自分と向き合う習慣、いいですね。';
  const count=entries.filter(([key])=>key.startsWith(today.slice(0,7))).length;
  const days=new Date(Number(today.slice(0,4)),Number(today.slice(5,7)),0).getDate();
  $('month-count').textContent=count;$('days-in-month').textContent=days;$('month-progress-fill').style.width=`${count/days*100}%`;
  let streak=0;let current=data()[today]?today:shiftDay(today,-1);
  while(data()[current]){streak++;current=shiftDay(current,-1);}
  $('streak-caption').textContent=streak?`${streak}日連続で記録できています`:'今日から、気軽にはじめよう';
  if(latest) {const f=feedback(delta);$('encouragement-title').textContent=f.title;$('encouragement-text').textContent=f.text;$('encouragement-tag').textContent=f.tag;}
  else {$('encouragement-title').innerHTML='記録することが、<br>じぶんを大切にする一歩。';$('encouragement-text').innerHTML='まずは今日の体重をひとつ。<br>小さな習慣を、一緒に育てていきましょう。';$('encouragement-tag').textContent='できた日を、大切に。';}
}
function renderCalendar() {
  $('calendar-month').textContent=month.toLocaleDateString('ja-JP',{year:'numeric',month:'long'});
  const first=dateKey(month),offset=(month.getDay()+6)%7,days=new Date(month.getFullYear(),month.getMonth()+1,0).getDate(),cells=Math.ceil((offset+days)/7)*7;
  let html='';
  for(let i=0;i<cells;i++) {
    const key=shiftDay(first,i-offset),day=Number(key.slice(-2)),entry=data()[key],delta=entry?deltaFor(data(),key):null;
    const classes=['day',key.slice(0,7)!==first.slice(0,7)?'outside':'',entry?'recorded':'',key===today?'today':'',key===$('record-date').value?'selected':''].join(' ');
    const label=`${fmt(key,{year:'numeric',month:'long',day:'numeric'})}${entry?`、${entry.weight.toFixed(2)}kg${entry.memo?'、メモあり':''}`:'、未記録'}${key>today?'、未来の日付':''}`;
    html+=`<button type="button" data-date="${key}" class="${classes}" ${key>today?'disabled':''} aria-label="${label}" ${key===today?'aria-current="date"':''} aria-pressed="${key===$('record-date').value}"><span>${day}</span>${entry?`<small class="${delta<0?'decrease':delta>0?'increase':''}">${entry.weight.toFixed(2)}</small>${entry.memo||entry.reasons.length?'<i class="memo-dot"></i>':''}`:''}</button>`;
  }
  $('calendar-grid').innerHTML=html;
}
function renderChart() {
 chartWidth=Math.max(300,$('chart-container').clientWidth);$('weight-chart').setAttribute('viewBox',`0 0 ${chartWidth} 245`);
 const selected=everyone()?profiles:[{id:activePerson,name:demo?'デモ':profiles.find(p=>p.id===activePerson)?.name??'体重',target:demo?null:profiles.find(p=>p.id===activePerson)?.target,records:data()}];
 currentChart=chartModel(selected,period,today,selectedMonth);
 const {series,dates,min,max,start,end}=currentChart;
 let svg='';
 for(let i=0;i<=4;i++){const yy=20+185*i/4;svg+=`<line x1="52" y1="${yy}" x2="${chartWidth-18}" y2="${yy}" stroke="#e0e8dc" stroke-dasharray="3 5"/><text x="42" y="${yy+5}" fill="#70816a" text-anchor="end" font-size="13" stroke="none">${(max-(max-min)*i/4).toFixed(1)}</text>`;}
 const startTime=new Date(start+'T12:00:00').getTime(),endTime=new Date(end+'T12:00:00').getTime();
 for(let i=0;i<=4;i++){const key=dateKey(new Date(startTime+(endTime-startTime)*i/4));svg+=`<text x="${52+chartSpan()*i/4}" y="235" fill="#70816a" text-anchor="middle" font-size="13" stroke="none">${Number(key.slice(5,7))}/${Number(key.slice(8))}</text>`;}
 for(const line of series){
  if(line.target!==null){const y=chartY(line.target);svg+=`<g class="goal-reference" data-person="${escapeHTML(line.id)}" aria-label="${escapeHTML(line.name)}の目標 ${line.target.toFixed(2)}kg"><line class="goal-line" data-target="${line.target}" x1="52" y1="${y}" x2="${chartWidth-18}" y2="${y}" stroke="${line.color}" stroke-width="1.3" stroke-dasharray="2 5"/><text class="goal-label" x="${chartWidth-22}" y="${y-6}" fill="${line.color}" stroke="white" stroke-width="4" paint-order="stroke" text-anchor="end" font-size="12">${escapeHTML(line.name)} 目標 ${line.target.toFixed(2)}kg</text></g>`;}
 }
 for(const line of series){
  const path=line.entries.map(([key,r],i)=>`${i?'L':'M'}${chartX(key).toFixed(2)},${chartY(r.weight).toFixed(2)}`).join(' ');
  if(line.entries.length>1)svg+=`<path class="weight-series" data-person="${escapeHTML(line.id)}" d="${path}" stroke="${line.color}" stroke-width="2.4" fill="none" ${line.dashed?'stroke-dasharray="7 4"':''}/>`;
  for(const [key,r] of line.entries)svg+=`<circle class="chart-point" data-date="${key}" cx="${chartX(key)}" cy="${chartY(r.weight)}" r="1.4" fill="white" stroke="${line.color}" stroke-width="1"><title>${escapeHTML(line.name)} · ${fmt(key)} · ${r.weight.toFixed(2)}kg</title></circle>`;
 }
 svg+='<g id="chart-cursor" pointer-events="none"><line id="chart-cursor-line" y1="12" y2="211" stroke="#6f806d" stroke-dasharray="4 4"/>';
 for(const line of series)svg+=`<circle id="cursor-${escapeHTML(line.id)}" r="2.8" fill="${line.color}" stroke="white" stroke-width="1.2"/>`;
 svg+='</g>';
 $('weight-chart').innerHTML=svg;$('chart-empty').hidden=dates.length>0;
 $('weight-chart').setAttribute('aria-label',dates.length?`${series.map(line=>`${line.name} ${line.entries.length}件${line.target===null?'':`、目標 ${line.target.toFixed(2)}kg`}`).join('、')}の体重グラフ。グラフを横になぞるか、左右キーで日付ごとの体重を確認できます。`:'体重の推移グラフ。まだ記録がありません。');
 $('chart-inspection').hidden=!dates.length;
 $('month-toolbar').hidden=period!=='month';$('chart-month').max=today.slice(0,7);$('chart-month').value=selectedMonth;$('next-chart-month').disabled=selectedMonth>=today.slice(0,7);
 $('chart-period-label').textContent=period==='month'?`${selectedMonth.slice(0,4)}年${Number(selectedMonth.slice(5))}月の記録`:`${fmt(start)}〜${fmt(end)}`;
 $('chart-empty-message').textContent=period==='month'?'この月にはまだ記録がありません。':'この期間にはまだ記録がありません。';
 $('chart-statistics').hidden=everyone();
 const entries=series[0]?.entries??[],values=entries.map(([,r])=>r.weight);
 $('period-average').innerHTML=`${entries.length?(values.reduce((a,b)=>a+b,0)/entries.length).toFixed(2):'—'}<small> kg</small>`;
 $('period-change').innerHTML=`${entries.length>=2?signed(values.at(-1)-values[0]):'—'}<small> kg</small>`;
 $('chart-legend').innerHTML=series.map(line=>`<span><i style="background:${line.color}"></i>${escapeHTML(line.name)}${line.target===null?'':`（目標 ${line.target.toFixed(2)}kg）`}</span>`).join('');
 $('chart-tooltip').hidden=true;
 if(dates.length)inspectDate(dates.includes(inspectedDate)?inspectedDate:dates.at(-1));else $('chart-cursor').setAttribute('visibility','hidden');
 document.querySelectorAll('[data-period]').forEach(button=>{button.classList.toggle('selected',button.dataset.period===period);button.setAttribute('aria-pressed',button.dataset.period===period);});
}
function inspectDate(key){
 if(!currentChart?.dates.includes(key))return;
 inspectedDate=key;$('chart-cursor').removeAttribute('visibility');
 const x=chartX(key);$('chart-cursor-line').setAttribute('x1',x);$('chart-cursor-line').setAttribute('x2',x);
 const rows=chartValuesAt(currentChart,key);
 $('inspection-date').textContent=fmt(key,{year:'numeric',month:'long',day:'numeric',weekday:'short'});
 $('inspection-values').innerHTML=rows.map(r=>`<span><i style="background:${r.color}"></i>${escapeHTML(r.name)} <strong>${r.weight===null?'未記録':r.weight.toFixed(2)+' kg'}</strong></span>`).join('');
 for(const row of rows){const marker=$('cursor-'+row.id);marker.setAttribute('cx',x);if(row.weight===null)marker.setAttribute('visibility','hidden');else{marker.removeAttribute('visibility');marker.setAttribute('cy',chartY(row.weight));}}
}
function renderNotes() {
  const entries=Object.entries(data()).filter(([key])=>key<=today).sort(([a],[b])=>b.localeCompare(a));
  $('notes-count').textContent=`${entries.length}件の記録`;
  $('notes-list').innerHTML=entries.length?entries.map(([key,r])=>{const delta=deltaFor(data(),key);const memo=[r.reasons.join('・'),r.memo].filter(Boolean).join('\n');return `<article class="note-row"><div class="note-date">${fmt(key)}<small>${key.slice(0,4)}年 · ${fmt(key,{weekday:'long'})}</small></div><div class="note-weight">${r.weight.toFixed(2)}<small>kg</small><span class="note-diff ${delta<0?'decrease':delta>0?'increase':''}">${delta===null?'前日の記録なし':`前日比 ${signed(delta)}kg`}</span></div><div class="note-comment ${memo?'':'empty'}">${memo?escapeHTML(memo):'ひとことメモはありません'}</div><div class="note-actions"><button class="icon-button" data-edit="${key}" aria-label="${fmt(key)}の記録を編集">${icon('edit')}</button><button class="icon-button" data-delete="${key}" aria-label="${fmt(key)}の記録を削除">${icon('trash')}</button></div></article>`;}).join(''):'<div class="notes-empty">あなたの記録を、ひとつずつ。<p>ホームから体重を記録すると、ここに表示されます。</p><button class="button-primary" id="empty-record-button">最初の体重を記録</button></div>';
}
function renderAll(){renderSummary();renderCalendar();renderChart();renderNotes();renderComparison();}
function setView(next) {
  if(everyone()&&next==='home'){openRecordPerson(today);return;}
  if(everyone())next='graph';
  view=next;document.querySelector('main').classList.toggle('single-view',view!=='home');
  $('home-content').hidden=view!=='home';$('visual-content').hidden=view==='notes';$('chart-card').hidden=!['home','graph'].includes(view);$('calendar-card').hidden=!['home','calendar'].includes(view);$('notes-card').hidden=view!=='notes';
  document.querySelectorAll('[data-view]').forEach(button=>{button.classList.toggle('active',button.dataset.view===view);if(button.dataset.view===view)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});
  const titles={home:['今日のわたしを、記録しよう。','数字の変化も、日々の気づきも。あなたのペースで、少しずつ。'],graph:['小さな変化を、見つめよう。','日々の記録をグラフに。少し長い目で、自分のペースを見つけよう。'],calendar:['積み重ねた日々を、ひと目で。','日付を選ぶと、その日の体重とメモを記録・編集できます。'],notes:['日々の気づきを、振り返ろう。','体重と一緒に残したひとことも、あなたの大切な記録。']};
  $('page-title').textContent=everyone()?'2人の変化を、一緒に見よう。':titles[view][0];$('page-description').textContent=everyone()?'グラフを指でなぞると、その日の2人の体重が見られます。':titles[view][1];renderComparison();
}
function loadForm(key) {
  $('record-date').value=key;formBase=structuredClone(data()[key]??null);
  const entry=data()[key];$('weight-input').value=entry?entry.weight.toFixed(2):'';$('memo-input').value=entry?.memo??'';selectedReasons=[...(entry?.reasons??[])];$('form-error').textContent='';
  $('form-title').textContent=key===today?'今日の記録':`${fmt(key)}の記録`;
  $('save-label').textContent=entry?'記録を更新':key===today?'今日の体重を保存':'この日の体重を保存';
  document.querySelectorAll('[data-reason]').forEach(button=>button.setAttribute('aria-pressed',selectedReasons.includes(button.dataset.reason)));
  updateComparison();renderCalendar();
}
function updateComparison() {
  const val=$('weight-input').value.trim(),key=$('record-date').value;
  const delta=key&&val?deltaFor(data(),key,Number(val)):null; const increased=delta!==null&&delta>0;
  $('memo-label-text').textContent=increased?'増えた理由・気づき':'今日のひとこと';$('memo-optional').textContent=increased?'理由かメモを入力':'任意';$('memo-optional').classList.toggle('required',increased);
  $('memo-input').placeholder=increased?'思い当たることを、ひとこと。わからなくても大丈夫。':'食事や運動、気づいたことを残そう。';
  $('comparison-hint').hidden=delta===null||!val;$('comparison-hint').classList.toggle('positive',delta!==null&&delta<=0);
  $('comparison-hint').textContent=delta===null?'':delta<0?`前日より${Math.abs(delta).toFixed(2)}kg減っています。コツコツ記録、いいですね！`:delta>0?`前日より${delta.toFixed(2)}kg増えています。気づきを残してみましょう。`:'前日と同じ体重です。今日も記録を続けよう。';
}
function focusRecord(key=today) {if(everyone()){openRecordPerson(key);return;}setView('home');loadForm(key);$('record-card').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});$('weight-input').focus({preventScroll:true});}
function saveStatus(message,state=''){const el=$('save-status');el.textContent=message;el.dataset.state=state;}
$('record-form').addEventListener('submit',async event=>{
 event.preventDefault();if(savingRecord)return;refreshToday();
 const entry={date:$('record-date').value,weight:Number($('weight-input').value),memo:$('memo-input').value.trim(),reasons:[...selectedReasons]};
 const error=validateEntry(data(),entry,today);$('form-error').textContent=error;
 if(error){saveStatus(error,'error');return;}
 const delta=deltaFor(data(),entry.date,entry.weight),next={...data(),[entry.date]:{weight:entry.weight,memo:entry.memo,reasons:entry.reasons}};
 savingRecord=true;$('save-record-button').disabled=true;$('save-record-button').setAttribute('aria-busy','true');$('save-label').textContent='保存中…';saveStatus('サーバーに保存しています…','saving');
 try{
  if(!await persist(next))return;
  renderAll();loadForm(entry.date);saveStatus(`${fmt(entry.date)}の体重 ${entry.weight.toFixed(2)}kgを保存しました。`,'success');
  const f=feedback(delta);$('result-title').textContent=f.title;$('result-text').textContent=f.text+(demo?'\n（デモ内の記録です）':'');$('result-weight').innerHTML=`${entry.weight.toFixed(2)}<small>kg</small>`;$('result-dialog').showModal();
 }catch(error){$('form-error').textContent='保存結果を確認できませんでした。「同期」で確認してから再試行してください。';saveStatus($('form-error').textContent,'error');}
 finally{savingRecord=false;$('save-record-button').disabled=false;$('save-record-button').removeAttribute('aria-busy');$('save-label').textContent=data()[entry.date]?'記録を更新':entry.date===today?'今日の体重を保存':'この日の体重を保存';}
});
$('weight-input').addEventListener('input',()=>{updateComparison();$('form-error').textContent='';});
$('record-date').addEventListener('change',()=>{if($('record-date').value)loadForm($('record-date').value);});
for(const [id,amount] of [['weight-minus',-.1],['weight-plus',.1]])$(id).addEventListener('click',()=>{const latest=Object.entries(data()).sort(([a],[b])=>a.localeCompare(b)).at(-1);const current=Number($('weight-input').value)||(latest?.[1].weight??60);$('weight-input').value=Math.max(1,Math.min(500,Math.round((current+amount)*100)/100)).toFixed(2);updateComparison();});
document.querySelectorAll('[data-reason]').forEach(button=>button.addEventListener('click',()=>{const reason=button.dataset.reason;if(selectedReasons.includes(reason))selectedReasons=selectedReasons.filter(x=>x!==reason);else selectedReasons.push(reason);button.setAttribute('aria-pressed',selectedReasons.includes(reason));$('form-error').textContent='';}));
document.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>{setView(button.dataset.view);window.scrollTo({top:0,behavior:'auto'});}));
document.querySelector('.brand').addEventListener('click',()=>setView('home'));
$('jump-record').addEventListener('click',()=>focusRecord());
$('calendar-grid').addEventListener('click',event=>{const button=event.target.closest('[data-date]');if(button)focusRecord(button.dataset.date);});
$('previous-month').addEventListener('click',()=>{month.setMonth(month.getMonth()-1);renderCalendar();});$('next-month').addEventListener('click',()=>{month.setMonth(month.getMonth()+1);renderCalendar();});$('calendar-today').addEventListener('click',()=>{month=new Date(`${today.slice(0,7)}-01T12:00:00`);renderCalendar();});
document.querySelectorAll('[data-period]').forEach(button=>button.addEventListener('click',()=>{period=button.dataset.period;inspectedDate=null;renderChart();}));
$('chart-month').addEventListener('change',event=>{if(/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)&&event.target.value<=today.slice(0,7)){selectedMonth=event.target.value;period='month';inspectedDate=null;renderChart();}});
function moveChartMonth(amount){selectedMonth=shiftMonth(selectedMonth,amount);period='month';inspectedDate=null;renderChart();}
$('previous-chart-month').addEventListener('click',()=>moveChartMonth(-1));$('next-chart-month').addEventListener('click',()=>{if(selectedMonth<today.slice(0,7))moveChartMonth(1);});$('current-chart-month').addEventListener('click',()=>{selectedMonth=today.slice(0,7);inspectedDate=null;period='month';renderChart();});
function inspectPointer(event){
 if(!currentChart?.dates.length)return;
 const svg=$('weight-chart'),matrix=svg.getScreenCTM();if(!matrix)return;
 const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
 inspectDate(nearestChartDate(currentChart,(point.x-52)/chartSpan()));
}
$('weight-chart').addEventListener('keydown',event=>{const dates=currentChart?.dates??[];if(!dates.length||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const index=Math.max(0,dates.indexOf(inspectedDate));inspectDate(dates[event.key==='Home'?0:event.key==='End'?dates.length-1:Math.max(0,Math.min(dates.length-1,index+(event.key==='ArrowRight'?1:-1)))]);});
$('weight-chart').addEventListener('pointerdown',event=>{inspectPointer(event);$('weight-chart').setPointerCapture(event.pointerId);});
$('weight-chart').addEventListener('pointermove',event=>{if(event.pointerType==='mouse'||event.buttons||$('weight-chart').hasPointerCapture(event.pointerId))inspectPointer(event);});
$('notes-list').addEventListener('click',event=>{const edit=event.target.closest('[data-edit]'),del=event.target.closest('[data-delete]');if(edit)focusRecord(edit.dataset.edit);if(del){pendingDelete=del.dataset.delete;$('delete-description').textContent=`${fmt(pendingDelete,{year:'numeric',month:'long',day:'numeric'})}の体重とメモを削除します。`;$('delete-dialog').showModal();}if(event.target.closest('#empty-record-button'))focusRecord();});
$('cancel-delete').addEventListener('click',()=>$('delete-dialog').close());$('confirm-delete').addEventListener('click',async()=>{const next={...data()};delete next[pendingDelete];if(await persist(next)){renderAll();if($('record-date').value===pendingDelete)loadForm(pendingDelete);$('delete-dialog').close();toast('記録を削除しました。');}});
for(const id of ['close-result','result-done'])$(id).addEventListener('click',()=>$('result-dialog').close());
function toggleDemo() {demo=!demo;if(demo)demoRecords=makeDemo(today);$('demo-banner').hidden=!demo;$('demo-button').textContent=demo?'デモを終了':'デモを見る';$('export-button').disabled=demo;$('mobile-export-button').disabled=demo;renderAll();loadForm(today);toast(demo?'サンプル記録を表示しています。入力や編集も試せます。':'ご自身の記録に戻りました。');}
$('demo-button').addEventListener('click',toggleDemo);$('exit-demo').addEventListener('click',toggleDemo);
function exportRecords(){if(!Object.keys(records).length){toast('体重を記録すると、CSVで保存できます。');return;}const url=URL.createObjectURL(new Blob([csvFor(records)],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download=`かろやか_体重記録_${today}.csv`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('記録をCSVで保存しました。');}
$('export-button').addEventListener('click',exportRecords);$('mobile-export-button').addEventListener('click',exportRecords);
/* legacy local storage listener disabled
window.addEventListener('storage',event=>{if(event.key===STORAGE_KEY){try{records=cleanRecords(JSON.parse(event.newValue??'{}'));if(!demo){renderAll();loadForm($('record-date').value||today);toast('別のタブで更新した記録を反映しました。');}}catch{toast('別のタブの記録を読み込めませんでした。');}}});
*/
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&today!==dateKey()){refreshToday();renderAll();loadForm(today);}});
refreshToday();loadForm(today);renderAll();
if(storageWarning)toast(storageWarning);

async function roomRequest(method='GET',body){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
 try{const response=await fetch('/api/room',{method,credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});let result;try{result=await response.json();}catch{throw new Error('サーバーから保存結果が返りませんでした。再試行してください。');}if(!response.ok)throw Object.assign(new Error(result.error||'同期できませんでした。'),{status:response.status});return result;}
 catch(error){if(error.name==='AbortError')throw new Error('通信に時間がかかっています。入力内容は残っています。「同期」で保存結果を確認してから再試行してください。');throw error;}
 finally{clearTimeout(timer);}
}
function renderComparison(){
 const all=everyone();$('comparison-people').hidden=!all;
 $('demo-button').disabled=all;$('export-button').disabled=all||demo;$('mobile-export-button').disabled=all||demo;
 $('jump-record').setAttribute('aria-label','体重を記録');
 if(!all)return;
 $('comparison-people').innerHTML=profiles.map((p,i)=>{const entries=periodRecords(p.records,'all',today),last=entries.at(-1),first=entries[0];return `<article class="card comparison-person" style="--person-color:${['#236c58','#8560ae'][i%2]}"><h2>${escapeHTML(p.name)}</h2><div><strong>${last?last[1].weight.toFixed(2):'—'}<small> kg</small></strong><span>${last?fmt(last[0]):'未記録'}</span></div><p>目標 ${p.target.toFixed(2)}kg · ${entries.length}件の記録${last&&first?' · 開始から '+signed(last[1].weight-first[1].weight)+'kg':''}</p><button type="button" class="button-primary comparison-record" data-record-person="${escapeHTML(p.id)}">今日の体重を記録</button></article>`;}).join('');
}
function choosePerson(){
 const p=profiles.find(p=>p.id===activePerson);
 records=p?.records??{};
 $('goal-label').textContent=p?`目標 ${p.target.toFixed(2)}kg`:'2人の体重を比較';
}
function applyRoom(result){$('person-select').disabled=false;profiles=result.profiles;roomKey=result.key;if(activePerson!=='all'&&!profiles.some(p=>p.id===activePerson))activePerson=profiles[0].id;choosePerson();$('person-select').innerHTML='<option value="all">全員</option>'+profiles.map(p=>`<option value="${p.id}">${escapeHTML(p.name)}</option>`).join('');$('person-select').value=activePerson;$('sync-state').textContent='同期済み · '+new Date().toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'});renderAll();}
async function refreshRoom(){try{applyRoom(await roomRequest());return true;}catch(error){$('sync-state').textContent=error.status===401?'共有ルームに未参加':'同期できません · 再試行';if(error.status===401)$('room-dialog').showModal();return false;}}
$('room-dialog').addEventListener('cancel',event=>event.preventDefault());
$('join-form').addEventListener('submit',async event=>{event.preventDefault();try{applyRoom(await roomRequest('POST',{action:'join',key:$('room-key').value.trim()}));$('room-key').value='';$('room-dialog').close();loadForm(today);}catch(error){$('room-error').textContent=error.message;}});
$('import-history').addEventListener('change',async event=>{try{const file=event.target.files[0];if(!file)return;if(file.size>200000)throw new Error('ファイルが大きすぎます。');const seed=JSON.parse(await file.text());const key=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');applyRoom(await roomRequest('POST',{action:'create',key,profiles:seed.profiles}));$('room-dialog').close();loadForm(today);showShare();}catch(error){$('room-error').textContent=error.message;}finally{event.target.value='';}});
function selectPersonForView(id,requestedView){
 activePerson=id;demo=false;$('demo-banner').hidden=true;$('demo-button').textContent='デモを見る';choosePerson();$('person-select').value=activePerson;inspectedDate=null;loadForm(today);setView(everyone()?'graph':requestedView);renderAll();
}
$('person-select').addEventListener('change',event=>{const wasEveryone=everyone();selectPersonForView(event.target.value,wasEveryone?'home':view);});
function openRecordPerson(key){
 if(!profiles.length){if(!$('room-dialog').open)$('room-dialog').showModal();return;}
 pendingRecordDate=key;$('record-person-date').textContent=fmt(key,{year:'numeric',month:'long',day:'numeric'})+'の記録';
 $('record-person-choices').innerHTML=profiles.map(p=>`<button type="button" class="button-primary" data-record-person="${escapeHTML(p.id)}">${escapeHTML(p.name)}の体重を記録</button>`).join('');
 if(!$('record-person-dialog').open)$('record-person-dialog').showModal();
}
function beginPersonRecord(id,key){
 if(!profiles.some(p=>p.id===id))return;
 if($('record-person-dialog').open)$('record-person-dialog').close();selectPersonForView(id,'home');focusRecord(key);
}
$('record-person-choices').addEventListener('click',event=>{const button=event.target.closest('[data-record-person]');if(button)beginPersonRecord(button.dataset.recordPerson,pendingRecordDate??today);});
$('comparison-people').addEventListener('click',event=>{const button=event.target.closest('[data-record-person]');if(button)beginPersonRecord(button.dataset.recordPerson,today);});
$('cancel-record-person').addEventListener('click',()=>$('record-person-dialog').close());
function showShare(){if(!roomKey){$('room-dialog').showModal();return;}$('share-key').value=roomKey;$('share-dialog').showModal();}
$('share-room').addEventListener('click',showShare);$('close-share').addEventListener('click',()=>$('share-dialog').close());$('copy-key').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(roomKey);toast('共有コードをコピーしました。');}catch{$('share-key').select();toast('共有コードを選択しました。コピーしてください。');}});
$('leave-room').addEventListener('click',async()=>{try{await roomRequest('DELETE');location.reload();}catch(error){toast(error.message);}});
$('refresh-room').addEventListener('click',refreshRoom);
setInterval(()=>{if(document.visibilityState==='visible'&&profiles.length&&!demo)refreshRoom();},30000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&profiles.length)refreshRoom();});
if(await refreshRoom())loadForm(today);

new ResizeObserver(()=>{if(currentChart&&Math.abs(Math.max(300,$('chart-container').clientWidth)-chartWidth)>1)renderChart();}).observe($('chart-container'));
