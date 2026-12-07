import {test} from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/portal.js';

test('login handles an upstream TLS outage, recovers a read, and never replays a login write',async t=>{
 process.env.SUPABASE_URL='https://data.example.invalid';
 process.env.SUPABASE_SERVICE_ROLE_KEY='test';
 let sequence=[],calls=[];
 t.mock.method(globalThis,'fetch',async(url,{method})=>{
  calls.push({method,url});
  assert.ok(sequence.length,'unexpected upstream request');
  const [status,body]=sequence.shift();return Response.json(body,{status});
 });
 const request=async(action,method='GET')=>{
  const res={statusCode:200,headers:{},setHeader(key,val){this.headers[key]=val;},status(code){this.statusCode=code;return this;},json(body){this.body=body;}};
  await handler({url:'/api/portal?action='+action,method,headers:{},body:method==='GET'?{}:{username:'teste',password:'ficticia'}},res);
  assert.equal(sequence.length,0);return res;
 };
 sequence=[[526,{}],[526,{}]];
 let res=await request('login','POST');
 assert.equal(res.statusCode,503);assert.equal(res.body.code,'DATA_UNAVAILABLE');assert.ok(res.headers['Retry-After']);
 assert.deepEqual(calls.map(c=>c.method),['GET','GET']);

 calls=[];sequence=[[526,{}],[200,[]],[200,true]];
 res=await request('login','POST');
 assert.equal(res.statusCode,401);assert.deepEqual(calls.map(c=>c.method),['GET','GET','POST']);
 calls=[];sequence=[[200,[]],[525,{}]];
 res=await request('login','POST');
 assert.equal(res.statusCode,503);assert.deepEqual(calls.map(c=>c.method),['GET','POST']);assert.equal(res.headers['Set-Cookie'],undefined);

 calls=[];sequence=[[200,[]]];
 const checks=await Promise.all([request('availability'),request('availability')]);
 assert.ok(checks.every(c=>c.statusCode===200&&c.body.available===true));
 assert.deepEqual(calls,[{method:'GET',url:'https://data.example.invalid/rest/v1/portal_users?select=id&limit=0'}]);
});
