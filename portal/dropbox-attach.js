/* Dropbox の添付（業務情報・カレンダーで共通）
   DropboxAttach.pick()  … ファイル（Dropbox）画面を小窓で開き、選んだファイル {name, path} を返す（やめたら null）
   DropboxAttach.list(el, files, {editable, onChange}) … 添付の一覧を表示（押すと開く。editable なら「外す」付き）
   ファイルを開くときは portal-ai Worker から一時リンクをもらう（見る・開くだけ） */
(()=>{
 'use strict';
 const api=()=>{let u=window.PORTAL_AI_URL;try{u=u||parent.PORTAL_AI_URL||top.PORTAL_AI_URL}catch{}return String(u||'https://portal-ai.sasaki-8ef.workers.dev').replace(/\/$/,'')};
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const css='.dbxPicker{width:min(900px,96vw);height:min(720px,90vh);padding:0;border:0;border-radius:14px;overflow:hidden;box-shadow:0 18px 48px rgb(0 0 0/.25)}.dbxPicker[open]{display:flex;flex-direction:column}.dbxPicker::backdrop{background:rgb(15 23 32/.45)}.dbxHead{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-bottom:1px solid #dce3e8;background:#fff}.dbxHead button{min-height:36px;padding:2px 12px;border:1px solid #cbd5de;border-radius:8px;background:#fff;font:inherit;cursor:pointer}.dbxPicker iframe{flex:1;width:100%;border:0;background:#f5f7f9}'
  +'.dbxList{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0;padding:0;list-style:none}.dbxList li{display:flex;align-items:center;gap:2px;max-width:100%;border:1px solid #cbd5de;border-radius:18px;background:#fff}.dbxList .dbxOpen{display:flex;align-items:center;gap:4px;min-height:32px;max-width:320px;padding:3px 10px;border:0;background:transparent;color:#24577a;font:inherit;font-size:13px;cursor:pointer;text-align:left}.dbxList .dbxOpen span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dbxList .dbxRemove{min-height:28px;padding:0 8px;border:0;border-left:1px solid #e3e9ee;background:transparent;color:#b4372f;font:inherit;font-size:12px;cursor:pointer}.dbxAddBtn{min-height:36px}.dbxMsg{font-size:12px;color:#b4372f;margin:4px 0 0}';
 function style(){if(document.getElementById('dbxStyle'))return;const s=document.createElement('style');s.id='dbxStyle';s.textContent=css;document.head.appendChild(s)}
 let dlg=null,resolver=null;
 function finish(f){const r=resolver;resolver=null;if(dlg&&dlg.open)dlg.close();if(r)r(f||null)}
 function ensure(){
  style();if(dlg)return;
  dlg=document.createElement('dialog');dlg.className='dbxPicker';dlg.setAttribute('aria-label','Dropboxから添付');
  dlg.innerHTML='<div class="dbxHead"><strong>Dropboxから添付</strong><button type="button" class="dbxClose">閉じる</button></div><iframe title="Dropboxのファイルを選ぶ"></iframe>';
  document.body.appendChild(dlg);
  dlg.querySelector('.dbxClose').onclick=()=>finish(null);
  dlg.addEventListener('close',()=>{if(resolver)finish(null)});
  window.addEventListener('message',e=>{if(e.origin!==location.origin||e.data?.type!=='dropbox-pick'||!resolver)return;const f=e.data.file||{};if(typeof f.path==='string'&&typeof f.name==='string')finish({name:f.name.slice(0,200),path:f.path.slice(0,600)})});
 }
 function pick(){ensure();dlg.querySelector('iframe').src=new URL('files.html?v=3&pick=1',document.baseURI).href;dlg.showModal();return new Promise(r=>{resolver=r})}
 async function open(path,name){
  if(window.DropboxViewer){window.DropboxViewer.show({path,name});return}
  const w=window.open('about:blank','_blank');
  try{const r=await fetch(api()+'/dropbox/link?path='+encodeURIComponent(path),{cache:'no-store'}),d=await r.json().catch(()=>({}));if(!r.ok||!d.link)throw Error(d.message||'開けませんでした');if(w)w.location.href=d.link;else location.href=d.link}
  catch(e){if(w)w.close();alert(e.message||'開けませんでした')}
 }
 function clean(files){return (Array.isArray(files)?files:[]).filter(f=>f&&typeof f.path==='string'&&f.path).map(f=>({name:String(f.name||f.path.split('/').pop()),path:String(f.path)}))}
 function list(el,files,opt={}){
  style();const items=clean(files);
  el.innerHTML=items.length?'<ul class="dbxList">'+items.map((f,i)=>'<li><button type="button" class="dbxOpen" data-i="'+i+'" title="'+esc(f.path)+'">📎 <span>'+esc(f.name)+'</span></button>'+(opt.editable?'<button type="button" class="dbxRemove" data-i="'+i+'" aria-label="'+esc(f.name)+'を外す">外す</button>':'')+'</li>').join('')+'</ul>':(opt.empty||'');
  el.onclick=e=>{const o=e.target.closest('.dbxOpen'),r=e.target.closest('.dbxRemove');if(o){e.preventDefault();open(items[+o.dataset.i].path,items[+o.dataset.i].name)}else if(r){e.preventDefault();items.splice(+r.dataset.i,1);opt.onChange?.(items.slice());list(el,items,opt)}};
 }
 window.DropboxAttach={pick,open,list,clean};
})();
