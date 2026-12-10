import {createSessionGuard} from './session-guard.js';
import {forgotDialog,takeAccountLink,openAccountLink,changePasswordDialog,profileEmailDialog,enrollment} from './account.js';

const themeLogo = `<span class="theme-logo" role="img" aria-label="Rautemaq">
 <img class="theme-logo-light" src="/brand/rautemaq-claro.png" width="600" height="200" alt="">
 <img class="theme-logo-dark" src="/brand/rautemaq-escuro.png" width="600" height="200" alt="">
</span>`;

function themeButton(){
 const dark=document.documentElement.dataset.theme==='dark';
 return `<button type="button" class="theme-toggle secondary" data-theme-toggle aria-label="Ativar modo ${dark?'claro':'escuro'}" title="Ativar modo ${dark?'claro':'escuro'}"><span aria-hidden="true">${dark?'☀':'☾'}</span><span class="theme-label">Modo ${dark?'claro':'escuro'}</span></button>`;
}
document.addEventListener('click',event=>{
 if(!event.target.closest('[data-theme-toggle]'))return;
 const next=document.documentElement.dataset.theme==='dark'?'light':'dark';
 document.documentElement.dataset.theme=next;
 try{localStorage.setItem('rautefaq-theme',next);}catch{}
 document.querySelectorAll('[data-theme-toggle]').forEach(button=>{button.outerHTML=themeButton();});
});
function normalizeLink(v){
 const raw=String(v??'').trim();
 try{
  if(!raw||/[\s\\]/.test(raw))throw 0;
  const hasScheme=/^[a-z][a-z0-9+.-]*:/i.test(raw);
  const value=raw.startsWith('//')?'https:'+raw:hasScheme?raw:'https://'+raw;
  const u=new URL(value);
  if(!['https:','http:'].includes(u.protocol)||!u.hostname.includes('.')||u.username||u.password)throw 0;
  return u.href;
 }catch{throw Object.assign(new Error('Informe um endereço válido, como https://site.com/arquivo ou www.site.com/arquivo.'),{status:400});}
}
const $=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={expand:'M8 3H3v5 M16 3h5v5 M3 16v5h5 M21 16v5h-5',home:'M3 10 12 3l9 7v11h-6v-7H9v7H3z',notes:'M4 3h16v12l-6 6H4z M14 21v-6h6',faq:'M9 8a3 3 0 0 1 6 0c0 2-3 2-3 5 M12 17h.01 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',versions:'M12 3v12m-5-5 5 5 5-5 M4 16v5h16v-5',tax:'M3 4h18v16H3z M3 9h18 M8 9v11 M15 9v11',files:'M3 7V4h6l3 3h9v13H3z',users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M13 3a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-4 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',plus:'M12 5v14 M5 12h14',search:'M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',copy:'M8 8h13v13H8z M16 8V3H3v13h5',edit:'m15 4 5 5 M3 21l5-1L21 7l-5-5L3 15z',trash:'M3 6h18 M5 6l1 15h12l1-15 M9 6V3h6v3',out:'M9 4H3v16h6 M9 12h12m-5-5 5 5-5 5',arrow:'M5 12h14m-5-5 5 5-5 5',lock:'M5 10h14v11H5z M8 10V6a4 4 0 0 1 8 0v4',menu:'M4 6h16 M4 12h16 M4 18h16',link:'m9 15 6-6 M8 17l-2 2a4 4 0 0 1-6-6l5-5 M16 7l2-2a4 4 0 0 1 6 6l-5 5'};
paths.devices='M3 4h14v11H3z M6 19h8 M10 15v4 M16 9h6v12h-6z M18.5 18.5h1';
const icon=n=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[n]||paths.files}"/></svg>`;
let state={items:[]},page='home',query='',users=[],demo=false;
const labels={home:'Visão geral',notes:'Minhas anotações',faq:'Base de conhecimento',versions:'Versões do sistema',tax:'Tabelas fiscais',files:'Instalação',users:'Usuários'};
const fileUrl=p=>'/api/portal?action=file&path='+encodeURIComponent(p);
function toast(text){$('#toast').textContent=text;$('#toast').classList.add('show');setTimeout(()=>$('#toast').classList.remove('show'),4000);}
const guard=createSessionGuard(reason=>{
 noteBoardObserver?.disconnect();noteBoardObserver=null;organizingNotes=false;
 state={items:[]};users=[];page='home';query='';demo=false;
 const confirmation=$('#logout-confirm');if(confirmation?.open)confirmation.close();confirmation?.remove();
 const editor=$('#editor');if(editor.open)editor.close();editor.replaceChildren();editor.classList.remove('note-view');
 document.body.style.overflow='';$('#toast').replaceChildren();$('#toast').classList.remove('show');
 login(reason);
});
async function api(action,data){if(demo)throw Error('A prévia é somente leitura. Conecte o Supabase para salvar.');return guard.request(action,data);}
async function refresh(){const next=await api('state');guard.activate(next.sessionTag);state=next;render();}
const loginFieldIcons = {
 username: `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<circle class="head" cx="20" cy="13.5" r="5.3"/>
<path d="M10 30v-2c0-10 20-10 20 0v2"/>
<g class="wave" stroke-width="1.4"><path d="M28 26l3-7c.5-1 2-1 2 .5l-.5 3.5 2-5c.4-1 2-.7 2.1.3l-1 5 1.7-2.5c.7-.8 1.8-.1 1.5.9l-1 4.5c-.9 4-5 5-7.5 2.5Z"/><path d="M32 14l-1-2m6 3 2-2"/></g>
</svg>`,
 password: `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<path class="shackle" d="M14 18v-5.5a6 6 0 0 1 12 0V18"/>
<g class="lockbody"><rect x="10.5" y="18" width="19" height="15" rx="3.5"/><circle cx="20" cy="24" r="1.7"/><path d="M20 26v3"/></g>
<g class="spark" stroke-width="1.6"><path d="M31 8l3-3M34 13h4M9 8 6 5M6 13H2"/></g>
</svg>`
};

function bindLoginFieldMotion(form){
 for(const field of form.querySelectorAll('.input-icon')){
  const input=field.querySelector('input');
  const replay=()=>{
   field.classList.remove('play');
   void field.offsetWidth; // Restart the same keyframes even when the field is already focused.
   field.classList.add('play');
  };
  // The wrapping label forwards clicks on the artwork to its input natively.
  input.addEventListener('focus',replay);
  input.addEventListener('click',replay);
  input.addEventListener('blur',()=>field.classList.remove('play'));
 }
}

function login(reason=''){
 const notice=reason==='all'?'<section class="session-notice" role="status"><strong>Sessão encerrada</strong><p>Sua conta foi desconectada deste dispositivo por uma solicitação de encerramento de todas as sessões. Entre novamente para continuar.</p></section>':'';
 $('#app').innerHTML=`<main class="login-page"><div class="login-card"><section class="login-form"><div class="login-theme">${themeButton()}</div>${themeLogo}<div class="login-title"><span class="eyebrow">CENTRAL TÉCNICA</span><h1>Bom ter você<br>por aqui.</h1><p>Seu próximo atendimento começa aqui.</p></div>${notice}<form id="login"><label>Usuário<div class="input-icon"><span class="login-field-art">${loginFieldIcons.username}</span><input name="username" autocomplete="username" placeholder="Seu usuário" required maxlength="40"></div></label><label>Senha<div class="input-icon"><span class="login-field-art">${loginFieldIcons.password}</span><input name="password" type="password" autocomplete="current-password" placeholder="Sua senha" required maxlength="128"><button type="button" id="show-pass" class="text-button">Mostrar</button></div></label><p id="login-error" class="error" role="alert"></p><button class="primary full">Entrar ${icon('arrow')}</button></form><button class="preview-link" id="preview">Explorar prévia visual</button><small>Acesso exclusivo à equipe Rautemaq.</small></section><section class="login-art"><div class="orb orb-one"></div><div class="orb orb-two"></div><div class="art-top">RAUTEMAQ <span>CONEXÃO COM A SOLUÇÃO</span></div><div class="art-copy"><span class="pill">Feito para a nossa equipe</span><h2>Conhecimento<br>que conecta.<br><em>Suporte que resolve.</em></h2><p>Respostas, ferramentas e informações.<br>Tudo no mesmo lugar.</p></div><div class="art-bottom">CENTRAL DE SUPORTE INTERNO <span>01 — 06</span></div></section></div></main>`;
 $('#show-pass').onclick=()=>{const i=$('[name=password]');i.type=i.type==='password'?'text':'password';$('#show-pass').textContent=i.type==='password'?'Mostrar':'Ocultar';};
 const form=$('#login'),message=$('#login-error'),check=document.createElement('button');
 bindLoginFieldMotion(form);
 const forgot=document.createElement('button');forgot.type='button';forgot.className='text-button account-forgot';forgot.textContent='Esqueci minha senha';forgot.onclick=()=>forgotDialog(modal);form.after(forgot);
 check.type='button';check.className='text-button';check.textContent='Verificar conexão';
 check.onclick=async()=>{
  check.disabled=true;
  try{
   const reply=await fetch('/api/portal?action=availability',{credentials:'omit',cache:'no-store'});
   const available=reply.ok&&(await reply.json()).available===true;
   if(!check.isConnected)return;
   message.classList.toggle('error',!available);
   message.textContent=available?'O serviço de dados voltou a responder. Clique em Entrar.':'O serviço de dados ainda não respondeu. Aguarde alguns instantes antes de tentar novamente.';
   if(available){check.remove();form.querySelector('button.primary').focus();}
  }catch{if(check.isConnected)message.textContent='Não foi possível verificar a conexão. Tente novamente em instantes.';}
  finally{check.disabled=false;}
 };
 form.onsubmit=async e=>{
  e.preventDefault();const button=form.querySelector('button.primary');button.disabled=true;
  check.remove();message.classList.add('error');message.textContent='';
  try{await api('login',Object.fromEntries(new FormData(form)));await refresh();}
  catch(err){if(form.isConnected){message.textContent=err.message;if(err.code==='DATA_UNAVAILABLE')message.after(check);}
   else {const current=$('#login-error');if(current)current.textContent=err.message;}}
  finally{button.disabled=false;}
 };
 $('#preview').onclick=()=>{demo=true;state={user:{name:'Vitor',username:'vitor',is_admin:true},items:[{id:'demo1',kind:'notes',title:'Meu primeiro lembrete',content:'Guarde aqui comandos e informações do seu dia a dia. Suas anotações serão visíveis somente para você.',color:'lime'},{id:'demo2',kind:'notes',title:'Comandos sempre à mão',content:'Use o botão de copiar para levar o conteúdo direto para a área de transferência.',color:'yellow'}]};render();};
}
function render(){noteBoardObserver?.disconnect();
 if(!demo&&['collect','required'].includes(state.emailSetup)){
  enrollment($('#app'),state,{themeButton,api,refresh,exit:(button,onError)=>signOut(false,button,onError),onPendingSaved:async()=>{await refresh();toast('E-mail registrado. A confirmação está pendente.');}});return;
 }
 const u=state.user;$('#app').innerHTML=`<div class="workspace"><aside><div class="brand">${themeLogo}</div><span class="side-caption">CENTRAL TÉCNICA</span><nav>${Object.entries(labels).filter(([k])=>k!=='users'||u.is_admin).map(([k,v])=>`<button data-page="${k}" class="nav-item ${page===k?'active':''}">${icon(k)}<span>${v}</span>${page===k?'<i></i>':''}</button>`).join('')}</nav><div class="side-footer"><div class="side-help">Uma equipe.<br><strong>Muitas soluções.</strong></div><button class="profile" id="profile">${u.avatar?`<img src="${fileUrl(u.avatar)}" alt="Foto do perfil">`:`<span class="avatar">${esc(u.name[0])}</span>`}<span><strong>${esc(u.name)}</strong><small>${u.is_admin?'Administrador':'Técnico'}</small></span>${icon('edit')}</button><button class="logout" id="logout">${icon('out')} Sair</button></div></aside><div class="main-wrap"><header><button class="icon-btn mobile-menu" aria-label="Abrir menu">${icon('menu')}</button><div class="breadcrumb">Central técnica <span>/</span> <strong>${labels[page]}</strong></div><div class="header-right">${themeButton()}<span class="internal">USO INTERNO</span><span class="mini-avatar">${esc(u.name[0])}</span></div></header>${demo?'<div class="demo-banner">Prévia visual • Os exemplos não são dados reais e as alterações estão desativadas.</div>':''}<main id="content"></main><footer>Rautemaq <span>Central de suporte · v1.0.0</span></footer></div></div>`;drawContent();
 document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>navigate(b.dataset.page));$('.mobile-menu').onclick=()=>$('aside').classList.toggle('open');$('#logout').onclick=e=>signOut(false,e.currentTarget,toast);$('#profile').onclick=profile;
}
async function navigate(p){page=p;query='';if(p==='users'){try{users=demo?[state.user]:await api('users');}catch(e){toast(e.message);return;}}render();}
const count=k=>state.items.filter(i=>i.kind===k).length;
function tools(i){return `<div class="card-actions">${i.kind==='notes'?`<button class="icon-btn" data-copy="${i.id}" title="Copiar anotação" aria-label="Copiar anotação">${icon('copy')}</button>`:''}<button class="icon-btn" data-edit="${i.id}" aria-label="Editar ${esc(i.title)}">${icon('edit')}</button>${i.kind==='notes'?`<button class="icon-btn" data-expand="${i.id}" title="Visualizar anotação completa" aria-label="Visualizar anotação completa">${icon('expand')}</button>`:''}<button class="icon-btn" data-delete="${i.id}" aria-label="Excluir ${esc(i.title)}">${icon('trash')}</button></div>`;}
function card(i){if(i.kind==='notes')return `<article class="note ${esc(i.color)}" ${noteStyle(i.color)}><div class="note-top"><span>ANOTAÇÃO PRIVADA</span>${icon('lock')}</div><h3>${esc(i.title)}</h3><p tabindex="0" aria-label="Conteúdo da anotação">${esc(i.content)}</p><div class="note-bottom"><span>Só você pode ver</span>${tools(i)}</div></article>`;
 if(i.kind==='faq')return `<article class="faq-card">${i.file_path?`<img src="${fileUrl(i.file_path)}" alt="${esc(i.title)}">`:`<div class="faq-placeholder">${icon('faq')}</div>`}<div class="faq-body"><span class="eyebrow">SOLUÇÃO TÉCNICA</span><h3>${esc(i.title)}</h3><p>${esc(i.content.slice(0,140))}${i.content.length>140?'…':''}</p><div class="row"><button class="text-button" data-detail="${i.id}">Ver resolutiva ${icon('arrow')}</button>${tools(i)}</div></div></article>`;
 return `<article class="resource-card"><div class="resource-icon">${icon(i.kind)}</div><div class="resource-info"><h3>${esc(i.title)} ${state.currentTax===i.id?'<span class="badge">Atual</span>':''}</h3><p>${esc(i.content||({versions:'Link de download do sistema',files:'Arquivo de instalação',tax:'Tabela de alíquotas',drive:'Pasta compartilhada'}[i.kind]))}</p></div><div class="resource-actions">${i.kind==='tax'?`<button data-detail="${i.id}" class="secondary">Visualizar</button>${state.currentTax!==i.id?`<button data-current="${i.id}" class="text-button">Marcar atual</button>`:''}`:`<a class="secondary" href="${i.file_path?fileUrl(i.file_path):esc(i.url)}" target="_blank" rel="noopener noreferrer">${icon(i.kind==='drive'?'link':'versions')}${i.kind==='drive'?'Abrir Drive':'Download'}</a>`}${tools(i)}</div></article>`;
}
function drawContent(){const home=page==='home',titles={home:`Olá, ${state.user.name.split(' ')[0]}.`,notes:'Seu espaço, suas anotações.',faq:'Encontre a próxima solução.',versions:'O sistema, sempre atualizado.',tax:'Referências para o atendimento.',files:'Tudo pronto para instalar.',users:'Quem faz parte da equipe.'};
 const subtitles={home:'O que você precisa para um dia de suporte mais simples.',notes:'Informações e comandos que só você pode acessar.',faq:'Busque palavras no nome do erro ou na resolutiva.',versions:'Links das versões disponíveis para download.',tax:'Acesse o IBPT e a tabela interestadual definida pela equipe.',files:'Arquivos leves e links para o Drive da equipe.',users:'Vitor e Marcelo gerenciam o acesso à central.'};
 $('#content').innerHTML=`<div class="page-heading"><div><span class="eyebrow">${home?'SEU PONTO DE APOIO':labels[page].toUpperCase()}</span><h1>${esc(titles[page])}</h1><p>${subtitles[page]}</p></div>${!home?`<button class="primary" id="add">${icon('plus')}${{notes:'Nova anotação',faq:'Novo erro',versions:'Adicionar versão',tax:'Enviar tabela',files:'Enviar arquivo',users:'Novo usuário'}[page]}</button>`:''}</div>${home?`<div class="quick-grid">${[['faq','Base de conhecimento','Encontre erros e resolutivas',count('faq')+' soluções'],['versions','Versões do sistema','Acesse os downloads',count('versions')+' versões'],['files','Instalação','Arquivos e ferramentas',count('files')+' arquivos']].map(([k,t,s,n])=>`<button class="quick-card" data-nav="${k}"><span class="quick-icon">${icon(k)}</span><span class="quick-count">${n}</span><h3>${t}</h3><p>${s}</p><span class="quick-arrow">${icon('arrow')}</span></button>`).join('')}</div><section class="section-heading"><div><h2>Minhas anotações <span class="counter">${count('notes')}</span></h2><p>${icon('lock')} Seu espaço privado de trabalho</p></div><button class="secondary" id="new-note">${icon('plus')} Nova anotação</button></section><div class="notes-grid">${state.items.filter(i=>i.kind==='notes').map(card).join('')}</div><section class="section-heading compact"><h2>Acesso rápido</h2></section><div class="bottom-grid"><a class="access-card" href="https://www.vbsystem.com.br/ibpt/" target="_blank" rel="noopener noreferrer"><span class="resource-icon">${icon('tax')}</span><div><h3>Tabela IBPT</h3><p>Consultar e baixar no site VB System</p></div>${icon('arrow')}</a><button class="access-card" data-nav="tax"><span class="resource-icon">${icon('tax')}</span><div><h3>Alíquotas interestaduais</h3><p>Consulte a tabela atual da equipe</p></div>${icon('arrow')}</button></div>`:`${page==='tax'?'<a class="ibpt-link secondary" href="https://www.vbsystem.com.br/ibpt/" target="_blank" rel="noopener noreferrer">Baixar tabela IBPT ↗</a>':''}${page==='files'?'<button class="secondary" id="add-drive">Adicionar link do Drive</button>':''}<div class="search-box">${icon('search')}<input id="search" aria-label="Buscar nesta seção" placeholder="${page==='faq'?'Busque por erro, palavra ou resolutiva…':'Buscar nesta seção…'}" value="${esc(query)}"><kbd>BUSCAR</kbd></div><div id="results"></div>`}`;
 if(!home)drawResults();$('#add')?.addEventListener('click',()=>page==='users'?editUser():editItem(page==='tax'?'tax':page));$('#new-note')?.addEventListener('click',()=>editItem('notes'));$('#note-add')?.addEventListener('click',()=>editItem('notes'));$('#add-drive')?.addEventListener('click',()=>editItem('drive'));$('#search')?.addEventListener('input',e=>{query=e.target.value;drawResults();});document.querySelectorAll('[data-nav]').forEach(b=>b.onclick=()=>navigate(b.dataset.nav));bindCards();if(home)initNoteBoard(state.items.filter(i=>i.kind==='notes'),true);
}
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function drawResults(){noteBoardObserver?.disconnect();const terms=normalize(query).split(/\s+/).filter(Boolean);if(page==='users'){$('#results').innerHTML=`<div class="user-list">${users.filter(u=>terms.every(t=>normalize(u.name+' '+u.username).includes(t))).map(u=>`<article class="resource-card"><span class="avatar">${esc(u.name[0])}</span><div class="resource-info"><h3>${esc(u.name)}</h3><p>@${esc(u.username)} · ${u.is_admin?'Administrador':'Técnico'}</p></div><button class="secondary" data-user="${u.id||''}">Editar</button>${!u.is_admin?`<button class="icon-btn" data-remove-user="${u.id}" aria-label="Excluir usuário">${icon('trash')}</button>`:''}</article>`).join('')}</div>`;document.querySelectorAll('[data-user]').forEach(b=>b.onclick=()=>editUser(users.find(u=>u.id===b.dataset.user)));document.querySelectorAll('[data-remove-user]').forEach(b=>b.onclick=()=>confirmDelete(b.dataset.removeUser,true));return;}
 const rows=state.items.filter(i=>(i.kind===page||(page==='files'&&i.kind==='drive'))&&terms.every(t=>normalize(i.title+' '+i.content).includes(t)));
 $('#results').innerHTML=`<div class="result-caption">${rows.length} ${rows.length===1?'registro encontrado':'registros encontrados'}</div><div class="${page==='notes'?'notes-grid':page==='faq'?'faq-grid':'resource-list'}">${rows.map(card).join('')}</div>${!rows.length?`<div class="empty">${icon(page)}<h2>${query?'Nenhum resultado por aqui.':'Vamos começar?'}</h2><p>${query?'Tente outra palavra ou parte da mensagem de erro.':'Adicione o primeiro registro usando o botão acima.'}</p></div>`:''}`;bindCards();if(page==='notes')initNoteBoard(rows);}
function bindCards(){document.querySelectorAll("[data-expand]").forEach(b=>b.onclick=()=>expandNote(state.items.find(i=>i.id===b.dataset.expand),b));document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{const i=state.items.find(i=>i.id===b.dataset.edit);editItem(i.kind,i);});document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>confirmDelete(b.dataset.delete));document.querySelectorAll('[data-copy]').forEach(b=>b.onclick=async()=>{try{await navigator.clipboard.writeText(state.items.find(i=>i.id===b.dataset.copy).content);toast('Anotação copiada.');}catch{toast('O navegador não permitiu copiar. Selecione o texto manualmente.');}});document.querySelectorAll('[data-detail]').forEach(b=>b.onclick=()=>detail(state.items.find(i=>i.id===b.dataset.detail)));document.querySelectorAll('[data-current]').forEach(b=>b.onclick=async()=>{try{await api('tax-current',{id:b.dataset.current});await refresh();toast('Tabela atualizada.');}catch(e){toast(e.message);}});}
function modal(html){const d=$('#editor');d.innerHTML=`<button class="close" aria-label="Fechar">×</button>${html}`;d.querySelector('.close').onclick=()=>d.close();if(!d.open)d.showModal();}
const field=(label,name,value='',type='text',required=true)=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${required?'required':''}></label>`;
function editItem(kind,i={}){modal(`<span class="eyebrow">${kind==='notes'?'SEU ESPAÇO PRIVADO':'CENTRAL TÉCNICA'}</span><h2>${i.id?'Editar':'Adicionar'} ${ {notes:'anotação',faq:'erro e resolutiva',versions:'versão',tax:'tabela',files:'arquivo',drive:'Drive'}[kind]}</h2><form id="item-form">${field(kind==='versions'?'Versão (ex.: 1.0.0.9)':'Título','title',i.title)}${!['versions','drive'].includes(kind)?`<label>${kind==='faq'?'Resolutiva do erro':'Conteúdo / descrição'}<textarea name="content" rows="6" ${kind==='faq'?'required':''}>${esc(i.content)}</textarea></label>`:''}${['versions','drive'].includes(kind)?field('Link (com ou sem https://)','url',i.url,'text'):''}${['faq','tax','files'].includes(kind)?`<label>${kind==='files'?'Arquivo':'Imagem'} · máximo 2 MB<input type="file" name="upload" ${kind!=='files'?'accept="image/png,image/jpeg,image/webp"':''} ${['tax','files'].includes(kind)&&!i.file_path?'required':''}></label>${i.file_path?'<small>Envie outro arquivo para substituir o atual.</small>':''}`:''}${kind==='notes'?noteColorEditor(i.color):''}${kind==='faq'?'<div id="paste-print" tabindex="0" role="group" aria-label="Colar print do erro" style="border:1px dashed #718477;border-radius:8px;padding:16px;margin:16px 0"><p>Clique aqui e pressione Ctrl+V para colar o print do erro.</p><small>PNG, JPG ou WebP · até 2 MB</small><img id="print-preview" alt="Prévia do print selecionado" hidden style="max-width:100%;max-height:260px;margin-top:12px"><p id="print-status" role="status"></p><button type="button" id="print-clear" class="secondary" hidden>Descartar nova imagem</button></div>':''}<p class="error" role="alert"></p><button class="primary full">Salvar ${icon('arrow')}</button></form>`);

 if(kind==='notes')bindColorEditor();
 let pendingPrint=null, previewUrl=null;
 const itemForm=$('#item-form'), fileInput=itemForm.elements.namedItem('upload');
 function clearPreview(){if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null;}}
 if(kind==='faq'){
  const preview=$('#print-preview'),status=$('#print-status'),clear=$('#print-clear');
  function selectPrint(file){
   if(!file)return;
   if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2097152||!file.size){itemForm.querySelector('.error').textContent='Use uma imagem PNG, JPG ou WebP de até 2 MB.';fileInput.value='';return;}
   clearPreview();pendingPrint=file;fileInput.value='';previewUrl=URL.createObjectURL(file);preview.src=previewUrl;preview.hidden=false;clear.hidden=false;status.textContent='Print anexado. Clique em Salvar para confirmar.';itemForm.querySelector('.error').textContent='';
  }
  itemForm.addEventListener('paste',event=>{
   const item=Array.from(event.clipboardData?.items||[]).find(item=>item.kind==='file'&&item.type.startsWith('image/'));
   if(!item)return;
   event.preventDefault();selectPrint(item.getAsFile());
  });
  fileInput.addEventListener('change',()=>selectPrint(fileInput.files[0]));
  clear.onclick=()=>{pendingPrint=null;fileInput.value='';clearPreview();preview.removeAttribute('src');preview.hidden=true;clear.hidden=true;status.textContent='Nova imagem descartada.';};
  $('#editor').addEventListener('close',clearPreview,{once:true});
 }
 $('#item-form').onsubmit=async e=>{e.preventDefault();const form=e.target,button=form.querySelector('.primary');button.disabled=true;try{const data=Object.fromEntries(new FormData(form)),f=pendingPrint||data.upload;delete data.upload;if(data.url)data.url=normalizeLink(data.url);let file_path=i.file_path||'';if(f?.size)file_path=await upload(f,kind);await api('save',{...data,id:i.id,kind,file_path});$('#editor').close();await refresh();toast('Salvo com sucesso.');}catch(err){form.querySelector('.error').textContent=err.message;}finally{button.disabled=false;}};
}
async function upload(f,kind){if(f.size>2097152)throw Error('Selecione um arquivo de até 2 MB.');const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=reject;r.readAsDataURL(f);});return (await api('upload',{name:f.name,type:f.type||'application/octet-stream',data,kind})).path;}
function detail(i){modal(`<span class="eyebrow">${i.kind==='tax'?'TABELA INTERESTADUAL':'RESOLUTIVA'}</span><h2>${esc(i.title)}</h2>${i.file_path?`<a href="${fileUrl(i.file_path)}" target="_blank" rel="noopener noreferrer"><img class="detail-image" src="${fileUrl(i.file_path)}" alt="${esc(i.title)}"></a>`:''}<p class="detail-text">${esc(i.content)}</p>`);}
function confirmDelete(id,user=false){modal(`<h2>Excluir ${user?'usuário':'registro'}?</h2><p>${user?'O acesso e as notas desse usuário serão removidos.':'Esta ação não pode ser desfeita.'}</p><button class="danger" id="confirm-delete">Sim, excluir</button>`);$('#confirm-delete').onclick=async()=>{try{await api(user?'user-delete':'delete',{id});$('#editor').close();if(user)await navigate('users');else await refresh();toast('Excluído.');}catch(e){toast(e.message);}};}
function editUser(u={}){
 modal(`<h2>${u.id?'Editar':'Novo'} usuário</h2><form id="user-form">${field('Nome','name',u.name)}${field('Usuário','username',u.username)}${u.id?'':field('E-mail do técnico','email','','email')}<small>${u.id?'Somente o titular pode alterar a própria senha.':'O técnico receberá um convite neste endereço para confirmar o e-mail e escolher a primeira senha.'}</small><p class="error" role="alert"></p><button class="primary full" type="submit">Salvar usuário</button></form>${u.invite_pending?'<button type="button" class="secondary" id="resend-invite">Reenviar convite</button><p role="status" id="invite-status"></p>':''}`);
 const form=$('#user-form');form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector('[type=submit]');b.disabled=true;try{const result=await api('user-save',{...Object.fromEntries(new FormData(form)),id:u.id});$('#editor').close();await navigate('users');toast(result.message||'Usuário salvo.');}catch(err){form.querySelector('.error').textContent=err.message;}finally{b.disabled=false;}};
 const resend=$('#resend-invite');if(resend)resend.onclick=async()=>{resend.disabled=true;const status=$('#invite-status');try{const out=await api('invite-resend',{id:u.id});status.textContent=out.message;}catch(err){status.textContent=err.message;}finally{resend.disabled=false;}};
}
function profile(){
 modal(`<h2>Sua foto de perfil</h2><p>Escolha uma imagem PNG, JPG ou WebP de até 2 MB.</p><form id="avatar-form"><label>Foto<input type="file" name="photo" accept="image/png,image/jpeg,image/webp" required></label><p class="error" role="alert"></p><button class="primary full">Salvar foto</button></form>
 <section class="profile-sessions" aria-labelledby="account-heading"><h3 id="account-heading">Segurança da conta</h3>
 <p>${state.user.verifiedEmail?'E-mail confirmado: '+esc(state.user.verifiedEmail):state.user.pendingEmail?'Aguardando confirmação: '+esc(state.user.pendingEmail):'Nenhum e-mail confirmado.'}</p>
 <div class="session-actions"><button class="secondary" type="button" id="my-password" ${demo?'disabled':''}>Alterar minha senha</button>
 ${!state.user.verifiedEmail?`<button class="secondary" type="button" id="my-email" ${demo?'disabled':''}>Vincular meu e-mail</button>`:''}</div></section>
 <section class="profile-sessions" aria-labelledby="sessions-heading"><h3 id="sessions-heading">Sessões da conta</h3>
 <div class="session-actions"><button type="button" class="secondary" id="profile-logout">${icon('out')} Sair</button>
 <button type="button" class="secondary" id="profile-logout-all" ${demo?'disabled':''}>${icon('devices')} Sair de todos os dispositivos</button></div>
 <p id="session-action-error" class="error" role="alert"></p></section>`);
 $('#avatar-form').onsubmit=async e=>{e.preventDefault();try{await upload(e.target.photo.files[0],'avatar');$('#editor').close();await refresh();toast('Foto atualizada.');}catch(err){e.target.querySelector('.error').textContent=err.message;}};
 $('#profile-logout').onclick=e=>signOut(false,e.currentTarget,msg=>{$('#session-action-error').textContent=msg;});
 $('#profile-logout-all').onclick=confirmSignOutAll;
 $('#my-password').onclick=()=>changePasswordDialog(modal,api,()=>{guard.end('local',true);toast('Senha alterada. Entre novamente.');});
 if($('#my-email'))$('#my-email').onclick=()=>profileEmailDialog(modal,state,api,refresh);
}

let signingOut=false;
async function signOut(all,button,onError){
 if(signingOut)return;
 if(demo){if(!all)guard.end('local');return;}
 const initialTag=state.sessionTag;
 if(!initialTag)return;
 signingOut=true;button.disabled=true;
 try{
  const result=await api(all?'logout-all':'logout',{});
  if(result?.ok!==true)throw Error('Operação não confirmada.');
  guard.end(all?'all':'local',true);
 }catch{
  if(button.isConnected&&initialTag===state.sessionTag)onError(all?'Não foi possível confirmar o encerramento de todas as sessões. Verifique a conexão e tente novamente.':'Não foi possível confirmar a saída deste dispositivo. Tente novamente.');
 }finally{signingOut=false;button.disabled=false;}
}
function confirmSignOutAll(){
 if(demo||!state.sessionTag||$('#logout-confirm'))return;
 const dialog=document.createElement('dialog');dialog.id='logout-confirm';
 dialog.setAttribute('aria-labelledby','logout-confirm-title');dialog.setAttribute('aria-describedby','logout-confirm-description');
 dialog.innerHTML=`<h2 id="logout-confirm-title">Sair de todos os dispositivos?</h2>
 <div id="logout-confirm-description"><p>Todas as sessões vinculadas à sua conta serão encerradas, incluindo a sessão deste dispositivo. Você precisará entrar novamente para acessar o Rautefaq.</p>
 <p>As sessões dos demais usuários não serão afetadas.</p></div><p class="error" role="alert"></p>
 <div class="session-actions"><button type="button" class="secondary" id="cancel-signout" autofocus>Cancelar</button>
 <button type="button" class="danger" id="apply-signout">${icon('devices')} Sair de todos os dispositivos</button></div>`;
 document.body.append(dialog);
 const cancel=dialog.querySelector('#cancel-signout'),apply=dialog.querySelector('#apply-signout'),error=dialog.querySelector('[role=alert]');
 cancel.onclick=()=>dialog.close();dialog.addEventListener('cancel',e=>{if(signingOut)e.preventDefault();});
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 apply.onclick=async()=>{cancel.disabled=true;error.textContent='';await signOut(true,apply,msg=>{error.textContent=msg;});cancel.disabled=false;};
 dialog.showModal();cancel.focus();
}

const legacyColors={lime:'#e9f0d8',yellow:'#fbf1cf',blue:'#e2eff7',pink:'#f6e3e9'};
const hexColor=v=>/^#[0-9a-f]{6}$/i.test(v||'');
function noteStyle(color){
 const bg=hexColor(color)?color:legacyColors[color]||legacyColors.lime;
 const rgb=bg.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
 const l=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722,fg=l>.179?'#000000':'#ffffff';
 return `style="--note-bg:${bg};--note-fg:${fg}"`;
}
function expandNote(i,trigger){
 modal(`<h2>${esc(i.title)}</h2><div class="full-note" tabindex="0">${esc(i.content)}</div>`);
 const d=$('#editor');d.classList.add('note-view');const previous=document.body.style.overflow;document.body.style.overflow='hidden';
 d.querySelector('.close').focus();
 d.addEventListener('close',()=>{d.classList.remove('note-view');document.body.style.overflow=previous;if(trigger.isConnected)trigger.focus();},{once:true});
}
function noteColorEditor(saved){
 const selected=saved||'#A7D65A',color=legacyColors[selected]||selected;
 return `<fieldset class="note-colors"><legend>Cor da anotação</legend><select name="color" aria-label="Cor da anotação">${saved?`<option value="${esc(saved)}">Cor atual</option>`:''}${[['#A7D65A','Verde vivo'],['#F3CA36','Amarelo vivo'],['#2188E8','Azul vivo'],['#E84496','Rosa vivo']].map(([v,l])=>`<option value="${v}" ${v===selected?'selected':''}>${l}</option>`).join('')}<option value="custom">Cor personalizada</option></select><div class="custom-color" hidden><div class="color-square" aria-label="Área de saturação e brilho"><span></span></div><label>Matiz<input id="hue" type="range" min="0" max="360" value="90"></label><label>Saturação<input id="sat" type="range" min="0" max="100" value="70"></label><label>Brilho<input id="val" type="range" min="0" max="100" value="84"></label><label>Hexadecimal<input id="color-hex" value="${esc(color)}" pattern="#[0-9a-fA-F]{6}" maxlength="7"></label></div><div class="color-preview" ${noteStyle(selected)}>Prévia da anotação</div></fieldset>`;
}
function bindColorEditor(){
 const select=$('[name=color]'),panel=$('.custom-color'),hex=$('#color-hex'),square=$('.color-square'),preview=$('.color-preview');
 let custom=hex.value;
 function show(){panel.hidden=select.value!=='custom';hex.required=!panel.hidden;hex.disabled=panel.hidden;const v=select.value==='custom'?custom:select.value;preview.setAttribute('style',noteStyle(v).slice(7,-1));}
 function syncFromHex(){if(!hexColor(hex.value))return;custom=hex.value;const c=custom.slice(1).match(/../g).map(x=>parseInt(x,16)/255),max=Math.max(...c),min=Math.min(...c),d=max-min;let h=0;if(d)h=max===c[0]?((c[1]-c[2])/d+6)%6:max===c[1]?(c[2]-c[0])/d+2:(c[0]-c[1])/d+4;$('#hue').value=h*60;$('#sat').value=max?d/max*100:0;$('#val').value=max*100;paint();show();}
 function paint(){square.style.backgroundColor=`hsl(${$('#hue').value} 100% 50%)`;square.querySelector('span').style.cssText=`left:${$('#sat').value}%;top:${100-$('#val').value}%`;}
 function fromSliders(){const h=+$('#hue').value/60,s=+$('#sat').value/100,v=+$('#val').value/100;const f=n=>{const k=(n+h)%6;return Math.round((v-v*s*Math.max(0,Math.min(k,4-k,1)))*255).toString(16).padStart(2,'0');};custom='#'+f(5)+f(3)+f(1);hex.value=custom;paint();show();}
 select.onchange=show;hex.oninput=syncFromHex;['hue','sat','val'].forEach(id=>$('#'+id).oninput=fromSliders);
 function point(e){const r=square.getBoundingClientRect();$('#sat').value=Math.max(0,Math.min(100,(e.clientX-r.left)/r.width*100));$('#val').value=Math.max(0,Math.min(100,100-(e.clientY-r.top)/r.height*100));fromSliders();}
 square.onpointerdown=e=>{square.setPointerCapture(e.pointerId);point(e);};square.onpointermove=e=>{if(square.hasPointerCapture(e.pointerId))point(e);};
 $('#item-form').addEventListener('formdata',e=>{if(select.value==='custom')e.formData.set('color',custom);});
 syncFromHex();show();
}


let organizingNotes=false,noteBoardObserver;
const overlaps=(a,b)=>a.position_x<b.position_x+b.width&&a.position_x+a.width>b.position_x&&a.position_y<b.position_y+b.height&&a.position_y+a.height>b.position_y;
function initNoteBoard(rows,readOnly=false){
 noteBoardObserver?.disconnect();
 const grid=$(readOnly?'#content .notes-grid':'#results .notes-grid');if(!grid)return;
 const host=document.createElement('div');host.className='board-scroll';grid.before(host);host.append(grid);grid.className='note-board';
 const bar=document.createElement('div');bar.className='board-tools';
 bar.innerHTML='<button class="secondary" id="organize-notes"></button><button class="secondary" id="pack-notes">Organizar automaticamente</button><button class="secondary" id="reset-notes">Restaurar layout padrão</button><span role="status" class="board-status"></span>';
 host.before(bar);bar.hidden=readOnly;
 const toggle=bar.querySelector('#organize-notes'),pack=bar.querySelector('#pack-notes'),reset=bar.querySelector('#reset-notes'),status=bar.querySelector('.board-status');
 let busy=false,rects=[],mode='',W=0,active=false;
 const cards=Array.from(grid.children);
 function indicate(message){status.textContent=message;}
 function controls(){toggle.textContent=organizingNotes?'Concluir organização':'Organizar anotações';toggle.setAttribute('aria-pressed',String(organizingNotes));grid.classList.toggle('organizing',!readOnly&&organizingNotes);pack.hidden=reset.hidden=!organizingNotes;for(const b of [toggle,pack,reset])b.disabled=busy||!!query||demo;cards.forEach(c=>c.querySelectorAll('.layout-handle').forEach(h=>h.tabIndex=organizingNotes?0:-1));}
 function fit(r){return {width:Math.round(Math.max(220,Math.min(W,r.width))),height:Math.round(Math.max(160,Math.min(3000,r.height))),position_x:Math.round(Math.max(0,Math.min(W-Math.min(W,r.width),r.position_x))),position_y:Math.round(Math.max(0,Math.min(97000,r.position_y)))};}
 function free(r,list){return !list.some(x=>overlaps(r,x));}
 function place(r,list){
  const ys=[0,...list.map(x=>x.position_y+x.height+16)].sort((a,b)=>a-b),xs=[0,...list.map(x=>x.position_x+x.width+16)].sort((a,b)=>a-b);
  for(const y of ys)for(const x of xs){const p={...r,position_x:x,position_y:y};if(x+r.width<=W&&free(p,list))return p;}
  return {...r,position_x:0,position_y:Math.max(0,...list.map(x=>x.position_y+x.height+16))};
 }
 function paint(){cards.forEach((c,i)=>{const r=rects[i];Object.assign(c.style,{left:r.position_x+'px',top:r.position_y+'px',width:r.width+'px',height:r.height+'px'});});grid.style.height=Math.max(600,...rects.map(r=>r.position_y+r.height+300))+'px';}
 function layout(){
  if(active)return;
  mode=matchMedia('(max-width:780px)').matches?'mobile':'desktop';
  grid.style.width='100%';
  const extent=Math.max(0,...rows.map(item=>{const r=item['layout_'+mode];return r&&Number.isFinite(r.position_x)&&Number.isFinite(r.width)?Math.min(5000,Math.max(0,r.position_x)+Math.max(220,r.width)):0;}));
  W=Math.max(220,Math.min(5000,grid.clientWidth),extent);grid.style.width=W+'px';
  const used=[];rects=new Array(rows.length);const order=rows.map((item,i)=>i).sort((a,b)=>Number(!!rows[b]['layout_'+mode])-Number(!!rows[a]['layout_'+mode]));order.forEach(i=>{const item=rows[i];
   const saved=item['layout_'+mode];const valid=saved&&['position_x','position_y','width','height'].every(k=>Number.isFinite(saved[k]));
   const fallback={position_x:0,position_y:0,width:Math.min(W,300),height:Math.min(420,Math.max(220,170+Math.ceil((item.content||'').length/35)*23))};
   let r=fit(valid?saved:fallback);if(!valid||!free(r,used))r=place(r,used);used.push(r);rects[i]=r;
  });paint();controls();
 }
 async function save(index,next,previous){
  busy=true;controls();indicate('Salvando layout…');
  try{await api('note-layout',{id:rows[index].id,mode,layout:next});rows[index]['layout_'+mode]={...next};indicate('Layout salvo.');}
  catch(e){rects[index]=previous;paint();indicate('Não foi salvo. Posição anterior restaurada.');toast(e.message);}
  finally{busy=false;controls();}
 }
 function gesture(index,dir,event){
  if(!organizingNotes||busy||query||event.button!==0)return;
  event.preventDefault();const c=cards[index],handle=event.currentTarget,start={...rects[index]},startX=event.clientX,startY=event.clientY,scroll=host.scrollTop;
  let last={...start};active=true;handle.setPointerCapture(event.pointerId);c.classList.add('moving');
  function move(e){
   const dx=e.clientX-startX,dy=e.clientY-startY+host.scrollTop-scroll;
   let r={...start};
   if(dir==='move'){r.position_x+=dx;r.position_y+=dy;}
   else{
    if(dir.includes('e'))r.width+=dx;if(dir.includes('s'))r.height+=dy;
    if(dir.includes('w')){r.position_x+=dx;r.width-=dx;}if(dir.includes('n')){r.position_y+=dy;r.height-=dy;}
   }
   r=Object.fromEntries(Object.entries(r).map(([k,v])=>[k,Math.round(v)]));
   const valid=r.width>=220&&r.height>=160&&r.height<=3000&&r.position_x>=0&&r.position_y>=0&&r.position_x+r.width<=W&&r.position_y+r.height<=100000&&free(r,rects.filter((_,i)=>i!==index));
   c.classList.toggle('collision',!valid);
   if(valid){last=Object.fromEntries(Object.entries(r).map(([k,v])=>[k,Math.round(v)]));rects[index]=last;paint();}
   const bounds=host.getBoundingClientRect();if(e.clientY>bounds.bottom-35)host.scrollTop+=12;else if(e.clientY<bounds.top+35)host.scrollTop-=12;
  }
  function finish(e){
   handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',finish);handle.removeEventListener('pointercancel',finish);active=false;c.classList.remove('moving','collision');
   if(e.type==='pointercancel'){rects[index]=start;paint();return;}
   if(JSON.stringify(start)!==JSON.stringify(last))save(index,last,start);
  }
  handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',finish);
 }
 cards.forEach((c,index)=>{
  if(readOnly)return;
  const top=c.querySelector('.note-top');top.innerHTML='<button type="button" class="layout-handle move-handle" aria-label="Mover anotação (use as setas)" title="Arraste para mover; setas para ajuste">⠿ Mover</button>'+top.innerHTML;
  const move=top.querySelector('button');move.onpointerdown=e=>gesture(index,'move',e);
  for(const dir of ['n','s','e','w','ne','nw','se','sw']){const h=document.createElement('button');h.type='button';h.className='layout-handle resize-handle handle-'+dir;h.dataset.direction=dir;h.setAttribute('aria-label','Redimensionar '+dir+' (use as setas)');h.onpointerdown=e=>gesture(index,dir,e);c.append(h);}
  c.querySelectorAll('.layout-handle').forEach(h=>h.onkeydown=e=>{
   if(!organizingNotes||busy||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();
   const old={...rects[index]},r={...old},step=e.shiftKey?1:10,dx=e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0,dy=e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0,d=h.dataset.direction;
   if(!d){r.position_x+=dx;r.position_y+=dy;}else{if(d.includes('e'))r.width+=dx;if(d.includes('w')){r.width-=dx;r.position_x+=dx;}if(d.includes('s'))r.height+=dy;if(d.includes('n')){r.height-=dy;r.position_y+=dy;}}
   if(r.position_x<0||r.position_y<0||r.width<220||r.height<160||r.height>3000||r.position_y+r.height>100000||r.position_x+r.width>W||!free(r,rects.filter((_,i)=>i!==index))){indicate('Limite ou colisão.');return;}
   rects[index]=r;paint();save(index,r,old);
  });
 });
 toggle.onclick=()=>{organizingNotes=!organizingNotes;controls();};
 async function arrange(defaults){
  const accepted=await new Promise(resolve=>{
   modal('<h2>'+ (defaults?'Restaurar layout padrão?':'Organizar automaticamente?') +'</h2><p>A disposição personalizada desta categoria de tela será substituída. O conteúdo e as cores serão preservados.</p><button class="primary" id="confirm-layout">Confirmar organização</button>');
   const dialog=$('#editor');let confirmed=false;dialog.addEventListener('close',()=>resolve(confirmed),{once:true});
   $('#confirm-layout').onclick=()=>{confirmed=true;dialog.close();};
  });if(!accepted)return;
  busy=true;controls();indicate('Salvando organização…');
  const used=[];
  try{
   for(let i=0;i<rows.length;i++){
    const r=place(fit(defaults?{position_x:0,position_y:0,width:Math.min(300,W),height:Math.min(420,Math.max(220,170+Math.ceil((rows[i].content||'').length/35)*23))}:rects[i]),used);used.push(r);
    await api('note-layout',{id:rows[i].id,mode,layout:defaults?null:r});rows[i]['layout_'+mode]=defaults?null:r;
   }
   indicate('Organização salva.');
  }catch(e){indicate('Algumas alterações não foram salvas. Tente novamente.');toast(e.message);}
  finally{busy=false;layout();}
 }
 pack.onclick=()=>arrange(false);reset.onclick=()=>arrange(true);
 layout();let width=host.clientWidth;noteBoardObserver=new ResizeObserver(()=>{if(host.clientWidth!==width){width=host.clientWidth;layout();}});noteBoardObserver.observe(host);
 if(query)indicate('Limpe a busca para organizar todas as anotações.');else if(demo)indicate('A organização requer uma sessão autenticada.');else indicate('Ative a organização para mover e redimensionar. Layout independente no celular.');
}

const accountLink=takeAccountLink();
if(accountLink){login();openAccountLink(modal,accountLink,async()=>{try{await refresh();}catch{login();}});}
else try{await refresh();}catch{if(!$('#login'))login();}
