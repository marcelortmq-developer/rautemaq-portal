import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/portal.js';
import {digest} from '../server/security.mjs';

// Only synthetic cookies and an in-memory session store. No calls to a live database.
test('ordinary and account-wide sign-out have distinct scopes; revoked cookies stay unusable',async t=>{
 process.env.SUPABASE_URL='https://portal.invalid';
 process.env.SUPABASE_SERVICE_ROLE_KEY='test-only';
 const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
 const [a1,a2,a3,b1]=['a','b','c','d'].map(c=>c.repeat(64));
 const records=new Map([[digest(a1),a],[digest(a2),a],[digest(a3),a],[digest(b1),b]]);
 let rejectWrite=false;
 t.mock.method(globalThis,'fetch',async (input,{method,body})=>{
  const u=new URL(input),q=u.searchParams;
  assert.equal(u.pathname,'/rest/v1/portal_sessions');
  if(method==='PATCH'){
   assert.match(q.get('expires_at'),/^gt\./);
   assert.deepEqual(JSON.parse(body),{user_id:null});
   const owner=q.get('user_id');assert.equal(owner,'eq.'+a);
   const updated=[];
   for(const [key,value] of records)if(!rejectWrite&&'eq.'+value===owner){
    records.set(key,null);updated.push({user_id:null});
   }
   return Response.json(updated);
  }
  const hash=q.get('token_hash')?.slice(3);
  if(method==='DELETE'){records.delete(hash);return Response.json([]);}
  assert.equal(method,'GET');
  return Response.json(records.has(hash)?[{user_id:records.get(hash)}]:[]);
 });
 async function call(token,action,body,tag=digest('rautefaq-ui:'+token)){
  const res={statusCode:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.statusCode=n;return this;},json(data){this.data=data;}};
  await handler({url:'/api/portal?action='+action,method:body===undefined?'GET':'POST',
   headers:{host:'portal.invalid',origin:'https://portal.invalid',cookie:'session='+token,'x-portal-session':tag},body},res);
  return res;
 }
 assert.equal((await call(a1,'logout',{})).data.ok,true);
 assert.equal((await call(a1,'session-status')).data.code,'SESSION_EXPIRED');
 assert.equal((await call(a2,'session-status')).statusCode,200);
 assert.equal((await call(a2,'logout-all',{user_id:b})).statusCode,400);
 assert.equal((await call(b1,'logout-all',{},digest('rautefaq-ui:'+a2))).statusCode,401);
 rejectWrite=true;
 const refused=await call(a2,'logout-all',{});
 assert.notEqual(refused.statusCode,200);assert.equal(refused.headers['Set-Cookie'],undefined);
 rejectWrite=false;
 assert.equal((await call(a2,'logout-all',{})).data.ok,true);
 for(const token of [a2,a3]){
  for(const [action,body] of [['state'],['file'],['save',{}],['session-status']]){
   const denied=await call(token,action,body);
   assert.equal(denied.statusCode,401);assert.equal(denied.data.code,'SESSION_REVOKED');
  }
 }
 assert.equal((await call(b1,'session-status')).statusCode,200);
 const fresh='e'.repeat(64);records.set(digest(fresh),a);
 assert.equal((await call(a2,'logout-all',{})).statusCode,401);
 assert.equal((await call(fresh,'session-status')).statusCode,200);
});
