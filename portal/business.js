'use strict';
(()=>{
const API='https://flat-disk-51b0.sasaki-8ef.workers.dev',TYPE='portal_business_info_v1',PREFIX='portal-business-v1:';
const $=id=>document.getElementById(id),params=new URLSearchParams(location.search);
const eventKey=params.get('event')||'',eventLabels={mother:'母の日',father:'父の日',aged:'敬老の日',valentine:'バレンタイン',white:'ホワイトデー',pear:'梨・柿',crab:'カニ'};
const actions=['キャンセル','変更','代品','その他の対応'],categories=['event','normal'],methods=['FAX','電話','MAIL','その他'];
const categoryLabel={event:'イベント',normal:'通常'};
const partnerAliases={'別所':'別所蒲鉾','前田':'前田水産','JA・千疋':'千疋屋'};
// カニの「共通」は「セコ共通」として1つの枠にまとめる
// 詳細は ■見出し ごとに入力（見出しは固定）。保存するときは今までと同じ1つの文章にまとめる
const SECTIONS=['社内担当者','変更・キャンセル','返金・代替品','お客様へのお問い合わせ'],FREE='その他（自由記入）';
function splitSections(text){const out={},lines=String(text||'').replace(/\r/g,'').split('\n');let key=FREE;out[FREE]=[];for(const line of lines){const m=line.match(/^\s*■\s*(.+?)\s*$/);if(m){const h=m[1];key=SECTIONS.includes(h)?h:FREE;if(key===FREE&&h!=='その他')out[FREE].push(line);out[key]=out[key]||[];continue}(out[key]=out[key]||[]).push(line)}const res={};for(const k of [...SECTIONS,FREE])res[k]=(out[k]||[]).join('\n').replace(/^\n+|\n+$/g,'');return res}
function joinSections(map){const parts=SECTIONS.filter(k=>String(map[k]||'').trim()).map(k=>'■'+k+'\n'+String(map[k]).trim());const free=String(map[FREE]||'').trim();if(free)parts.push(parts.length?'■その他\n'+free:free);return parts.join('\n\n')}
function drawSections(text){const v=splitSections(text);$('sections').innerHTML=[...SECTIONS,FREE].map((k,i)=>'<label class="sectionField"><span class="sectionHead">'+(k===FREE?'':'■')+esc(k)+'</span><textarea data-section="'+esc(k)+'" rows="'+(k===FREE?3:2)+'" maxlength="4000">'+esc(v[k])+'</textarea></label>').join('');syncDetails()}
function syncDetails(){const map={};document.querySelectorAll('#sections textarea[data-section]').forEach(t=>map[t.dataset.section]=t.value);$('details').value=joinSections(map)}
function detailHtml(text){
 // 「|」で始まる行が続くところは表にする（1行目は見出し。マスの中の <br> は改行）
 const out=[];let tbl=null;
 const cells=l=>l.trim().replace(/^\||\|$/g,'').split('|').map(c=>esc(c.trim()).replace(/&lt;br\s*\/?&gt;/gi,'<br>'));
 const flush=()=>{if(!tbl)return;const [h,...rows]=tbl;out.push({t:'<div class="detailTableWrap"><table class="detailTable"><thead><tr>'+h.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>',block:true});tbl=null};
 for(const l of String(text??'').split('\n')){if(/^\s*\|/.test(l)){(tbl=tbl||[]).push(cells(l));continue}flush();const e=esc(l);out.push({t:/^\s*■/.test(l)?'<span class="secHead">'+e+'</span>':e})}
 flush();
 return out.map((o,i)=>o.t+(i<out.length-1&&!o.block?'\n':'')).join('');
}
const partnerName=(p,ev)=>{p=String(partnerAliases[p]||p||'');return p==='共通'&&/カニ|セコ/.test(String(ev||''))?'セコ共通':p};
const eventPartners={'母の日':['福田屋','坂根屋','日比谷花壇'],'父の日':['別所蒲鉾','山芳海産','ダイマツ','前田水産','シーライフ','RSL'],'敬老の日':['福田屋','坂根屋','RSL'],'バレンタイン':['福田屋','坂根屋'],'ホワイトデー':['福田屋','坂根屋'],'梨・柿':['広岡農場','JA琴浦','JAいなば','JA米子・あいみ','千疋屋'],'カニ':['セコ共通','中村商店','浜勝商店','梅吉水産','山根商店']};
// イベントごとの取引先の並び順（ここにない取引先は後ろに名前の順）
const partnerOrder={'母の日':['福田屋','坂根屋','日比谷花壇'],'父の日':['別所蒲鉾','山芳海産','前田水産','ダイマツ','シーライフ','RSL'],'敬老の日':['福田屋','坂根屋','RSL'],'バレンタイン':['福田屋','坂根屋'],'ホワイトデー':['福田屋','坂根屋'],'梨・柿':['JA琴浦','JAいなば','JA米子・あいみ','千疋屋','広岡農場'],'カニ':['セコ共通','山根商店','梅吉水産','中村商店','浜勝商店','前田水産','山芳海産']};
const orderSort=(list,ev)=>{const o=['共通',...(partnerOrder[ev]||[])],i=p=>{const k=o.indexOf(p);return k<0?1e9:k};return list.sort((a,b)=>i(a)-i(b)||a.localeCompare(b,'ja'))};
// イベントで出さない取引先（「共通」はどのイベントにも出さない）
const hiddenPartners={'*':[],'敬老の日':['広岡農場'],'バレンタイン':['広岡農場'],'ホワイトデー':['広岡農場']};
const isHidden=(p,ev)=>activeCategory==='event'&&[...(hiddenPartners['*']||[]),...(hiddenPartners[ev]||[])].includes(p);
const norm=s=>String(s??'').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,'');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const preview=['1','true'].includes(params.get('preview'))||['1','true'].includes(params.get('readonly'));
let remote=[],items=[],selected=null,base='',busy=false,connected=false,dirty=false,activePartner=params.get('partner')||'',activeAction='その他の対応',activeCategory=eventKey?'event':'normal',activeEventName=eventLabels[eventKey]||'';
function parse(r){
 try{const m=JSON.parse(r.memo||'{}');if(m.version!==1)return null;
 const title=String(m.title||''),legacyEvent=(title.split('｜')[0]||'').trim();
 const category=m.category==='normal'||m.kind==='other'?'normal':'event';
 const action=actions.includes(m.action)?m.action:(/キャンセル/.test(title)?'キャンセル':/変更/.test(title)?'変更':/代品|代替/.test(title)?'代品':'その他の対応');
 const ev=String(m.event||legacyEvent||'');
 return {id:String(r.id),partner:partnerName(r.partner,ev),category,event:ev,action,methods:Array.isArray(m.methods)?m.methods:(Array.isArray(m.contactMethods)?m.contactMethods:[]),details:String(m.details||''),attachments:Array.isArray(m.attachments)?m.attachments:[],title,legacy:!m.category||!m.action,deleted:m.deleted===true,updated:r.updated_at,raw:r};
 }catch{return null}
}
function seedItems(){return (window.portalBusinessSeeds||[]).map(s=>{const title=String(s.title||''),ev=(title.split('｜')[0]||'').trim();const category=s.kind==='other'?'normal':'event';const action=/キャンセル/.test(title)?'キャンセル':/変更/.test(title)?'変更':/代品|代替/.test(title)?'代品':'その他の対応';return {...s,partner:partnerName(s.partner,ev),category,event:ev,action,methods:[],legacy:true,updated:null,raw:null}})}
function combine(){const parsed=remote.filter(r=>r.record_type===TYPE&&String(r.id).startsWith(PREFIX)).map(parse).filter(Boolean);const byId=new Map(parsed.map(x=>[x.id,x]));items=[...seedItems().map(s=>byId.get(s.id)||s),...parsed.filter(x=>!seedItems().some(s=>s.id===x.id))].filter(x=>!x.deleted)}
function visibleItems(){const eventId=Object.keys(eventLabels).find(k=>eventLabels[k]===activeEventName)||activeEventName;return items.filter(x=>(x.category===activeCategory||(activeCategory==='event'&&x.category==='common')||(activeCategory==='normal'&&x.category==='common'))&&(activeCategory!=='event'||x.category!=='event'||(activeEventName&&eventMatches(x.event,eventId))))}
function eventMatches(value,key=eventKey){const aliases={mother:['母の日'],father:['父の日'],aged:['敬老の日'],valentine:['バレンタイン','バレホワ'],white:['ホワイトデー','バレホワ'],pear:['梨','柿','梨・柿'],crab:['カニ']};const label=eventLabels[key]||key;const terms=aliases[key]||[label];return terms.some(v=>String(value||'').includes(v))||String(value||'')===label}
function eventPartnerOptions(eventName){if(!eventName)return [];const key=Object.keys(eventLabels).find(k=>eventLabels[k]===eventName)||eventName,label=eventLabels[key]||eventName;return [...new Set([...(eventPartners[label]||[]),...items.filter(x=>x.category==='event'&&x.partner&&x.partner!=='共通'&&eventMatches(x.event,key)).map(x=>x.partner)])].sort((a,b)=>a.localeCompare(b,'ja'))}
function selectedEvents(){return [...document.querySelectorAll('#eventChecks input[name="event"]:checked')].map(c=>c.value)}
let partnerOptions=[];
function updatePartnerControl(preferred=''){const eventMode=$('category').value==='event',events=selectedEvents();partnerOptions=eventMode?[...new Set(events.flatMap(eventPartnerOptions))]:[...new Set(items.filter(x=>x.category==='normal').map(x=>x.partner).filter(Boolean))];if(preferred&&!partnerOptions.includes(preferred))partnerOptions.unshift(preferred);$('partner').value=preferred||'';$('partner').disabled=eventMode&&!events.length;renderPartnerMatches()}
function renderPartnerMatches(){const q=norm($('partner').value),matches=partnerOptions.filter(p=>!q||norm(p).includes(q)).slice(0,12);$('partnerResults').innerHTML=matches.length?matches.map(p=>'<button type="button" class="partnerResult" data-value="'+esc(p)+'">'+esc(p)+'</button>').join(''):'<p class="partnerNoResult">該当する取引先はありません。入力した名称で新規登録できます。</p>';$('partnerResults').hidden=!$('partner').matches(':focus')||!partnerOptions.length}
function partners(){const all=visibleItems().filter(x=>!isHidden(x.partner,activeEventName));const registered=all.map(x=>x.partner).filter(Boolean);const master=activeCategory==='event'?(eventPartners[activeEventName]||[]).filter(p=>!isHidden(p,activeEventName)):[];const list=[...new Set([...master,...registered])];return activeCategory==='event'?orderSort(list,activeEventName):list.sort((a,b)=>a.localeCompare(b,'ja'))}
function render(){
 $('eventFilterField').hidden=activeCategory!=='event';$('eventTabs').innerHTML=Object.values(eventLabels).map(name=>'<button type="button" class="categoryButton '+(name===activeEventName?'selected':'')+'" data-event="'+esc(name)+'" aria-pressed="'+(name===activeEventName)+'">'+esc(name)+'</button>').join('');
 $('categoryTabs').innerHTML=categories.map(c=>'<button type="button" class="categoryButton '+(c===activeCategory?'selected':'')+'" data-category="'+c+'" aria-pressed="'+(c===activeCategory)+'">'+categoryLabel[c]+'</button>').join('');
 const ps=partners();if(!ps.includes(activePartner))activePartner=ps[0]||'';
 $('partnerButtons').innerHTML=ps.length?ps.map(p=>'<button type="button" class="choiceButton '+(/共通$/.test(p)?'commonPartner ':'')+(p===activePartner?'selected':'')+'" data-partner="'+esc(p)+'" aria-pressed="'+(p===activePartner)+'">'+esc(p)+'</button>').join(''):'<p class="emptyInline">登録された取引先はありません。</p>';
 const records=visibleItems().filter(x=>x.partner===activePartner);
 const current=records[0];
 $('detailTitle').textContent=activePartner||'取引先を選択してください';
 $('detailBody').innerHTML=records.length?records.map(r=>((r.methods?.length?'<div class="methodTags">'+r.methods.map(m=>'<span class="methodTag">'+esc(m)+'</span>').join('')+'</div>':'')+'<div class="detailText">'+(r.details?detailHtml(r.details):'未登録')+'</div>'+(r.attachments?.length?'<div class="detailAttach" data-attach="'+esc(r.id)+'"></div>':''))).join('<hr>'):'未登録';
 document.querySelectorAll('#detailBody [data-attach]').forEach(el=>{const r=records.find(x=>x.id===el.dataset.attach);if(r&&window.DropboxAttach)DropboxAttach.list(el,r.attachments)});
 $('detailMeta').textContent=current?(categoryLabel[current.category]+'情報'+(current.legacy?'・既存情報':'')+(current.updated?' ・更新 '+String(current.updated).slice(0,10):'')):'この取引先の情報はまだ登録されていません。';
 $('edit').disabled=!connected||preview||!current;
 $('edit').textContent=current?'編集':'編集';
 $('add').disabled=!connected||preview;
 $('delete').disabled=!connected||preview||!current;
 $('empty').hidden=ps.length>0;
 if($('status').className!=='error')$('status').textContent=preview?'プレビュー（編集できません）':connected?'共有情報を表示しています。':'';
 $('uncategorized').innerHTML=items.filter(x=>x.legacy&&x.category==='event'&&!eventLabels[eventKey]&&!eventKey).length?'既存情報は内容を確認しながら分類してください。':'';
}
async function api(path,opt={}){const ac=new AbortController(),t=setTimeout(()=>ac.abort(),30000);let r;try{r=await fetch(API+path,{credentials:'omit',cache:'no-store',...opt,headers:opt.body?{'Content-Type':'application/json'}:{},signal:ac.signal})}catch(e){throw Error(e?.name==='AbortError'?'共有データの応答がありませんでした（30秒で時間切れ）。':'共有データに接続できませんでした（ネットワークまたは接続先の問題）。')}finally{clearTimeout(t)}if(!r.ok){let detail='';try{detail=(await r.json())?.error||''}catch{}throw Error('共有データの応答エラー（'+r.status+(detail?'：'+detail:'')+'）。')}try{return await r.json()}catch{throw Error('共有データの形式を読み取れませんでした。')}}
async function load(){if(busy)return;busy=true;$('reload').disabled=true;$('status').textContent='共有情報を読み込み中…';let fetched=false;try{const d=await api('/orders/data');if(!Array.isArray(d?.rows))throw Error('共有データの形式が正しくありません。');remote=d.rows;fetched=true;combine();connected=true;$('status').className='';render()}catch(e){console.error('[business] load failed',e);connected=fetched&&connected;$('status').className='error';$('status').textContent=fetched?'業務情報の表示中にエラーが発生しました：'+(e?.message||e)+' 「更新」で再読み込みしてください。':'読み込めませんでした：'+(e?.message||'通信状況を確認して更新してください。')+' 「更新」で再試行できます。'}finally{busy=false;$('reload').disabled=false;$('add').disabled=!connected||preview;try{render()}catch(e){console.error('[business] render failed',e)}}}
function fingerprint(r){return r?JSON.stringify([r.id,r.memo,r.updated_at]):''}
let editAttachments=[];
function drawAttach(){if(window.DropboxAttach)DropboxAttach.list($('attachList'),editAttachments,{editable:true,onChange:l=>{editAttachments=l;dirty=true}})}
function openEditor(item){if(!connected||busy||preview)return;selected=item||null;base=item?.raw?fingerprint(item.raw):'';$('form').reset();$('category').value=item?.category||activeCategory||(eventKey?'event':'normal');const preset=item?.event?[eventOption(item.event)]:activeCategory==='event'&&activeEventName?[activeEventName]:eventKey?[eventLabels[eventKey]||eventKey]:[];document.querySelectorAll('#eventChecks input[name="event"]').forEach(c=>c.checked=preset.includes(c.value));$('partner').value='';updatePartnerControl(item?.partner||activePartner||'');activeAction='その他の対応';$('details').value=item?.details||'';drawSections(item?.details||'');editAttachments=window.DropboxAttach?DropboxAttach.clean(item?.attachments):[];drawAttach();document.querySelectorAll('#methodTags input[name="method"]').forEach(c=>c.checked=(item?.methods||[]).includes(c.value));$('eventField').hidden=$('category').value!=='event';$('dialogTitle').textContent=item?'業務情報を編集':'業務情報を追加';$('delete').hidden=!item;$('formStatus').textContent='';dirty=false;$('editor').showModal();$('partner').focus()}
function close(){if(busy)return;if(dirty&&!confirm('未保存の内容があります。保存せずに閉じますか？'))return;dirty=false;$('editor').close()}
function controls(on){busy=on;for(const e of $('form').querySelectorAll('input,textarea,select,button'))e.disabled=on}
async function save(deleted=false){if(busy||preview)return;if(document.getElementById('sections'))syncDetails();if(!deleted&&!$('form').reportValidity())return;if(deleted&&!confirm('この業務情報を削除しますか？'))return;const category=$('category').value,partner=$('partner').value.trim(),events=category==='event'?selectedEvents():[''],action='その他の対応',methods=[...document.querySelectorAll('#methodTags input[name="method"]:checked')].map(c=>c.value),details=$('details').value.trim();if(!deleted&&(!partner||!details||(category==='event'&&!events.length))){$('formStatus').textContent='取引先・イベント・詳細を入力してください。';return}
controls(true);$('formStatus').textContent='保存中…';let attempted=false;
try{const before=await api('/orders/data');if(!Array.isArray(before.rows))throw Error('共有情報を確認できません');
const targets=deleted?[selected]:category==='event'?events.map(ev=>{if(selected&&norm(selected.event)===norm(ev))return selected;return items.find(x=>norm(x.partner)===norm(partner)&&x.category==='event'&&norm(x.event)===norm(ev))||null}):[selected||items.find(x=>norm(x.partner)===norm(partner)&&x.category==='normal')||null];
const plans=targets.map((target,i)=>{const id=target?.id||PREFIX+crypto.randomUUID(),existing=before.rows.find(r=>String(r.id)===id),expected=target?.raw?fingerprint(target.raw):'';if(fingerprint(existing)!==expected)throw Error('別の人が更新したため保存できません。入力内容を控えてから更新してください。');const ev=category==='event'?events[i]:'';const memo=JSON.stringify({version:1,category,event:ev,action,methods,details,deleted,...(editAttachments.length?{attachments:editAttachments}:{})});const body={id,date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo'}).format(new Date()),partner,record_type:TYPE,order_count:0,ship_count:0,sheet_url:'',memo,comments:[]};return {id,existing,memo,body}});
for(const p of plans){attempted=true;await api('/orders/rows'+(p.existing?'/'+encodeURIComponent(p.id):''),{method:p.existing?'PUT':'POST',body:JSON.stringify(p.body)})}
const after=await api('/orders/data');for(const p of plans){const saved=Array.isArray(after.rows)&&after.rows.find(r=>String(r.id)===p.id);if(!saved||saved.memo!==p.memo||saved.partner!==partner)throw Error('保存結果を確認できません')}
remote=after.rows;combine();activePartner=partner;activeCategory=category;activeAction=action;activeEventName=category==='event'?(events[0]||activeEventName):activeEventName;dirty=false;$('editor').close();render();$('status').textContent=deleted?'削除しました。':category==='event'&&events.length>1?events.length+'つのイベントに登録しました。':'保存しました。';
}catch(e){$('formStatus').textContent=attempted?'保存結果を確認できません。入力内容を控えて更新してください。':(e.message||'保存できませんでした。')}finally{controls(false)}}
$('categoryTabs').onclick=e=>{const b=e.target.closest('[data-category]');if(!b)return;activeCategory=b.dataset.category;activePartner='';activeAction='';render()};$('eventTabs').onclick=e=>{const b=e.target.closest('[data-event]');if(!b)return;activeEventName=b.dataset.event;activePartner='';activeAction='';render()};
$('partnerButtons').onclick=e=>{const b=e.target.closest('[data-partner]');if(!b)return;activePartner=b.dataset.partner;activeAction='';render()};

$('reload').onclick=load;$('add').onclick=()=>openEditor(null);$('edit').onclick=()=>{const current=visibleItems().find(x=>x.partner===activePartner);if(current)openEditor(current);};$('detailBody').onclick=e=>{const b=e.target.closest('[data-record-edit]');if(b){const x=items.find(x=>x.id===b.dataset.recordEdit);if(x)openEditor(x)}};$('delete').onclick=()=>save(true);
$('category').onchange=()=>{$('eventField').hidden=$('category').value!=='event';updatePartnerControl()};$('eventChecks').onchange=()=>updatePartnerControl();
$('partner').addEventListener('input',renderPartnerMatches);$('partner').addEventListener('focus',renderPartnerMatches);$('partnerResults').onclick=e=>{const b=e.target.closest('[data-value]');if(!b)return;$('partner').value=b.dataset.value;$('partnerResults').hidden=true;dirty=true};document.addEventListener('click',e=>{if(!e.target.closest('.partnerSearch'))$('partnerResults').hidden=true});
function eventOption(value){const aliases={'母の日':'母の日','父の日':'父の日','敬老の日':'敬老の日','バレンタイン':'バレンタイン','バレホワ':'バレンタイン','ホワイトデー':'ホワイトデー','梨':'梨・柿','柿':'梨・柿','梨・柿':'梨・柿','カニ':'カニ'};return aliases[String(value||'')]||''}
$('form').addEventListener('input',()=>dirty=true);$('form').addEventListener('change',()=>dirty=true);$('form').onsubmit=e=>{e.preventDefault();save()};$('cancel').onclick=close;
$('attachAdd').onclick=async()=>{if(!window.DropboxAttach||busy)return;const f=await DropboxAttach.pick();if(f&&!editAttachments.some(x=>x.path===f.path)){editAttachments=[...editAttachments,f];dirty=true;drawAttach()}};$('close').onclick=close;$('editor').addEventListener('cancel',e=>{e.preventDefault();close()});
window.portalHasUnsavedChanges=()=>dirty||busy&&$('editor').open;window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
if(eventKey){activeCategory='event';$('contextNote').textContent=(eventLabels[eventKey]||eventKey)+'の画面から開いています。'}
document.addEventListener('input',e=>{if(e.target.matches&&e.target.matches('#sections textarea'))syncDetails()});
window.parent.postMessage({type:'portal-tool-ready'},location.origin);load();
})();
