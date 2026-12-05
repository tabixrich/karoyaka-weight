import {periodRecords,shiftDay} from './core.mjs';

export function chartModel(profiles,period,today){
 const colors=['#236c58','#8560ae'];
 const series=profiles.map((p,i)=>({id:p.id,name:p.name,color:colors[i%colors.length],dashed:i%2===1,entries:periodRecords(p.records,period,today)}));
 const dates=[...new Set(series.flatMap(s=>s.entries.map(([date])=>date)))].sort();
 const weights=series.flatMap(s=>s.entries.map(([,r])=>r.weight));
 const minimum=weights.length?Math.min(...weights):60,maximum=weights.length?Math.max(...weights):65;
 const padding=Math.max((maximum-minimum)*.15,.3);
 const start=period==='all'?(dates[0]??shiftDay(today,-29)):shiftDay(today,-(Number(period)-1));
 return {series,dates,start,end:today,min:Math.floor((minimum-padding)*10)/10,max:Math.ceil((maximum+padding)*10)/10};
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
