import test from 'node:test';
import assert from 'node:assert/strict';
import {createSessionGuard} from '../public/session-guard.js';

test('tab return stays quiet; stale, offline and restored pages require a live session',async t=>{
 t.mock.timers.enable({apis:['setTimeout','Date'],now:100000});
 const win=new EventTarget(), doc=new EventTarget(), nav={onLine:true}, attrs=new Set();
 const retry={},status={},title={},dialog=Object.assign(new EventTarget(),{
  open:false,setAttribute(){},showModal(){this.open=true;},close(){this.open=false;},
  querySelector(selector){return selector==='button'?retry:selector==='h2'?title:status;}
 });
 Object.assign(doc,{hidden:false,body:{append(){}},createElement:()=>dialog,
  documentElement:{setAttribute:key=>attrs.add(key),removeAttribute:key=>attrs.delete(key)}});
 for(const [key,value] of Object.entries({window:win,document:doc,navigator:nav})){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{configurable:true,value});
  t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
 }
 const requests=[],ended=[],tag='a'.repeat(64);
 t.mock.method(globalThis,'fetch',(_url,{signal})=>new Promise(resolve=>requests.push({signal,
  async reply(code,body){
   resolve({status:code,ok:code===200,json:async()=>body});
   await new Promise(done=>setImmediate(done));
  }})));
 const visible=value=>{doc.hidden=!value;doc.dispatchEvent(new Event('visibilitychange'));};
 const locked=()=>attrs.has('data-session-locked');
 const guard=createSessionGuard(reason=>ended.push(reason));
 guard.activate(tag);
 visible(false);t.mock.timers.tick(3500);visible(true);win.dispatchEvent(new Event('focus'));
 assert.equal(requests.length,1);assert.equal(dialog.open,false);assert.equal(locked(),false);
 await requests[0].reply(200,{sessionTag:tag});

 visible(false);t.mock.timers.tick(46000);visible(true);
 assert.equal(locked(),true);assert.equal(dialog.open,false);
 t.mock.timers.tick(650);assert.equal(dialog.open,true);
 t.mock.timers.tick(17350);assert.equal(requests[1].signal.aborted,true);
 assert.equal(retry.disabled,false);assert.match(status.textContent,/demorou/);
 retry.onclick();
 // Even a late 401 from the timed-out request cannot close the current session.
 await requests[1].reply(401,{code:'SESSION_REVOKED'});assert.deepEqual(ended,[]);assert.equal(locked(),true);
 await requests[2].reply(200,{sessionTag:tag});assert.equal(locked(),false);assert.equal(dialog.open,false);

 nav.onLine=false;win.dispatchEvent(new Event('offline'));assert.equal(locked(),true);
 nav.onLine=true;win.dispatchEvent(new Event('online'));assert.equal(locked(),true);
 await requests[3].reply(200,{sessionTag:tag});assert.equal(locked(),false);
 win.dispatchEvent(new Event('pagehide'));assert.equal(locked(),true);
 win.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}));
 assert.equal(locked(),true);assert.equal(dialog.open,false);
 await requests[4].reply(401,{code:'SESSION_REVOKED'});
 assert.deepEqual(ended,['all']);assert.equal(dialog.open,false);
});
