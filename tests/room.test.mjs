import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compileFunction} from 'node:vm';
import {createHash} from 'node:crypto';
import {cleanRecords,validDate,validateEntry} from '../dist/core.mjs';
const source=readFileSync(new URL('../api/room.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace('export default async function handler','async function handler');
function setup(){
 const db=new Map();let version=0,collision=false;class Conflict extends Error{}
 const get=async path=>{const r=db.get(path);return r?{statusCode:200,stream:new Response(r.text).body,blob:{etag:'W/transport-'+r.etag}}:null;};
 const head=async path=>{const r=db.get(path);if(!r)throw Error('not found');return {etag:r.etag};};
 const put=async(path,text,options)=>{assert.equal(options.access,'private');if(collision){collision=false;throw new Conflict();}const old=db.get(path);if(old&&!options.allowOverwrite)throw Error('exists');if(options.ifMatch&&old?.etag!==options.ifMatch)throw new Conflict();db.set(path,{text,etag:String(++version)});};
 const handler=compileFunction(source+'\nreturn handler;',['get','head','put','BlobPreconditionFailedError','createHash','cleanRecords','validDate','validateEntry','Response'] )(get,head,put,Conflict,createHash,cleanRecords,validDate,validateEntry,Response);
 async function request(method,body,key,origin='https://app.test'){const res={headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(data){this.data=data;return this;}};await handler({method,body,headers:{host:'app.test',origin,cookie:key?`__Host-karoyaka=${key}`:''}},res);return res;}
 return {request,collide(){collision=true;}};
}
const key='a'.repeat(64),profiles=[{name:'A',target:60,records:{}},{name:'B',target:70,records:{}}];
test('private API rejects missing cookies, unknown rooms, and cross-origin writes',async()=>{const {request}=setup();assert.equal((await request('GET')).code,401);assert.equal((await request('GET',undefined,'b'.repeat(64))).code,404);assert.equal((await request('POST',{key,action:'create',profiles},null,'https://evil.test')).code,403);});
test('object metadata ETag allows saving when download ETag differs, with CAS retry and stale-edit rejection',async()=>{const {request,collide}=setup();const created=await request('POST',{key,action:'create',profiles});assert.equal(created.code,200);assert.match(created.headers['Set-Cookie'],/HttpOnly; Secure; SameSite=Strict/);assert.match(created.headers['Cache-Control'],/no-store/);assert.equal((await request('POST',{key,action:'join'})).code,200);const entry={weight:60.15,memo:'example',reasons:[]};const body={changes:[{profileId:'0',date:'2026-10-13',entry,expected:null}]};collide();assert.equal((await request('PATCH',body,key)).code,200);const read=await request('GET',undefined,key);assert.equal(read.data.profiles[0].records['2026-10-13'].weight,60.15);assert.equal(Object.keys(read.data.profiles[1].records).length,0);assert.equal((await request('PATCH',body,key)).code,409);const logout=await request('DELETE',{},key);assert.match(logout.headers['Set-Cookie'],/Max-Age=0/);});
