'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const H=window.PortalHidden;
  const KOG=location.hostname==='happachan1111.github.io'?'https://koguchisu.sasaki-8ef.workers.dev/api/products':'/api/products';
  // 季節イベントの取引先（業務情報の並び順と同じ）
  const EVENT_PARTNERS={'母の日':['福田屋','坂根屋','日比谷花壇'],'父の日':['別所蒲鉾','山芳海産','前田水産','ダイマツ','シーライフ','RSL'],'敬老の日':['福田屋','坂根屋','RSL'],'バレンタイン':['福田屋','坂根屋'],'ホワイトデー':['福田屋','坂根屋'],'梨・柿':['JA琴浦','JAいなば','JA米子・あいみ','千疋屋','広岡農場'],'カニ':['山根商店','梅吉水産','中村商店','浜勝商店','前田水産','山芳海産']};
  const EVENTS=[['mother','母の日'],['father','父の日'],['aged','敬老の日'],['valentine','バレンタイン'],['white','ホワイトデー'],['pear','梨・柿'],['crab','カニ']];
  const CATEGORIES=['備品準備','集計','出荷OK','出荷NG','発注NG','その他'];
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clean=s=>String(s||'').normalize('NFKC').replace(/^[\p{Extended_Pictographic}️\s]+/u,'').replace(/^.*[:：]/,'').trim();
  let partners=new Map(),tab='partners',editing=false,busy=false;
  function addPartner(name,tag){const c=clean(name);if(!c||c.length>40||/^(共通|未設定|取引先未設定|取引先名を確認|新しい取引先を入力)$/.test(c))return;const k=H.norm(c);if(!partners.has(k))partners.set(k,{name:c,tags:new Set()});partners.get(k).tags.add(tag)}
  function status(t,err){$('status').textContent=t;$('status').classList.toggle('error',!!err)}
  async function load(){
    status('読み込み中…');
    partners=new Map();
    for(const [ev,list] of Object.entries(EVENT_PARTNERS))for(const p of list)addPartner(p,ev==='梨・柿'||ev==='カニ'?ev:'季節イベント');
    try{
      const {rows}=await H.load();
      for(const r of rows){
        const t=r.record_type||'';
        if(t==='portal_business_info_v1'){let m={};try{m=JSON.parse(r.memo||'{}')}catch{}if(!m.deleted)addPartner(r.partner||m.partner,'業務情報')}
        else if(t==='pear_board_post')addPartner(r.partner,'梨・柿')
        else if(t==='crab_board_post'||t==='crab_auction_price')addPartner(r.partner,'カニ')
        else if((t==='order'||t==='ship')&&r.partner)addPartner(r.partner,/🦀/.test(r.partner)?'カニ':'梨・柿')
      }
    }catch(e){status('共有データを読み込めませんでした。少し待ってから「更新」を押してください。',true);draw();return}
    try{const r=await fetch(KOG,{credentials:'omit',cache:'no-store'});if(r.ok){const d=await r.json();for(const v of d.vendors||[])addPartner(v,'個口数');for(const x of d.rows||[])addPartner(x.vendor==='新しい取引先を入力'?x.newVendor:x.vendor,'個口数')}}catch{}
    // 設定にだけ残っている名前（削除済みなど）も出す
    for(const k of Object.keys(H.get().partners||{}))addPartner(k,'設定');
    status('');draw();
  }
  const stateOf=(group,key)=>H.get()[group]?.[key]?.state||'shown';
  const findKey=(obj,name)=>Object.keys(obj||{}).find(k=>H.norm(k)===H.norm(name))||name;
  function row({group,key,label,tags,deletable=true}){
    const st=stateOf(group,findKey(H.get()[group],key));
    return `<li class="item ${st==='hidden'?'off':''} ${deletable?'deletable':''}" data-group="${group}" data-key="${esc(key)}"><div class="main"><span class="name">${esc(label)}</span>${tags?.length?`<span class="tags">${tags.map(t=>`<span class="tag">${esc(t)}</span>`).join('')}</span>`:''}</div><button type="button" class="switch" data-act="toggle" aria-pressed="${st!=='hidden'}" aria-label="${esc(label)}を${st==='hidden'?'表示する':'非表示にする'}"><i aria-hidden="true"></i><span>${st==='hidden'?'非表示':'表示中'}</span></button><button type="button" class="del" data-act="delete" aria-label="${esc(label)}を削除" tabindex="${editing?0:-1}">−</button></li>`;
  }
  function draw(){
    const q=H.norm($('q').value);
    const ps=[...partners.values()].sort((a,b)=>a.name.localeCompare(b.name,'ja'));
    const live=ps.filter(p=>stateOf('partners',findKey(H.get().partners,p.name))!=='deleted'&&(!q||H.norm(p.name).includes(q)));
    $('partnerList').innerHTML=live.length?live.map(p=>row({group:'partners',key:p.name,label:p.name,tags:[...p.tags].filter(t=>t!=='設定')})).join(''):`<li class="empty">${q?'該当する取引先はありません。':'取引先がありません。'}</li>`;
    $('eventList').innerHTML=EVENTS.filter(([k])=>stateOf('calendarEvents',k)!=='deleted').map(([k,l])=>row({group:'calendarEvents',key:k,label:l})).join('')||'<li class="empty">ありません。</li>';
    $('categoryList').innerHTML=CATEGORIES.filter(c=>stateOf('calendarCategories',c)!=='deleted').map(c=>row({group:'calendarCategories',key:c,label:c})).join('')||'<li class="empty">ありません。</li>';
    const del=[];
    for(const p of ps)if(stateOf('partners',findKey(H.get().partners,p.name))==='deleted')del.push({group:'partners',key:p.name,label:p.name,kind:'取引先'});
    for(const [k,l] of EVENTS)if(stateOf('calendarEvents',k)==='deleted')del.push({group:'calendarEvents',key:k,label:l,kind:'カレンダーのイベント'});
    for(const c of CATEGORIES)if(stateOf('calendarCategories',c)==='deleted')del.push({group:'calendarCategories',key:c,label:c,kind:'カレンダーの区分'});
    $('deletedCount').textContent=del.length;
    $('deletedList').innerHTML=del.length?del.map(d=>`<li class="item" data-group="${d.group}" data-key="${esc(d.key)}"><div class="main"><span class="name">${esc(d.label)}</span><span class="tags"><span class="tag">${d.kind}</span></span></div><button type="button" class="restore" data-act="restore">元に戻す</button></li>`).join(''):'<li class="empty">削除したものはありません。</li>';
    document.body.classList.toggle('editing',editing);
  }
  async function change(group,key,state,label){
    if(busy)return;busy=true;status('保存中…');
    try{
      await H.update(s=>{s[group]=s[group]||{};const k=findKey(s[group],key);if(state==='shown')delete s[group][k];else s[group][k]={state,at:new Date().toISOString()}});
      status(`「${label}」を${state==='hidden'?'非表示にしました':state==='deleted'?'削除しました（記録は残っています）':'表示中に戻しました'}。ポータルの画面には、開き直すと反映されます。`);
    }catch(e){status('保存できませんでした。通信を確認して、もう一度お試しください。',true)}
    busy=false;draw();
  }
  function labelOf(li){return li.querySelector('.name')?.textContent||li.dataset.key}
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-act]');if(!b)return;const li=b.closest('.item');if(!li)return;
    const {group,key}=li.dataset,label=labelOf(li);
    if(b.dataset.act==='toggle'){if(suppressClick)return;const st=stateOf(group,findKey(H.get()[group],key));change(group,key,st==='hidden'?'shown':'hidden',label)}
    if(b.dataset.act==='restore')change(group,key,'shown',label);
    if(b.dataset.act==='delete'&&editing)askDelete(group,key,label);
  });
  function askDelete(group,key,label){
    const kind=group==='partners'?'取引先':group==='calendarEvents'?'カレンダーのイベント':'カレンダーの区分';
    $('confirmTitle').textContent=`「${label}」を削除しますか？`;
    $('confirmText').textContent=`${kind}の選択肢や一覧から消えます。\nこれまでの記録は残ります。下の「削除したもの」からいつでも元に戻せます。`;
    const d=$('confirm');d.returnValue='';d.showModal();
    $('confirmOk').onclick=()=>{d.close('ok');change(group,key,'deleted',label)};
    $('confirmCancel').onclick=()=>d.close('cancel');
  }
  // 長押しで削除モード（スマホのアプリ削除と同じ）
  let pressTimer=0,pressEl=null,startX=0,startY=0,suppressClick=false;
  document.addEventListener('pointerdown',e=>{
    const li=e.target.closest('.item.deletable');if(!li||editing||e.target.closest('.del'))return;
    pressEl=li;startX=e.clientX;startY=e.clientY;li.classList.add('pressing');
    pressTimer=setTimeout(()=>{li.classList.remove('pressing');editing=true;suppressClick=true;setTimeout(()=>suppressClick=false,400);$('editBar').hidden=false;draw();if(navigator.vibrate)try{navigator.vibrate(30)}catch{}},650);
  });
  const cancelPress=()=>{clearTimeout(pressTimer);pressEl?.classList.remove('pressing');pressEl=null};
  document.addEventListener('pointerup',cancelPress);document.addEventListener('pointercancel',cancelPress);
  document.addEventListener('pointermove',e=>{if(pressEl&&Math.hypot(e.clientX-startX,e.clientY-startY)>10)cancelPress()});
  document.addEventListener('contextmenu',e=>{if(e.target.closest('.item'))e.preventDefault()});
  function stopEditing(){editing=false;$('editBar').hidden=true;draw()}
  $('done').onclick=stopEditing;
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&editing&&!$('confirm').open)stopEditing()});
  document.querySelectorAll('.tab').forEach(t=>t.onclick=()=>{tab=t.dataset.tab;document.querySelectorAll('.tab').forEach(x=>{x.classList.toggle('active',x===t);x.setAttribute('aria-selected',x===t)});$('partnersView').hidden=tab!=='partners';$('calendarView').hidden=tab!=='calendar'});
  $('q').addEventListener('input',draw);
  $('reload').onclick=()=>{stopEditing();load()};
  load();
  try{parent.postMessage({type:'portal-tool-ready'},location.origin)}catch{}
})();
