/* カニ 発注・出荷件数（表）
   ・訳セコ1kg：4社の発注件数・箱数・出荷件数と価格（価格は「せり情報」から。入っていない日は前の日の価格を引き継ぐ）
   ・高級セコ（浜勝）：4サイズの出荷数と単価（単価は入っていない日は前の日を引き継ぐ）
   ・松葉（浜勝）：9区分の価格。去年の同じ日と並べて比べる
   件数は今までと同じ記録（🦀 取引先名の order / ship）を読み書きするので、ほかの画面とも数字がそろう。
   箱数・高級セコ・松葉は 1日1件の記録（id: crab-table|日付）に保存する。 */
(()=>{
'use strict';
const API='https://flat-disk-51b0.sasaki-8ef.workers.dev',TABLE='crab_table_v1';
const $=id=>document.getElementById(id);
const VENDORS=[['山根商店','山根'],['梅吉水産','梅吉'],['中村商店','中村'],['浜勝商店','浜勝']];
const KOUKYU=[['150x4','150g×4枚'],['150x7','150g×7枚'],['180x3','180g×3枚'],['180x5','180g×5枚']];
const MATSUBA=[['w15','訳1.5kg'],['600_1','600-690×1'],['700_1','700-790×1'],['800_1','800-890×1'],['900_1','900↑×1'],['600_2','600-690×2'],['700_2','700-790×2'],['800_2','800-890×2'],['900_2','900↑×2']];
const WD='日月火水木金土',CARRY_DAYS=60;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const yen=n=>n==null?'—':'¥'+Math.round(n).toLocaleString('ja-JP');
const num=n=>n==null?'':Number(n).toLocaleString('ja-JP');
const pad=n=>String(n).padStart(2,'0');
const todayStr=(()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());return p})();
const [TY,TM]=todayStr.split('-').map(Number);
let rows=[],year=TY,month=TM,tab='wake',busy=false;
let counts=new Map(),auction=new Map(),extra=new Map(),extraRows=new Map();

// ── 読み込み
async function api(path,opt={}){const ac=new AbortController(),t=setTimeout(()=>ac.abort(),30000);try{const r=await fetch(API+path,{cache:'no-store',credentials:'omit',...opt,headers:opt.body?{'Content-Type':'application/json'}:{},signal:ac.signal});if(!r.ok)throw Error('通信エラー '+r.status);return r.status===204?{}:await r.json()}finally{clearTimeout(t)}}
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
function lastYear(s){const [y,m,d]=s.split('-');return (Number(y)-1)+'-'+m+'-'+d}

// ── 値の取り出し（引き継ぎつき）
function getRaw(kind,key,date){
 if(kind==='auction'){const a=auction.get(date+'|'+key);return a?a.v:null}
 const e=extra.get(date)||{};
 if(kind==='kprice')return e.koukyu?.[key]?.price??null;
 if(kind==='mprice')return e.matsuba?.[key]??null;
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
function priceCell(c,attr){if(c.v==null)return cell('',attr);return cell(yen(c.v),{...attr,cls:(attr.cls||'')+(c.own?'':' carried'),title:c.own?(attr.title||''):'前の日（'+c.from.slice(5).replace('-','/')+'）の価格を引き継いでいます'})}

function renderWake(dates){
 const ps=VENDORS;
 let h='<thead><tr><th rowspan="2" class="dcol">日付</th>'+ps.map(([,s])=>`<th colspan="4" class="vh">${s}</th>`).join('')+'<th colspan="3" class="vh all">4社合計</th></tr><tr>'+ps.map(()=>'<th>発注<br>件数</th><th>箱数</th><th>出荷<br>件数</th><th class="pc">価格</th>').join('')+'<th>発注</th><th>箱数</th><th>出荷</th></tr></thead><tbody>';
 const col={};
 for(const s of dates){let tr='';let to=0,tb=0,ts=0;
  for(const [p] of ps){const o=count(s,p,'order'),b=boxes(s,p),sh=count(s,p,'ship'),pr=withCarry('auction',p,s);
   (col[p]=col[p]||{o:0,b:0,s:0,pr:[]});col[p].o+=o;col[p].b+=b||0;col[p].s+=sh;col[p].pr.push(pr.v);to+=o;tb+=b||0;ts+=sh;
   tr+=cell(hasCount(s,p,'order')?num(o):'',{edit:true,data:edAttr({k:'count',t:'order',p,d:s})})+cell(b==null?'':num(b),{edit:true,data:edAttr({k:'boxes',p,d:s})})+cell(hasCount(s,p,'ship')?num(sh):'',{edit:true,data:edAttr({k:'count',t:'ship',p,d:s})})+priceCell(pr,{cls:'pc',title:'価格は「せり情報」から自動で入ります'})}
  tr+=cell(to?num(to):'',{cls:'sum'})+cell(tb?num(tb):'',{cls:'sum'})+cell(ts?num(ts):'',{cls:'sum'});
  h+=`<tr class="${rowCls(s)}">${dateCell(s)}${tr}</tr>`}
 const all={o:0,b:0,s:0};ps.forEach(([p])=>{const c=col[p]||{o:0,b:0,s:0};all.o+=c.o;all.b+=c.b;all.s+=c.s});
 const st=p=>stats((col[p]||{pr:[]}).pr);
 h+='</tbody><tfoot><tr class="total"><th scope="row" class="dcol">合計</th>'+ps.map(([p])=>{const c=col[p]||{o:0,b:0,s:0};return `<td>${num(c.o)}</td><td>${num(c.b)}</td><td>${num(c.s)}</td><td class="pc"></td>`}).join('')+`<td class="sum">${num(all.o)}</td><td class="sum">${num(all.b)}</td><td class="sum">${num(all.s)}</td></tr>`;
 for(const [lab,key] of [['平均価格','avg'],['最小','min'],['最大','max']])h+=`<tr class="stat"><th scope="row" class="dcol">${lab}</th>`+ps.map(([p])=>`<td colspan="3"></td><td class="pc">${yen(st(p)[key])}</td>`).join('')+'<td colspan="3"></td></tr>';
 h+='</tfoot>';
 $('summary').innerHTML=ps.map(([p,s])=>{const c=col[p]||{o:0,b:0,s:0};return `<div class="ctCard"><strong>${s}</strong><span>発注 <b>${num(c.o)}</b>件（${num(c.b)}箱）</span><span>出荷 <b>${num(c.s)}</b>件</span><span>平均価格 <b>${yen(st(p).avg)}</b></span></div>`}).join('')+`<div class="ctCard all"><strong>4社合計</strong><span>発注 <b>${num(all.o)}</b>件（${num(all.b)}箱）</span><span>出荷 <b>${num(all.s)}</b>件</span></div>`;
 $('hint').textContent='価格は「せり情報」に入れた価格です（「6～7000」のような幅は真ん中で計算）。入っていない日は、前の日の価格を薄い字で引き継いでいます。';
 return h;
}
function renderKoukyu(dates){
 let h='<thead><tr><th rowspan="2" class="dcol">日付</th>'+KOUKYU.map(([,l])=>`<th colspan="2" class="vh">${l}</th>`).join('')+'<th rowspan="2" class="vh all">出荷<br>合計</th><th rowspan="2" class="vh all">発注件数<br><small>（記録）</small></th></tr><tr>'+KOUKYU.map(()=>'<th>出荷数</th><th class="pc">単価</th>').join('')+'</tr></thead><tbody>';
 const col={};let ord=0,tot=0;
 for(const s of dates){let tr='',t=0;
  for(const [k] of KOUKYU){const q=kqty(s,k),pr=withCarry('kprice',k,s);(col[k]=col[k]||{q:0,pr:[]});col[k].q+=q||0;col[k].pr.push(pr.v);t+=q||0;
   tr+=cell(q==null?'':num(q),{edit:true,data:edAttr({k:'kqty',key:k,d:s})})+priceCell(pr,{cls:'pc',edit:true,data:edAttr({k:'kprice',key:k,d:s})})}
  const ko=counts.get(s)?.['浜勝商店']?.koukyuOrder||0;ord+=ko;tot+=t;
  tr+=cell(t?num(t):'',{cls:'sum'})+cell(ko?num(ko):'',{cls:'sum'});
  h+=`<tr class="${rowCls(s)}">${dateCell(s)}${tr}</tr>`}
 h+='</tbody><tfoot><tr class="total"><th scope="row" class="dcol">合計</th>'+KOUKYU.map(([k])=>`<td>${num((col[k]||{q:0}).q)}</td><td class="pc"></td>`).join('')+`<td class="sum">${num(tot)}</td><td class="sum">${num(ord)}</td></tr>`;
 for(const [lab,key] of [['平均単価','avg'],['最小','min'],['最大','max']])h+=`<tr class="stat"><th scope="row" class="dcol">${lab}</th>`+KOUKYU.map(([k])=>`<td></td><td class="pc">${yen(stats((col[k]||{pr:[]}).pr)[key])}</td>`).join('')+'<td colspan="2"></td></tr>';
 h+='</tfoot>';
 $('summary').innerHTML=KOUKYU.map(([k,l])=>`<div class="ctCard"><strong>${l}</strong><span>出荷 <b>${num((col[k]||{q:0}).q)}</b>セット</span><span>平均単価 <b>${yen(stats((col[k]||{pr:[]}).pr).avg)}</b></span></div>`).join('')+`<div class="ctCard all"><strong>高級セコ合計</strong><span>出荷 <b>${num(tot)}</b>セット</span><span>発注の記録 <b>${num(ord)}</b>件</span></div>`;
 $('hint').textContent='出荷数と単価はマスを押して入力します。単価が入っていない日は、前の日の単価を薄い字で引き継いでいます。「発注件数（記録）」は、発注の記録でメモに「高級セコ」とあるものです。';
 return h;
}
function renderMatsuba(dates){
 let h='<thead><tr><th rowspan="2" class="dcol">日付</th>'+MATSUBA.map(([,l])=>`<th colspan="2" class="vh">${l}</th>`).join('')+'</tr><tr>'+MATSUBA.map(()=>'<th class="ly">去年</th><th class="pc">今年</th>').join('')+'</tr></thead><tbody>';
 const col={};
 for(const s of dates){let tr='';
  for(const [k] of MATSUBA){const ly=withCarry('mprice',k,lastYear(s)),pr=withCarry('mprice',k,s);(col[k]=col[k]||{ly:[],pr:[]});col[k].ly.push(ly.v);col[k].pr.push(pr.v);
   const up=pr.v!=null&&ly.v!=null?(pr.v>ly.v?' up':pr.v<ly.v?' down':''):'';
   tr+=cell(ly.v==null?'':yen(ly.v),{cls:'ly'+(ly.own?'':' carried')})+`<td class="pc ed${pr.own?'':' carried'}${up}"${edAttr({k:'mprice',key:k,d:s})}${pr.own||pr.v==null?'':` title="前の日（${pr.from.slice(5).replace('-','/')}）の価格を引き継いでいます"`}>${pr.v==null?'':yen(pr.v)}</td>`}
  h+=`<tr class="${rowCls(s)}">${dateCell(s)}${tr}</tr>`}
 h+='</tbody><tfoot>';
 for(const [lab,key] of [['平均','avg'],['最小','min'],['最大','max']])h+=`<tr class="stat"><th scope="row" class="dcol">${lab}</th>`+MATSUBA.map(([k])=>{const c=col[k]||{ly:[],pr:[]};return `<td class="ly">${yen(stats(c.ly)[key])}</td><td class="pc">${yen(stats(c.pr)[key])}</td>`}).join('')+'</tr>';
 h+='</tfoot>';
 $('summary').innerHTML=MATSUBA.map(([k,l])=>{const c=col[k]||{ly:[],pr:[]},a=stats(c.pr).avg,b=stats(c.ly).avg,diff=a!=null&&b!=null?a-b:null;return `<div class="ctCard"><strong>${l}</strong><span>今年の平均 <b>${yen(a)}</b></span><span>去年の平均 ${yen(b)}${diff==null?'':` <em class="${diff>0?'up':diff<0?'down':''}">（${diff>0?'+':''}${Math.round(diff).toLocaleString('ja-JP')}）</em>`}</span></div>`}).join('');
 $('hint').textContent='今年の価格はマスを押して入力します。「去年」は去年の同じ日の価格です（去年の分は、年を去年にして入力できます）。入っていない日は、前の日の価格を薄い字で引き継いでいます。去年より高い日は赤、安い日は青の字です。';
 return h;
}
function render(){
 const dates=monthDates(year,month);
 $('table').className='ctTable t-'+tab;
 $('table').innerHTML=tab==='wake'?renderWake(dates):tab==='koukyu'?renderKoukyu(dates):renderMatsuba(dates);
 document.querySelectorAll('.ctTabs [data-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===tab)));
 $('year').value=String(year);$('month').value=String(month);
}

// ── 入力
let editing=null;
function openEditor(td){
 if(busy)return;const k=td.dataset.k,d=td.dataset.d,p=td.dataset.p,key=td.dataset.key,t=td.dataset.t;const [,m,day]=d.split('-').map(Number),wdx=WD[wd(d)];
 let title='',label='',value='',note='';
 if(k==='count'){const s=VENDORS.find(v=>v[0]===p)[1];title=`${m}/${day}（${wdx}） ${s}`;label=(t==='order'?'発注':'出荷')+'件数';value=hasCount(d,p,t)?String(count(d,p,t)):'';note='今までのカレンダーと同じ記録です。ほかの画面の件数も変わります。'}
 else if(k==='boxes'){const s=VENDORS.find(v=>v[0]===p)[1];title=`${m}/${day}（${wdx}） ${s}`;label='箱数';const b=boxes(d,p);value=b==null?'':String(b)}
 else if(k==='kqty'){title=`${m}/${day}（${wdx}） 高級セコ ${KOUKYU.find(x=>x[0]===key)[1]}`;label='出荷数（セット）';const q=kqty(d,key);value=q==null?'':String(q)}
 else if(k==='kprice'){title=`${m}/${day}（${wdx}） 高級セコ ${KOUKYU.find(x=>x[0]===key)[1]}`;label='単価（円）';const v=getRaw('kprice',key,d);value=v==null?'':String(v);if(v==null){const c=withCarry('kprice',key,d);if(c.v!=null)note='空のままなら、前の日の単価（'+yen(c.v)+'）を引き継ぎます。'}}
 else if(k==='mprice'){title=`${m}/${day}（${wdx}） 松葉 ${MATSUBA.find(x=>x[0]===key)[1]}`;label='価格（円）';const v=getRaw('mprice',key,d);value=v==null?'':String(v);if(v==null){const c=withCarry('mprice',key,d);if(c.v!=null)note='空のままなら、前の日の価格（'+yen(c.v)+'）を引き継ぎます。'}}
 editing={k,d,p,key,t};$('edTitle').textContent=title;$('edLabel').textContent=label;$('edValue').value=value;$('edNote').textContent=note;$('edNote').hidden=!note;$('edStatus').textContent='';
 $('edClear').hidden=k==='count'&&!value;$('editor').showModal();$('edValue').select();
}
function readValue(){const s=$('edValue').value.normalize('NFKC').replace(/[,円¥\s]/g,'');if(s==='')return null;if(!/^\d+$/.test(s))throw Error('数字で入力してください。');return Number(s)}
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
async function save(clear){
 if(!editing||busy)return;let n;try{n=clear?null:readValue()}catch(e){$('edStatus').textContent=e.message;return}
 busy=true;$('edSave').disabled=true;$('edStatus').textContent='保存中…';const {k,d,p,key,t}=editing;
 try{
  if(k==='count')await saveCount(d,p,t,n);
  else if(k==='boxes')await saveExtra(d,m=>setIn(m,['boxes',p],n));
  else if(k==='kqty')await saveExtra(d,m=>setIn(m,['koukyu',key,'qty'],n));
  else if(k==='kprice')await saveExtra(d,m=>setIn(m,['koukyu',key,'price'],n));
  else if(k==='mprice')await saveExtra(d,m=>setIn(m,['matsuba',key],n));
  $('editor').close();busy=false;await load();$('status').textContent='保存しました';setTimeout(()=>{if($('status').textContent==='保存しました')$('status').textContent=''},2500);
 }catch(e){$('edStatus').textContent=e.message||'保存できませんでした。もう一度押してください。'}finally{busy=false;$('edSave').disabled=false}
}

// ── Excel
let libLoading=null;
function loadLib(){if(window.ExcelJS)return Promise.resolve(window.ExcelJS);if(!libLoading)libLoading=new Promise((ok,ng)=>{const sc=document.createElement('script');sc.src='https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';sc.onload=()=>window.ExcelJS?ok(window.ExcelJS):ng(Error('lib'));sc.onerror=()=>{libLoading=null;ng(Error('lib'))};document.head.appendChild(sc)});return libLoading}
function colL(n){let s='';while(n>0){const m=(n-1)%26;s=String.fromCharCode(65+m)+s;n=Math.floor((n-1)/26)}return s}
async function exportExcel(){
 const btn=$('excel');if(btn.disabled)return;btn.disabled=true;const old=btn.textContent;btn.textContent='作成中…';
 try{
  const E=await loadLib(),wb=new E.Workbook();wb.creator='ティアラムポータル';wb.created=new Date();
  const thin={style:'thin',color:{argb:'FFB7C4CF'}},box={top:thin,left:thin,bottom:thin,right:thin};
  const HEAD={type:'pattern',pattern:'solid',fgColor:{argb:'FF8E3B2F'}},SUB={type:'pattern',pattern:'solid',fgColor:{argb:'FFF6E4DF'}},TOT={type:'pattern',pattern:'solid',fgColor:{argb:'FFFDF3E7'}},SAT={type:'pattern',pattern:'solid',fgColor:{argb:'FFEEF4FB'}},SUN={type:'pattern',pattern:'solid',fgColor:{argb:'FFFCF0F0'}};
  const N='#,##0',Y='"¥"#,##0';
  // 書き出す月：選んでいる年で、データのある月（なければ選んでいる月）
  const months=[];for(let m=1;m<=12;m++){const ds=monthDates(year,m);if(ds.some(s=>counts.has(s)||extra.has(s)||VENDORS.some(([p])=>auction.has(s+'|'+p))))months.push(m)}if(!months.length)months.push(month);
  const fmtCell=(c,{bold,fill,fmt,align,color}={})=>{c.border=box;if(bold)c.font={bold:true,...(color?{color:{argb:color}}:{})};else if(color)c.font={color:{argb:color}};if(fill)c.fill=fill;if(fmt)c.numFmt=fmt;c.alignment={horizontal:align||'center',vertical:'middle',wrapText:true}};
  const head=(ws,r,c,v,span=1,fill=HEAD)=>{if(span>1)ws.mergeCells(r,c,r,c+span-1);const cell=ws.getCell(r,c);cell.value=v;for(let i=0;i<span;i++)fmtCell(ws.getCell(r,c+i),{bold:true,fill,color:fill===HEAD?'FFFFFFFF':'FF5A2A22'})};
  const summary={wake:{},koukyu:{},matsuba:{}};
  function dayRows(ws,startRow,dates,colsPerDay){dates.forEach((s,i)=>{const r=startRow+i,w=wd(s),[yy,mm,dd]=s.split('-').map(Number);const a=ws.getCell(r,1);a.value=new Date(Date.UTC(yy,mm-1,dd));a.numFmt='m/d';fmtCell(a,{});const b=ws.getCell(r,2);b.value=WD[w];fmtCell(b,{color:w===0?'FFC0392B':w===6?'FF2266B8':undefined});const fill=w===0?SUN:w===6?SAT:null;if(fill)for(let c=1;c<=colsPerDay;c++)ws.getCell(r,c).fill=fill;ws.getRow(r).height=19})}
  function title(ws,text,cols){ws.mergeCells(1,1,1,cols);const c=ws.getCell(1,1);c.value=text;c.font={bold:true,size:14,color:{argb:'FF8E3B2F'}};ws.getRow(1).height=24}
  for(const m of months){
   const dates=monthDates(year,m),n=dates.length,r0=5,rEnd=r0+n-1;
   // 訳セコ
   {const ws=wb.addWorksheet(`訳セコ ${m}月`,{views:[{state:'frozen',xSplit:2,ySplit:4}],pageSetup:{orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,paperSize:9}});const cols=2+VENDORS.length*4+3;
    title(ws,`${year}年${m}月　訳セコ（1kg）日ごとの発注・出荷件数と価格`,cols);ws.getCell(2,1).value='価格は「せり情報」から。入っていない日は前の日の価格を引き継ぎ（灰色の字）。';ws.getCell(2,1).font={size:9,color:{argb:'FF6B7480'}};
    head(ws,3,1,'日付',2);head(ws,4,1,'',2,SUB);
    VENDORS.forEach(([p,s],i)=>{const c=3+i*4;head(ws,3,c,s,4);['発注件数','箱数','出荷件数','価格'].forEach((h,j)=>head(ws,4,c+j,h,1,SUB))});
    const ac=3+VENDORS.length*4;head(ws,3,ac,'4社合計',3);['発注件数','箱数','出荷件数'].forEach((h,j)=>head(ws,4,ac+j,h,1,SUB));
    dayRows(ws,r0,dates,cols);
    dates.forEach((s,i)=>{const r=r0+i;VENDORS.forEach(([p],vi)=>{const c=3+vi*4;const o=hasCount(s,p,'order')?count(s,p,'order'):null,b=boxes(s,p),sh=hasCount(s,p,'ship')?count(s,p,'ship'):null,pr=withCarry('auction',p,s);
      [[o,N],[b,N],[sh,N],[pr.v,Y]].forEach(([v,f],j)=>{const cell=ws.getCell(r,c+j);cell.value=v;fmtCell(cell,{fmt:f,align:'right',color:j===3&&!pr.own&&v!=null?'FF9AA3AB':undefined});const w=wd(s);if(w===0)cell.fill=SUN;else if(w===6)cell.fill=SAT})});
     [0,1,2].forEach(j=>{const cell=ws.getCell(r,ac+j);const refs=VENDORS.map((_,vi)=>colL(3+vi*4+j)+r);cell.value={formula:'SUM('+refs.join(',')+')',result:VENDORS.reduce((a,[p])=>a+(j===0?count(s,p,'order'):j===1?(boxes(s,p)||0):count(s,p,'ship')),0)};fmtCell(cell,{fmt:N,align:'right',fill:TOT})})});
    const labels=[['合計',rEnd+1],['平均価格',rEnd+2],['最小',rEnd+3],['最大',rEnd+4]];labels.forEach(([l,r])=>{ws.mergeCells(r,1,r,2);const c=ws.getCell(r,1);c.value=l;fmtCell(c,{bold:true,fill:TOT});fmtCell(ws.getCell(r,2),{fill:TOT})});
    summary.wake[m]={};
    VENDORS.forEach(([p],vi)=>{const c=3+vi*4;const sumOf=j=>dates.reduce((a,s)=>a+(j===0?count(s,p,'order'):j===1?(boxes(s,p)||0):count(s,p,'ship')),0);
     [0,1,2].forEach(j=>{const L=colL(c+j),cell=ws.getCell(rEnd+1,c+j);cell.value={formula:`SUM(${L}${r0}:${L}${rEnd})`,result:sumOf(j)};fmtCell(cell,{bold:true,fmt:N,align:'right',fill:TOT})});
     const L=colL(c+3),st=stats(dates.map(s=>withCarry('auction',p,s).v));
     [['AVERAGE','avg',rEnd+2],['MIN','min',rEnd+3],['MAX','max',rEnd+4]].forEach(([f,k,r])=>{const cell=ws.getCell(r,c+3);cell.value=st.n?{formula:`IFERROR(${f}(${L}${r0}:${L}${rEnd}),"")`,result:Math.round(st[k]*100)/100}:null;fmtCell(cell,{bold:true,fmt:Y,align:'right',fill:TOT})});
     for(const r of [rEnd+2,rEnd+3,rEnd+4])for(let j=0;j<3;j++)fmtCell(ws.getCell(r,c+j),{fill:TOT});
     summary.wake[m][p]={sheet:ws.name,o:`${colL(c)}${rEnd+1}`,b:`${colL(c+1)}${rEnd+1}`,s:`${colL(c+2)}${rEnd+1}`,avg:`${L}${rEnd+2}`,min:`${L}${rEnd+3}`,max:`${L}${rEnd+4}`,range:`${L}${r0}:${L}${rEnd}`,vals:{o:sumOf(0),b:sumOf(1),s:sumOf(2),...st}}});
    [0,1,2].forEach(j=>{const L=colL(ac+j),cell=ws.getCell(rEnd+1,ac+j);cell.value={formula:`SUM(${L}${r0}:${L}${rEnd})`,result:VENDORS.reduce((a,[p])=>a+summary.wake[m][p].vals['obs'[j]],0)};fmtCell(cell,{bold:true,fmt:N,align:'right',fill:TOT});for(const r of [rEnd+2,rEnd+3,rEnd+4])fmtCell(ws.getCell(r,ac+j),{fill:TOT})});
    ws.getColumn(1).width=7;ws.getColumn(2).width=4;for(let c=3;c<=cols;c++)ws.getColumn(c).width=(c-3)%4===3&&c<ac?9:7.5;
   }
   // 高級セコ
   {const ws=wb.addWorksheet(`高級セコ ${m}月`,{views:[{state:'frozen',xSplit:2,ySplit:4}],pageSetup:{orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,paperSize:9}});const cols=2+KOUKYU.length*2+1;
    title(ws,`${year}年${m}月　浜勝 高級セコ 出荷セット数と単価`,cols);ws.getCell(2,1).value='単価が入っていない日は前の日の単価を引き継ぎ（灰色の字）。';ws.getCell(2,1).font={size:9,color:{argb:'FF6B7480'}};
    head(ws,3,1,'日付',2);head(ws,4,1,'',2,SUB);KOUKYU.forEach(([k,l],i)=>{const c=3+i*2;head(ws,3,c,'高級セコ'+l,2);head(ws,4,c,'出荷数',1,SUB);head(ws,4,c+1,'単価',1,SUB)});const tc=3+KOUKYU.length*2;head(ws,3,tc,'出荷合計',1);head(ws,4,tc,'',1,SUB);
    dayRows(ws,r0,dates,cols);
    dates.forEach((s,i)=>{const r=r0+i;let t=0;KOUKYU.forEach(([k],ki)=>{const c=3+ki*2,q=kqty(s,k),pr=withCarry('kprice',k,s);t+=q||0;const a=ws.getCell(r,c);a.value=q;fmtCell(a,{fmt:N,align:'right'});const b=ws.getCell(r,c+1);b.value=pr.v;fmtCell(b,{fmt:Y,align:'right',color:!pr.own&&pr.v!=null?'FF9AA3AB':undefined});const w=wd(s);for(const x of [a,b]){if(w===0)x.fill=SUN;else if(w===6)x.fill=SAT}});const cell=ws.getCell(r,tc);cell.value={formula:'SUM('+KOUKYU.map((_,ki)=>colL(3+ki*2)+r).join(',')+')',result:t};fmtCell(cell,{fmt:N,align:'right',fill:TOT})});
    [['合計',rEnd+1],['平均単価',rEnd+2],['最小',rEnd+3],['最大',rEnd+4]].forEach(([l,r])=>{ws.mergeCells(r,1,r,2);const c=ws.getCell(r,1);c.value=l;fmtCell(c,{bold:true,fill:TOT});fmtCell(ws.getCell(r,2),{fill:TOT})});
    summary.koukyu[m]={};
    KOUKYU.forEach(([k],ki)=>{const c=3+ki*2,Lq=colL(c),Lp=colL(c+1),qs=dates.reduce((a,s)=>a+(kqty(s,k)||0),0),st=stats(dates.map(s=>withCarry('kprice',k,s).v));
     const a=ws.getCell(rEnd+1,c);a.value={formula:`SUM(${Lq}${r0}:${Lq}${rEnd})`,result:qs};fmtCell(a,{bold:true,fmt:N,align:'right',fill:TOT});fmtCell(ws.getCell(rEnd+1,c+1),{fill:TOT});
     [['AVERAGE','avg',rEnd+2],['MIN','min',rEnd+3],['MAX','max',rEnd+4]].forEach(([f,key,r])=>{const cell=ws.getCell(r,c+1);cell.value=st.n?{formula:`IFERROR(${f}(${Lp}${r0}:${Lp}${rEnd}),"")`,result:Math.round(st[key]*100)/100}:null;fmtCell(cell,{bold:true,fmt:Y,align:'right',fill:TOT});fmtCell(ws.getCell(r,c),{fill:TOT})});
     summary.koukyu[m][k]={sheet:ws.name,q:`${Lq}${rEnd+1}`,avg:`${Lp}${rEnd+2}`,vals:{q:qs,...st}}});
    const tcell=ws.getCell(rEnd+1,tc);tcell.value={formula:`SUM(${colL(tc)}${r0}:${colL(tc)}${rEnd})`,result:KOUKYU.reduce((a,[k])=>a+summary.koukyu[m][k].vals.q,0)};fmtCell(tcell,{bold:true,fmt:N,align:'right',fill:TOT});for(const r of [rEnd+2,rEnd+3,rEnd+4])fmtCell(ws.getCell(r,tc),{fill:TOT});
    ws.getColumn(1).width=7;ws.getColumn(2).width=4;for(let c=3;c<=cols;c++)ws.getColumn(c).width=10;
   }
   // 松葉
   {const ws=wb.addWorksheet(`松葉 ${m}月`,{views:[{state:'frozen',xSplit:2,ySplit:4}],pageSetup:{orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,paperSize:9}});const cols=2+MATSUBA.length*2;
    title(ws,`${year}年${m}月　浜勝 松葉 価格の推移（去年と今年）`,cols);ws.getCell(2,1).value='入っていない日は前の日の価格を引き継ぎ（灰色の字）。今年が去年より高い日は赤字。';ws.getCell(2,1).font={size:9,color:{argb:'FF6B7480'}};
    head(ws,3,1,'日付',2);head(ws,4,1,'',2,SUB);MATSUBA.forEach(([k,l],i)=>{const c=3+i*2;head(ws,3,c,l,2);head(ws,4,c,'去年',1,SUB);head(ws,4,c+1,'今年',1,SUB)});
    dayRows(ws,r0,dates,cols);
    dates.forEach((s,i)=>{const r=r0+i;MATSUBA.forEach(([k],ki)=>{const c=3+ki*2,ly=withCarry('mprice',k,lastYear(s)),pr=withCarry('mprice',k,s);const a=ws.getCell(r,c);a.value=ly.v;fmtCell(a,{fmt:Y,align:'right',color:'FF8A949C'});const b=ws.getCell(r,c+1);b.value=pr.v;fmtCell(b,{fmt:Y,align:'right',color:pr.v!=null&&ly.v!=null&&pr.v>ly.v?'FFC0392B':!pr.own&&pr.v!=null?'FF9AA3AB':undefined});const w=wd(s);for(const x of [a,b]){if(w===0)x.fill=SUN;else if(w===6)x.fill=SAT}})});
    [['平均',rEnd+1],['最小',rEnd+2],['最大',rEnd+3]].forEach(([l,r])=>{ws.mergeCells(r,1,r,2);const c=ws.getCell(r,1);c.value=l;fmtCell(c,{bold:true,fill:TOT});fmtCell(ws.getCell(r,2),{fill:TOT})});
    summary.matsuba[m]={};
    MATSUBA.forEach(([k],ki)=>{const c=3+ki*2;summary.matsuba[m][k]={sheet:ws.name};[[0,s=>lastYear(s),'ly'],[1,s=>s,'ty']].forEach(([j,f,tag])=>{const L=colL(c+j),st=stats(dates.map(s=>withCarry('mprice',k,f(s)).v));[['AVERAGE','avg',rEnd+1],['MIN','min',rEnd+2],['MAX','max',rEnd+3]].forEach(([fn,key,r])=>{const cell=ws.getCell(r,c+j);cell.value=st.n?{formula:`IFERROR(${fn}(${L}${r0}:${L}${rEnd}),"")`,result:Math.round(st[key]*100)/100}:null;fmtCell(cell,{bold:true,fmt:Y,align:'right',fill:TOT})});summary.matsuba[m][k][tag]={avg:`${L}${rEnd+1}`,vals:st}})});
    ws.getColumn(1).width=7;ws.getColumn(2).width=4;for(let c=3;c<=cols;c++)ws.getColumn(c).width=9;
   }
  }
  // 数量表（まとめ）：各シートの合計・平均を引用
  const sws=wb.addWorksheet('数量表（まとめ）',{pageSetup:{orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,paperSize:9}});
  // 先頭に移動
  sws.orderNo=0;wb.worksheets.forEach((w,i)=>{if(w!==sws)w.orderNo=i+1});
  title(sws,`${year}年　カニ 数量表（月ごとの合計件数・平均価格）`,8);sws.getCell(2,1).value='各月のシートの数字を引用しています。月のシートを直すと、ここも変わります。';sws.getCell(2,1).font={size:9,color:{argb:'FF6B7480'}};
  let r=4;const ref=(sheet,addr,result)=>({formula:`IF('${sheet}'!${addr}="","",'${sheet}'!${addr})`,result:result??''});
  // 訳セコ
  sws.getCell(r,1).value='訳セコ（1kg）';sws.getCell(r,1).font={bold:true,size:12,color:{argb:'FF8E3B2F'}};r++;
  for(const m of months){head(sws,r,1,`${m}月`,1);['発注件数','箱数','出荷件数','平均価格','最小','最大'].forEach((h,j)=>head(sws,r,2+j,h,1));r++;
   VENDORS.forEach(([p,s])=>{const o=summary.wake[m][p];const a=sws.getCell(r,1);a.value=s;fmtCell(a,{bold:true});[['o',N],['b',N],['s',N],['avg',Y],['min',Y],['max',Y]].forEach(([k,f],j)=>{const c=sws.getCell(r,2+j);const res=['o','b','s'].includes(k)?o.vals[k]:o.vals[k]==null?null:Math.round(o.vals[k]*100)/100;c.value=ref(o.sheet,o[k],res);fmtCell(c,{fmt:f,align:'right'})});r++});
   const a=sws.getCell(r,1);a.value='4社合計';fmtCell(a,{bold:true,fill:TOT});['o','b','s'].forEach((k,j)=>{const L=colL(2+j),c=sws.getCell(r,2+j);c.value={formula:`SUM(${L}${r-VENDORS.length}:${L}${r-1})`,result:VENDORS.reduce((x,[p])=>x+summary.wake[m][p].vals[k],0)};fmtCell(c,{bold:true,fmt:N,align:'right',fill:TOT})});for(let j=3;j<6;j++)fmtCell(sws.getCell(r,2+j),{fill:TOT});r+=2}
  if(months.length>1){head(sws,r,1,'シーズン合計',1);['発注件数','箱数','出荷件数','平均価格'].forEach((h,j)=>head(sws,r,2+j,h,1));r++;
   VENDORS.forEach(([p,s])=>{const a=sws.getCell(r,1);a.value=s;fmtCell(a,{bold:true});['o','b','s'].forEach((k,j)=>{const c=sws.getCell(r,2+j);c.value={formula:months.map(m=>`'${summary.wake[m][p].sheet}'!${summary.wake[m][p][k]}`).join('+'),result:months.reduce((x,m)=>x+summary.wake[m][p].vals[k],0)};fmtCell(c,{fmt:N,align:'right'})});
    const all=[];months.forEach(m=>monthDates(year,m).forEach(s=>all.push(withCarry('auction',p,s).v)));const st=stats(all);const c=sws.getCell(r,5);c.value=st.n?{formula:`IFERROR(AVERAGE(${months.map(m=>`'${summary.wake[m][p].sheet}'!${summary.wake[m][p].range}`).join(',')}),"")`,result:Math.round(st.avg*100)/100}:null;fmtCell(c,{fmt:Y,align:'right'});r++});r++}
  // 高級セコ
  sws.getCell(r,1).value='高級セコ（浜勝）';sws.getCell(r,1).font={bold:true,size:12,color:{argb:'FF8E3B2F'}};r++;
  head(sws,r,1,'月',1);KOUKYU.forEach(([,l],i)=>{head(sws,r,2+i*2,l,2)});r++;head(sws,r,1,'',1,SUB);KOUKYU.forEach((_,i)=>{head(sws,r,2+i*2,'出荷数',1,SUB);head(sws,r,3+i*2,'平均単価',1,SUB)});r++;
  for(const m of months){const a=sws.getCell(r,1);a.value=`${m}月`;fmtCell(a,{bold:true});KOUKYU.forEach(([k],i)=>{const o=summary.koukyu[m][k];const c1=sws.getCell(r,2+i*2);c1.value=ref(o.sheet,o.q,o.vals.q);fmtCell(c1,{fmt:N,align:'right'});const c2=sws.getCell(r,3+i*2);c2.value=ref(o.sheet,o.avg,o.vals.avg==null?null:Math.round(o.vals.avg*100)/100);fmtCell(c2,{fmt:Y,align:'right'})});r++}
  r++;
  // 松葉
  sws.getCell(r,1).value='松葉（浜勝）　平均価格';sws.getCell(r,1).font={bold:true,size:12,color:{argb:'FF8E3B2F'}};r++;
  head(sws,r,1,'区分',1);months.forEach((m,i)=>head(sws,r,2+i*2,`${m}月`,2));r++;head(sws,r,1,'',1,SUB);months.forEach((_,i)=>{head(sws,r,2+i*2,'去年',1,SUB);head(sws,r,3+i*2,'今年',1,SUB)});r++;
  for(const [k,l] of MATSUBA){const a=sws.getCell(r,1);a.value=l;fmtCell(a,{bold:true});months.forEach((m,i)=>{const o=summary.matsuba[m][k];[['ly',0],['ty',1]].forEach(([tag,j])=>{const c=sws.getCell(r,2+i*2+j);const v=o[tag].vals.avg;c.value=ref(o.sheet,o[tag].avg,v==null?null:Math.round(v*100)/100);fmtCell(c,{fmt:Y,align:'right',color:j===0?'FF8A949C':undefined})})});r++}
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
$('table').addEventListener('click',e=>{const td=e.target.closest('td.ed');if(td)openEditor(td)});
$('edForm').addEventListener('submit',e=>{e.preventDefault();save(false)});$('edCancel').onclick=()=>$('editor').close();$('edClear').onclick=()=>save(true);
try{parent.postMessage({type:'portal-tool-ready'},location.origin)}catch{}
load();
})();
