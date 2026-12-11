/* ファイル（Dropbox）：portal-ai Worker 経由で、許可されたフォルダだけを見る・開く。
   ?pick=1 で開くと「添付するファイルを選ぶ」画面になり、選んだファイルを親の画面に postMessage で返す */
(()=>{
 'use strict';
 const API=(window.PORTAL_AI_URL||parent?.PORTAL_AI_URL||'https://portal-ai.sasaki-8ef.workers.dev').replace(/\/$/,'');
 const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const pick=new URLSearchParams(location.search).get('pick')==='1';
 let path=new URLSearchParams(location.search).get('path')||'',roots=null,searching='';
 if(pick){$('pickNote').hidden=false;$('caution').hidden=true}
 const icon=e=>e.type==='folder'?'📁':/\.(jpe?g|png|gif|webp|heic)$/i.test(e.name)?'🖼️':/\.pdf$/i.test(e.name)?'📕':/\.(xlsx?|csv)$/i.test(e.name)?'📊':/\.(docx?)$/i.test(e.name)?'📝':'📄';
 const size=n=>n==null?'':n<1024?n+' B':n<1048576?(n/1024).toFixed(0)+' KB':(n/1048576).toFixed(1)+' MB';
 const date=s=>s?new Date(s).toLocaleDateString('ja-JP',{year:'numeric',month:'numeric',day:'numeric'}):'';
 function status(t,err){$('status').textContent=t;$('status').classList.toggle('error',!!err)}
 async function get(p){const r=await fetch(API+p,{cache:'no-store'});const d=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(d.message||('読み込めませんでした（'+r.status+'）')),{code:d.error});return d}
 function crumbs(){
  const parts=[];let acc='';
  const base=roots?roots.find(r=>path.toLowerCase().startsWith(r.path.toLowerCase())):null;
  const segs=path.split('/').filter(Boolean);
  for(let i=0;i<segs.length;i++){acc+='/'+segs[i];if(base&&acc.length<base.path.length)continue;parts.push({name:segs[i],path:acc})}
  $('crumbs').innerHTML='<button type="button" data-path="">🏠 Dropbox</button>'+parts.map(p=>'<span>›</span><button type="button" data-path="'+esc(p.path)+'">'+esc(p.name)+'</button>').join('');
 }
 function render(entries,showWhere){
  if(!entries.length){$('list').innerHTML='<li class="empty">'+(searching?'見つかりませんでした。':'このフォルダは空です。')+'</li>';return}
  $('list').innerHTML=entries.map((e,i)=>'<li><button type="button" class="row" data-i="'+i+'"><span class="icon" aria-hidden="true">'+icon(e)+'</span><span class="name">'+esc(e.name)+(showWhere?'<span class="where">'+esc(e.path.split('/').slice(0,-1).join('/')||'/')+'</span>':'')+'</span><span class="meta">'+(e.type==='file'?esc(size(e.size))+'<br><span class="date">'+esc(date(e.modified))+'</span>':'')+'</span>'+(pick&&e.type==='file'?'<span class="pick" role="presentation">選ぶ</span>':'')+'</button></li>').join('');
  $('list').onclick=ev=>{const b=ev.target.closest('[data-i]');if(!b)return;const e=entries[+b.dataset.i];if(e.type==='folder'){go(e.path)}else if(pick){parent.postMessage({type:'dropbox-pick',file:{name:e.name,path:e.path}},location.origin)}else open(e)};
 }
 async function open(e){
  if(window.DropboxViewer){window.DropboxViewer.show(e);return}
  const w=window.open('about:blank','_blank');
  try{const d=await get('/dropbox/link?path='+encodeURIComponent(e.path));if(w)w.location.href=d.link;else location.href=d.link}
  catch(err){if(w)w.close();status(err.message,true)}
 }
 async function go(p){path=p||'';searching='';$('q').value='';$('clearSearch').hidden=true;await load()}
 async function load(){
  status('読み込み中…');crumbs();
  try{
   if(roots===null){const d=await get('/dropbox/roots');roots=d.roots||false}
   const d=await get('/dropbox/list?path='+encodeURIComponent(path));
   render(d.entries,false);status((path?'':'見られるフォルダ：')+d.entries.length+'件'+(d.more?'（多いため一部だけ表示）':''));
  }catch(err){$('list').innerHTML='';status(err.message,true)}
  finally{if(!readySent&&parent!==window){readySent=true;try{parent.postMessage({type:'portal-tool-ready'},location.origin)}catch{}}}
 }
 let readySent=false;
 $('crumbs').onclick=e=>{const b=e.target.closest('[data-path]');if(b)go(b.dataset.path)};
 $('reload').onclick=()=>{roots=null;load()};
 $('searchForm').onsubmit=async e=>{e.preventDefault();const q=$('q').value.trim();if(!q)return go(path);searching=q;$('clearSearch').hidden=false;status('探しています…');
  try{const d=await get('/dropbox/search?q='+encodeURIComponent(q)+(path?'&path='+encodeURIComponent(path):''));render(d.entries,true);status('「'+q+'」：'+d.entries.length+'件')}catch(err){status(err.message,true)}};
 $('clearSearch').onclick=()=>go(path);
 load();
})();
