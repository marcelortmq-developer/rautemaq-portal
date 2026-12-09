import {randomBytes,randomUUID} from 'node:crypto';
import {db,storage,readPortalFile,loginDataAvailable} from '../server/db.mjs';
import {verify,digest,cleanText,url} from '../server/security.mjs';
import {emailAddress,mailReady,sendInvite,forgotPassword,finishLink,accountAction} from '../server/account-mail.mjs';
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const safe=u=>({id:u.id,username:u.username,name:u.name,is_admin:u.is_admin,avatar:u.avatar});
const id=v=>{if(!/^[0-9a-f-]{36}$/.test(v||''))fail('Identificador inválido.');return v;};
const admin=u=>{if(!u.is_admin||!['vitor','marcelo'].includes(u.username))fail('Acesso exclusivo aos administradores.',403);};
const allowed=['notes','faq','versions','tax','files','drive'];
const clearSessionCookie=res=>res.setHeader('Set-Cookie',`session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${process.env.VERCEL?'; Secure':''}`);
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('Vary','Cookie');
 try{
 const q=new URL(req.url,'http://local').searchParams,action=q.get('action')||'state',method=req.method;
 if(!['GET','POST'].includes(method))fail('Método não permitido.',405);
 if(method==='POST'&&req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)fail('Origem inválida.',403);
 const b=req.body||{};
 if(action==='forgot-password'||action==='account-confirm'){
  if(method!=='POST')fail('Método não permitido.',405);
  if([...q.keys()].some(k=>k!=='action'))fail('Envie os dados apenas no formulário.');
  return res.status(action==='forgot-password'?202:200).json(action==='forgot-password'?await forgotPassword(req,b):await finishLink(req,b));
 }
 if(action==='availability'){
  if(method!=='GET')fail('Método não permitido.',405);
  const available=await loginDataAvailable();
  if(!available)res.setHeader('Retry-After','15');
  return res.status(available?200:503).json({available});
 }
 if(action==='login'&&method==='POST'){
 const username=cleanText(b.username,40).toLowerCase();if(!/^[a-z0-9_]{2,40}$/.test(username))fail('Usuário ou senha incorretos.',401);
 const password=cleanText(b.password,128);
 const ip=req.headers['x-real-ip']||req.socket?.remoteAddress||'unknown';
 // Establish the connection with a retryable read; never retry login writes.
 const [u]=await db('portal_users?username=eq.'+username);
 const limit=await db('rpc/portal_allow_login','POST',{p_key:digest(ip+':'+username)},{timeoutMs:15000});if(!limit)fail('Muitas tentativas. Aguarde 15 minutos.',429);
 if(!u||u.invite_pending||!verify(password,u.password_hash))fail('Usuário ou senha incorretos.',401);
 const token=randomBytes(32).toString('hex');
 const opened=await db('rpc/portal_open_user_session','POST',{p_user:u.id,p_old_hash:u.password_hash,p_token_hash:digest(token)},{timeoutMs:15000});
 if(opened!==true)fail('O acesso mudou. Entre novamente.',401);
 res.setHeader('Set-Cookie',`session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400${process.env.VERCEL?'; Secure':''}`);return res.json({user:safe(u)});
 }
 const token=(req.headers.cookie||'').match(/(?:^|;\s*)session=([a-f0-9]{64})(?=;|$)/)?.[1];if(!token)fail('Entre para continuar.',401);
 const tokenHash=digest(token);
 // A non-credential tag binds an open tab to its original session if a sibling tab switches accounts.
 const sessionTag=digest('rautefaq-ui:'+token),expectedTag=req.headers['x-portal-session'];
 if(expectedTag!==undefined&&expectedTag!==sessionTag)return res.status(401).json({code:'SESSION_CHANGED',error:'A sessão deste navegador mudou. Entre novamente.'});
 const [session]=await db('portal_sessions?select=user_id,email_setup_required&token_hash=eq.'+tokenHash+'&expires_at=gt.'+encodeURIComponent(new Date().toISOString()));
 if(!session)return res.status(401).json({code:'SESSION_EXPIRED',error:'Sessão expirada. Entre novamente.'});
 // A detached session is only a revocation notice until its original expiry. It has no principal.
 if(session.user_id===null)return res.status(401).json({code:'SESSION_REVOKED',error:'Sessão encerrada.'});
 if(!session.user_id)fail('Sessão inválida. Entre novamente.',401);
 if(action==='session-status'&&method==='GET')return res.json({sessionTag});
 if(action==='logout-all'){
  if(method!=='POST')fail('Método não permitido.',405);
  if(expectedTag!==sessionTag)fail('Reabra o perfil antes de encerrar as sessões.',403);
  if(Object.keys(b).length||[...q.keys()].some(k=>k!=='action'))fail('Esta ação não aceita um usuário de destino.');
  // One atomic update. The owner comes exclusively from the validated HttpOnly cookie.
  const changed=await db('portal_sessions?select=user_id&user_id=eq.'+id(session.user_id)+'&expires_at=gt.'+encodeURIComponent(new Date().toISOString()),'PATCH',{user_id:null},{timeoutMs:15000});
  if(!Array.isArray(changed)||!changed.length||!changed.every(row=>row.user_id===null))fail('Não foi possível confirmar o encerramento das sessões.',409);
  clearSessionCookie(res);return res.json({ok:true});
 }
 if(action==='logout'&&method==='POST'){
  await db('portal_sessions?token_hash=eq.'+tokenHash,'DELETE');
  clearSessionCookie(res);return res.json({ok:true});
 }
 const [u]=await db('portal_users?id=eq.'+session.user_id);if(!u)fail('Usuário não encontrado.',401);
 if(action==='password-change'||action==='email-link'){
  if(method!=='POST')fail('Método não permitido.',405);
  if(expectedTag!==sessionTag||[...q.keys()].some(k=>k!=='action'))fail('Reabra seu perfil antes de continuar.',403);
  const result=await accountAction(action,req,b,u,tokenHash);
  if(action==='password-change')clearSessionCookie(res);
  return res.json(result);
 }
 const needsEmail=session.email_setup_required&&!u.email_verified_at,enabled=mailReady();
 let pendingEmail=null;
 if(!u.email_verified_at&&(action==='state'||(needsEmail&&!enabled))){
  const [pending]=await db('portal_account_links?select=email&user_id=eq.'+u.id+'&purpose=eq.link&limit=1');
  pendingEmail=pending?.email||null;
 }
 const emailSetup=needsEmail?(enabled?'required':pendingEmail?'pending':'collect'):null;
 const restricted=emailSetup==='required'||emailSetup==='collect';
 if(action==='state'&&method==='GET'){
 const self={...safe(u),verifiedEmail:u.email_verified_at?u.email:null,pendingEmail};
 if(restricted)return res.json({user:self,emailSetup,mailEnabled:enabled,items:[],sessionTag});
 const [items,settings]=await Promise.all([db('portal_items?or=(kind.neq.notes,owner_id.eq.'+u.id+')&order=created_at.desc'),db('portal_settings?id=eq.1')]);return res.json({user:self,emailSetup,mailEnabled:enabled,items,currentTax:settings[0]?.current_tax,sessionTag});
 }
 if(restricted)fail(enabled?'Confirme seu e-mail antes de acessar a central.':'Vincule seu e-mail antes de acessar a central.',403);
 if(action==='users'&&method==='GET'){admin(u);return res.json(await db('portal_users?select=id,username,name,is_admin,avatar,invite_pending&order=name'));}
 if(action==='file'&&method==='GET'){
 const path=q.get('path')||'',parts=path.split('/');
 if(!path||parts.some(p=>!p||p==='.'||p==='..'||/[\\\u0000-\u001f]/u.test(p)))fail('Arquivo não encontrado.',404);
 const items=await db('portal_items?select=kind,owner_id&file_path=eq.'+encodeURIComponent(path));const users=await db('portal_users?select=id&avatar=eq.'+encodeURIComponent(path));
 if(!items.some(i=>i.kind!=='notes'||i.owner_id===u.id)&&!users.length)fail('Arquivo não encontrado.',404);
 // Keep the storage credential server-side. Every subsequent download must pass the session gate.
 const file=await readPortalFile(parts);
 const type=(file.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase();
 const inline=['image/png','image/jpeg','image/webp'].includes(type)&&!items.some(i=>i.kind==='files');
 const bytes=Buffer.from(await file.arrayBuffer());
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Content-Security-Policy',"sandbox; default-src 'none'");
 res.setHeader('Content-Type',inline?type:'application/octet-stream');
 res.setHeader('Content-Disposition',(inline?'inline':'attachment')+'; filename="'+parts.at(-1).replace(/[^a-zA-Z0-9._-]/g,'_')+'"');
 return res.end(bytes);
 }
 if(method!=='POST')fail('Ação inválida.',404);

 if(action==='note-layout'){
  const noteId=id(b.id),mode=b.mode;
  if(!['desktop','mobile'].includes(mode))fail('Tipo de tela inválido.');
  const [note]=await db('portal_items?id=eq.'+noteId+'&kind=eq.notes&owner_id=eq.'+u.id);
  if(!note)fail('Anotação não encontrada.',404);
  const layout=b.layout;
  if(layout!==null){
   if(!layout||typeof layout!=='object')fail('Layout inválido.');
   for(const key of ['position_x','position_y','width','height'])if(!Number.isFinite(layout[key])||!Number.isInteger(layout[key]))fail('Coordenadas inválidas.');
   if(layout.position_x<0||layout.position_y<0||layout.width<220||layout.height<160||layout.width>5000||layout.height>3000||layout.position_x+layout.width>5000||layout.position_y+layout.height>100000)fail('Layout fora dos limites.');
  }
  const clean=layout===null?null:Object.fromEntries(['position_x','position_y','width','height'].map(k=>[k,layout[k]]));
  await db('portal_items?id=eq.'+noteId+'&kind=eq.notes&owner_id=eq.'+u.id,'PATCH',{['layout_'+mode]:clean});
  return res.json({ok:true});
 }

 if(action==='user-save'){
 admin(u);
 if(Object.keys(b).some(k=>!(b.id?['id','username','name']:['username','name','email']).includes(k)))fail('Somente o titular pode definir a senha ou vincular seu e-mail.',403);
 const username=cleanText(b.username,40).toLowerCase(),name=cleanText(b.name,100);if(!/^[a-z0-9_]{2,40}$/.test(username)||!name)fail('Nome ou usuário inválido.');
 let old;if(b.id){[old]=await db('portal_users?id=eq.'+id(b.id));if(!old)fail('Usuário não encontrado.',404);if(old.is_admin&&username!==old.username)fail('O login dos administradores é fixo.');}
 if(old){await db('portal_users?id=eq.'+old.id,'PATCH',{username,name});return res.json({ok:true,message:'Usuário atualizado.'});}
 if(['vitor','marcelo'].includes(username))fail('Login reservado.');
 const email=emailAddress(b.email);
 const [duplicate]=await db('portal_users?select=id&or=(username.eq.'+username+',email.eq.'+encodeURIComponent(email)+')&limit=1');
 if(duplicate)fail('Este usuário ou e-mail já está cadastrado.',409);
 const [created]=await db('portal_users?select=id,email','POST',{username,name,email,invite_pending:true});
 let delivery;try{delivery=await sendInvite(created);}catch{delivery={sent:false,message:'Usuário cadastrado. Não foi possível enviar o convite; use “Reenviar convite”.'};}
 return res.status(201).json({ok:true,...delivery});
 }
 if(action==='invite-resend'){
  admin(u);if(Object.keys(b).some(k=>k!=='id'))fail('O convite só pode ser reenviado ao endereço cadastrado.',403);
  const [invited]=await db('portal_users?select=id,email,invite_pending&id=eq.'+id(b.id));
  if(!invited?.invite_pending)fail('Não existe convite pendente para esta conta.',409);
  return res.json(await sendInvite(invited));
 }
 if(action==='user-delete'){admin(u);const [old]=await db('portal_users?id=eq.'+id(b.id));if(!old||old.is_admin)fail('Os administradores iniciais não podem ser excluídos.');await db('portal_users?id=eq.'+old.id,'DELETE');return res.json({ok:true});}
 if(action==='upload'){
 const type=cleanText(b.type,100),name=cleanText(b.name,200);if(!['avatar','faq','tax','files'].includes(b.kind))fail('Destino inválido.');
 if(b.kind!=='files'&&!['image/png','image/jpeg','image/webp'].includes(type))fail('Use uma imagem PNG, JPG ou WebP.');
 if(typeof b.data!=='string'||b.data.length>2800000)fail('O limite é 2 MB.');const bytes=Buffer.from(b.data,'base64');if(bytes.length>2097152||!bytes.length)fail('Arquivo vazio ou maior que 2 MB.');
 const path=u.id+'/'+randomUUID()+'/'+name.replace(/[^a-zA-Z0-9._-]/g,'_');await storage('object/portal/'+path,'POST',bytes,type);
 if(b.kind==='avatar')await db('portal_users?id=eq.'+u.id,'PATCH',{avatar:path});return res.json({path});
 }
 if(action==='save'){
 if(!allowed.includes(b.kind))fail('Seção inválida.');let old;if(b.id){[old]=await db('portal_items?id=eq.'+id(b.id));if(!old||old.kind!==b.kind||(old.kind==='notes'&&old.owner_id!==u.id))fail('Registro não encontrado.',404);}
 const data={kind:b.kind,title:cleanText(b.title,180),content:cleanText(b.content||'',30000),url:b.url?url(b.url):'',color:(['lime','yellow','blue','pink'].includes(b.color)||/^#[0-9a-f]{6}$/i.test(b.color||''))?b.color:'lime',file_path:cleanText(b.file_path||'',500),owner_id:b.kind==='notes'?u.id:null};
 if(!data.title)fail('Informe um título.');if(['versions','drive'].includes(b.kind)&&!data.url)fail('Informe o link.');if(['files','tax'].includes(b.kind)&&!data.file_path)fail('Selecione um arquivo.');
 if(data.file_path&&data.file_path!==old?.file_path&&!data.file_path.startsWith(u.id+'/'))fail('Arquivo inválido.',403);
 return res.json(await db('portal_items'+(old?'?id=eq.'+old.id:''),old?'PATCH':'POST',data));
 }
 if(action==='delete'){const [item]=await db('portal_items?id=eq.'+id(b.id));if(!item||(item.kind==='notes'&&item.owner_id!==u.id))fail('Registro não encontrado.',404);await db('portal_items?id=eq.'+item.id,'DELETE');return res.json({ok:true});}
 if(action==='tax-current'){const [item]=await db('portal_items?id=eq.'+id(b.id)+'&kind=eq.tax');if(!item)fail('Tabela não encontrada.',404);await db('portal_settings?id=eq.1','PATCH',{current_tax:item.id});return res.json({ok:true});}
 fail('Ação não encontrada.',404);
 }catch(e){
  if(e.code==='DATA_UNAVAILABLE'){
   res.setHeader('Retry-After','15');
   return res.status(503).json({error:e.message,code:e.code});
  }
  res.status(e.status||500).json({error:e.status?e.message:'Não foi possível concluir a operação. Tente novamente em instantes. Se o problema persistir, contate o administrador.'});
 }
}
