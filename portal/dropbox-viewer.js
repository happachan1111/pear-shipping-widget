/* Dropbox のファイルをポータルの中で見る（ファイル画面・業務情報・カレンダーの添付で共通）
   DropboxViewer.show({name, path})
   画像・PDF・テキスト・動画・音声は、そのまま表示。Word・Excel・PowerPoint などは Dropbox のプレビュー（PDF／HTML）で表示。
   表示できない種類は「新しいタブで開く」を案内する。 */
(()=>{
 'use strict';
 if(window.DropboxViewer)return;
 const api=()=>{let u=window.PORTAL_AI_URL;try{u=u||parent.PORTAL_AI_URL||top.PORTAL_AI_URL}catch{}return String(u||'https://portal-ai.sasaki-8ef.workers.dev').replace(/\/$/,'')};
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const css='.dbxViewer{width:min(1400px,98vw);height:96vh;max-width:none;max-height:none;padding:0;border:0;border-radius:14px;overflow:hidden;background:#fff;color:#1f2d3a;box-shadow:0 18px 48px rgb(0 0 0/.3)}'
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
  +'.dbxViewer.dbxMax,.dbxViewer.dbxFull{width:100vw;height:100vh;height:100dvh;max-width:none;max-height:none;border-radius:0}'
  +'.dbxVZoom{display:flex;align-items:center;gap:4px}.dbxVZoom[hidden]{display:none}.dbxVZoom output{min-width:44px;text-align:center;font-size:13px;font-variant-numeric:tabular-nums}'
  +'.dbxVSheets{display:flex;gap:4px;padding:6px 8px;border-top:1px solid #dfe5eb;background:#f4f6f8;overflow-x:auto;flex:none}.dbxVSheets[hidden]{display:none}'
  +'.dbxVSheets button{font:inherit;font-size:13px;border:1px solid #cbd5de;border-radius:6px 6px 0 0;background:#e9eef2;color:#36485a;padding:6px 14px;cursor:pointer;white-space:nowrap}'
  +'.dbxVSheets button[aria-pressed="true"]{background:#fff;color:#1a6b3c;font-weight:700;border-color:#1a6b3c;border-bottom-width:3px}'
  +'.dbxVSheets .dbxVOrig{margin-left:auto;border-radius:6px;background:#fff}'
+'@media (max-width:600px){.dbxViewer{width:100vw;height:100dvh;border-radius:0}.dbxVHead .dbxVTab span{display:none}}'
  +'@media (prefers-color-scheme:dark){.dbxViewer{background:#1d242b;color:#eef2f5}.dbxVHead{border-color:#33404b}.dbxVHead button{background:#1d242b;color:#eef2f5;border-color:#3a4652}.dbxVBody{background:#151a1f}.dbxVMsg{color:#a7b2bc}}';
 let dlg=null,url='',ctrl=null,current=null,wb=null,zoom=100,sheetIndex=0;
 function ensure(){
  if(dlg)return;
  const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
  dlg=document.createElement('dialog');dlg.className='dbxViewer';dlg.setAttribute('aria-label','ファイルを見る');
  dlg.innerHTML='<div class="dbxVHead"><span class="dbxVName"></span><span class="dbxVZoom" hidden><button type="button" class="dbxVZoomOut" aria-label="小さく">－</button><output class="dbxVZoomVal">100%</output><button type="button" class="dbxVZoomIn" aria-label="大きく">＋</button></span><button type="button" class="dbxVMaxBtn">⛶<span> 画面いっぱい</span></button><button type="button" class="dbxVTab">↗<span> 新しいタブで開く</span></button><button type="button" class="dbxVClose">閉じる</button></div><div class="dbxVBody" aria-live="polite"></div><div class="dbxVSheets" role="tablist" aria-label="シート" hidden></div>';
  document.body.appendChild(dlg);
  dlg.querySelector('.dbxVClose').onclick=()=>dlg.close();
  dlg.querySelector('.dbxVTab').onclick=()=>openTab(current);
  dlg.querySelector('.dbxVMaxBtn').onclick=()=>{if(document.fullscreenElement===dlg){document.exitFullscreen().catch(()=>{});return}if(dlg.requestFullscreen&&document.fullscreenEnabled){dlg.requestFullscreen().catch(()=>maxToggle());return}maxToggle()};
  const maxToggle=()=>{const on=dlg.classList.toggle('dbxMax');dlg.querySelector('.dbxVMaxBtn').innerHTML=on?'⛶<span> 元の大きさ</span>':'⛶<span> 画面いっぱい</span>';try{localStorage.setItem('dbxViewerMax',on?'1':'')}catch{}};
  document.addEventListener('fullscreenchange',()=>{const fs=document.fullscreenElement===dlg;dlg.classList.toggle('dbxFull',fs);dlg.querySelector('.dbxVMaxBtn').innerHTML=fs?'⛶<span> 元の大きさ</span>':'⛶<span> 画面いっぱい</span>'});
  try{if(localStorage.getItem('dbxViewerMax')){dlg.classList.add('dbxMax');dlg.querySelector('.dbxVMaxBtn').innerHTML='⛶<span> 元の大きさ</span>'}}catch{}
  dlg.querySelector('.dbxVZoomOut').onclick=()=>setZoom(zoom-10);dlg.querySelector('.dbxVZoomIn').onclick=()=>setZoom(zoom+10);
  dlg.addEventListener('close',()=>{if(document.fullscreenElement===dlg)document.exitFullscreen().catch(()=>{});cleanup()});
  dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close()});
 }
 function cleanup(){if(ctrl)ctrl.abort();ctrl=null;if(url)URL.revokeObjectURL(url);url='';wb=null;if(dlg){dlg.querySelector('.dbxVBody').innerHTML='';const sh=dlg.querySelector('.dbxVSheets');sh.hidden=true;sh.innerHTML='';dlg.querySelector('.dbxVZoom').hidden=true}}
 async function openTab(f){
  if(!f)return;const w=window.open('about:blank','_blank');
  try{const r=await fetch(api()+'/dropbox/link?path='+encodeURIComponent(f.path),{cache:'no-store'}),d=await r.json().catch(()=>({}));if(!r.ok||!d.link)throw Error(d.message||'開けませんでした');if(w)w.location.href=d.link;else location.href=d.link}
  catch(e){if(w)w.close();message(e.message||'開けませんでした。')}
 }
 function message(text,withTab){const b=dlg.querySelector('.dbxVBody');b.innerHTML='<div class="dbxVMsg"><p>'+esc(text)+'</p>'+(withTab?'<button type="button" class="dbxVMsgTab">新しいタブで開く</button>':'')+'</div>';const t=b.querySelector('.dbxVMsgTab');if(t)t.onclick=()=>openTab(current)}
 // ── Excel：ポータルの中で読み込んで、シートを切りかえられるようにする（失敗したら Dropbox のプレビュー）
 const SHEET_EXT=/\.(xlsx|xlsm|xls|ods)$/i;
 let xlsxLoading=null;
 function loadXlsx(){if(window.XLSX)return Promise.resolve(window.XLSX);if(!xlsxLoading)xlsxLoading=new Promise((ok,ng)=>{const sc=document.createElement('script');sc.src='https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';sc.onload=()=>window.XLSX?ok(window.XLSX):ng(Error('xlsx'));sc.onerror=()=>{xlsxLoading=null;ng(Error('xlsx'))};document.head.appendChild(sc)});return xlsxLoading}
 function setZoom(z){zoom=Math.max(50,Math.min(200,Math.round(z/10)*10));dlg.querySelector('.dbxVZoomVal').textContent=zoom+'%';const fr=dlg.querySelector('.dbxVBody iframe.dbxSheet');try{if(fr&&fr.contentDocument)fr.contentDocument.body.style.zoom=zoom/100}catch{}try{localStorage.setItem('dbxViewerZoom',String(zoom))}catch{}}
 const SHEET_CSS='html,body{margin:0;background:#fff}body{font:13px/1.45 "Hiragino Sans","Yu Gothic UI","Meiryo",sans-serif;color:#1f2d3a;padding:8px}table{border-collapse:collapse}td,th{border:1px solid #d5dce3;padding:3px 7px;white-space:pre-wrap;vertical-align:top;min-width:40px;max-width:420px}tr:first-child td{background:#f1f5f8;font-weight:700;position:sticky;top:-8px}.empty{color:#7b8794;padding:24px}';
 function renderSheet(i){
  if(!wb)return;const names=visibleSheets();sheetIndex=Math.max(0,Math.min(i,names.length-1));const name=names[sheetIndex],ws=wb.Sheets[name];
  let html='';try{html=ws&&ws['!ref']?window.XLSX.utils.sheet_to_html(ws,{header:'',footer:''}):''}catch{html=''}
  const body=dlg.querySelector('.dbxVBody');body.innerHTML='';const fr=document.createElement('iframe');fr.className='dbxSheet';fr.setAttribute('sandbox','allow-same-origin');fr.title=current.name+' / '+name;
  fr.srcdoc='<!doctype html><html><head><meta charset="utf-8"><style>'+SHEET_CSS+'</style></head><body style="zoom:'+(zoom/100)+'">'+(html||'<p class="empty">このシートは空です。</p>')+'</body></html>';body.appendChild(fr);
  dlg.querySelectorAll('.dbxVSheets [data-sheet]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.sheet===sheetIndex)));
 }
 function visibleSheets(){const meta=(wb.Workbook&&wb.Workbook.Sheets)||[];return wb.SheetNames.filter((n,i)=>!(meta[i]&&meta[i].Hidden))}
 async function showSheet(my){
  const X=await loadXlsx();if(my.signal.aborted)return true;
  const r=await fetch(api()+'/dropbox/link?path='+encodeURIComponent(current.path),{cache:'no-store',signal:my.signal}),d=await r.json().catch(()=>({}));if(!r.ok||!d.link)throw Error('link');
  const f=await fetch(d.link,{signal:my.signal});if(!f.ok)throw Error('download');const buf=await f.arrayBuffer();if(my.signal.aborted)return true;
  wb=X.read(new Uint8Array(buf),{type:'array',cellDates:true});const names=visibleSheets();if(!names.length)throw Error('empty');
  try{zoom=+localStorage.getItem('dbxViewerZoom')||100}catch{zoom=100}
  dlg.querySelector('.dbxVZoom').hidden=false;dlg.querySelector('.dbxVZoomVal').textContent=zoom+'%';
  const bar=dlg.querySelector('.dbxVSheets');bar.innerHTML=names.map((n,i)=>'<button type="button" role="tab" data-sheet="'+i+'" aria-pressed="false">'+esc(n)+'</button>').join('')+'<button type="button" class="dbxVOrig" title="書式（色・罫線など）つきの表示。シートの切りかえはできません">Dropboxの表示で見る</button>';bar.hidden=false;
  bar.onclick=e=>{const b=e.target.closest('[data-sheet]');if(b){renderSheet(+b.dataset.sheet);return}if(e.target.closest('.dbxVOrig'))showPreview(true)};
  renderSheet(0);return true;
 }
 async function show(f){
  if(!f||!f.path)return;ensure();cleanup();current={name:String(f.name||f.path.split('/').pop()),path:String(f.path)};
  dlg.querySelector('.dbxVName').textContent=current.name;dlg.querySelector('.dbxVName').title=current.path;
  if(!dlg.open)dlg.showModal();
  message('読み込み中…');
  if(SHEET_EXT.test(current.name)){ctrl=new AbortController();const my=ctrl,t=setTimeout(()=>my.abort(),90000);try{if(await showSheet(my))return}catch(e){if(my.signal.aborted&&!dlg.open)return;wb=null}finally{clearTimeout(t)}}
  return showPreview(false);
 }
 async function showPreview(keepSheets){
  if(!keepSheets){const sh=dlg.querySelector('.dbxVSheets');sh.hidden=true;sh.innerHTML=''}dlg.querySelector('.dbxVZoom').hidden=true;
  message('読み込み中…');
  if(ctrl)ctrl.abort();ctrl=new AbortController();const my=ctrl,t=setTimeout(()=>my.abort(),90000);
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
