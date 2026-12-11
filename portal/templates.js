'use strict';
(()=>{
  const API='https://flat-disk-51b0.sasaki-8ef.workers.dev',TYPE='portal_mail_template',PREFIX='portal-template:',MEMO='tearlum.template-fields.v1';
  const $=id=>document.getElementById(id);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const seeds=(window.portalTemplateSeeds||[]).map(s=>({...s,seed:true}));
  const ORDER=['お届け・出荷','長期休暇','お詫び','お問い合わせ','ギフト・カード','その他'];
  // 店舗名・担当者名など、毎回同じものはこの端末に覚えておく
  const REMEMBER=['店舗名','担当者名'];
  let rows=[],items=[],current='',cat='すべて',busy=false,values={};
  try{const v=JSON.parse(localStorage.getItem(MEMO)||'{}');for(const k of REMEMBER)if(v[k])values[k]=v[k]}catch{}
  const status=(t,err)=>{$('status').textContent=t;$('status').classList.toggle('error',!!err)};
  async function api(path,opt={}){const ac=new AbortController(),t=setTimeout(()=>ac.abort(),30000);try{const r=await fetch(API+path,{credentials:'omit',cache:'no-store',...opt,headers:opt.body?{'Content-Type':'application/json'}:{},signal:ac.signal});if(!r.ok)throw Error('HTTP '+r.status);return r.status===204?{}:await r.json()}finally{clearTimeout(t)}}
  const memoOf=r=>{try{return JSON.parse(r.memo||'{}')}catch{return{}}};
  function merge(){
    const saved=new Map(rows.filter(r=>r.record_type===TYPE&&String(r.id).startsWith(PREFIX)).map(r=>[String(r.id),r]));
    const out=[];
    for(const s of seeds){const r=saved.get(s.id);if(r){const m=memoOf(r);if(!m.deleted)out.push({id:s.id,title:m.title||s.title,category:m.category||s.category,body:m.body??s.body,seed:true,row:r});saved.delete(s.id)}else out.push({...s})}
    for(const [id,r] of saved){const m=memoOf(r);if(!m.deleted&&m.title)out.push({id,title:m.title,category:m.category||'その他',body:m.body||'',row:r})}
    items=out;
  }
  async function load(msg){
    if(!msg)status('読み込み中…');
    try{const d=await api('/orders/data');rows=Array.isArray(d.rows)?d.rows:[];status(msg||'')}
    catch{rows=[];status('共有データを読み込めませんでした。最初から入っている文面だけ表示しています。',true)}
    merge();drawChips();drawList();if(!items.some(x=>x.id===current))current='';drawDetail();
  }
  const cats=()=>{const set=new Set(items.map(x=>x.category||'その他'));return [...ORDER.filter(c=>set.has(c)),...[...set].filter(c=>!ORDER.includes(c)).sort((a,b)=>a.localeCompare(b,'ja'))]};
  function drawChips(){
    const list=['すべて',...cats()];if(!list.includes(cat))cat='すべて';
    $('chips').innerHTML=list.map(c=>`<button type="button" class="chip ${c===cat?'active':''}" data-cat="${esc(c)}" aria-pressed="${c===cat}">${esc(c)}</button>`).join('');
    $('categoryList').innerHTML=cats().map(c=>`<option value="${esc(c)}">`).join('');
  }
  const norm=s=>String(s||'').normalize('NFKC').toLowerCase();
  function visible(){const q=norm($('q').value.trim());return items.filter(x=>(cat==='すべて'||(x.category||'その他')===cat)&&(!q||norm(x.title+'\n'+x.category+'\n'+x.body).includes(q))).sort((a,b)=>{const ca=ORDER.indexOf(a.category),cb=ORDER.indexOf(b.category);return (ca<0?99:ca)-(cb<0?99:cb)||a.title.localeCompare(b.title,'ja')})}
  const preview=b=>String(b||'').split('\n').filter(l=>l.trim()&&!/様\s*$|ご連絡いただき|ご注文いただき|ご利用いただき|でございます。\s*$/.test(l)).join(' ').replace(/\{([^{}\n]{1,30})\}/g,'○○').replace(/\s+/g,' ').trim().slice(0,70);
  function drawList(){
    const v=visible();
    $('list').innerHTML=v.length?v.map(x=>`<li><button type="button" class="item ${x.id===current?'active':''}" data-id="${esc(x.id)}"><span class="tag">${esc(x.category||'その他')}</span><strong>${esc(x.title)}</strong><small>${esc(preview(x.body))}</small></button></li>`).join(''):'<li class="empty">該当する文面はありません。</li>';
  }
  const fieldsOf=b=>[...new Set([...String(b||'').matchAll(/\{([^{}\n]{1,30})\}/g)].map(m=>m[1]))];
  const filled=(b,withMarks)=>String(b||'').replace(/\{([^{}\n]{1,30})\}/g,(m,k)=>{const v=(values[k]||'').trim();if(withMarks)return v?esc(v):`<mark>${esc(m)}</mark>`;return v||m});
  function drawDetail(){
    const x=items.find(i=>i.id===current);
    if(!x){$('detail').innerHTML='<p class="empty">左の一覧から文面を選んでください。</p>';return}
    const fs=fieldsOf(x.body);
    $('detail').innerHTML=`<div class="detailHead"><div><span class="tag">${esc(x.category||'その他')}</span><h2>${esc(x.title)}</h2></div><div class="detailBtns"><button type="button" class="ghost" data-act="edit">編集</button><button type="button" class="ghost danger" data-act="delete">削除</button></div></div>
      ${fs.length?`<div class="fields">${fs.map(k=>`<label>${esc(k)}<input data-field="${esc(k)}" value="${esc(values[k]||'')}" autocomplete="off"></label>`).join('')}</div>`:''}
      <pre class="preview" id="preview">${filled(x.body,true)}</pre>
      <div class="copyRow"><button type="button" class="copyBtn" data-act="copy">コピー</button><span class="left" id="left"></span><span class="copied" id="copied" aria-live="polite"></span></div>`;
    updateLeft(x);
  }
  function updateLeft(x){const rest=fieldsOf(x.body).filter(k=>!(values[k]||'').trim());$('left').textContent=rest.length?`未入力：${rest.join('、')}（そのままコピーすると { } のまま残ります）`:''}
  $('detail').addEventListener('input',e=>{const k=e.target.dataset.field;if(!k)return;values[k]=e.target.value;if(REMEMBER.includes(k))try{const v={};for(const r of REMEMBER)if(values[r])v[r]=values[r];localStorage.setItem(MEMO,JSON.stringify(v))}catch{}const x=items.find(i=>i.id===current);$('preview').innerHTML=filled(x.body,true);updateLeft(x);$('copied').textContent=''});
  $('detail').addEventListener('click',async e=>{
    const b=e.target.closest('[data-act]');if(!b)return;const x=items.find(i=>i.id===current);if(!x)return;
    if(b.dataset.act==='copy'){const text=filled(x.body,false);let ok=false;try{await navigator.clipboard.writeText(text);ok=true}catch{const t=document.createElement('textarea');t.value=text;t.style.position='fixed';t.style.opacity='0';document.body.append(t);t.select();try{ok=document.execCommand('copy')}catch{}t.remove()}$('copied').textContent=ok?'コピーしました。メールに貼り付けてください。':'コピーできませんでした。文面を選んでコピーしてください。'}
    if(b.dataset.act==='edit')openEditor(x);
    if(b.dataset.act==='delete'){$('confirmTitle').textContent=`「${x.title}」を削除しますか？`;$('confirm').showModal()}
  });
  $('confirmCancel').onclick=()=>$('confirm').close();
  $('confirmOk').onclick=async()=>{$('confirm').close();const x=items.find(i=>i.id===current);if(!x)return;try{await save(x.id,{title:x.title,category:x.category,body:x.body,deleted:true},x.row);current='';await load(`「${x.title}」を削除しました。`)}catch{status('削除できませんでした。通信を確認して、もう一度お試しください。',true)}};
  $('list').addEventListener('click',e=>{const b=e.target.closest('.item');if(!b)return;current=b.dataset.id;drawList();drawDetail();if(matchMedia('(max-width:760px)').matches)$('detail').scrollIntoView({behavior:'smooth',block:'start'})});
  $('chips').addEventListener('click',e=>{const b=e.target.closest('.chip');if(!b)return;cat=b.dataset.cat;drawChips();drawList()});
  $('q').addEventListener('input',drawList);
  let editing=null;
  function openEditor(x){editing=x||null;$('editTitle').textContent=x?'文面を編集':'文面を追加';$('fTitle').value=x?.title||'';$('fCategory').value=x?.category||(cat!=='すべて'?cat:'');$('fBody').value=x?.body||'{お客様名}様\n\nご連絡いただき、ありがとうございます。\n風味絶佳.{店舗名}の{担当者名}でございます。\n\n';$('formError').textContent='';$('editor').showModal();$('fTitle').focus()}
  $('add').onclick=()=>openEditor(null);
  $('cancel').onclick=()=>$('editor').close();
  async function save(id,memo,row){
    const body={id,date:new Date(Date.now()+9*3600e3).toISOString().slice(0,10),partner:'メール文面集:'+memo.title.slice(0,40),record_type:TYPE,order_count:0,ship_count:0,sheet_url:'',memo:JSON.stringify({version:1,...memo,updatedAt:new Date().toISOString()}),comments:row?.comments||[]};
    await api('/orders/rows'+(row?'/'+encodeURIComponent(id):''),{method:row?'PUT':'POST',body:JSON.stringify(body)});
  }
  $('editForm').addEventListener('submit',async e=>{
    e.preventDefault();if(busy)return;
    const title=$('fTitle').value.trim(),category=$('fCategory').value.trim()||'その他',body=$('fBody').value.replace(/\s+$/,'');
    if(!title||!body.trim()){$('formError').textContent='件名と文面を入力してください。';return}
    busy=true;$('save').disabled=true;$('save').textContent='保存中…';
    try{
      // 最新の状態を読み直してから保存（ほかの人が同じ文面を変えていても上書きしないように）
      const d=await api('/orders/data');rows=Array.isArray(d.rows)?d.rows:rows;
      const id=editing?.id||PREFIX+(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2));
      const row=rows.find(r=>String(r.id)===id);
      await save(id,{title,category,body},row);
      current=id;$('editor').close();busy=false;$('save').disabled=false;$('save').textContent='保存';await load(`「${title}」を保存しました。`);return
    }catch{$('formError').textContent='保存できませんでした。通信を確認して、もう一度お試しください。'}
    busy=false;$('save').disabled=false;$('save').textContent='保存';
  });
  load();
  try{parent.postMessage({type:'portal-tool-ready'},location.origin)}catch{}
})();
