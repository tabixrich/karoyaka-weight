import {periodRecords,shiftDay} from './core.mjs';

export function monthBounds(month){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw new Error('Invalid month');
 const date=new Date(month+'-01T12:00:00');
 date.setMonth(date.getMonth()+1);date.setDate(0);
 return {start:month+'-01',end:date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0')};
}
export function shiftMonth(month,amount){
 monthBounds(month);const date=new Date(month+'-01T12:00:00');date.setMonth(date.getMonth()+amount);
 return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0');
}
export function chartModel(profiles,period,today,month=today.slice(0,7)){
 const colors=['#236c58','#8560ae'];
 const bounds=period==='month'?monthBounds(month):null;
 const series=profiles.map((p,i)=>({id:p.id,name:p.name,target:Number.isFinite(p.target)&&p.target>=1&&p.target<=500?p.target:null,color:colors[(p.id==='1'?1:p.id==='0'?0:i)%colors.length],dashed:p.id==='1'||(p.id!=='0'&&i%2===1),entries:periodRecords(p.records,bounds?'all':period,today).filter(([date])=>!bounds||(date>=bounds.start&&date<=bounds.end))}));
 const dates=[...new Set(series.flatMap(s=>s.entries.map(([date])=>date)))].sort();
 const weights=series.flatMap(s=>[...s.entries.map(([,r])=>r.weight),...(s.target===null?[]:[s.target])]);
 const minimum=weights.length?Math.min(...weights):60,maximum=weights.length?Math.max(...weights):65;
 const padding=Math.max((maximum-minimum)*.15,.3);
 const start=bounds?.start??(period==='all'?(dates[0]??shiftDay(today,-29)):shiftDay(today,-(Number(period)-1)));
 return {series,dates,start,end:bounds?.end??today,min:Math.floor((minimum-padding)*10)/10,max:Math.ceil((maximum+padding)*10)/10};
}
export function nearestChartDate(model,fraction){
 if(!model.dates.length)return null;
 const start=new Date(model.start+'T12:00:00').getTime(),end=new Date(model.end+'T12:00:00').getTime();
 const time=start+(end-start)*Math.max(0,Math.min(1,Number.isFinite(fraction)?fraction:0));
 return model.dates.reduce((a,b)=>Math.abs(new Date(a+'T12:00:00').getTime()-time)<=Math.abs(new Date(b+'T12:00:00').getTime()-time)?a:b);
}
export function chartValuesAt(model,date){
 return model.series.map(s=>({id:s.id,name:s.name,color:s.color,weight:s.entries.find(([key])=>key===date)?.[1].weight??null}));
}
