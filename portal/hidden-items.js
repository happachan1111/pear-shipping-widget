'use strict';
/* 非表示・削除の設定（サポートメニュー →「非表示・削除の管理」で変更）
   ・共有データの1件（id: portal-hidden-settings）に保存する。過去の記録は消さない。
   ・ポータルの中で開いたツールの「取引先の選択肢・タブ・ボタン」から、非表示・削除にした取引先を隠す。 */
(()=>{
  const API='https://flat-disk-51b0.sasaki-8ef.workers.dev',ID='portal-hidden-settings',TYPE='portal_hidden_settings',CACHE='tearlum.portal-hidden.v1';
  const norm=s=>String(s||'').normalize('NFKC').replace(/^[\p{Extended_Pictographic}️\s]+/u,'').replace(/^.*[:：]/,'').replace(/\s+/g,'').toLowerCase();
  const empty=()=>({version:1,partners:{},calendarEvents:{},calendarCategories:{}});
  const parse=row=>{try{const m=JSON.parse(row?.memo||'{}');return {...empty(),...m,partners:m.partners||{},calendarEvents:m.calendarEvents||{},calendarCategories:m.calendarCategories||{}}}catch{return empty()}};
  let settings=(()=>{try{return {...empty(),...JSON.parse(localStorage.getItem(CACHE)||'{}')}}catch{return empty()}})();
  const offSet=obj=>new Set(Object.entries(obj||{}).filter(([,v])=>v&&(v.state==='hidden'||v.state==='deleted')).map(([k])=>norm(k)));
  let hiddenPartners=offSet(settings.partners);
  const listeners=new Set();
  function setSettings(s){settings=s;hiddenPartners=offSet(s.partners);try{localStorage.setItem(CACHE,JSON.stringify(s))}catch{}docs.forEach(d=>schedule(d));listeners.forEach(f=>{try{f(s)}catch{}})}
  async function api(path,opt={}){const ac=new AbortController(),t=setTimeout(()=>ac.abort(),30000);try{const r=await fetch(API+path,{credentials:'omit',cache:'no-store',...opt,headers:opt.body?{'Content-Type':'application/json'}:{},signal:ac.signal});if(!r.ok)throw Error('HTTP '+r.status);return r.status===204?{}:await r.json()}finally{clearTimeout(t)}}
  async function load(){const d=await api('/orders/data');const rows=Array.isArray(d.rows)?d.rows:[];const row=rows.find(r=>r.id===ID);setSettings(parse(row));return {settings,rows,row}}
  // 最新を読み直してから変更して保存（ほかの人の変更を消さないように）
  async function update(mutator){const {rows,row}=await load();const next=parse(row);mutator(next);next.version=1;next.updatedAt=new Date().toISOString();
    const body={id:ID,date:new Date(Date.now()+9*3600e3).toISOString().slice(0,10),partner:'ポータル設定・非表示と削除',record_type:TYPE,order_count:0,ship_count:0,sheet_url:'',memo:JSON.stringify(next),comments:row?.comments||[]};
    await api('/orders/rows'+(row?'/'+encodeURIComponent(ID):''),{method:row?'PUT':'POST',body:JSON.stringify(body)});setSettings(next);return next}
  // ── ツールの画面から隠す
  const ATTRS=['data-partner','data-p','data-value','data-source','data-vendor'];
  const SEL=ATTRS.map(a=>'['+a+']').join(',')+',option,input[type=checkbox][value],input[type=radio][value]';
  const docs=new Set(),timers=new WeakMap();
  const skipDoc=d=>/\/support\/|manage\.html/.test(d.location?.pathname||'');
  function hit(el){
    if(!hiddenPartners.size)return false;
    for(const a of ATTRS){const v=el.getAttribute(a);if(v&&hiddenPartners.has(norm(v)))return true}
    if(el.tagName==='OPTION')return hiddenPartners.has(norm(el.value))||hiddenPartners.has(norm(el.textContent));
    if(el.tagName==='INPUT')return hiddenPartners.has(norm(el.value));
    return false;
  }
  function scan(doc){
    if(!doc||skipDoc(doc))return;
    for(const el of doc.querySelectorAll(SEL)){
      const on=hit(el),marked=el.dataset.portalHidden==='1';
      if(el.tagName==='OPTION'){
        if(on&&!marked&&!el.selected){el.hidden=true;el.disabled=true;el.dataset.portalHidden='1'}
        else if(!on&&marked){el.hidden=false;el.disabled=false;delete el.dataset.portalHidden}
      }else{
        const target=el.tagName==='INPUT'?(el.closest('label')||el):el;
        if(on&&!marked&&!(el.tagName==='INPUT'&&el.checked)){target.classList.add('portalHiddenItem');el.dataset.portalHidden='1'}
        else if(!on&&marked){target.classList.remove('portalHiddenItem');delete el.dataset.portalHidden}
      }
    }
  }
  function schedule(doc){clearTimeout(timers.get(doc));timers.set(doc,setTimeout(()=>{try{scan(doc)}catch{}},120))}
  function attachDoc(doc){
    if(!doc||docs.has(doc)||skipDoc(doc))return;docs.add(doc);
    try{const st=doc.createElement('style');st.textContent='.portalHiddenItem{display:none!important}';(doc.head||doc.documentElement).append(st)}catch{}
    scan(doc);
    new MutationObserver(muts=>{schedule(doc);for(const m of muts)for(const n of m.addedNodes){if(n.tagName==='IFRAME')attachFrame(n);else if(n.querySelectorAll)n.querySelectorAll('iframe').forEach(attachFrame)}}).observe(doc.documentElement,{childList:true,subtree:true});
    doc.querySelectorAll('iframe').forEach(attachFrame);
  }
  function attachFrame(ifr){
    if(ifr.dataset.portalHiddenWatch)return;ifr.dataset.portalHiddenWatch='1';
    const go=()=>{try{const d=ifr.contentDocument;if(!d)return;for(const x of docs)if(x.defaultView===null)docs.delete(x);if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',()=>attachDoc(d),{once:true});else attachDoc(d)}catch{}};
    ifr.addEventListener('load',go);go();
  }
  function start(){const host=document.getElementById('toolHost');if(!host)return;host.querySelectorAll('iframe').forEach(attachFrame);new MutationObserver(()=>host.querySelectorAll('iframe').forEach(attachFrame)).observe(host,{childList:true,subtree:true})}
  window.PortalHidden={norm,load,update,get:()=>settings,isPartnerOff:name=>hiddenPartners.has(norm(name)),onChange:f=>{listeners.add(f);return()=>listeners.delete(f)},ID,TYPE,parse};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
  load().catch(()=>{});
  let last=Date.now();
  const refresh=()=>{if(Date.now()-last<60000)return;last=Date.now();load().catch(()=>{})};
  addEventListener('focus',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
  addEventListener('storage',e=>{if(e.key===CACHE)try{setSettings({...empty(),...JSON.parse(e.newValue||'{}')})}catch{}});
})();
