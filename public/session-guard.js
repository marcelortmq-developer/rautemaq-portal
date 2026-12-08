// The HttpOnly cookie is the credential. The tab tag only detects a change of session.
const intervalMs=45000, signalKey='rautefaq:session-ended';
const checkTimeoutMs=18000, retryMs=15000, focusCooldownMs=2500;

export function createSessionGuard(onEnd){
 let tag=null, epoch=0, timer=null, checking=null, lastCheck=0, needsProof=false, pageAway=false;
 const visible=()=>!pageAway&&!document.hidden;
 const lock=document.createElement('dialog');
 lock.id='session-lock';
 lock.setAttribute('aria-labelledby','session-lock-title');
 lock.innerHTML='<h2 id="session-lock-title">Verificando sua sessão</h2><p role="status"></p><button type="button" class="secondary">Tentar novamente</button>';
 document.body.append(lock);
 const retry=lock.querySelector('button'), status=lock.querySelector('[role=status]'), title=lock.querySelector('h2');
 lock.addEventListener('cancel',e=>e.preventDefault());
 retry.onclick=()=>check();

 function protect(){
  needsProof=true;
  document.documentElement.setAttribute('data-session-locked','');
 }
 function cover(heading,message){
  if(!tag||!visible())return;
  title.textContent=heading;
  status.textContent=message;
  retry.disabled=!navigator.onLine||!!checking;
  if(!lock.open)lock.showModal();
 }
 function uncover(){
  if(lock.open)lock.close();
  document.documentElement.removeAttribute('data-session-locked');
 }
 function schedule(delay=intervalMs){
  clearTimeout(timer);
  if(tag&&visible()&&navigator.onLine)timer=setTimeout(check,delay);
 }
 function clearCheck(abort=false){
  const run=checking;
  checking=null;
  if(!run)return;
  clearTimeout(run.deadline);clearTimeout(run.notice);
  if(abort)run.controller.abort();
 }
 function end(reason,notify=false){
  const oldTag=tag;
  tag=null;epoch++;clearCheck(true);lastCheck=0;needsProof=false;clearTimeout(timer);
  if(notify&&oldTag){
   // A one-shot event, scoped to tabs that displayed this exact session. No credentials or user data.
   try{localStorage.setItem(signalKey,JSON.stringify({tag:oldTag,reason}));localStorage.removeItem(signalKey);}catch{}
  }
  onEnd(reason);
  uncover();
 }
 window.addEventListener('storage',event=>{
  if(event.key!==signalKey||!event.newValue||!tag)return;
  try{
   const msg=JSON.parse(event.newValue);
   if(msg.tag===tag&&['all','local'].includes(msg.reason))end(msg.reason);
  }catch{}
 });

 async function request(action,data,signal){
  if(!tag&&action!=='state'&&action!=='login')throw Error('Entre para continuar.');
  const started=epoch, headers={};
  if(tag&&action!=='login')headers['X-Portal-Session']=tag;
  if(data!==undefined)headers['Content-Type']='application/json';
  const response=await fetch('/api/portal?action='+encodeURIComponent(action),{
   method:data===undefined?'GET':'POST',headers,credentials:'same-origin',cache:'no-store',
   body:data===undefined?undefined:JSON.stringify(data),signal
  });
  const out=await response.json().catch(()=>null);
  if(started!==epoch||signal?.aborted)throw Error('A verificação da sessão foi interrompida.');
  if(response.status===401&&action!=='login'){
   const revoked=out?.code==='SESSION_REVOKED';
   end(revoked?'all':out?.code==='SESSION_CHANGED'?'changed':'expired',revoked);
  }
  if(!response.ok||out===null)throw Object.assign(new Error(out?.error||'Não foi possível concluir a solicitação. Tente novamente.'),{code:out?.code});
  return out;
 }
 function activate(next){
  if(typeof next!=='string'||!/^[a-f0-9]{64}$/.test(next))throw Error('Não foi possível validar a sessão. Reabra o portal.');
  if(tag!==next){epoch++;clearCheck(true);needsProof=false;}
  tag=next;lastCheck=Date.now();
  if(!navigator.onLine){offline();return;}
  if(!visible()){clearTimeout(timer);return;}
  if(needsProof){check();return;}
  uncover();schedule();
 }
 function requireFreshCheck(){
  if(!tag)return;
  clearTimeout(timer);clearCheck(true);protect();
 }
 function offline(){
  if(!tag)return;
  requireFreshCheck();
  cover('Sem conexão','O conteúdo está protegido. A sessão será verificada quando a conexão voltar.');
 }
 function pending(run){
  if(!needsProof||!visible())return;
  const show=()=>{
   if(checking===run&&needsProof)cover('Verificando sua sessão','Aguarde enquanto o portal confirma seu acesso.');
  };
  // Protected content is already hidden. Avoid flashing a dialog for a fast response.
  if(lock.open)show();
  else if(run.notice==null)run.notice=setTimeout(()=>{run.notice=null;show();},650);
 }
 function failed(message){
  protect();cover('Não foi possível confirmar sua sessão',message);schedule(retryMs);
 }
 async function check(){
  if(!tag||!visible())return;
  if(!navigator.onLine){offline();return;}
  if(checking&&Date.now()>=checking.expires)clearCheck(true); // timers may have been frozen
  if(checking){pending(checking);return;}
  clearTimeout(timer);
  const run={controller:new AbortController(),expires:Date.now()+checkTimeoutMs};
  checking=run;
  const expire=()=>{
   if(checking!==run)return;
   clearCheck(true);
   failed('O serviço demorou a responder. Você pode tentar novamente.');
  };
  run.deadline=setTimeout(expire,checkTimeoutMs);
  pending(run);
  try{
   const result=await request('session-status',undefined,run.controller.signal);
   if(checking!==run)return;
   if(Date.now()>=run.expires){expire();return;}
   clearCheck();
   if(result.sessionTag!==tag){end('changed');return;}
   lastCheck=Date.now();needsProof=false;
   if(visible())uncover();
   schedule();
  }catch{
   if(checking!==run)return; // a newer check, a canceled request or a signed-out session
   clearCheck();
   failed('Verifique a conexão e tente novamente sem recarregar a página.');
  }
 }
 function resume(onTabReturn=false){
  if(!tag||!visible())return;
  if(!navigator.onLine){offline();return;}
  const age=Date.now()-lastCheck;
  if(age<0||age>=intervalMs)protect();
  if(!needsProof)uncover();
  if(needsProof||onTabReturn||checking||age>=focusCooldownMs)check();
  else schedule(intervalMs-age);
 }
 window.addEventListener('offline',offline);
 window.addEventListener('online',()=>{requireFreshCheck();resume();});
 document.addEventListener('visibilitychange',()=>{
  // Merely switching tabs should not open a dialog, cancel an in-flight check or steal focus.
  if(document.hidden)clearTimeout(timer);else resume(true);
 });
 window.addEventListener('focus',()=>resume());
 // A restored history snapshot must never reveal a previous account before validation.
 window.addEventListener('pagehide',()=>{pageAway=true;requireFreshCheck();});
 window.addEventListener('pageshow',e=>{pageAway=false;if(e.persisted&&tag){protect();resume(true);}});
 return {request,activate,end};
}
