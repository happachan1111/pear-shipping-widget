'use strict';
/* 長期休暇の出荷予定：取引先ごとの「定休日」（毎週の休み）
   ・取引先名の横の「定」ボタンを押すと、その取引先の定休日が出る（その場で変更・保存もできる）
   ・表のマスには何も入れない（見やすさのため）。年末年始などの臨時の休みは、今まで通りマスの「休」で入れる
   ・共有データの1件（id: holiday-regular-closed）に保存。山陰・沖縄・年をまたいで同じ取引先名で共通 */
(()=>{
 const API='https://flat-disk-51b0.sasaki-8ef.workers.dev',ID='holiday-regular-closed',TYPE='holiday_regular_closed',CACHE='tearlum.holiday-regular-closed.v1';
 const DAYS=['日','月','火','水','木','金','土'],ORDER=[1,2,3,4,5,6,0];
 const norm=s=>String(s||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const empty=()=>({version:1,vendors:{}});
 const parse=row=>{try{const m=JSON.parse(row?.memo||'{}');return {...empty(),...m,vendors:m.vendors||{}}}catch{return empty()}};
 let data=(()=>{try{return {...empty(),...JSON.parse(localStorage.getItem(CACHE)||'{}')}}catch{return empty()}})();
 const setData=d=>{data=d;try{localStorage.setItem(CACHE,JSON.stringify(d))}catch{}paint()};
 async function api(path,opt={}){const ac=new AbortController(),t=setTimeout(()=>ac.abort(),30000);try{const r=await fetch(API+path,{credentials:'omit',cache:'no-store',...opt,headers:opt.body?{'Content-Type':'application/json'}:{},signal:ac.signal});if(!r.ok)throw Error('HTTP '+r.status);return r.status===204?{}:await r.json()}finally{clearTimeout(t)}}
 async function load(){const d=await api('/orders/data');const rows=Array.isArray(d.rows)?d.rows:[];const row=rows.find(r=>r.id===ID);setData(parse(row));return row}
 // 最新を読み直してから変更して保存（ほかの人の変更を消さない）
 async function update(mutator){const row=await load();const next=parse(row);mutator(next);next.version=1;next.updatedAt=new Date().toISOString();
  const body={id:ID,date:new Date(Date.now()+9*3600e3).toISOString().slice(0,10),partner:'長期休暇・取引先の定休日',record_type:TYPE,order_count:0,ship_count:0,sheet_url:'',memo:JSON.stringify(next),comments:row?.comments||[]};
  await api('/orders/rows'+(row?'/'+encodeURIComponent(ID):''),{method:row?'PUT':'POST',body:JSON.stringify(body)});setData(next)}
 const get=name=>data.vendors[norm(name)]||null;
 const has=v=>!!(v&&((v.days||[]).length||v.holiday||String(v.note||'').trim()));
 function text(v){if(!has(v))return '';const d=ORDER.filter(i=>(v.days||[]).includes(i)).map(i=>DAYS[i]).join('・');const head=[d&&d+(d.length===1?'曜':''),v.holiday&&'祝日'].filter(Boolean).join('・'),note=String(v.note||'').trim();return [head,note].filter(Boolean).join('\n')}
 function nowHtml(v){const t=text(v);if(!t)return '<span class="muted">まだ登録されていません</span>';const [a,...b]=t.split('\n');const days=has({days:v.days,holiday:v.holiday});return days?esc(a)+(b.length?'<span class="rcNote">'+esc(b.join(' '))+'</span>':''):'<span class="rcNote">'+esc(t)+'</span>'}

 // ── ボタン（表を描くたびに付け直す。行の高さが決まる前に置く）
 function addButtons(){
  for(const inline of document.querySelectorAll('#grid td.vendor .supplierInline')){
   const name=inline.querySelector('.cell[data-r]');if(!name||inline.querySelector('.regClosed'))continue;
   const b=document.createElement('button');b.type='button';b.className='regClosed';b.textContent='定';b.dataset.vendor=String(name.textContent||'').trim();
   let box=inline.querySelector('.vendorBtns');if(!box){box=document.createElement('span');box.className='vendorBtns';inline.appendChild(box)}
   box.appendChild(b);
  }
  paint();
 }
 function paint(){
  for(const b of document.querySelectorAll('#grid .regClosed')){const v=get(b.dataset.vendor),t=text(v);
   b.classList.toggle('set',!!t);b.title=t?b.dataset.vendor+'の定休日：'+t:b.dataset.vendor+'：定休日を登録';b.setAttribute('aria-label',b.title)}
 }

 // ── 吹き出し
 let pop=null,current=null;
 function close(){if(pop){pop.hidden=true;current=null}}
 function open(btn){
  if(!pop){pop=document.createElement('div');pop.id='regClosedPop';pop.className='regClosedPop';pop.setAttribute('role','dialog');pop.hidden=true;document.body.appendChild(pop)}
  current=btn;const name=btn.dataset.vendor,v=get(name)||{days:[],holiday:false,note:''};
  pop.innerHTML='<div class="rcHead"><strong>'+esc(name)+'の定休日</strong><button type="button" class="rcClose" aria-label="閉じる">×</button></div>'+
   '<p class="rcNow">'+nowHtml(v)+'</p>'+
   '<div class="rcDays" role="group" aria-label="曜日">'+ORDER.map(i=>'<button type="button" data-day="'+i+'" aria-pressed="'+(v.days||[]).includes(i)+'" class="'+(i===0?'sun':i===6?'sat':'')+'">'+DAYS[i]+'</button>').join('')+'</div>'+
   '<label class="rcCheck"><input type="checkbox" id="rcHoliday"'+(v.holiday?' checked':'')+'>祝日も休み</label>'+
   '<input type="text" id="rcNote" maxlength="60" placeholder="メモ（例：第3水曜も休み）" value="'+esc(v.note||'')+'">'+
   '<p class="rcHint">長期休暇中の予定は、表の黄色（出荷不可）が優先です。</p>'+
   '<div class="rcFoot"><span class="rcStatus" role="status"></span><button type="button" class="primary rcSave">保存</button></div>';
  pop.hidden=false;
  const r=btn.getBoundingClientRect(),w=pop.offsetWidth,h=pop.offsetHeight;
  let x=r.left,y=r.bottom+6;if(y+h>innerHeight-70)y=Math.max(8,r.top-h-6);x=Math.max(8,Math.min(x,innerWidth-w-8));
  pop.style.left=x+'px';pop.style.top=y+'px';
  pop.querySelector('.rcSave').focus({preventScroll:true});
 }
 async function save(){
  if(!current)return;const name=current.dataset.vendor,st=pop.querySelector('.rcStatus'),btn=pop.querySelector('.rcSave');
  const days=[...pop.querySelectorAll('.rcDays [aria-pressed="true"]')].map(b=>+b.dataset.day),holiday=pop.querySelector('#rcHoliday').checked,note=pop.querySelector('#rcNote').value.trim();
  btn.disabled=true;st.textContent='保存中…';st.classList.remove('error');
  try{await update(d=>{const k=norm(name);if(!days.length&&!holiday&&!note)delete d.vendors[k];else d.vendors[k]={name,days,holiday,note}});
   pop.querySelector('.rcNow').innerHTML=nowHtml(get(name)||{});st.textContent='保存しました';
  }catch{st.textContent='保存できませんでした。もう一度押してください';st.classList.add('error')}finally{btn.disabled=false}
 }
 document.addEventListener('click',e=>{
  const b=e.target.closest?.('.regClosed');
  if(b){e.preventDefault();e.stopPropagation();if(current===b&&!pop.hidden)close();else open(b);return}
  if(!pop||pop.hidden)return;
  if(!pop.contains(e.target)){close();return}
  const day=e.target.closest('.rcDays button');if(day){day.setAttribute('aria-pressed',String(day.getAttribute('aria-pressed')!=='true'));return}
  if(e.target.closest('.rcClose')){close();return}
  if(e.target.closest('.rcSave'))save();
 },true);
 // 定ボタンを押したときに、表のマス選択が始まらないように
 document.addEventListener('pointerdown',e=>{if(e.target.closest?.('.regClosed,#regClosedPop'))e.stopPropagation()},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&pop&&!pop.hidden){e.stopPropagation();close()}else if(e.key==='Enter'&&e.target.id==='rcNote'){e.preventDefault();save()}},true);
 addEventListener('scroll',e=>{if(pop&&!pop.hidden&&!pop.contains(e.target))close()},true);

 // 取引先名が「…」で切れているときは、触れる（押す・マウスを乗せる）と正式な名前を出す
 let tip=null,tipTimer=0;
 function showTip(el){const full=String(el.textContent||'').trim();if(!full||el.scrollWidth<=el.clientWidth+1)return;
  if(!tip){tip=document.createElement('div');tip.className='vendorNameTip';tip.setAttribute('aria-hidden','true');document.body.appendChild(tip)}
  tip.textContent=full;tip.hidden=false;const r=el.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
  let x=r.left,y=r.top-h-6;if(y<6)y=r.bottom+6;x=Math.max(6,Math.min(x,innerWidth-w-6));tip.style.left=x+'px';tip.style.top=y+'px';
  clearTimeout(tipTimer);tipTimer=setTimeout(()=>{if(tip)tip.hidden=true},2500)}
 const nameEl=t=>t?.closest?.('#grid td.vendor .supplierInline>.cell[data-r]');
 document.addEventListener('pointerdown',e=>{const el=nameEl(e.target);if(el)showTip(el)},true);
 document.addEventListener('pointerover',e=>{const el=nameEl(e.target);if(el&&e.pointerType==='mouse')showTip(el)});
 document.addEventListener('pointerout',e=>{if(nameEl(e.target)&&e.pointerType==='mouse'&&tip){clearTimeout(tipTimer);tip.hidden=true}});
 addEventListener('scroll',()=>{if(tip)tip.hidden=true},true);
 document.addEventListener('shipping-grid-drawn',addButtons);
 addButtons();load().catch(()=>{});
})();
