const temporaryStatuses=new Set([502,503,504,520,521,522,523,524,544]);
const tlsStatuses=new Set([525,526]);
const unavailable=(tls=false)=>Object.assign(new Error(tls
 ?'O portal não conseguiu estabelecer uma conexão segura com o serviço de dados. Aguarde alguns instantes e tente novamente.'
 :'O serviço de dados está temporariamente indisponível. Aguarde alguns instantes e tente novamente.'),{status:503,code:'DATA_UNAVAILABLE'});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

export async function db(path,method='GET',body,{timeoutMs=5000,retryReads=true}={}){
 const base=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!base||!key)throw Object.assign(new Error('O serviço não está configurado. Contate o administrador.'),{status:503});
 // Only retry reads: a failed response does not mean a write was not committed.
 const attempts=method==='GET'&&retryReads?3:1;
 for(let attempt=0;attempt<attempts;attempt++){
  let r;
  try{
   r=await fetch(base+'/rest/v1/'+path,{method,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(timeoutMs)});
  }catch(error){
   console.error('Database request unavailable',{method,resource:path.split('?')[0],attempt:attempt+1,reason:error.name,code:error.cause?.code,timeoutMs});
   if(attempt+1<attempts){await delay(250*2**attempt);continue;}
   throw unavailable();
  }
  if(!r.ok){
   console.error('Database request failed',{status:r.status,method,resource:path.split('?')[0],attempt:attempt+1});
   const tls=tlsStatuses.has(r.status),temporary=tls||temporaryStatuses.has(r.status);
   await r.body?.cancel();
   // A brief edge failure may clear on one new read. Never relax TLS or replay a write.
   if(temporary&&attempt+1<attempts&&(!tls||attempt===0)){await delay(250*2**attempt);continue;}
   if(temporary)throw unavailable(tls);
   throw new Error('Não foi possível salvar ou carregar os dados.');
  }
  try{return r.status===204?null:await r.json();}
  catch{
   console.error('Database response incomplete',{method,resource:path.split('?')[0],attempt:attempt+1});
   if(attempt+1<attempts){await delay(250*2**attempt);continue;}
   throw unavailable();
  }
 }
}

let availability;
export function loginDataAvailable(){
 // Test the same API and table as login, without selecting a single user or accepting input.
 // Concurrent checks share one read; successes and failures are kept briefly per instance.
 if(!availability||Date.now()>=availability.until){
  const result=db('portal_users?select=id&limit=0','GET',undefined,{retryReads:false})
   .then(rows=>Array.isArray(rows)&&rows.length===0,()=>false);
  availability={until:Date.now()+15000,result};
 }
 return availability.result;
}
export async function storage(path,method,body,contentType='application/json'){
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 const r=await fetch(process.env.SUPABASE_URL+'/storage/v1/'+path,{method,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':contentType},body});
 if(!r.ok)throw new Error('Não foi possível acessar o arquivo.');return r.json();
}
export async function readPortalFile(parts){
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 const resource=parts.map(encodeURIComponent).join('/');
 const r=await fetch(process.env.SUPABASE_URL+'/storage/v1/object/authenticated/portal/'+resource,{
  headers:{apikey:key,Authorization:'Bearer '+key},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)
 });
 if(!r.ok){await r.body?.cancel();throw Object.assign(new Error('Não foi possível abrir o arquivo.'),{status:r.status===404?404:502});}
 return r;
}
