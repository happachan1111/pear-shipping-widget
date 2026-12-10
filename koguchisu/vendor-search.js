'use strict';
/* 商品の追加・編集：取引先を「入力して探す」方式にする。
   一覧にある名前を選ぶと、その取引先。一覧にない名前は、そのまま新しい取引先として保存する。
   保存の仕組みは今までどおり（#vendor の選択と #newVendor の入力）を裏で使う。 */
(()=>{
  const NEW='新しい取引先を入力';
  const sel=document.getElementById('vendor'),newInput=document.getElementById('newVendor'),newField=document.getElementById('newVendorField');
  if(!sel||!newInput||!newField)return;
  const label=sel.closest('label');
  const box=document.createElement('div');box.className='vendorSearch';
  box.innerHTML='<input id="vendorInput" type="search" maxlength="1000" placeholder="例：福 と入力して検索" autocomplete="off" aria-controls="vendorResults" aria-autocomplete="list" aria-label="取引先"><div id="vendorResults" class="vendorResults" role="listbox" hidden></div><p id="vendorHint" class="vendorHint" aria-live="polite"></p>';
  sel.after(box);sel.classList.add('vendorSelectHidden');sel.tabIndex=-1;sel.setAttribute('aria-hidden','true');sel.required=false;
  newField.classList.add('hidden');newField.classList.add('vendorNewHidden');
  const input=box.querySelector('#vendorInput'),results=box.querySelector('#vendorResults'),hint=box.querySelector('#vendorHint');
  // ラベルを押したときに検索欄へ
  if(label)label.addEventListener('click',e=>{if(e.target===label){e.preventDefault();input.focus()}});
  const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60)).replace(/[\s・()（）株式会社有限会社]/g,'');
  const options=()=>[...sel.options].map(o=>o.value).filter(v=>v&&v!==NEW);
  const fire=el=>{el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))};
  function apply(text,quiet){
    const t=String(text||'').trim(),opts=options(),exact=opts.find(v=>v===t)||opts.find(v=>norm(v)===norm(t)&&t);
    const before=sel.value+'\n'+newInput.value;
    if(!t){sel.value='';newInput.value=''}
    else if(exact){sel.value=exact;newInput.value=''}
    else{sel.value=NEW;newInput.value=t}
    newField.classList.add('hidden');
    hint.textContent=!t?'':exact?'':'「'+t+'」は一覧にないので、新しい取引先として登録します。';
    if(!quiet&&before!==sel.value+'\n'+newInput.value){fire(sel);fire(newInput)}
  }
  function draw(){
    const q=norm(input.value),opts=options();
    const list=q?opts.filter(v=>norm(v).includes(q)):opts;
    const exact=opts.some(v=>norm(v)===q);
    let html=list.slice(0,80).map(v=>'<button type="button" class="vendorResult" role="option" data-value="'+esc(v)+'">'+esc(v)+'</button>').join('');
    if(q&&!exact)html+='<button type="button" class="vendorResult vendorResultNew" role="option" data-new="1">＋「'+esc(input.value.trim())+'」を新しい取引先として追加</button>';
    if(!html)html='<p class="vendorNoResult">取引先がまだありません。名前を入力すると新しく追加できます。</p>';
    results.innerHTML=html;results.hidden=document.activeElement!==input;
  }
  function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
  input.addEventListener('input',e=>{e.stopPropagation();apply(input.value);draw()});
  input.addEventListener('change',e=>e.stopPropagation());
  input.addEventListener('focus',draw);
  input.addEventListener('keydown',e=>{
    const items=[...results.querySelectorAll('.vendorResult')],i=items.indexOf(document.activeElement);
    if(e.key==='ArrowDown'&&items.length){e.preventDefault();(items[0]).focus()}
    if(e.key==='Escape'&&!results.hidden){e.preventDefault();e.stopPropagation();results.hidden=true}
    if(e.key==='Enter'){e.preventDefault();results.hidden=true}
  });
  results.addEventListener('keydown',e=>{
    const items=[...results.querySelectorAll('.vendorResult')],i=items.indexOf(document.activeElement);
    if(e.key==='ArrowDown'){e.preventDefault();(items[i+1]||items[i]).focus()}
    if(e.key==='ArrowUp'){e.preventDefault();(i>0?items[i-1]:input).focus()}
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();results.hidden=true;input.focus()}
  });
  results.addEventListener('mousedown',e=>e.preventDefault());
  results.addEventListener('click',e=>{
    const b=e.target.closest('.vendorResult');if(!b)return;
    if(b.dataset.value)input.value=b.dataset.value;
    apply(input.value);results.hidden=true;input.focus();
  });
  document.addEventListener('click',e=>{if(!e.target.closest('.vendorSearch'))results.hidden=true});
  input.addEventListener('blur',()=>setTimeout(()=>{if(!box.contains(document.activeElement))results.hidden=true},0));
  // 取引先の一覧を作り直したとき（追加・編集を開いたとき、地域を変えたとき）に、検索欄を合わせる
  const sync=()=>{const v=sel.value===NEW?newInput.value:sel.value;input.value=v||'';hint.textContent=sel.value===NEW&&v?'「'+v+'」は一覧にないので、新しい取引先として登録します。':'';results.hidden=true};
  if(typeof window.fillVendorOptions==='function'||typeof fillVendorOptions==='function'){
    const typed=()=>input.value;
    const orig=fillVendorOptions;
    // 地域の切りかえ：入力中の名前はそのまま残し、新しい一覧で判定し直す
    fillVendorOptions=function(region,current,preserve){const keep=document.getElementById('editor')?.open&&!preserve?typed():null;orig(region,current,preserve);if(keep!==null&&keep!==undefined){apply(keep,true);hint.textContent=sel.value===NEW&&keep?'「'+keep.trim()+'」は一覧にないので、新しい取引先として登録します。':''}else sync()};
  }
  if(typeof vendorFields==='function')vendorFields=function(){newField.classList.add('hidden')};
  const ed=document.getElementById('editor');
  if(ed)new MutationObserver(()=>{if(ed.open)sync()}).observe(ed,{attributes:true,attributeFilter:['open']});
  // 保存前のチェック：取引先が空なら分かるように
  const save=document.getElementById('save');
  if(save)save.addEventListener('click',()=>{if(!input.value.trim()){hint.textContent='取引先を入力してください。'}},true);
})();
