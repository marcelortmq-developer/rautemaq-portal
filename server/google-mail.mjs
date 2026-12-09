import MailComposer from 'nodemailer/lib/mail-composer';

const sendScope='https://www.googleapis.com/auth/gmail.send';
const tokenUrl='https://oauth2.googleapis.com/token';
const sendUrl='https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

// Never log the request, Google response body, recipient, link, or credentials.
async function googlePost(stage,url,init){
 const response=await fetch(url,{...init,method:'POST',redirect:'error',cache:'no-store'});
 if(response.ok)return response.json();
 await response.body?.cancel().catch(()=>{});
 console.error('Gmail request not accepted',{stage,status:response.status});
 return null;
}

export async function sendGoogleMail(config,recipient,message,signal){
 const token=await googlePost('authorize',tokenUrl,{
  signal,body:new URLSearchParams({grant_type:'refresh_token',client_id:config.clientId,
   client_secret:config.clientSecret,refresh_token:config.refreshToken})
 });
 if(token?.token_type?.toLowerCase()!=='bearer'||typeof token.access_token!=='string'||!token.access_token)return false;
 // Google may omit an unchanged scope on refresh. If reported, accept only send permission.
 if(token.scope!==undefined&&token.scope.trim()!==sendScope){
  console.error('Gmail permission does not match send-only configuration');return false;
 }
 const raw=await new MailComposer({from:{name:'Rautefaq',address:config.from},to:{name:'',address:recipient},
  subject:message.subject,text:message.text,disableFileAccess:true,disableUrlAccess:true}).compile().build();
 // Use the same deadline for both calls; never replay an ambiguous delivery.
 const accepted=await googlePost('send',sendUrl,{signal,
  headers:{Authorization:'Bearer '+token.access_token,'Content-Type':'application/json'},
  body:JSON.stringify({raw:raw.toString('base64url')})
 });
 return typeof accepted?.id==='string'&&Boolean(accepted.id.trim());
}
