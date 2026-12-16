'use strict';
/* 長期休暇の出荷予定：出荷不可（黄色 #FFC000）のバーに関する表示を、表の描画後（shipping-grid-drawn）に重ねる。
   ・連続4日以上のバーの中に「12月29日～1月5日」と期間を表示
   ・連続4日以上のバーの最後の2日に、2日地域のお届け不可を示す色を重ねる（黄色が基準）
   ・取引先名の横の「✉」から、お客様向けの案内文（1日地域／2日地域）を日付入りでコピー
   表の描画処理（holiday-shipping.js）とデータには手を入れない。重ねる要素はクリックを下のマスへ通す。 */
(()=>{
 const MIN_DAYS=4,CLOSED='#FFC000',TWO_DAY=2;
 const md=iso=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||''));return m?Number(m[2])+'月'+Number(m[3])+'日':''};
 const addDays=(iso,n)=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||''));if(!m)return '';const d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]+n));return d.toISOString().slice(0,10)};
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

 /** 備考の「1月13日まで休み」「13日まで出荷不可」などから日付を読む。月がなければ after 以降で最初のその日 */
 function noteUntil(text,after){
  const t=String(text||'').normalize('NFKC');
  const m=/(?:(\d{1,2})\s*[月\/]\s*)?(\d{1,2})\s*日?\s*(?:\(.\))?\s*まで\s*(?:お?休|出荷不可|出荷停止|発送不可|休業)/.exec(t);
  if(!m)return '';
  const day=+m[2],a=/^(\d{4})-(\d{2})-(\d{2})/.exec(after||'');if(!a||day<1||day>31)return '';
  let y=+a[1],mo=m[1]?+m[1]:+a[2];
  const iso=(y,mo,d)=>{const x=new Date(Date.UTC(y,mo-1,d));return x.getUTCMonth()===mo-1?x.toISOString().slice(0,10):''};
  let d=iso(y,mo,day);
  if(m[1]){if(d&&d<after)d=iso(y+1,mo,day)}else{for(let i=0;i<3&&d&&d<=after;i++){mo++;if(mo>12){mo=1;y++}d=iso(y,mo,day)}}
  return d||'';
 }
 function rowNotes(plan,r){
  const sheet=plan.sheets[0],out=[];
  for(let c=plan.dateCols+1;c<(sheet.cells[r]?.length||0);c++){const m=(sheet.merges||[]).find(m=>r>=m[0]&&r<=m[2]&&c>=m[1]&&c<=m[3]);const v=sheet.cells[m?m[0]:r]?.[m?m[1]:c]?.v;if(v)out.push(String(v))}
  return out.join('\n');
 }
 const daysBetween=(a,b)=>Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000);

 /** 取引先ごとの出荷不可の連続区間。日付は表の日付行（YYYY-MM-DD）から取る。
     表の最終日まで続く区間は、備考に「○日まで休み」があればその日まで伸ばす */
 function closedRuns(plan,minDays=MIN_DAYS){
  const sheet=plan?.sheets?.[0];if(!sheet||!Array.isArray(sheet.cells))return [];
  const dateRow=sheet.cells[plan.dateRow]||[],runs=[];
  const cellAt=(r,c)=>{const m=(sheet.merges||[]).find(m=>r>=m[0]&&r<=m[2]&&c>=m[1]&&c<=m[3]);return sheet.cells[m?m[0]:r]?.[m?m[1]:c]};
  const closed=(r,c)=>{const cell=cellAt(r,c);return !!cell&&String(plan.styles?.[cell.s]?.bg||'').toUpperCase()===CLOSED};
  for(let r=plan.firstSupplier;r<=plan.lastSupplier;r++){
   let start=0;
   for(let c=1;c<=plan.dateCols+1;c++){
    const on=c<=plan.dateCols&&closed(r,c);
    if(on&&!start)start=c;
    if(!on&&start){
     const end=c-1,from=String(dateRow[start]?.v||'');let to=String(dateRow[end]?.v||''),noteExtended=false;
     // 黄色のバーが基準で、バーの中の期間は塗った黄色の最初～最後をそのまま表示する。
     // 表の最終日まで続くときは、備考の「○日まで休み」をその休みの最終日として表示する（案内文の計算では黄色の終わりをその2日後とみなす）
     let closeTo=to;
     if(end===plan.dateCols){const until=noteUntil(rowNotes(plan,r),from);if(until&&until>=from&&daysBetween(to,until)<=31){closeTo=until;if(addDays(until,TWO_DAY)>to){to=addDays(until,TWO_DAY);noteExtended=true}}}
     const days=daysBetween(from,to)+1;
     if(days>=minDays)runs.push({r,start,end,days,from,to,closeTo,noteExtended,label:md(from)+'～'+md(closeTo)});
     start=0;
    }
   }
  }
  return runs;
 }

 /** お客様向けの案内文。休み S～E（バーの中の期間＝塗った黄色。表の最後まで続くときは備考の日付まで）を基準に、N日地域は
     お届け不可 S+N ～ E+N、ご案内は「S+N-1 以前」「E+N+1 以降」。
     例（カナール 12/30～1/4）：1日地域 12/31～1/5・12/30以前・1/6以降／2日地域 1/1～1/6・12/31以前・1/7以降 */
 function mailText(plan,run,transitDays){
  const end=run.closeTo||run.to,from=addDays(run.from,transitDays),to=addDays(end,transitDays),before=addDays(run.from,transitDays-1),after=addDays(end,transitDays+1);
  // 文面での呼び方（表の種類ごと）。お盆の表は「夏季休業」と案内する
  const season=({gw:'ゴールデンウィーク',obon:'夏季休業',yearend:'年末年始'})[plan?.kind]||String(plan?.label||'長期休暇');
  if(!from||!to||from>to)return ''; // 短い休みで、この地域のお届けに影響がない
  return 'この程ご注文のお品でございますが、大変恐縮ながら、\n'+season+'は出荷元休業日の関係で、\n「'+(from===to?md(from):md(from)+'～'+md(to))+'」のお届けは承ることができかねてしまいます。\n\nお客様にご不便をお掛けして大変心苦しいのですが、\nお届け日のご変更をお願いできませんでしょうか。\n\n※お届け希望日を「'+md(before)+'以前」または「'+md(after)+'以降」でご指定いただければ幸いです。';
 }

 /** 案内文に使う区間：4日以上の中で一番長いもの（同じ長さなら先のもの）。なければその取引先の一番長い区間 */
 function mainRun(plan,r){
  const pick=list=>list.filter(x=>x.r===r).sort((a,b)=>b.days-a.days||a.start-b.start)[0];
  return pick(closedRuns(plan))||pick(closedRuns(plan,1))||null;
 }

 function getPlan(){try{return window.shippingColors?.getTable?.().plan||null}catch{return null}}

 function overlay(grid,table,r,cols,className,text,strip){
  const tds=[];
  for(const c of cols){const b=table.querySelector('.cell[data-r="'+r+'"][data-c="'+c+'"]');const td=b?.closest('td');if(td&&!tds.includes(td))tds.push(td)}
  if(!tds.length)return;
  const hb=grid.getBoundingClientRect(),a=tds[0].getBoundingClientRect(),z=tds[tds.length-1].getBoundingClientRect();
  const el=document.createElement('span');el.className=className;el.setAttribute('aria-hidden','true');
  if(text){el.textContent=text;el.title='出荷不可 '+text}
  el.style.left=(a.left-hb.left+grid.scrollLeft+(strip?3:0))+'px';el.style.width=(z.right-a.left-(strip?6:0))+'px';
  // 線（お届け不可）はセルの下の内側に細く引く。黄色やセルの選択は隠さない
  el.style.top=(a.top-hb.top+grid.scrollTop+(strip?a.height-strip.bottom-strip.height:0))+'px';el.style.height=(strip?strip.height:a.height)+'px';
  grid.appendChild(el);
  // 期間の文字が入りきらないとき（狭い画面の週ごとの表など）は短くする：12月23日～1月4日 → 12/23～1/4 → ～1/4
  if(text&&el.scrollWidth>el.clientWidth+1){
   const short=text.replace(/(\d+)月(\d+)日/g,'$1/$2');el.textContent=short;
   if(el.scrollWidth>el.clientWidth+1){el.style.fontSize='11px';el.style.padding='0 2px'}
   if(el.scrollWidth>el.clientWidth+1){const end=short.split('～')[1];if(end)el.textContent='～'+end}
   if(el.scrollWidth>el.clientWidth+1)el.remove();
  }
 }

 function ensureLegend(){
  const base=document.getElementById('closureLegend');
  if(!base||document.getElementById('twoDayLegend'))return;
  const s=document.createElement('span');s.id='twoDayLegend';s.innerHTML='<i class="lineSwatch d1"></i> お届け不可（1日地域） <i class="lineSwatch d2"></i> お届け不可（2日地域）';
  base.after(s);
 }

 function draw(){
  const grid=document.getElementById('grid');if(!grid)return;
  grid.querySelectorAll('.closedRunLabel,.twoDayZone,.deliveryLine').forEach(e=>e.remove());
  const plan=getPlan();if(!plan)return;
  ensureLegend();
  // 取引先名の横にメールボタン（行の高さが変わることがあるので、色やラベルの位置を測る前に置く）
  for(const inline of grid.querySelectorAll('td.vendor .supplierInline')){
   const name=inline.querySelector('.cell[data-r]');if(!name||inline.querySelector('.mailCopy'))continue;
   const r=+name.dataset.r,run=mainRun(plan,r),supplier=String(plan.sheets[0].cells[r]?.[0]?.v||'取引先');
   const b=document.createElement('button');b.type='button';b.className='mailCopy';b.dataset.mailR=String(r);b.textContent='✉';
   b.disabled=!run;b.title=run?supplier+'：お届け日のご案内文をコピー':'出荷不可の期間がないため、案内文はありません';
   b.setAttribute('aria-label',b.title);
   (inline.querySelector('.vendorBtns')||inline).appendChild(b);
  }
  const tables=[...grid.querySelectorAll('table.weekTable')];
  for(const run of closedRuns(plan)){
   const dateRow=plan.sheets[0].cells[plan.dateRow]||[],last=new Set([addDays(run.to,-1),run.to]);
   const twoDay=[];void last;void dateRow;
   const all=[];for(let c=run.start;c<=run.end;c++)if(!twoDay.includes(c))all.push(c);
   // お届けできない日の線：黄色（出荷不可）の後ろで、まだお届けできない日だけ。N日地域は 最終日+1 ～ 最終日+N（✉の案内文と同じ計算）
   const lines=[1,2].map(n=>{const e=run.closeTo||run.to,f=addDays(e,1),t=addDays(e,n),cols=[];for(let c=1;c<=plan.dateCols;c++){const d=String(dateRow[c]?.v||'').slice(0,10);if(d&&d>=f&&d<=t)cols.push(c)}return {n,cols}});
   for(const table of tables){
    if(run.label.includes('月')){
     // 「△」「未定」など文字が入っているマスには期間を重ねない（「休」は右上の小さい印なので重ねてよい）
     const row=plan.sheets[0].cells[run.r]||[],hasText=c=>{const v=String(row[c]?.v??'').trim();return v&&v!=='休'};
     const shown=all.filter(c=>table.querySelector('.cell[data-r="'+run.r+'"][data-c="'+c+'"]'));
     let cols=shown;
     if(shown.some(hasText)){let best=[],cur=[];for(const c of shown){if(hasText(c)||(cur.length&&c!==cur[cur.length-1]+1)){if(cur.length>best.length)best=cur;cur=[]}if(!hasText(c))cur.push(c)}if(cur.length>best.length)best=cur;cols=best}
     if(cols.length)overlay(grid,table,run.r,cols,'closedRunLabel',run.label);
    }
    for(const l of lines)if(l.cols.length)overlay(grid,table,run.r,l.cols,'deliveryLine d'+l.n,'',l.n===1?{bottom:8,height:4}:{bottom:2,height:4});
   }
  }
 }

 // ---- 案内文のダイアログ ----
 let dialog=null;
 function copyText(text){
  const fallback=t=>new Promise((ok,no)=>{const ta=document.createElement('textarea');ta.value=t;ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0';(dialog||document.body).appendChild(ta);ta.select();try{document.execCommand('copy')?ok():no(Error('copy'))}catch(e){no(e)}finally{ta.remove()}});
  return navigator.clipboard?.writeText?navigator.clipboard.writeText(text).catch(()=>fallback(text)):fallback(text);
 }
 function openMail(r){
  const plan=getPlan(),run=plan&&mainRun(plan,r);if(!run)return;
  const supplier=String(plan.sheets[0].cells[r]?.[0]?.v||'取引先');
  if(!dialog){
   dialog=document.createElement('dialog');dialog.id='mailCopyDialog';dialog.setAttribute('aria-labelledby','mailCopyTitle');
   document.body.appendChild(dialog);
   dialog.addEventListener('click',e=>{
    if(e.target===dialog||e.target.closest('[data-mail-close]')){dialog.close();return}
    const btn=e.target.closest('[data-mail-copy]');if(!btn)return;
    const text=dialog.querySelector('textarea[data-mail-text="'+btn.dataset.mailCopy+'"]').value,st=dialog.querySelector('#mailCopyStatus');
    copyText(text).then(()=>{st.textContent=(btn.dataset.mailCopy==='1'?'1日地域':'2日地域')+'の文面をコピーしました。日付を確認してからメールに貼り付けてください。';st.classList.remove('error')}).catch(()=>{st.textContent='自動でコピーできませんでした。下の文面を選択してコピーしてください。';st.classList.add('error')});
   });
  }
  const t1=mailText(plan,run,1),t2=mailText(plan,run,2);
  dialog.innerHTML='<div class="mailCopyHead"><h2 id="mailCopyTitle">'+esc(supplier)+'：お届け日のご案内</h2><button type="button" data-mail-close aria-label="閉じる">×</button></div>'
   +'<p class="mailCopyWarn" role="note"><strong>⚠ AI自動計算です。あくまで参考として使用してください。</strong><br>日付が実際と違う場合があります。送る前に必ずカレンダーと備考を確認してください。</p>'
   +'<p class="mailCopyNote">出荷不可：'+esc(md(run.from))+'～'+esc(md(run.closeTo))+(run.closeTo!==run.to||run.noteExtended?'・終わりの日は備考から':'')+'（'+esc(plan.label||'')+'）。カレンダーの出荷不可から自動で作っています。お客様の地域に合わせて選んでください。</p>'
   +'<div class="mailCopyOptions">'
   +['1','2'].map(k=>{const t=k==='1'?t1:t2;return '<section><div class="mailCopyRow"><strong>'+k+'日地域</strong><button type="button" class="primary" data-mail-copy="'+k+'"'+(t?'':' disabled')+'>コピー</button></div>'+(t?'<textarea readonly rows="9" data-mail-text="'+k+'">'+esc(t)+'</textarea>':'<p class="mailCopyNone">この休みの長さでは、'+k+'日地域のお届けに影響がないため、ご案内は不要です。</p>')+'</section>'}).join('')
   +'</div><p id="mailCopyStatus" class="mailCopyStatus" role="status"></p>';
  dialog.showModal();
  dialog.querySelector('[data-mail-copy]:not(:disabled)')?.focus();
 }
 document.addEventListener('click',e=>{const b=e.target.closest('.mailCopy[data-mail-r]');if(!b)return;e.preventDefault();e.stopPropagation();openMail(+b.dataset.mailR)},true);

 document.addEventListener('shipping-grid-drawn',()=>requestAnimationFrame(draw));
 window.holidayClosedRuns=closedRuns; // テスト用
 window.holidayMailText=mailText;     // テスト用
 window.holidayNoteUntil=noteUntil;   // テスト用
})();
