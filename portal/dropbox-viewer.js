/* Dropbox のファイルをポータルの中で見る（ファイル画面・業務情報・カレンダーの添付で共通）
   DropboxViewer.show({name, path})
   画像・PDF・テキスト・動画・音声は、そのまま表示。Word・Excel・PowerPoint などは Dropbox のプレビュー（PDF／HTML）で表示。
   表示できない種類は「新しいタブで開く」を案内する。 */
(()=>{
 'use strict';
 if(window.DropboxViewer)return;
 const api=()=>{let u=window.PORTAL_AI_URL;try{u=u||parent.PORTAL_AI_URL||top.PORTAL_AI_URL}catch{}return String(u||'https://portal-ai.sasaki-8ef.workers.dev').replace(/\/$/,'')};
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const css='.dbxViewer{width:min(1100px,98vw);height:min(900px,94vh);max-width:none;max-height:none;padding:0;border:0;border-radius:14px;overflow:hidden;background:#fff;color:#1f2d3a;box-shadow:0 18px 48px rgb(0 0 0/.3)}'
  +'.dbxViewer[open]{display:flex;flex-direction:column}.dbxViewer::backdrop{background:rgb(15 23 32/.55)}'
  +'.dbxVHead{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #dfe5eb;flex:none}'
  +'.dbxVName{flex:1;min-width:0;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
  +'.dbxVHead button{font:inherit;font-size:14px;border:1px solid #cbd5de;background:#fff;color:#1f2d3a;border-radius:8px;padding:6px 12px;cursor:pointer;white-space:nowrap}'
  +'.dbxVHead .dbxVClose{background:#1f6fbf;border-color:#1f6fbf;color:#fff;font-weight:700}'
  +'.dbxVBody{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;background:#f4f6f8;overflow:auto}'
  +'.dbxVBody iframe{width:100%;height:100%;border:0;background:#fff}'
  +'.dbxVBody img{max-width:100%;max-height:100%;object-fit:contain;display:block}'
  +'.dbxVBody video{max-width:100%;max-height:100%}'
  +'.dbxVBody pre{align-self:stretch;flex:1;margin:0;padding:16px 18px;white-space:pre-wrap;word-break:break-word;font:14px/1.7 ui-monospace,Menlo,Consolas,monospace;background:#fff;overflow:auto}'
  +'.dbxVMsg{max-width:440px;text-align:center;padding:24px;line-height:1.7;color:#4b5864}'
  +'.dbxVMsg button{margin-top:12px;font:inherit;border:0;background:#1f6fbf;color:#fff;border-radius:8px;padding:8px 18px;font-weight:700;cursor:pointer}'
  +'@media (max-width:600px){.dbxViewer{width:100vw;height:100dvh;border-radius:0}.dbxVHead .dbxVTab span{display:none}}'
  +'@media (prefers-color-scheme:dark){.dbxViewer{background:#1d242b;color:#eef2f5}.dbxVHead{border-color:#33404b}.dbxVHead button{background:#1d242b;color:#eef2f5;border-color:#3a4652}.dbxVBody{background:#151a1f}.dbxVMsg{color:#a7b2bc}}';
 let dlg=null,url='',ctrl=null,current=null;
 function ensure(){
  if(dlg)return;
  const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
  dlg=document.createElement('dialog');dlg.className='dbxViewer';dlg.setAttribute('aria-label','ファイルを見る');
  dlg.innerHTML='<div class="dbxVHead"><span class="dbxVName"></span><button type="button" class="dbxVTab">↗<span> 新しいタブで開く</span></button><button type="button" class="dbxVClose">閉じる</button></div><div class="dbxVBody" aria-live="polite"></div>';
  document.body.appendChild(dlg);
  dlg.querySelector('.dbxVClose').onclick=()=>dlg.close();
  dlg.querySelector('.dbxVTab').onclick=()=>openTab(current);
  dlg.addEventListener('close',cleanup);
  dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
 }
 function cleanup(){if(ctrl)ctrl.abort();ctrl=null;if(url)URL.revokeObjectURL(url);url='';if(dlg)dlg.querySelector('.dbxVBody').innerHTML=''}
 async function openTab(f){
  if(!f)return;const w=window.open('about:blank','_blank');
  try{const r=await fetch(api()+'/dropbox/link?path='+encodeURIComponent(f.path),{cache:'no-store'}),d=await r.json().catch(()=>({}));if(!r.ok||!d.link)throw Error(d.message||'開けませんでした');if(w)w.location.href=d.link;else location.href=d.link}
  catch(e){if(w)w.close();message(e.message||'開けませんでした。')}
 }
 function message(text,withTab){const b=dlg.querySelector('.dbxVBody');b.innerHTML='<div class="dbxVMsg"><p>'+esc(text)+'</p>'+(withTab?'<button type="button" class="dbxVMsgTab">新しいタブで開く</button>':'')+'</div>';const t=b.querySelector('.dbxVMsgTab');if(t)t.onclick=()=>openTab(current)}
 async function show(f){
  if(!f||!f.path)return;ensure();cleanup();current={name:String(f.name||f.path.split('/').pop()),path:String(f.path)};
  dlg.querySelector('.dbxVName').textContent=current.name;dlg.querySelector('.dbxVName').title=current.path;
  if(!dlg.open)dlg.showModal();
  message('読み込み中…');
  ctrl=new AbortController();const my=ctrl,t=setTimeout(()=>my.abort(),90000);
  try{
   const r=await fetch(api()+'/dropbox/view?path='+encodeURIComponent(current.path),{cache:'no-store',signal:my.signal});
   if(!r.ok){const d=await r.json().catch(()=>({}));message(d.message||(r.status===404?'ポータルの中で見る準備がまだです（管理者の設定待ち）。新しいタブで開いてください。':'表示できませんでした（'+r.status+'）。'),true);return}
   const kind=r.headers.get('X-View-Kind')||'',body=dlg.querySelector('.dbxVBody');
   if(kind==='html'){const html=await r.text();if(my.signal.aborted)return;body.innerHTML='';const fr=document.createElement('iframe');fr.setAttribute('sandbox','allow-same-origin');fr.title=current.name;fr.srcdoc=html;body.appendChild(fr);return}
   if(kind==='text'){let text=await r.text();if(my.signal.aborted)return;if(text.length>2e6)text=text.slice(0,2e6)+'\n…（長いため途中まで表示しています）';body.innerHTML='';const pre=document.createElement('pre');pre.textContent=text;body.appendChild(pre);return}
   const blob=await r.blob();if(my.signal.aborted)return;url=URL.createObjectURL(blob);body.innerHTML='';
   if(kind==='image'){const img=document.createElement('img');img.alt=current.name;img.src=url;body.appendChild(img)}
   else if(kind==='pdf'){const fr=document.createElement('iframe');fr.title=current.name;fr.src=url;body.appendChild(fr)}
   else if(kind==='video'||kind==='audio'){const v=document.createElement(kind);v.controls=true;v.src=url;body.appendChild(v)}
   else message('この種類のファイルはポータルの中では表示できません。',true);
  }catch(e){if(!my.signal.aborted||dlg.open)message(my.signal.aborted?'時間がかかりすぎたため、表示をやめました。新しいタブで開いてください。':'表示できませんでした。通信を確認してください。',true)}
  finally{clearTimeout(t)}
 }
 window.DropboxViewer={show};
})();
