import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/portal.js';
import {digest,hash,verify} from '../server/security.mjs';
import {mailReady,sendInvite} from '../server/account-mail.mjs';

test('password ownership, account enrollment and invitations at the portal API',async t=>{
 process.env.SUPABASE_URL='https://data.invalid';process.env.SUPABASE_SERVICE_ROLE_KEY='test';
 delete process.env.RAUTEFAQ_GMAIL_USER;delete process.env.RAUTEFAQ_GMAIL_APP_PASSWORD;
 delete process.env.RESEND_API_KEY;delete process.env.RAUTEFAQ_EMAIL_FROM;
 const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',cookie='a'.repeat(64);
 const me={id,name:'Admin',username:'marcelo',is_admin:true,password_hash:hash('old-password'),email_verified_at:null};
 let setup=false,pending=null,link,change,mail,created;const paths=[];
 t.mock.method(globalThis,'fetch',async(input,init)=>{
  const url=new URL(input),path=url.pathname.split('/').at(-1),body=init.body?JSON.parse(init.body):{};
  paths.push(path);
  if(url.hostname==='api.resend.com'){mail=body;return Response.json({id:'test-only'});}
  assert.equal(url.hostname,'data.invalid');
  if(path==='portal_sessions')return Response.json([{user_id:id,email_setup_required:setup}]);
  if(path==='portal_users'){
   if(init.method==='POST'){created=body;return Response.json([{id:other,email:body.email}]);}
   return Response.json(url.searchParams.has('or')?[]:[me]);
  }
  if(path==='portal_account_links')return Response.json(pending?[{email:pending}]:[]);
  if(path==='portal_allow_login')return Response.json(true);
  if(path==='portal_change_my_password'){change=body;return Response.json(true);}
  if(path==='portal_issue_account_link'){link=body;pending=body.p_email;return Response.json('issued');}
  if(path==='portal_consume_account_link')return Response.json(body.p_digest===link.p_digest&&body.p_purpose===link.p_purpose);
  if(['portal_items','portal_settings'].includes(path))return Response.json([]);
  assert.fail('unexpected request: '+path);
 });
 async function call(action,body,auth=true){
  const headers=auth?{cookie:'session='+cookie,'x-portal-session':digest('rautefaq-ui:'+cookie)}:{};
  const res={statusCode:200,headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.statusCode=n;return this;},json(out){this.out=out;}};
  await handler({url:'/api/portal?action='+action,method:body===undefined?'GET':'POST',headers,body},res);return res;
 }
 assert.equal((await call('user-save',{id:other,username:'tech',name:'Tech',password:'new'})).statusCode,403);
 assert.equal((await call('user-save',{id:other,username:'tech',name:'Tech',email:'other@example.org'})).statusCode,403);
 assert.equal((await call('password-change',{id:other,currentPassword:'old-password',newPassword:'a new password here'})).statusCode,400);
 assert.equal((await call('password-change',{currentPassword:'wrong',newPassword:'a new password here'})).statusCode,400);
 const changed=await call('password-change',{currentPassword:'old-password',newPassword:'a new password here'});
 assert.equal(changed.out.ok,true);assert.equal(change.p_session_hash,digest(cookie));assert.ok(verify('a new password here',change.p_new_hash));
 assert.equal((await call('forgot-password',{email:'nobody@example.org'},false)).statusCode,503);
 setup=true;paths.length=0;assert.equal((await call('state')).out.emailSetup,'collect');
 assert.ok(!paths.includes('portal_items'));assert.equal((await call('file')).statusCode,403);
 assert.equal((await call('email-link',{currentPassword:'old-password',email:'Tech+One@Example.org'})).out.sent,false);
 assert.equal(link.p_email,'tech+one@example.org');assert.equal(link.p_user,id);assert.equal(link.p_session_hash,digest(cookie));
 assert.equal((await call('state')).out.emailSetup,'pending');
 process.env.RESEND_API_KEY='fake';process.env.RAUTEFAQ_EMAIL_FROM='portal@example.org';
 assert.equal((await call('state')).out.emailSetup,'required');
 assert.equal((await call('email-link',{currentPassword:'old-password',email:'tech@example.org'})).out.sent,true);
 assert.deepEqual(mail.to,['tech@example.org']);const token=mail.text.match(/codigo=([0-9a-f]{64})/)[1];
 assert.equal(link.p_digest,digest(token));assert.ok(!JSON.stringify(link).includes(token));
 assert.equal((await call('account-confirm',{purpose:'reset',token,newPassword:'another new password'},false)).statusCode,400);
 assert.equal((await call('account-confirm',{purpose:'link',token},false)).out.ok,true);
 setup=false;
 const invite=await call('user-save',{username:'tech',name:'Tech',email:'new@example.org'});
 assert.equal(invite.statusCode,201);assert.equal(invite.out.sent,true);assert.equal(created.invite_pending,true);
 assert.equal(created.password_hash,undefined);assert.equal(link.p_purpose,'invite');assert.deepEqual(mail.to,['new@example.org']);
});

test('dedicated Gmail delivers the invitation to its owner and never falls back to Resend',async t=>{
 const {default:mailer}=await import('nodemailer');
 process.env.SUPABASE_URL='https://data.invalid';process.env.SUPABASE_SERVICE_ROLE_KEY='test';
 process.env.RESEND_API_KEY='unused';process.env.RAUTEFAQ_EMAIL_FROM='unused@example.org';
 process.env.RAUTEFAQ_GMAIL_USER=' Test.Sender@gmail.com ';delete process.env.RAUTEFAQ_GMAIL_APP_PASSWORD;
 const tech={id:'11111111-1111-4111-8111-111111111111',email:'technician@example.org'};
 const requests=[];let issuedHash,message,options,accept=true;
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  requests.push(url);assert.equal(url,'https://data.invalid/rest/v1/rpc/portal_issue_account_link');
  issuedHash=JSON.parse(init.body).p_digest;return Response.json('issued');
 });
 t.mock.method(mailer,'createTransport',opts=>{options=opts;return {sendMail:async msg=>{
  message=msg;return {accepted:accept?[msg.to.address]:[]};
 }};});
 assert.equal(mailReady(),false);assert.equal((await sendInvite(tech)).sent,false);assert.equal(requests.length,0);
 process.env.RAUTEFAQ_GMAIL_APP_PASSWORD='abcd efgh ijkl mnop';assert.equal(mailReady(),true);
 assert.equal((await sendInvite(tech)).sent,true);assert.equal(options.host,'smtp.gmail.com');assert.equal(options.secure,true);
 assert.equal(message.from.address,'test.sender@gmail.com');assert.equal(message.to.address,tech.email);
 assert.ok(message.signal instanceof AbortSignal);assert.equal(digest(message.text.match(/#conta=invite&codigo=([0-9a-f]{64})/)[1]),issuedHash);
 accept=false;assert.equal((await sendInvite(tech)).sent,false);assert.equal(requests.length,2);
});
