import {randomBytes} from 'node:crypto';
import {db} from './db.mjs';
import {digest,hash,verify,cleanText} from './security.mjs';

const reject=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const rpc=(name,body)=>db('rpc/portal_'+name,'POST',body,{timeoutMs:10000});
const addressPattern=/^[a-z0-9!#$%&'*+\/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+\/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
export function emailAddress(input){
 const value=cleanText(input,254).toLowerCase();
 if(!addressPattern.test(value)||value.split('@')[0].length>64)reject('Informe um e-mail válido.');
 return value;
}
function only(body,keys){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!keys.includes(k)))reject('Os dados enviados não são válidos.');
}
function newHash(value){
 if(typeof value!=='string'||value.length<12||value.length>128||!value.trim())reject('Use uma senha de 12 a 128 caracteres.');
 if(value!==value.trim())reject('Não use espaços no início ou no fim da senha.');
 return hash(value);
}
function mailConfig(){
 const gmail=(process.env.RAUTEFAQ_GMAIL_USER||'').trim().toLowerCase();
 const validGmail=/^[a-z0-9]+(?:\.[a-z0-9]+)*@gmail\.com$/.test(gmail);
 const clientId=process.env.RAUTEFAQ_GOOGLE_CLIENT_ID?.trim();
 const clientSecret=process.env.RAUTEFAQ_GOOGLE_CLIENT_SECRET?.trim();
 const refreshToken=process.env.RAUTEFAQ_GOOGLE_REFRESH_TOKEN?.trim();
 // A partially configured or revoked OAuth sender must never trigger an SMTP/Resend fallback.
 if(clientId||clientSecret||refreshToken){
  if(!validGmail||!clientId?.endsWith('.apps.googleusercontent.com')||!clientSecret||!refreshToken)return null;
  return {provider:'gmail-api',from:gmail,clientId,clientSecret,refreshToken,timeout:8000};
 }
 const pass=(process.env.RAUTEFAQ_GMAIL_APP_PASSWORD||'').trim().replace(/ /g,'');
 if(gmail||pass){
  if(!validGmail||!/^[a-z0-9]{16}$/i.test(pass))return null;
  return {provider:'gmail',from:gmail,secret:pass,timeout:8000};
 }
 const key=process.env.RESEND_API_KEY?.trim(),from=(process.env.RAUTEFAQ_EMAIL_FROM||'').trim();
 return key&&addressPattern.test(from)?{provider:'resend',from,secret:key,timeout:5000}:null;
}
export function mailReady(){return Boolean(mailConfig());}
const missingMail='O envio de e-mails ainda não foi configurado. Fale com o administrador da central.';
const unavailableMail='O serviço de e-mail não confirmou o envio. Aguarde um minuto e tente novamente.';
const publicNotice='Se este e-mail estiver confirmado em uma conta, você receberá as instruções para escolher uma nova senha.';
function ip(req){return req.headers['x-real-ip']||req.socket?.remoteAddress||'unknown';}
function limit(key){return rpc('allow_login',{p_key:digest('account-mail:'+key)});}
async function issue(purpose,email,user=null,session=null,oldHash=null){
 const token=randomBytes(32).toString('hex');
 const status=await rpc('issue_account_link',{p_purpose:purpose,p_email:email,p_digest:digest(token),p_user:user,p_session_hash:session,p_old_hash:oldHash});
 return {status,token};
}
function emailMessage(purpose,token){
 const origin=new URL(process.env.RAUTEFAQ_PUBLIC_ORIGIN||'https://rautemaq.vercel.app');
 if(origin.protocol!=='https:'||origin.username||origin.password||origin.search||origin.hash||origin.pathname!=='/')throw Error('Invalid portal origin');
 const link=origin.origin+'/#conta='+purpose+'&codigo='+token;
 const copy={
  link:['Confirme seu e-mail no Rautefaq','Confirme este endereço para poder recuperar sua senha.','30 minutos'],
  invite:['Seu convite para o Rautefaq','Confirme este endereço e escolha sua primeira senha.','24 horas'],
  reset:['Redefina sua senha do Rautefaq','Use o link para escolher sua nova senha.','30 minutos']
 }[purpose];
 return {subject:copy[0],text:copy[1]+'\n\n'+link+'\n\nO link vale por '+copy[2]+' e só pode ser usado uma vez. Se você não fez essa solicitação, ignore a mensagem.\n\nRautemaq • Central técnica'};
}
async function deliver(purpose,email,token,config=mailConfig()){
 if(!config)return false;
 try{
  const signal=AbortSignal.timeout(config.timeout),message=emailMessage(purpose,token);
  if(config.provider==='gmail-api'){
   const {sendGoogleMail}=await import('./google-mail.mjs');
   return await sendGoogleMail(config,email,message,signal);
  }
  if(config.provider==='gmail'){
   // Only load SMTP on an actual send, never on login or session checks.
   const {default:mailer}=await import('nodemailer');
   const smtp=mailer.createTransport({host:'smtp.gmail.com',port:465,secure:true,tls:{minVersion:'TLSv1.2'},
    auth:{user:config.from,pass:config.secret},disableFileAccess:true,disableUrlAccess:true});
   const result=await smtp.sendMail({from:{name:'Rautefaq',address:config.from},to:{address:email,name:''},...message,signal});
   return result.accepted?.includes(email)===true;
  }
  const result=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'error',
   headers:{Authorization:'Bearer '+config.secret,'Content-Type':'application/json','Idempotency-Key':digest(token)},
   body:JSON.stringify({from:config.from,to:[email],...message}),signal});
  const accepted=result.ok&&typeof (await result.json()).id==='string';
  if(!accepted){await result.body?.cancel().catch(()=>{});console.error('Account email not accepted',{purpose,status:result.status});}
  return accepted;
 }catch{console.error('Account email transport unavailable',{purpose,provider:config.provider});return false;}
}
export async function sendInvite(user){
 if(!mailReady())return {sent:false,message:'Convite pendente. Configure o remetente e use “Reenviar convite”.'};
 const {status,token}=await issue('invite',user.email,user.id);
 if(status==='cooldown')return {sent:false,message:'Aguarde um minuto antes de reenviar o convite.'};
 if(status!=='issued')reject('Não existe convite pendente para esta conta.',409);
 const sent=await deliver('invite',user.email,token);
 return {sent,message:sent?'Convite enviado. O técnico escolherá a própria senha.':unavailableMail};
}
export async function forgotPassword(req,body){
 only(body,['email']);const email=emailAddress(body.email);
 // Configuration and IP throttling apply equally to registered and unknown addresses.
 const config=mailConfig();if(!config)reject(missingMail,503);
 if(!await limit('forgot-ip:'+ip(req)))reject('Muitas solicitações. Aguarde 15 minutos.',429);
 const allowed=await limit('forgot-address:'+email);
 const {status,token}=allowed?await issue('reset',email):{status:'limited'};
 // Keep the same public response window whether the address exists or not.
 await Promise.all([new Promise(done=>setTimeout(done,config.timeout+200)),status==='issued'?deliver('reset',email,token,config):null]);
 return {message:publicNotice};
}
export async function finishLink(req,body){
 only(body,['purpose','token','newPassword']);
 const {token,purpose}=body;
 if(!['link','reset','invite'].includes(purpose)||typeof token!=='string'||!/^[0-9a-f]{64}$/.test(token))reject('O link é inválido ou expirou. Solicite outro.');
 if(!await limit('finish-ip:'+ip(req)))reject('Muitas solicitações. Aguarde 15 minutos.',429);
 if(purpose==='link'&&Object.hasOwn(body,'newPassword'))reject('Este link serve apenas para confirmar o e-mail.');
 const ok=await rpc('consume_account_link',{p_purpose:purpose,p_digest:digest(token),p_new_hash:purpose==='link'?null:newHash(body.newPassword)});
 if(ok!==true)reject('O link expirou, já foi usado ou não está mais disponível. Solicite outro.');
 return {ok:true};
}
export async function accountAction(action,req,body,user,sessionHash){
 only(body,action==='password-change'?['currentPassword','newPassword']:['currentPassword','email']);
 if(!await limit('reauth:'+user.id+':'+ip(req)))reject('Muitas tentativas. Aguarde 15 minutos.',429);
 if(!verify(cleanText(body.currentPassword,128),user.password_hash))reject('A senha atual não confere.',400);
 if(action==='password-change'){
  if(body.newPassword===body.currentPassword.trim())reject('Escolha uma senha diferente da atual.');
  const ok=await rpc('change_my_password',{p_session_hash:sessionHash,p_old_hash:user.password_hash,p_new_hash:newHash(body.newPassword)});
  if(ok!==true)reject('A sessão ou a senha mudou. Entre novamente.',409);
  return {ok:true};
 }
 if(user.email_verified_at)reject('Sua conta já tem um e-mail confirmado.',409);
 const email=emailAddress(body.email),{token,status}=await issue('link',email,user.id,sessionHash,user.password_hash);
 if(status==='cooldown')reject('Aguarde um minuto antes de solicitar outro e-mail.',429);
 if(status!=='issued')reject('Não foi possível vincular esse endereço à sua conta.',409);
 if(!mailReady())return {ok:true,sent:false,message:'Endereço salvo como pendente. A confirmação poderá ser enviada quando o remetente estiver configurado.'};
 if(!await deliver('link',email,token))reject(unavailableMail,503);
 return {ok:true,sent:true,message:'Enviamos o link. Confira sua caixa de entrada e a pasta de spam.'};
}
