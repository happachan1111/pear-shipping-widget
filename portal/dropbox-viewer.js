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
 let dlg=null,url='',ctrl=null,current=null,zoom=100,sheetIndex=0;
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
 function cleanup(){if(ctrl)ctrl.abort();ctrl=null;if(url)URL.revokeObjectURL(url);url='';book=null;sheets=[];if(dlg){dlg.querySelector('.dbxVBody').innerHTML='';const sh=dlg.querySelector('.dbxVSheets');sh.hidden=true;sh.innerHTML='';dlg.querySelector('.dbxVZoom').hidden=true}}
 async function openTab(f){
  if(!f)return;const w=window.open('about:blank','_blank');
  try{const r=await fetch(api()+'/dropbox/link?path='+encodeURIComponent(f.path),{cache:'no-store'}),d=await r.json().catch(()=>({}));if(!r.ok||!d.link)throw Error(d.message||'開けませんでした');if(w)w.location.href=d.link;else location.href=d.link}
  catch(e){if(w)w.close();message(e.message||'開けませんでした。')}
 }
 function message(text,withTab){const b=dlg.querySelector('.dbxVBody');b.innerHTML='<div class="dbxVMsg"><p>'+esc(text)+'</p>'+(withTab?'<button type="button" class="dbxVMsgTab">新しいタブで開く</button>':'')+'</div>';const t=b.querySelector('.dbxVMsgTab');if(t)t.onclick=()=>openTab(current)}
 // ── Excel：ポータルの中で読み込んで、書式（色・罫線・列の幅・結合など）つきで表示し、シートを切りかえられるようにする
 //    xlsx / xlsm だけ。読み込めないときや xls などは、今までどおり Dropbox のプレビュー
 const SHEET_EXT=/\.(xlsx|xlsm)$/i;
 let libLoading=null;
 function loadLib(){if(window.ExcelJS)return Promise.resolve(window.ExcelJS);if(!libLoading)libLoading=new Promise((ok,ng)=>{const sc=document.createElement('script');sc.src='https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';sc.onload=()=>window.ExcelJS?ok(window.ExcelJS):ng(Error('lib'));sc.onerror=()=>{libLoading=null;ng(Error('lib'))};document.head.appendChild(sc)});return libLoading}
 function setZoom(z){zoom=Math.max(50,Math.min(200,Math.round(z/10)*10));dlg.querySelector('.dbxVZoomVal').textContent=zoom+'%';const fr=dlg.querySelector('.dbxVBody iframe.dbxSheet');try{if(fr&&fr.contentDocument)fr.contentDocument.body.style.zoom=zoom/100}catch{}try{localStorage.setItem('dbxViewerZoom',String(zoom))}catch{}}
 // Office の標準テーマ色（theme番号 → 色）
 const THEME=['FFFFFF','000000','E7E6E6','44546A','4472C4','ED7D31','A5A5A5','FFC000','5B9BD5','70AD47'];
 const INDEXED=['000000','FFFFFF','FF0000','00FF00','0000FF','FFFF00','FF00FF','00FFFF','000000','FFFFFF','FF0000','00FF00','0000FF','FFFF00','FF00FF','00FFFF','800000','008000','000080','808000','800080','008080','C0C0C0','808080','9999FF','993366','FFFFCC','CCFFFF','660066','FF8080','0066CC','CCCCFF','000080','FF00FF','FFFF00','00FFFF','800080','800000','008080','0000FF','00CCFF','CCFFFF','CCFFCC','FFFF99','99CCFF','FF99CC','CC99FF','FFCC99','3366FF','33CCCC','99CC00','FFCC00','FF9900','FF6600','666699','969696','003366','339966','003300','333300','993300','993366','333399','333333'];
 function tint(hex,t){if(!t)return hex;let [r,g,b]=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));const f=c=>t<0?c*(1+t):c+(255-c)*t;return [r,g,b].map(c=>Math.round(f(c)).toString(16).padStart(2,'0')).join('')}
 function color(c,fallback){if(!c)return fallback;let h='';if(c.argb)h=String(c.argb).slice(-6);else if(c.theme!==undefined)h=THEME[c.theme]||'';else if(c.indexed!==undefined)h=c.indexed===64?'':INDEXED[c.indexed]||'';if(!h)return fallback;return '#'+tint(h,c.tint||0)}
 function bdr(b){if(!b||!b.style)return '';const w={thin:'1px solid',hair:'1px solid',dotted:'1px dotted',dashed:'1px dashed',medium:'2px solid',mediumDashed:'2px dashed',thick:'3px solid',double:'3px double'}[b.style]||'1px solid';return w+' '+color(b.color,'#000')}
 function pad(n){return String(n).padStart(2,'0')}
 function cellText(cell){const v=cell.value;if(v==null)return '';if(v instanceof Date){const d=new Date(v.getTime()+v.getTimezoneOffset()*60000),f=String(cell.numFmt||'');if(/h|ss/.test(f.replace(/"[^"]*"/g,''))&&!/[ymd]/i.test(f))return d.getHours()+':'+pad(d.getMinutes());if(/yy/i.test(f))return d.getFullYear()+'/'+(d.getMonth()+1)+'/'+d.getDate();return (d.getMonth()+1)+'/'+d.getDate()}
  if(typeof v==='object'){if(v.richText)return v.richText.map(x=>x.text).join('');if('result' in v)return cellText({value:v.result,numFmt:cell.numFmt});if(v.text)return String(v.text);if(v.error)return String(v.error);return ''}
  if(typeof v==='number'){const f=String(cell.numFmt||'');if(/%/.test(f))return (Math.round(v*1000)/10)+'%';if(/#,##0/.test(f))return v.toLocaleString('ja-JP',{maximumFractionDigits:(f.split('.')[1]||'').replace(/[^0#]/g,'').length});return String(Math.round(v*1e10)/1e10)}
  return String(v)}
 function sheetHtml(ws){
  const dim=ws.dimensions;if(!dim||!ws.actualRowCount)return '';
  const maxR=Math.min(dim.bottom,3000),maxC=Math.min(dim.right,200);
  const skip=new Set(),span={};
  for(const m of (ws.model.merges||[])){const [a,b]=m.split(':');const ca=ws.getCell(a),cb=ws.getCell(b||a);const r1=ca.row,c1=ca.col,r2=cb.row,c2=cb.col;span[r1+':'+c1]=[r2-r1+1,c2-c1+1];for(let r=r1;r<=r2;r++)for(let c=c1;c<=c2;c++)if(r!==r1||c!==c1)skip.add(r+':'+c)}
  let cols='',tw=0;const hideC=[];for(let c=1;c<=maxC;c++){const col=ws.getColumn(c);hideC[c]=!!col.hidden;if(hideC[c])continue;const w=Math.round(((col.width||8.43)*7+5));tw+=w;cols+='<col style="width:'+w+'px">'}
  let rows='';
  for(let r=1;r<=maxR;r++){const row=ws.getRow(r);if(row.hidden)continue;const h=row.height?Math.round(row.height*4/3):20;let tds='';
   for(let c=1;c<=maxC;c++){if(hideC[c]||skip.has(r+':'+c))continue;const cell=row.getCell(c),s=cell.style||{},st=[];
    const f=s.fill;if(f&&f.type==='pattern'&&f.pattern&&f.pattern!=='none'){const bg=color(f.fgColor,'')||color(f.bgColor,'');if(bg)st.push('background:'+bg)}
    const fo=s.font||{};if(fo.bold)st.push('font-weight:700');if(fo.italic)st.push('font-style:italic');if(fo.underline)st.push('text-decoration:underline');if(fo.strike)st.push('text-decoration:line-through');const fc=color(fo.color,'');if(fc&&fc!=='#000000')st.push('color:'+fc);if(fo.size&&fo.size!==11)st.push('font-size:'+Math.round(fo.size*4/3)+'px');
    const al=s.alignment||{},v=cell.value,isNum=typeof v==='number'||(v&&typeof v==='object'&&typeof v.result==='number');const ha=al.horizontal||(isNum?'right':'');if(ha&&ha!=='general')st.push('text-align:'+(ha==='centerContinuous'?'center':ha==='distributed'?'justify':ha));st.push('vertical-align:'+({top:'top',middle:'middle',center:'middle'}[al.vertical]||'bottom'));if(al.wrapText)st.push('white-space:pre-wrap');
    const b=s.border||{};const bt=bdr(b.top),bb=bdr(b.bottom),bl=bdr(b.left),br=bdr(b.right);if(bt)st.push('border-top:'+bt);if(bb)st.push('border-bottom:'+bb);if(bl)st.push('border-left:'+bl);if(br)st.push('border-right:'+br);
    const sp=span[r+':'+c];tds+='<td'+(sp?(sp[0]>1?' rowspan="'+sp[0]+'"':'')+(sp[1]>1?' colspan="'+sp[1]+'"':''):'')+(st.length?' style="'+st.join(';')+'"':'')+'>'+esc(cellText(cell))+'</td>'}
   rows+='<tr style="height:'+h+'px">'+tds+'</tr>'}
  return '<table style="width:'+tw+'px"><colgroup>'+cols+'</colgroup>'+rows+'</table>'+(dim.bottom>maxR?'<p class="more">（長いため'+maxR+'行目まで表示しています。全部は「新しいタブで開く」で見てください）</p>':'');
 }
 const SHEET_CSS='html,body{margin:0;background:#fff}body{font:15px/1.3 "Yu Gothic UI","Meiryo","Hiragino Sans",sans-serif;color:#000;padding:8px}table{border-collapse:collapse;table-layout:fixed}td{padding:1px 3px;white-space:nowrap;overflow:hidden;border:1px solid #e2e2e2;vertical-align:bottom}.empty,.more{color:#6b7480;padding:16px;font-size:13px}';
 let book=null,sheets=[];
 function renderSheet(i){
  if(!book)return;sheetIndex=Math.max(0,Math.min(i,sheets.length-1));const ws=sheets[sheetIndex];
  let html='';try{html=sheetHtml(ws)}catch(e){html=''}
  const body=dlg.querySelector('.dbxVBody');body.innerHTML='';const fr=document.createElement('iframe');fr.className='dbxSheet';fr.setAttribute('sandbox','allow-same-origin');fr.title=current.name+' / '+ws.name;
  fr.srcdoc='<!doctype html><html><head><meta charset="utf-8"><style>'+SHEET_CSS+'</style></head><body style="zoom:'+(zoom/100)+'">'+(html||'<p class="empty">このシートは空です。</p>')+'</body></html>';body.appendChild(fr);
  dlg.querySelectorAll('.dbxVSheets [data-sheet]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.sheet===sheetIndex)));
 }
 async function showSheet(my){
  const E=await loadLib();if(my.signal.aborted)return true;
  const r=await fetch(api()+'/dropbox/link?path='+encodeURIComponent(current.path),{cache:'no-store',signal:my.signal}),d=await r.json().catch(()=>({}));if(!r.ok||!d.link)throw Error('link');
  const f=await fetch(d.link,{signal:my.signal});if(!f.ok)throw Error('download');const buf=await f.arrayBuffer();if(my.signal.aborted)return true;
  book=new E.Workbook();await book.xlsx.load(new Uint8Array(buf));sheets=book.worksheets.filter(w=>!w.state||w.state==='visible');if(!sheets.length)throw Error('empty');
  try{zoom=+localStorage.getItem('dbxViewerZoom')||100}catch{zoom=100}
  dlg.querySelector('.dbxVZoom').hidden=false;dlg.querySelector('.dbxVZoomVal').textContent=zoom+'%';
  const bar=dlg.querySelector('.dbxVSheets');bar.innerHTML=sheets.map((w,i)=>'<button type="button" role="tab" data-sheet="'+i+'" aria-pressed="false">'+esc(w.name)+'</button>').join('')+'<button type="button" class="dbxVOrig" title="Dropboxのプレビューで見る（シートの切りかえはできません）">Dropboxの表示で見る</button>';bar.hidden=false;
  bar.onclick=e=>{const b=e.target.closest('[data-sheet]');if(b){renderSheet(+b.dataset.sheet);return}if(e.target.closest('.dbxVOrig'))showPreview(true)};
  renderSheet(0);return true;
 }
 async function show(f){
  if(!f||!f.path)return;ensure();cleanup();current={name:String(f.name||f.path.split('/').pop()),path:String(f.path)};
  dlg.querySelector('.dbxVName').textContent=current.name;dlg.querySelector('.dbxVName').title=current.path;
  if(!dlg.open)dlg.showModal();
  message('読み込み中…');
  if(SHEET_EXT.test(current.name)){ctrl=new AbortController();const my=ctrl,t=setTimeout(()=>my.abort(),90000);try{if(await showSheet(my))return}catch(e){if(my.signal.aborted&&!dlg.open)return;book=null}finally{clearTimeout(t)}}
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
