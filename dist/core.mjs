export function dateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
export function shiftDay(key, amount) {
  const date = new Date(`${key}T12:00:00`);
  date.setDate(date.getDate()+amount);
  return dateKey(date);
}
export function validDate(key) {
  return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && dateKey(new Date(`${key}T12:00:00`)) === key;
}
export function deltaFor(records, key, weight = records[key]?.weight) {
  const previous = records[shiftDay(key,-1)];
  if (!previous || !Number.isFinite(weight)) return null;
  return Math.round((weight-previous.weight)*100)/100;
}
export function feedback(delta) {
  if (delta === null) return {title:'今日の一歩、記録できました。',text:'じぶんと向き合う時間を作れましたね。\n小さな習慣を、あなたのペースで育てていこう。',tag:'記録できた自分に、拍手。'};
  if (delta < 0) return {title:`前日より${Math.abs(delta).toFixed(2)}kg減りました！`,text:'コツコツ記録していて、すごい！\n今日までの積み重ねを、たっぷり褒めてあげよう。',tag:'今日のがんばりに、花まる。'};
  if (delta > 0) return {title:'記録できたことに、花まる。',text:'数字が増えた日も、気づきを残せたら一歩前進。\n焦らず、あなたのペースを大切にしよう。',tag:'ひとことの気づきが、明日へ。'};
  return {title:'自分と向き合う習慣、いいですね。',text:'前日と同じ体重でも、記録は今日の一歩。\n続けている自分に、やさしい拍手を。',tag:'変わらない日にも、意味がある。'};
}
export function validateEntry(records, entry, today = dateKey()) {
  if (!validDate(entry.date) || entry.date > today) return '今日以前の有効な日付を選んでください。';
  if (!Number.isFinite(entry.weight) || entry.weight < 1 || entry.weight > 500 || Math.abs(entry.weight*100-Math.round(entry.weight*100)) > 0.00001) return '体重は1.0〜500.0kgの範囲で、小数第2位まで入力してください。';
  if (entry.memo.length > 500) return 'メモは500文字以内で入力してください。';
  if (deltaFor(records,entry.date,entry.weight) > 0 && !entry.memo.trim() && !entry.reasons.length) return '増えた日の気づきを残しましょう。理由を選ぶかメモを入力してください。「まだわからない」でも大丈夫です。';
  return '';
}
export function cleanRecords(value) {
  const result = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  for (const [key,entry] of Object.entries(value)) {
    if (validDate(key) && entry && Number.isFinite(entry.weight) && entry.weight >= 1 && entry.weight <= 500 && Math.abs(entry.weight*100-Math.round(entry.weight*100)) < 0.00001) result[key] = {weight:entry.weight,memo:typeof entry.memo==='string'?entry.memo.slice(0,500):'',reasons:Array.isArray(entry.reasons)?entry.reasons.filter(x=>typeof x==='string').map(x=>x.slice(0,60)).slice(0,8):[]};
  }
  return result;
}
export function makeDemo(today = dateKey()) {
  const data = {};
  const skips = new Set([6,13,21]);
  for(let i=29;i>=0;i--) {
    if(skips.has(i)) continue;
    const weight = Math.round((63.1+i*.043+Math.sin(i*1.65)*.19)*10)/10;
    data[shiftDay(today,-i)] = {weight,memo:i===0?'朝の散歩を続けられた。気持ちのいいスタート！':i===3?'友だちと夕食。楽しい時間だった。':i===9?'よく眠れて、すっきり。':'',reasons:i===3?['外食']:[]};
  }
  data[shiftDay(today,-1)].weight=63.4;
  data[today].weight=63.1;
  for(const [key,entry] of Object.entries(data)) if(deltaFor(data,key)>0 && !entry.memo && !entry.reasons.length) entry.reasons=['理由はまだ不明'];
  return data;
}
export function periodRecords(records, period, today = dateKey()) {
  const start = period==='all'?'0000-01-01':shiftDay(today,-(Number(period)-1));
  return Object.entries(records).filter(([key])=>key>=start && key<=today).sort(([a],[b])=>a.localeCompare(b));
}
export function csvFor(records) {
  const cell = value => `"${String(value).replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')}"`;
  return '\uFEFF'+[['日付','体重(kg)','前日比(kg)','メモ','理由'],...Object.entries(records).sort(([a],[b])=>a.localeCompare(b)).map(([date,r])=>[date,r.weight.toFixed(2),deltaFor(records,date)??'',r.memo,r.reasons.join('・')])].map(row=>row.map(cell).join(',')).join('\r\n');
}
