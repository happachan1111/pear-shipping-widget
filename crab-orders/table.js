/* カニ 発注・出荷件数（表）
   ・訳セコ1kg：4社の発注件数・箱数・出荷件数と価格（価格は「せり情報」から。入っていない日は前の日の価格を引き継ぐ）
   ・高級セコ（浜勝）：4サイズの出荷数と単価（単価は入っていない日は前の日を引き継ぐ）
   件数は今までと同じ記録（🦀 取引先名の order / ship）を読み書きするので、ほかの画面とも数字がそろう。
   箱数・高級セコは 1日1件の記録（id: crab-table|日付）に保存する。 */
(()=>{
'use strict';
const API='https://flat-disk-51b0.sasaki-8ef.workers.dev',TABLE='crab_table_v1';
const $=id=>document.getElementById(id);
const VENDORS=[['山根商店','山根'],['梅吉水産','梅吉'],['中村商店','中村'],['浜勝商店','浜勝']];
const KOUKYU=[['150x4','150g×4枚'],['150x7','150g×7枚'],['180x3','180g×3枚'],['180x5','180g×5枚']];
const WD='日月火水木金土',CARRY_DAYS=60;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const yen=n=>n==null?'—':'¥'+Math.round(n).toLocaleString('ja-JP');
const num=n=>n==null?'':Number(n).toLocaleString('ja-JP');
const nz=n=>n?num(n):''; // 0だけのときは表示しない
const line=(label,n,unit,extra='')=>n?`<span>${label} <b>${num(n)}</b>${unit}${extra}</span>`:'';
const card=(title,body,cls='')=>`<div class="ctCard${cls}"><strong>${title}</strong>${body||'<span class="none">まだありません</span>'}</div>`;
const pad=n=>String(n).padStart(2,'0');
const todayStr=(()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());return p})();
const [TY,TM]=todayStr.split('-').map(Number);
let rows=[],year=TY,month=TM,tab='wake',busy=false;
let counts=new Map(),auction=new Map(),extra=new Map(),extraRows=new Map();

// ── 読み込み
async function api(path,opt={}){const ac=new AbortController(),t=setTimeout(()=>ac.abort(),30000);try{const r=await fetch(API+path,{cache:'no-store',credentials:'omit',...opt,headers:opt.body?{'Content-Type':'application/json'}:{},signal:ac.signal});if(!r.ok)throw Error('通信エラー '+r.status);return r.status===204?{}:await r.json()}catch(e){if(e instanceof TypeError||e.name==='AbortError')throw Error('共有データのサーバーにつながりませんでした。少し待ってから、もう一度お試しください。');throw e}finally{clearTimeout(t)}}
const company=r=>String(r.partner||'').replace(/^🦀\s*/,'');
const isCount=r=>String(r.partner||'').startsWith('🦀 ')&&['order','ship'].includes(r.record_type||'order');
const isKoukyu=r=>/高級/.test(String(r.memo||''));
function parsePrice(v){const s=String(v??'').normalize('NFKC').replace(/,/g,'');const ns=(s.match(/\d+(?:\.\d+)?/g)||[]).map(Number).filter(n=>n>0);if(!ns.length)return null;if(ns.length===1)return ns[0]<100?ns[0]*1000:ns[0];let [a,b]=ns;if(a<100&&b>=1000)a*=1000;else if(a<b/5){const k=Math.pow(10,String(Math.round(b)).length-String(Math.round(a)).length);a*=k}return Math.round((a+b)/2)}
function index(){
 counts=new Map();auction=new Map();extra=new Map();extraRows=new Map();
 for(const r of rows){
  if(isCount(r)){const d=r.date,p=company(r);if(!counts.has(d))counts.set(d,{});const o=counts.get(d);o[p]=o[p]||{order:0,ship:0,koukyuOrder:0,ids:[]};const t=r.record_type||'order',n=Number(t==='order'?r.order_count:r.ship_count)||0;if(t==='order'&&p==='浜勝商店'&&isKoukyu(r))o[p].koukyuOrder+=n;else o[p][t]+=n;o[p].ids.push(r)}
  else if(r.record_type==='crab_auction_price'){let m={};try{m=JSON.parse(r.memo||'{}')}catch{}const p=m.partner||String(r.partner||'').replace(/^カニせり情報:/,''),v=parsePrice(m.price);if(v==null)continue;const k=r.date+'|'+p,old=auction.get(k);if(!old||(m.createdAt||0)>=old.at)auction.set(k,{v,at:m.createdAt||0,raw:m.price})}
  else if(r.record_type===TABLE){let m={};try{m=JSON.parse(r.memo||'{}')}catch{}extra.set(r.date,m);extraRows.set(r.date,r)}
 }
}
async function load(){
 $('status').textContent='読み込み中…';
 try{const d=await api('/orders/data');rows=Array.isArray(d.rows)?d.rows:[];index();$('status').textContent='';render()}
 catch(e){$('status').textContent='共有データを読み込めませんでした。「更新」を押してください。';render()}
}

// ── 日付
function daysIn(y,m){return new Date(Date.UTC(y,m,0)).getUTCDate()}
function dstr(y,m,d){return y+'-'+pad(m)+'-'+pad(d)}
function addDays(s,n){const t=new Date(s+'T00:00:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10)}
function wd(s){return new Date(s+'T00:00:00Z').getUTCDay()}
function monthDates(y,m){return Array.from({length:daysIn(y,m)},(_,i)=>dstr(y,m,i+1))}

// ── 値の取り出し（引き継ぎつき）
function getRaw(kind,key,date){
 if(kind==='auction'){const a=auction.get(date+'|'+key);return a?a.v:null}
 const e=extra.get(date)||{};
 if(kind==='kprice')return e.koukyu?.[key]?.price??null;
 return null;
}
function withCarry(kind,key,date){
 const own=getRaw(kind,key,date);if(own!=null)return {v:own,own:true};
 if(date>todayStr)return {v:null,own:false};
 let s=date;for(let i=0;i<CARRY_DAYS;i++){s=addDays(s,-1);const v=getRaw(kind,key,s);if(v!=null)return {v,own:false,from:s}}
 return {v:null,own:false};
}
function stats(values){const v=values.filter(x=>x!=null&&Number.isFinite(x));if(!v.length)return {avg:null,min:null,max:null,n:0};return {avg:v.reduce((a,b)=>a+b,0)/v.length,min:Math.min(...v),max:Math.max(...v),n:v.length}}
function count(date,p,type){return counts.get(date)?.[p]?.[type]||0}
function hasCount(date,p,type){const o=counts.get(date)?.[p];if(!o)return false;return o.ids.some(r=>(r.record_type||'order')===type&&!(type==='order'&&p==='浜勝商店'&&isKoukyu(r)))}
function boxes(date,p){return extra.get(date)?.boxes?.[p]??null}
function kqty(date,k){return extra.get(date)?.koukyu?.[k]?.qty??null}

// ── 表示
function cell(v,{edit,cls='',title='',data=''}={}){return `<td class="${cls}${edit?' ed':''}"${title?` title="${esc(title)}"`:''}${data}>${v}</td>`}
function edAttr(o){return ' '+Object.entries(o).map(([k,v])=>`data-${k}="${esc(v)}"`).join(' ')}
function dateCell(s){const w=wd(s),[,m,d]=s.split('-').map(Number);return `<th scope="row" class="dcol${w===0?' sun':w===6?' sat':''}">${m}/${d}<small>（${WD[w]}）</small></th>`}
function rowCls(s){const w=wd(s);return (s===todayStr?'today ':'')+(w===0?'sunRow':w===6?'satRow':'')}
function priceCell(c,attr,traded){if(c.v==null)return cell('',attr);const base=c.own?(attr.title||''):'前の日（'+c.from.slice(5).replace('-','/')+'）の価格を引き継いでいます';return cell(yen(c.v),{...attr,cls:(attr.cls||'')+(c.own?'':' carried')+(traded?'':' refPrice'),title:(base?base+'\n':'')+(traded?'出荷した日の価格です（平均・最小・最大に入ります）':'出荷がない日の価格です（参照値。平均・最小・最大には入りません）')})}

function renderWake(dates){
 const ps=VENDORS;
 let h='<thead><tr><th rowspan="2" class="dcol">日付</th>'+ps.map(([,s])=>`<th colspan="4" class="vh">${s}</th>`).join('')+'<th colspan="3" class="vh all">4社合計</th></tr><tr>'+ps.map(()=>'<th>発注<br>件数</th><th>箱数</th><th>出荷<br>件数</th><th class="pc">価格</th>').join('')+'<th>発注</th><th>箱数</th><th>出荷</th></tr></thead><tbody>';
 const col={};
 for(const s of dates){let tr='';let to=0,tb=0,ts=0;
  for(const [p] of ps){const o=count(s,p,'order'),b=boxes(s,p),sh=count(s,p,'ship'),pr=withCarry('auction',p,s);
   (col[p]=col[p]||{o:0,b:0,s:0,pr:[]});col[p].o+=o;col[p].b+=b||0;col[p].s+=sh;if(sh>0)col[p].pr.push(pr.v);to+=o;tb+=b||0;ts+=sh;
   tr+=cell(nz(o),{edit:true,data:edAttr({k:'count',t:'order',p,d:s})})+cell(nz(b),{edit:true,data:edAttr({k:'boxes',p,d:s})})+cell(nz(sh),{edit:true,data:edAttr({k:'count',t:'ship',p,d:s})})+priceCell(pr,{cls:'pc',title:'価格は「せり情報」から自動で入ります'},sh>0)}
  tr+=cell(to?num(to):'',{cls:'sum'})+cell(tb?num(tb):'',{cls:'sum'})+cell(ts?num(ts):'',{cls:'sum'});
  h+=`<tr class="${rowCls(s)}">${dateCell(s)}${tr}</tr>`}
 const all={o:0,b:0,s:0};ps.forEach(([p])=>{const c=col[p]||{o:0,b:0,s:0};all.o+=c.o;all.b+=c.b;all.s+=c.s});
 const st=p=>stats((col[p]||{pr:[]}).pr);
 h+='</tbody><tfoot><tr class="total"><th scope="row" class="dcol">合計</th>'+ps.map(([p])=>{const c=col[p]||{o:0,b:0,s:0};return `<td>${nz(c.o)}</td><td>${nz(c.b)}</td><td>${nz(c.s)}</td><td class="pc"></td>`}).join('')+`<td class="sum">${nz(all.o)}</td><td class="sum">${nz(all.b)}</td><td class="sum">${nz(all.s)}</td></tr>`;
 for(const [lab,key] of [['平均価格','avg'],['最小','min'],['最大','max']])h+=`<tr class="stat"><th scope="row" class="dcol">${lab}</th>`+ps.map(([p])=>`<td colspan="3"></td><td class="pc">${st(p)[key]==null?'':yen(st(p)[key])}</td>`).join('')+'<td colspan="3"></td></tr>';
 h+='</tfoot>';
 const box=n=>n?`（${num(n)}箱）`:'';
 $('summary').innerHTML=ps.map(([p,s])=>{const c=col[p]||{o:0,b:0,s:0},a=st(p).avg;return card(s,line('発注',c.o,'件',box(c.b))+(!c.o&&c.b?`<span>箱数 <b>${num(c.b)}</b>箱</span>`:'')+line('出荷',c.s,'件')+(a?`<span>平均価格 <b>${yen(a)}</b></span>`:''))}).join('')+card('4社合計',line('発注',all.o,'件',box(all.b))+(!all.o&&all.b?`<span>箱数 <b>${num(all.b)}</b>箱</span>`:'')+line('出荷',all.s,'件'),' all');
 $('hint').textContent='価格は「せり情報」に入れた価格です（「6～7000」のような幅は真ん中で計算）。入っていない日は、前の日の価格を斜めの字で引き継いでいます。平均・最小・最大は出荷した日の価格だけで計算し、出荷がない日の価格は灰色の参照値として表示します。';
 return h;
}
function renderKoukyu(dates){
 let h='<thead><tr><th rowspan="2" class="dcol">日付</th>'+KOUKYU.map(([,l])=>`<th colspan="2" class="vh">${l}</th>`).join('')+'<th rowspan="2" class="vh all">出荷<br>合計</th><th rowspan="2" class="vh all">発注件数<br><small>（記録）</small></th></tr><tr>'+KOUKYU.map(()=>'<th>出荷数</th><th class="pc">単価</th>').join('')+'</tr></thead><tbody>';
 const col={};let ord=0,tot=0;
 for(const s of dates){let tr='',t=0;
  for(const [k] of KOUKYU){const q=kqty(s,k),pr=withCarry('kprice',k,s);(col[k]=col[k]||{q:0,pr:[]});col[k].q+=q||0;if(q>0)col[k].pr.push(pr.v);t+=q||0;
   tr+=cell(nz(q),{edit:true,data:edAttr({k:'kqty',key:k,d:s})})+priceCell(pr,{cls:'pc',edit:true,data:edAttr({k:'kprice',key:k,d:s})},q>0)}
  const ko=counts.get(s)?.['浜勝商店']?.koukyuOrder||0;ord+=ko;tot+=t;
  tr+=cell(t?num(t):'',{cls:'sum'})+cell(ko?num(ko):'',{cls:'sum'});
  h+=`<tr class="${rowCls(s)}">${dateCell(s)}${tr}</tr>`}
 h+='</tbody><tfoot><tr class="total"><th scope="row" class="dcol">合計</th>'+KOUKYU.map(([k])=>`<td>${nz((col[k]||{q:0}).q)}</td><td class="pc"></td>`).join('')+`<td class="sum">${nz(tot)}</td><td class="sum">${nz(ord)}</td></tr>`;
 for(const [lab,key] of [['平均単価','avg'],['最小','min'],['最大','max']])h+=`<tr class="stat"><th scope="row" class="dcol">${lab}</th>`+KOUKYU.map(([k])=>`<td></td><td class="pc">${(v=>v==null?'':yen(v))(stats((col[k]||{pr:[]}).pr)[key])}</td>`).join('')+'<td colspan="2"></td></tr>';
 h+='</tfoot>';
 $('summary').innerHTML=KOUKYU.map(([k,l])=>{const a=stats((col[k]||{pr:[]}).pr).avg;return card(l,line('出荷',(col[k]||{q:0}).q,'セット')+(a?`<span>平均単価 <b>${yen(a)}</b></span>`:''))}).join('')+card('高級セコ合計',line('出荷',tot,'セット')+line('発注の記録',ord,'件'),' all');
 $('hint').textContent='出荷数と単価はマスを押すと、その場で入力できます（Enterで保存して下へ、Tabで右へ、Escでやめる）。単価が入っていない日は、前の日の単価を薄い字で引き継いでいます。「発注件数（記録）」は、発注の記録でメモに「高級セコ」とあるものです。平均・最小・最大は出荷数が入っている日の単価だけで計算します（出荷がない日の単価は灰色の参照値）。';
 return h;
}
function render(){
 const dates=monthDates(year,month);
 $('table').className='ctTable t-'+tab;
 $('table').innerHTML=tab==='wake'?renderWake(dates):renderKoukyu(dates);
 document.querySelectorAll('.ctTabs [data-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===tab)));
 $('year').value=String(year);$('month').value=String(month);
}

// ── 入力
let editing=null,pendingRef=null;
// ── マスの中でそのまま入力（Enterで保存して下のマスへ、Tabで右のマスへ、Escでやめる）
function curValue(k,d,p,key,t){
 if(k==='count')return hasCount(d,p,t)?String(count(d,p,t)):'';
 if(k==='boxes'){const b=boxes(d,p);return b==null?'':String(b)}
 if(k==='kqty'){const q=kqty(d,key);return q==null?'':String(q)}
 if(k==='kprice'){const v=getRaw('kprice',key,d);return v==null?'':String(v)}
 return '';
}
function cellKey(td){return [td.dataset.k,td.dataset.p||'',td.dataset.key||'',td.dataset.t||''].join('|')}
function findCell(ref){return [...$('table').querySelectorAll('td.ed')].find(td=>cellKey(td)===ref.key&&td.dataset.d===ref.d)}
function neighbor(td,dir){
 if(dir==='down'||dir==='up'){const key=cellKey(td),all=[...$('table').querySelectorAll('td.ed')].filter(x=>cellKey(x)===key),i=all.indexOf(td);return all[i+(dir==='down'?1:-1)]||null}
 const row=[...td.parentElement.querySelectorAll('td.ed')],i=row.indexOf(td);return row[i+(dir==='right'?1:-1)]||null;
}
function cellLabel(td){
 const {k,d,p,key,t}=td.dataset,dt=new Date(d+'T00:00:00'),day=`${dt.getMonth()+1}/${dt.getDate()}（${WD[dt.getDay()]}）`;
 const what=k==='count'?(t==='order'?'発注件数':'出荷件数'):k==='boxes'?'箱数':k==='kqty'?'出荷数':'単価';
 const who=p||((KOUKYU.find(x=>x[0]===key)||[])[1]||'');
 return {day,who,what,text:`${day}　${who}　${what}`};
}
function headCells(td){
 // 見出し（2段）のうち、このマスの列にあたるものを探す
 const table=td.closest('table'),col=[...td.parentElement.children].slice(0,td.cellIndex).reduce((n,c)=>n+(c.colSpan||1),0),out=[],taken=[];
 [...table.tHead.rows].forEach((tr,ri)=>{let x=0;[...tr.cells].forEach(th=>{while(taken[ri]&&taken[ri][x])x++;const w=th.colSpan||1,h=th.rowSpan||1;for(let r=ri;r<ri+h;r++)for(let c=x;c<x+w;c++){(taken[r]=taken[r]||[])[c]=1}if(col>=x&&col<x+w)out.push(th);x+=w})});
 return out;
}
function markActive(td){
 clearActive();if(!td)return;
 td.parentElement.classList.add('rowOn');headCells(td).forEach(th=>th.classList.add('colOn'));
 const tip=$('editTip')||Object.assign(document.body.appendChild(document.createElement('div')),{id:'editTip',className:'editTip'});
 const l=cellLabel(td);tip.innerHTML=`<b>${esc(l.day)}</b>${esc(l.who)}<span>${esc(l.what)}</span>`;tip.hidden=false;placeTip();
}
function placeTip(){const tip=$('editTip');if(!tip||tip.hidden||!editing)return;const r=editing.td.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;let x=r.left+r.width/2-w/2,y=r.top-h-6;if(y<4)y=r.bottom+6;x=Math.max(4,Math.min(x,innerWidth-w-4));tip.style.left=x+'px';tip.style.top=y+'px'}
function clearActive(){document.querySelectorAll('.rowOn').forEach(x=>x.classList.remove('rowOn'));document.querySelectorAll('.colOn').forEach(x=>x.classList.remove('colOn'));const tip=$('editTip');if(tip)tip.hidden=true}
addEventListener('scroll',placeTip,true);addEventListener('resize',placeTip);
function openEditor(td){
 if(!td)return;if(busy){pendingRef={key:cellKey(td),d:td.dataset.d};return}if(editing){if(editing.td===td)return;const inp=editing.td.querySelector('input');if(inp&&inp.value!==editing.orig){pendingRef={key:cellKey(td),d:td.dataset.d};commit(null);return}closeEditor(false)}
 const k=td.dataset.k,d=td.dataset.d,p=td.dataset.p,key=td.dataset.key,t=td.dataset.t,value=curValue(k,d,p,key,t);
 const label=k==='count'?(t==='order'?'発注件数':'出荷件数'):k==='boxes'?'箱数':k==='kqty'?'出荷数':'単価';
 editing={td,k,d,p,key,t,orig:value,html:td.innerHTML};
 td.classList.add('editing');td.innerHTML=`<input class="cellInput" type="text" size="1" inputmode="numeric" autocomplete="off" aria-label="${esc(label)}" value="${esc(value)}">`;
 const inp=td.querySelector('input');inp.setAttribute('aria-label',cellLabel(td).text);markActive(td);inp.focus();inp.select();
 inp.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  if(e.key==='Escape'){e.preventDefault();closeEditor(false);return}
  if(e.key==='Enter'){e.preventDefault();commit(e.shiftKey?'up':'down')}
  else if(e.key==='Tab'){e.preventDefault();commit(e.shiftKey?'left':'right')}
  else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();commit(e.key==='ArrowDown'?'down':'up')}
 });
 inp.addEventListener('blur',()=>{setTimeout(()=>{if(editing&&editing.td===td&&!busy)commit(null)},0)});
}
function closeEditor(keepStatus){if(!editing)return;clearActive();const {td,html}=editing;editing=null;td.classList.remove('editing','saving','bad');td.innerHTML=html;if(!keepStatus)td.removeAttribute('title')}
function readValue(raw){const s=String(raw).normalize('NFKC').replace(/[,円¥\s]/g,'');if(s==='')return null;if(!/^\d+$/.test(s))throw Error('数字で入力してください。');return Number(s)}
async function commit(dir){
 if(!editing||busy)return;const ed=editing,{td,k,d,p,key,t,orig}=ed,inp=td.querySelector('input');
 const next=dir?neighbor(td,dir):null,nextRef=next?{key:cellKey(next),d:next.dataset.d}:null;
 let n;try{n=readValue(inp.value)}catch(e){td.classList.add('bad');$('status').textContent=e.message;inp.focus();return}
 if((n==null?'':String(n))===orig){closeEditor(false);if(next)openEditor(next);return}
 busy=true;td.classList.add('saving');inp.disabled=true;$('status').textContent='保存中…';
 try{
  if(k==='count')await saveCount(d,p,t,n);
  else if(k==='boxes')await saveExtra(d,m=>setIn(m,['boxes',p],n));
  else if(k==='kqty')await saveExtra(d,m=>setIn(m,['koukyu',key,'qty'],n));
  else if(k==='kprice')await saveExtra(d,m=>setIn(m,['koukyu',key,'price'],n));
  editing=null;clearActive();busy=false;await load();$('status').textContent='保存しました';setTimeout(()=>{if($('status').textContent==='保存しました')$('status').textContent=''},2500);
  const go=nextRef||pendingRef;pendingRef=null;if(go)openEditor(findCell(go));
 }catch(e){busy=false;pendingRef=null;td.classList.remove('saving');td.classList.add('bad');inp.disabled=false;inp.focus();$('status').textContent=e.message||'保存できませんでした。もう一度Enterを押してください。'}
}
async function saveCount(d,p,t,n){
 const latest=await api('/orders/data'),list=(latest.rows||[]).filter(r=>isCount(r)&&r.date===d&&company(r)===p&&(r.record_type||'order')===t&&!(t==='order'&&p==='浜勝商店'&&isKoukyu(r)));
 const field=t==='order'?'order_count':'ship_count';
 if(list.length){const others=list.slice(1).reduce((a,r)=>a+(Number(r[field])||0),0),first=list[0],v=(n??0)-others;if(v<0)throw Error('この日は記録が複数あるため、この数にできません。今までのカレンダー画面の個別編集から直してください。');await api('/orders/rows/'+encodeURIComponent(first.id),{method:'PUT',body:JSON.stringify({...first,[field]:v})})}
 else if(n!=null){const id=`crab-daily|${d}|${t}|${crypto.randomUUID()}`;await api('/orders/rows',{method:'POST',body:JSON.stringify({id,date:d,partner:'🦀 '+p,record_type:t,order_count:t==='order'?n:0,ship_count:t==='ship'?n:0,sheet_url:'',memo:'',comments:[]})})}
}
async function saveExtra(d,mutate){
 const latest=await api('/orders/data'),id='crab-table|'+d,row=(latest.rows||[]).find(r=>String(r.id)===id);let m={};try{m=JSON.parse(row?.memo||'{}')}catch{}
 mutate(m);m.version=1;m.updatedAt=new Date().toISOString();
 const body={...(row||{}),id,date:d,partner:'カニ 発注・出荷の表',record_type:TABLE,order_count:0,ship_count:0,sheet_url:'',memo:JSON.stringify(m),comments:row?.comments||[]};
 await api('/orders/rows'+(row?'/'+encodeURIComponent(id):''),{method:row?'PUT':'POST',body:JSON.stringify(body)});
}
const setIn=(m,path,v)=>{let o=m;for(let i=0;i<path.length-1;i++){o[path[i]]=o[path[i]]&&typeof o[path[i]]==='object'?o[path[i]]:{};o=o[path[i]]}const last=path[path.length-1];if(v==null)delete o[last];else o[last]=v};

// ── Excel
let libLoading=null;
function loadLib(){if(window.ExcelJS)return Promise.resolve(window.ExcelJS);if(!libLoading)libLoading=new Promise((ok,ng)=>{const sc=document.createElement('script');sc.src='https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';sc.onload=()=>window.ExcelJS?ok(window.ExcelJS):ng(Error('lib'));sc.onerror=()=>{libLoading=null;ng(Error('lib'))};document.head.appendChild(sc)});return libLoading}
function colL(n){let s='';while(n>0){const m=(n-1)%26;s=String.fromCharCode(65+m)+s;n=Math.floor((n-1)/26)}return s}
async function exportExcel(){
 const btn=$('excel');if(btn.disabled)return;btn.disabled=true;const old=btn.textContent;btn.textContent='作成中…';
 try{
  const E=await loadLib(),wb=new E.Workbook();wb.creator='ティアラムポータル';wb.created=new Date();
  const thin={style:'thin',color:{argb:'FFB7C4CF'}},box={top:thin,left:thin,bottom:thin,right:thin};
  const HEAD={type:'pattern',pattern:'solid',fgColor:{argb:'FF2F6690'}},SUB={type:'pattern',pattern:'solid',fgColor:{argb:'FFDCE8F2'}},TOT={type:'pattern',pattern:'solid',fgColor:{argb:'FFEAF2F8'}},SAT={type:'pattern',pattern:'solid',fgColor:{argb:'FFF4F8FC'}},SUN={type:'pattern',pattern:'solid',fgColor:{argb:'FFFBF3F3'}};
  const N='#,##0;-#,##0;',Y='"¥"#,##0;-"¥"#,##0;';
  // 書き出す月：選んでいる年で、データのある月（なければ選んでいる月）
  const months=[];for(let m=1;m<=12;m++){const ds=monthDates(year,m);if(ds.some(s=>counts.has(s)||extra.has(s)||VENDORS.some(([p])=>auction.has(s+'|'+p))))months.push(m)}if(!months.length)months.push(month);
  const fmtCell=(c,{bold,fill,fmt,align,color}={})=>{c.border=box;if(bold)c.font={bold:true,...(color?{color:{argb:color}}:{})};else if(color)c.font={color:{argb:color}};if(fill)c.fill=fill;if(fmt)c.numFmt=fmt;c.alignment={horizontal:align||'center',vertical:'middle',wrapText:true}};
  const head=(ws,r,c,v,span=1,fill=HEAD)=>{if(span>1)ws.mergeCells(r,c,r,c+span-1);const cell=ws.getCell(r,c);cell.value=v;for(let i=0;i<span;i++)fmtCell(ws.getCell(r,c+i),{bold:true,fill,color:fill===HEAD?'FFFFFFFF':'FF1F4A68'})};
  const summary={wake:{},koukyu:{}};
  function dayRows(ws,startRow,dates,colsPerDay){dates.forEach((s,i)=>{const r=startRow+i,w=wd(s),[yy,mm,dd]=s.split('-').map(Number);const a=ws.getCell(r,1);a.value=new Date(Date.UTC(yy,mm-1,dd));a.numFmt='m/d';fmtCell(a,{});const b=ws.getCell(r,2);b.value=WD[w];fmtCell(b,{color:w===0?'FFC0392B':w===6?'FF2266B8':undefined});const fill=w===0?SUN:w===6?SAT:null;if(fill)for(let c=1;c<=colsPerDay;c++)ws.getCell(r,c).fill=fill;ws.getRow(r).height=19})}
  function title(ws,text,cols){ws.mergeCells(1,1,1,cols);const c=ws.getCell(1,1);c.value=text;c.font={bold:true,size:15,color:{argb:'FF1F4A68'}};ws.getRow(1).height=26}
  for(const m of months){
   const dates=monthDates(year,m),n=dates.length,r0=5,rEnd=r0+n-1;
   // 訳セコ
   {const ws=wb.addWorksheet(`訳セコ ${m}月`,{views:[{state:'frozen',xSplit:2,ySplit:4}],pageSetup:{orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,paperSize:9}});const cols=2+VENDORS.length*4+3;
    title(ws,`${year}年${m}月　訳セコ（1kg）日ごとの発注・出荷件数と価格`,cols);ws.getCell(2,1).value='価格は「せり情報」から。入っていない日は前の日の価格を引き継ぎ。平均・最小・最大は出荷した日の価格だけで計算（出荷がない日の価格は灰色の字の参照値）。';ws.getCell(2,1).font={size:10,color:{argb:'FF5F6F7D'}};
    head(ws,3,1,'日付',2);head(ws,4,1,'',2,SUB);
    VENDORS.forEach(([p,s],i)=>{const c=3+i*4;head(ws,3,c,s,4);['発注件数','箱数','出荷件数','価格'].forEach((h,j)=>head(ws,4,c+j,h,1,SUB))});
    const ac=3+VENDORS.length*4;head(ws,3,ac,'4社合計',3);['発注件数','箱数','出荷件数'].forEach((h,j)=>head(ws,4,ac+j,h,1,SUB));
    dayRows(ws,r0,dates,cols);
    dates.forEach((s,i)=>{const r=r0+i;VENDORS.forEach(([p],vi)=>{const c=3+vi*4;const o=count(s,p,'order')||null,b=boxes(s,p)||null,sh=count(s,p,'ship')||null,pr=withCarry('auction',p,s);
      [[o,N],[b,N],[sh,N],[pr.v,Y]].forEach(([v,f],j)=>{const cell=ws.getCell(r,c+j);cell.value=v;fmtCell(cell,{fmt:f,align:'right',color:j===3&&v!=null&&(!pr.own||!sh)?'FF9AA3AB':undefined});const w=wd(s);if(w===0)cell.fill=SUN;else if(w===6)cell.fill=SAT})});
     [0,1,2].forEach(j=>{const cell=ws.getCell(r,ac+j);const refs=VENDORS.map((_,vi)=>colL(3+vi*4+j)+r);cell.value={formula:'SUM('+refs.join(',')+')',result:VENDORS.reduce((a,[p])=>a+(j===0?count(s,p,'order'):j===1?(boxes(s,p)||0):count(s,p,'ship')),0)};fmtCell(cell,{fmt:N,align:'right',fill:TOT})})});
    const labels=[['合計',rEnd+1],['平均価格',rEnd+2],['最小',rEnd+3],['最大',rEnd+4]];labels.forEach(([l,r])=>{ws.mergeCells(r,1,r,2);const c=ws.getCell(r,1);c.value=l;fmtCell(c,{bold:true,fill:TOT});fmtCell(ws.getCell(r,2),{fill:TOT})});
    summary.wake[m]={};
    VENDORS.forEach(([p],vi)=>{const c=3+vi*4;const sumOf=j=>dates.reduce((a,s)=>a+(j===0?count(s,p,'order'):j===1?(boxes(s,p)||0):count(s,p,'ship')),0);
     [0,1,2].forEach(j=>{const L=colL(c+j),cell=ws.getCell(rEnd+1,c+j);cell.value={formula:`SUM(${L}${r0}:${L}${rEnd})`,result:sumOf(j)};fmtCell(cell,{bold:true,fmt:N,align:'right',fill:TOT})});
     const L=colL(c+3),Ls=colL(c+2),st=stats(dates.filter(s=>count(s,p,'ship')>0).map(s=>withCarry('auction',p,s).v));
     [['AVERAGEIFS','avg',rEnd+2],['_xlfn.MINIFS','min',rEnd+3],['_xlfn.MAXIFS','max',rEnd+4]].forEach(([f,k,r])=>{const cell=ws.getCell(r,c+3);cell.value=st.n?{formula:`IFERROR(${f}(${L}${r0}:${L}${rEnd},${Ls}${r0}:${Ls}${rEnd},">0"),"")`,result:Math.round(st[k]*100)/100}:null;fmtCell(cell,{bold:true,fmt:Y,align:'right',fill:TOT})});
     for(const r of [rEnd+2,rEnd+3,rEnd+4])for(let j=0;j<3;j++)fmtCell(ws.getCell(r,c+j),{fill:TOT});
     summary.wake[m][p]={sheet:ws.name,o:`${colL(c)}${rEnd+1}`,b:`${colL(c+1)}${rEnd+1}`,s:`${colL(c+2)}${rEnd+1}`,avg:`${L}${rEnd+2}`,min:`${L}${rEnd+3}`,max:`${L}${rEnd+4}`,range:`${L}${r0}:${L}${rEnd}`,srange:`${Ls}${r0}:${Ls}${rEnd}`,vals:{o:sumOf(0),b:sumOf(1),s:sumOf(2),...st}}});
    [0,1,2].forEach(j=>{const L=colL(ac+j),cell=ws.getCell(rEnd+1,ac+j);cell.value={formula:`SUM(${L}${r0}:${L}${rEnd})`,result:VENDORS.reduce((a,[p])=>a+summary.wake[m][p].vals['obs'[j]],0)};fmtCell(cell,{bold:true,fmt:N,align:'right',fill:TOT});for(const r of [rEnd+2,rEnd+3,rEnd+4])fmtCell(ws.getCell(r,ac+j),{fill:TOT})});
    ws.getColumn(1).width=7;ws.getColumn(2).width=4;for(let c=3;c<=cols;c++)ws.getColumn(c).width=(c-3)%4===3&&c<ac?9:7.5;
   }
   // 高級セコ
   {const ws=wb.addWorksheet(`高級セコ ${m}月`,{views:[{state:'frozen',xSplit:2,ySplit:4}],pageSetup:{orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,paperSize:9}});const cols=2+KOUKYU.length*2+1;
    title(ws,`${year}年${m}月　浜勝 高級セコ 出荷セット数と単価`,cols);ws.getCell(2,1).value='単価が入っていない日は前の日の単価を引き継ぎ（灰色の字）。';ws.getCell(2,1).font={size:10,color:{argb:'FF5F6F7D'}};
    head(ws,3,1,'日付',2);head(ws,4,1,'',2,SUB);KOUKYU.forEach(([k,l],i)=>{const c=3+i*2;head(ws,3,c,'高級セコ'+l,2);head(ws,4,c,'出荷数',1,SUB);head(ws,4,c+1,'単価',1,SUB)});const tc=3+KOUKYU.length*2;head(ws,3,tc,'出荷合計',1);head(ws,4,tc,'',1,SUB);
    dayRows(ws,r0,dates,cols);
    dates.forEach((s,i)=>{const r=r0+i;let t=0;KOUKYU.forEach(([k],ki)=>{const c=3+ki*2,q=kqty(s,k),pr=withCarry('kprice',k,s);t+=q||0;const a=ws.getCell(r,c);a.value=q||null;fmtCell(a,{fmt:N,align:'right'});const b=ws.getCell(r,c+1);b.value=pr.v;fmtCell(b,{fmt:Y,align:'right',color:pr.v!=null&&(!pr.own||!q)?'FF9AA3AB':undefined});const w=wd(s);for(const x of [a,b]){if(w===0)x.fill=SUN;else if(w===6)x.fill=SAT}});const cell=ws.getCell(r,tc);cell.value={formula:'SUM('+KOUKYU.map((_,ki)=>colL(3+ki*2)+r).join(',')+')',result:t};fmtCell(cell,{fmt:N,align:'right',fill:TOT})});
    [['合計',rEnd+1],['平均単価',rEnd+2],['最小',rEnd+3],['最大',rEnd+4]].forEach(([l,r])=>{ws.mergeCells(r,1,r,2);const c=ws.getCell(r,1);c.value=l;fmtCell(c,{bold:true,fill:TOT});fmtCell(ws.getCell(r,2),{fill:TOT})});
    summary.koukyu[m]={};
    KOUKYU.forEach(([k],ki)=>{const c=3+ki*2,Lq=colL(c),Lp=colL(c+1),qs=dates.reduce((a,s)=>a+(kqty(s,k)||0),0),st=stats(dates.filter(s=>(kqty(s,k)||0)>0).map(s=>withCarry('kprice',k,s).v));
     const a=ws.getCell(rEnd+1,c);a.value={formula:`SUM(${Lq}${r0}:${Lq}${rEnd})`,result:qs};fmtCell(a,{bold:true,fmt:N,align:'right',fill:TOT});fmtCell(ws.getCell(rEnd+1,c+1),{fill:TOT});
     [['AVERAGEIFS','avg',rEnd+2],['_xlfn.MINIFS','min',rEnd+3],['_xlfn.MAXIFS','max',rEnd+4]].forEach(([f,key,r])=>{const cell=ws.getCell(r,c+1);cell.value=st.n?{formula:`IFERROR(${f}(${Lp}${r0}:${Lp}${rEnd},${Lq}${r0}:${Lq}${rEnd},">0"),"")`,result:Math.round(st[key]*100)/100}:null;fmtCell(cell,{bold:true,fmt:Y,align:'right',fill:TOT});fmtCell(ws.getCell(r,c),{fill:TOT})});
     summary.koukyu[m][k]={sheet:ws.name,q:`${Lq}${rEnd+1}`,avg:`${Lp}${rEnd+2}`,vals:{q:qs,...st}}});
    const tcell=ws.getCell(rEnd+1,tc);tcell.value={formula:`SUM(${colL(tc)}${r0}:${colL(tc)}${rEnd})`,result:KOUKYU.reduce((a,[k])=>a+summary.koukyu[m][k].vals.q,0)};fmtCell(tcell,{bold:true,fmt:N,align:'right',fill:TOT});for(const r of [rEnd+2,rEnd+3,rEnd+4])fmtCell(ws.getCell(r,tc),{fill:TOT});
    ws.getColumn(1).width=7;ws.getColumn(2).width=4;for(let c=3;c<=cols;c++)ws.getColumn(c).width=10;
   }
  }
  // 数量表（まとめ）：各シートの合計・平均を引用
  const sws=wb.addWorksheet('数量表（まとめ）',{pageSetup:{orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,paperSize:9}});
  // 先頭に移動
  // シートの並び：まとめ → 訳セコ（月順）→ 高級セコ（月順）
  {const rank=w=>w===sws?0:w.name.startsWith('訳セコ')?1:2;const sorted=[...wb.worksheets].sort((a,b)=>rank(a)-rank(b)||a.id-b.id);sorted.forEach((w,i)=>{w.orderNo=i})}
  title(sws,`${year}年　カニ 数量表（月ごとの合計件数・平均価格）`,8);sws.getCell(2,1).value='出力日時：'+new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date())+'　／　各月のシートの数字を引用しています。月のシートを直すと、ここも変わります。';sws.getCell(2,1).font={size:10,color:{argb:'FF5F6F7D'}};
  let r=4;const ref=(sheet,addr,result)=>({formula:`IF('${sheet}'!${addr}="","",'${sheet}'!${addr})`,result:result??''});
  // 訳セコ
  sws.getCell(r,1).value='訳セコ（1kg）';sws.getCell(r,1).font={bold:true,size:12,color:{argb:'FF1F4A68'}};r++;
  for(const m of months){head(sws,r,1,`${m}月`,1);['発注件数','箱数','出荷件数','平均価格','最小','最大'].forEach((h,j)=>head(sws,r,2+j,h,1));r++;
   VENDORS.forEach(([p,s])=>{const o=summary.wake[m][p];const a=sws.getCell(r,1);a.value=s;fmtCell(a,{bold:true});[['o',N],['b',N],['s',N],['avg',Y],['min',Y],['max',Y]].forEach(([k,f],j)=>{const c=sws.getCell(r,2+j);const res=['o','b','s'].includes(k)?o.vals[k]:o.vals[k]==null?null:Math.round(o.vals[k]*100)/100;c.value=ref(o.sheet,o[k],res);fmtCell(c,{fmt:f,align:'right'})});r++});
   const a=sws.getCell(r,1);a.value='4社合計';fmtCell(a,{bold:true,fill:TOT});['o','b','s'].forEach((k,j)=>{const L=colL(2+j),c=sws.getCell(r,2+j);c.value={formula:`SUM(${L}${r-VENDORS.length}:${L}${r-1})`,result:VENDORS.reduce((x,[p])=>x+summary.wake[m][p].vals[k],0)};fmtCell(c,{bold:true,fmt:N,align:'right',fill:TOT})});for(let j=3;j<6;j++)fmtCell(sws.getCell(r,2+j),{fill:TOT});r+=2}
  if(months.length>1){head(sws,r,1,'シーズン合計',1);['発注件数','箱数','出荷件数','平均価格'].forEach((h,j)=>head(sws,r,2+j,h,1));r++;
   VENDORS.forEach(([p,s])=>{const a=sws.getCell(r,1);a.value=s;fmtCell(a,{bold:true});['o','b','s'].forEach((k,j)=>{const c=sws.getCell(r,2+j);c.value={formula:months.map(m=>`'${summary.wake[m][p].sheet}'!${summary.wake[m][p][k]}`).join('+'),result:months.reduce((x,m)=>x+summary.wake[m][p].vals[k],0)};fmtCell(c,{fmt:N,align:'right'})});
    const all=[];months.forEach(m=>monthDates(year,m).forEach(s=>{if(count(s,p,'ship')>0)all.push(withCarry('auction',p,s).v)}));const st=stats(all);const c=sws.getCell(r,5);const W=m=>summary.wake[m][p],q=m=>`'${W(m).sheet}'!`;c.value=st.n?{formula:`IFERROR((${months.map(m=>`SUMIFS(${q(m)}${W(m).range},${q(m)}${W(m).srange},">0")`).join('+')})/(${months.map(m=>`COUNTIFS(${q(m)}${W(m).srange},">0",${q(m)}${W(m).range},"<>")`).join('+')}),"")`,result:Math.round(st.avg*100)/100}:null;fmtCell(c,{fmt:Y,align:'right'});r++});r++}
  // 高級セコ
  sws.getCell(r,1).value='高級セコ（浜勝）';sws.getCell(r,1).font={bold:true,size:12,color:{argb:'FF1F4A68'}};r++;
  head(sws,r,1,'月',1);KOUKYU.forEach(([,l],i)=>{head(sws,r,2+i*2,l,2)});r++;head(sws,r,1,'',1,SUB);KOUKYU.forEach((_,i)=>{head(sws,r,2+i*2,'出荷数',1,SUB);head(sws,r,3+i*2,'平均単価',1,SUB)});r++;
  for(const m of months){const a=sws.getCell(r,1);a.value=`${m}月`;fmtCell(a,{bold:true});KOUKYU.forEach(([k],i)=>{const o=summary.koukyu[m][k];const c1=sws.getCell(r,2+i*2);c1.value=ref(o.sheet,o.q,o.vals.q);fmtCell(c1,{fmt:N,align:'right'});const c2=sws.getCell(r,3+i*2);c2.value=ref(o.sheet,o.avg,o.vals.avg==null?null:Math.round(o.vals.avg*100)/100);fmtCell(c2,{fmt:Y,align:'right'})});r++}
  r++;
  sws.getColumn(1).width=16;for(let c=2;c<=Math.max(8,1+months.length*2,9);c++)sws.getColumn(c).width=11;
  const buf=await wb.xlsx.writeBuffer(),blob=new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download=`カニ_発注出荷件数と価格_${year}年.xlsx`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},2000);
  $('status').textContent='Excelをダウンロードしました';
 }catch(e){console.error(e);$('status').textContent='Excelを作成できませんでした。もう一度押してください。'}
 finally{btn.disabled=false;btn.textContent=old}
}

// ── 画面の操作
function fillSelectors(){const ys=[];for(let y=TY+1;y>=2024;y--)ys.push(y);$('year').innerHTML=ys.map(y=>`<option value="${y}">${y}年</option>`).join('');$('month').innerHTML=Array.from({length:12},(_,i)=>`<option value="${i+1}">${i+1}月</option>`).join('')}
function move(n){month+=n;if(month<1){month=12;year--}if(month>12){month=1;year++}render()}
fillSelectors();
$('year').onchange=()=>{year=Number($('year').value);render()};$('month').onchange=()=>{month=Number($('month').value);render()};
$('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1);$('thisMonth').onclick=()=>{year=TY;month=TM;render()};
$('reload').onclick=load;$('excel').onclick=exportExcel;
document.querySelector('.ctTabs').onclick=e=>{const b=e.target.closest('[data-tab]');if(b){tab=b.dataset.tab;render()}};
$('table').addEventListener('click',e=>{const td=e.target.closest('td.ed');if(td&&!td.classList.contains('editing'))openEditor(td)});

try{parent.postMessage({type:'portal-tool-ready'},location.origin)}catch{}
load();
})();
