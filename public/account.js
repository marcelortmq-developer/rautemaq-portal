const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const errorBox='<p class="error" role="alert"></p>';
const infoBox='<p class="account-status" role="status"></p>';
const passwordFields='<label>Nova senha<input name="newPassword" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label><small>Use de 12 a 128 caracteres.</small><label>Confirme a nova senha<input name="confirm" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label>';
const currentPassword='<label>Senha atual<input name="currentPassword" type="password" autocomplete="current-password" maxlength="128" required></label>';
const address=value=>'<label>Seu e-mail<input type="email" name="email" autocomplete="email" maxlength="254" value="'+esc(value)+'" required></label>';
const editor=()=>document.querySelector('#editor');
function submit(form,handle){
 form.onsubmit=async event=>{
  event.preventDefault();const button=form.querySelector('[type=submit]'),error=form.querySelector('[role=alert]');
  if(button.disabled)return;
  button.disabled=true;error.textContent='';
  try{
   const data=Object.fromEntries(new FormData(form));
   if('confirm' in data&&data.confirm!==data.newPassword)throw Error('As duas senhas devem ser iguais.');
   delete data.confirm;await handle(data);
  }catch(err){if(form.isConnected)error.textContent=err.message;}
  finally{button.disabled=false;}
 };
}
async function publicPost(action,body){
 const r=await fetch('/api/portal?action='+action,{method:'POST',credentials:'omit',cache:'no-store',
  headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const out=await r.json().catch(()=>null);
 if(!r.ok||!out)throw Error(out?.error||'Não foi possível concluir a solicitação. Tente novamente.');
 return out;
}
function done(modal,title,text,clicked,label='Voltar ao login'){
 modal('<h2>'+esc(title)+'</h2><p role="status">'+esc(text)+'</p><button type="button" class="primary full" data-finish>'+esc(label)+'</button>');
 editor().querySelector('[data-finish]').onclick=()=>{editor().close();clicked?.();};
}
export function forgotDialog(modal){
 modal('<h2>Esqueci minha senha</h2><p>Informe o e-mail que você confirmou no Rautefaq.</p><form>'+address('')+errorBox+'<button type="submit" class="primary full">Solicitar link de recuperação</button></form>');
 submit(editor().querySelector('form'),async({email})=>{
  const result=await publicPost('forgot-password',{email});done(modal,'Recuperação de senha',result.message+' Confira também a pasta de spam.');
 });
}
export function takeAccountLink(){
 const q=new URLSearchParams(location.hash.slice(1));if(!q.has('conta'))return null;
 const item={purpose:q.get('conta'),token:q.get('codigo')||''};
 history.replaceState(history.state,'',location.pathname+location.search);
 return item;
}
export function openAccountLink(modal,link,continueToPortal){
 const {purpose}=link,isLink=purpose==='link';
 if(!['link','reset','invite'].includes(purpose)||!/^[0-9a-f]{64}$/.test(link.token)){
  link.token='';done(modal,'Link inválido','Abra o link completo da mensagem ou solicite outro.');return;
 }
 const heading=isLink?'Confirmar meu e-mail':purpose==='invite'?'Ativar minha conta':'Redefinir minha senha';
 const caption=isLink?'Confirme que este endereço é seu para usá-lo na recuperação de senha.':
  purpose==='invite'?'Escolha sua primeira senha. Seu e-mail também será confirmado.':'As sessões antigas serão encerradas quando você salvar a nova senha.';
 modal('<h2>'+heading+'</h2><p>'+caption+'</p><form>'+(isLink?'':passwordFields)+errorBox+'<button type="submit" class="primary full">'+(isLink?'Confirmar e-mail':'Salvar minha senha')+'</button></form>');
 const form=editor().querySelector('form');editor().addEventListener('close',()=>{link.token='';form.reset();},{once:true});
 submit(form,async data=>{
  await publicPost('account-confirm',{purpose,token:link.token,...data});link.token='';form.reset();
  if(!form.isConnected||!editor().open)return;
  if(isLink)done(modal,'E-mail confirmado','Este endereço já pode ser usado para recuperar a sua senha.',continueToPortal,'Continuar no Rautefaq');
  else done(modal,purpose==='invite'?'Conta ativada':'Senha redefinida','Entre com seu nome de usuário e a senha que acabou de escolher.');
 });
}
export function changePasswordDialog(modal,api,onChanged){
 modal('<h2>Alterar minha senha</h2><p>Após salvar, você precisará entrar novamente nos seus dispositivos.</p><form>'+currentPassword+passwordFields+errorBox+'<button type="submit" class="primary full">Salvar nova senha</button></form>');
 const form=editor().querySelector('form');editor().addEventListener('close',()=>form.reset(),{once:true});
 submit(form,async data=>{await api('password-change',data);form.reset();onChanged();});
}
function linkForm({user,mailEnabled}){
 return '<form data-link-form>'+address(user.pendingEmail)+currentPassword+errorBox+
  '<button type="submit" class="primary full">'+(mailEnabled?'Enviar link de confirmação':'Salvar meu e-mail')+'</button></form>'+infoBox;
}
function wireLink(root,api,onSaved){
 const form=root.querySelector('[data-link-form]');
 submit(form,async data=>{
  const out=await api('email-link',data);
  if(!form.isConnected)return;
  form.elements.currentPassword.value='';root.querySelector('[role=status]').textContent=out.message;
  if(!out.sent)await onSaved?.();
 });
}
export function profileEmailDialog(modal,state,api,refresh){
 modal('<h2>Vincular meu e-mail</h2><p>'+(state.mailEnabled?'Enviaremos um link para confirmar que a caixa de entrada é sua.':'Você pode registrar o endereço agora. A recuperação só ficará disponível depois da confirmação por e-mail.')+'</p>'+linkForm(state));
 wireLink(editor(),api,refresh);
}
export function enrollment(root,state,{themeButton,api,refresh,exit,onPendingSaved}){
 const ready=state.mailEnabled;
 root.innerHTML='<main class="account-onboarding"><section class="account-card"><div class="account-brand"><img src="/logo.png" alt="Rautemaq">'+themeButton()+'</div><span class="eyebrow">SEGURANÇA DA CONTA</span><h1>Vincule seu e-mail</h1><p>'+
  esc(state.user.name)+', '+(ready?'confirme um endereço que só você acessa. Ele será usado se você esquecer a senha.':'informe o endereço que você usará para recuperar a senha. O envio de confirmação ainda está em configuração.')+'</p>'+
  linkForm(state)+'<div class="account-options">'+(ready?'<button type="button" class="secondary" data-check>Já confirmei meu e-mail</button>':'')+
  '<button type="button" class="text-button" data-exit>Sair</button></div></section></main>';
 wireLink(root,api,onPendingSaved);
 const check=root.querySelector('[data-check]');
 if(check)check.onclick=async()=>{
  check.disabled=true;try{await refresh();const message=root.querySelector('.account-card [role=status]');if(message)message.textContent='A confirmação ainda está pendente. Abra o link recebido no seu e-mail.';}
  catch(err){const message=root.querySelector('[role=status]');if(message)message.textContent=err.message;}finally{check.disabled=false;}
 };
 root.querySelector('[data-exit]').onclick=e=>exit(e.currentTarget,msg=>{root.querySelector('[role=status]').textContent=msg;});
}
