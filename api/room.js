import {get,head,put,BlobPreconditionFailedError} from '@vercel/blob';
import {createHash} from 'node:crypto';
import {cleanRecords,validDate,validateEntry} from '../dist/core.mjs';
const keyOK=k=>typeof k==='string'&&/^[a-f0-9]{64}$/.test(k);
const cookie=k=>`__Host-karoyaka=${k}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=31536000`;
const pathname=k=>`rooms/${createHash('sha256').update(k).digest('hex')}.json`;
async function read(key,forWrite=false){
 // The download response can carry a transport/compression ETag. Conditional
 // writes must use the object ETag returned by the metadata API instead.
 // Read metadata before content: a write between these reads makes ifMatch
 // fail, so the retry rereads both instead of overwriting another update.
 const metadata=forWrite?await head(pathname(key)):null;
 if(forWrite&&!metadata?.etag)throw new Error('Missing object version');
 const r=await get(pathname(key),{access:'private',useCache:false});
 if(!r||r.statusCode!==200)return null;
 return {room:JSON.parse(await new Response(r.stream).text()),etag:metadata?.etag??r.blob.etag};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 const send=(status,data)=>res.status(status).json(data);
 try{
  if(!['GET','POST','PATCH','DELETE'].includes(req.method))return send(405,{error:'未対応の操作です。'});
  if(req.method!=='GET'&&req.headers.origin!==`https://${req.headers.host}`)return send(403,{error:'同じサイトから操作してください。'});
  let body=req.body??{};if(typeof body==='string')body=JSON.parse(body);if(JSON.stringify(body).length>200000)return send(413,{error:'データが大きすぎます。'});
  let key=(req.headers.cookie??'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-karoyaka='))?.split('=')[1];
  if(req.method==='DELETE'){res.setHeader('Set-Cookie',cookie('').replace('Max-Age=31536000','Max-Age=0'));return send(200,{ok:true});}
  if(req.method==='POST'){
   key=body.key;if(!keyOK(key))return send(400,{error:'64文字の共有コードを入力してください。'});
   let found=await read(key);
   if(body.action==='create'){
    if(found)return send(409,{error:'このルームは作成済みです。共有コードで参加してください。'});
    if(!Array.isArray(body.profiles)||body.profiles.length!==2)return send(400,{error:'2人分のデータが必要です。'});
    const profiles=body.profiles.map((p,i)=>{if(typeof p.name!=='string'||!p.name.trim()||p.name.length>40||!Number.isFinite(p.target)||p.target<1||p.target>500)throw Error('invalid');const records=cleanRecords(p.records);if(Object.keys(records).length!==Object.keys(p.records??{}).length)throw Error('invalid');return {id:String(i),name:p.name.trim(),target:p.target,records};});
    const room={profiles,updatedAt:new Date().toISOString()};
    await put(pathname(key),JSON.stringify(room),{access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:'application/json'});found={room};
   }
   if(!found)return send(404,{error:'ルームが見つかりません。共有コードをご確認ください。'});
   res.setHeader('Set-Cookie',cookie(key));return send(200,{...found.room,key});
  }
  if(!keyOK(key))return send(401,{error:'共有コードで参加してください。'});
  if(req.method==='GET'){const found=await read(key);return found?send(200,{...found.room,key}):send(404,{error:'ルームがありません。'});}
  if(!Array.isArray(body.changes)||!body.changes.length||body.changes.length>10)return send(400,{error:'変更内容が不正です。'});
  for(let attempt=0;attempt<4;attempt++){
   const found=await read(key,true);if(!found)return send(404,{error:'ルームがありません。'});
   for(const c of body.changes){const p=found.room.profiles.find(p=>p.id===c.profileId);if(!p||!validDate(c.date))return send(400,{error:'日付・人物が不正です。'});if(JSON.stringify(p.records[c.date]??null)!==JSON.stringify(c.expected??null))return send(409,{error:'この日の記録は別のスマホで更新されました。最新の記録を読み直してから編集してください。'});if(c.entry!==null){const clean=cleanRecords({[c.date]:c.entry});if(!clean[c.date])return send(400,{error:'体重の形式が不正です。'});const err=validateEntry(p.records,{date:c.date,...clean[c.date]},new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo'}).format(new Date()));if(err)return send(400,{error:err});p.records[c.date]=clean[c.date];}else delete p.records[c.date];}
   found.room.updatedAt=new Date().toISOString();
   try{await put(pathname(key),JSON.stringify(found.room),{access:'private',allowOverwrite:true,addRandomSuffix:false,ifMatch:found.etag,contentType:'application/json'});return send(200,{...found.room,key});}catch(err){if(err instanceof BlobPreconditionFailedError)continue;throw err;}
  }
  return send(409,{error:'同時更新がありました。もう一度保存してください。'});
 }catch{return send(503,{error:'同期できませんでした。しばらくしてから再試行してください。'});}
}
