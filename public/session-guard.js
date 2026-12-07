// The HttpOnly cookie is the credential. The tab tag only detects a change of session.
const intervalMs=45000, signalKey='rautefaq:session-ended';

export function createSessionGuard(onEnd){
 let tag=null, epoch=0, timer=null, checking=null, lastCheck=0;
 const lock=document.createElement('dialog');
 lock.id='session-lock';
 lock.setAttribute('aria-labelledby','session-lock-title');
 lock.innerHTML='<h2 id="session-lock-title">Verificando sua sessão</h2><p role="status"></p><button type="button" class="secondary">Tentar novamente</button>';
 document.body.append(lock);
 const retry=lock.querySelector('button'), status=lock.querySelector('[role=status]');
 lock.addEventListener('cancel',e=>e.preventDefault());
 retry.onclick=()=>check(true);

 function cover(message){
  if(!tag)return;
  document.documentElement.setAttribute('data-session-locked','');
  status.textContent=message;
  retry.disabled=!navigator.onLine||!!checking;
  if(!lock.open)lock.showModal();
 }
 function uncover(){
  if(lock.open)lock.close();
  document.documentElement.removeAttribute('data-session-locked');
 }
 function schedule(){
  clearTimeout(timer);
  if(tag&&!document.hidden&&navigator.onLine)timer=setTimeout(()=>check(false),intervalMs);
 }
 function end(reason,notify=false){
  const oldTag=tag;
  tag=null;epoch++;checking?.abort();checking=null;lastCheck=0;clearTimeout(timer);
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
  if(started!==epoch)throw Error('A sessão mudou.');
  if(response.status===401&&action!=='login'){
   const revoked=out?.code==='SESSION_REVOKED';
   end(revoked?'all':out?.code==='SESSION_CHANGED'?'changed':'expired',revoked);
  }
  if(!response.ok||out===null)throw Object.assign(new Error(out?.error||'Não foi possível concluir a solicitação. Tente novamente.'),{code:out?.code});
  return out;
 }
 function activate(next){
  if(typeof next!=='string'||!/^[a-f0-9]{64}$/.test(next))throw Error('Não foi possível validar a sessão. Reabra o portal.');
  if(tag!==next){epoch++;checking?.abort();checking=null;}
  tag=next;lastCheck=Date.now();
  if(document.hidden||!navigator.onLine)suspend();
  else {uncover();schedule();}
 }
 function suspend(){
  if(!tag)return;
  checking?.abort();checking=null;clearTimeout(timer);
  cover(navigator.onLine?'Confirme a sessão para voltar ao portal.':'Sem conexão. O conteúdo ficará bloqueado até a sessão ser validada.');
 }
 async function check(mask){
  if(!tag)return;
  if(!navigator.onLine||document.hidden){suspend();return;}
  if(checking)return;
  const run=new AbortController();checking=run;
  const deadline=setTimeout(()=>run.abort(),20000);
  if(mask||lock.open)cover('Aguarde enquanto o portal confirma seu acesso.');
  try{
   const result=await request('session-status',undefined,run.signal);
   if(checking!==run)return;
   if(result.sessionTag!==tag){end('changed');return;}
   lastCheck=Date.now();uncover();
  }catch{
   if(checking===run)cover('Não foi possível confirmar sua sessão. Verifique a conexão e tente novamente.');
  }finally{
   clearTimeout(deadline);
   if(checking===run){checking=null;retry.disabled=!navigator.onLine;schedule();}
  }
 }
 window.addEventListener('offline',suspend);
 window.addEventListener('online',()=>check(true));
 document.addEventListener('visibilitychange',()=>document.hidden?suspend():check(true));
 window.addEventListener('focus',()=>{if(tag&&(lock.open||Date.now()-lastCheck>2500))check(false);});
 window.addEventListener('pagehide',suspend);
 window.addEventListener('pageshow',e=>{if(e.persisted)check(true);});
 return {request,activate,end};
}
