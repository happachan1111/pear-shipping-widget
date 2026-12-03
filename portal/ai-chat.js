'use strict';
/* ティアラムポータルAI「ふーか」：サポートメニューの隣の「ふーかに聞く」から開くチャット。
   会話を始めるたびに、ときどき（約1/10）レアキャラの「ふーた」が出てくる。
   質問は Cloudflare Worker（cloudflare/portal-ai/worker.js）に送り、Worker が Claude に問い合わせる。
   合言葉はこのブラウザにだけ保存する（共有データには保存しない）。会話もこのタブの中だけ。 */
(()=>{
 const API=(window.PORTAL_AI_URL||'https://portal-ai.sasaki-8ef.workers.dev').replace(/\/$/,'');
 const PASS_KEY='tearlum.portal-ai.pass.v1';
 const dock=document.getElementById('homeSupportDock'),support=document.getElementById('homeSupport');
 if(!dock||!support||document.getElementById('aiLauncher'))return;

 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 // **太字**・箇条書き・改行だけの簡単な表示（HTMLはすべてエスケープしてから）
 const render=t=>esc(t).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/^(#{1,3}) (.+)$/gm,'<strong>$2</strong>').replace(/\n/g,'<br>');
 const getPass=()=>{try{return localStorage.getItem(PASS_KEY)||''}catch{return ''}};
 const setPass=v=>{try{v?localStorage.setItem(PASS_KEY,v):localStorage.removeItem(PASS_KEY)}catch{}};


 // キャラクター（オリジナル）。ふーか＝元気なうさぎの女の子、ふーた＝おっとりしたイルカの男の子（レア）
 const RABBIT='<svg viewBox="0 0 40 40" aria-hidden="true"><ellipse cx="14" cy="10" rx="4.2" ry="10" fill="#fff" stroke="#e58fa8" stroke-width="1.5"/><ellipse cx="26" cy="10" rx="4.2" ry="10" fill="#fff" stroke="#e58fa8" stroke-width="1.5"/><ellipse cx="14" cy="11" rx="1.8" ry="6.5" fill="#f7c3d2"/><ellipse cx="26" cy="11" rx="1.8" ry="6.5" fill="#f7c3d2"/><circle cx="20" cy="26" r="12" fill="#fff" stroke="#e58fa8" stroke-width="1.5"/><circle cx="15.5" cy="25" r="1.8" fill="#4a3340"/><circle cx="24.5" cy="25" r="1.8" fill="#4a3340"/><circle cx="16" cy="24.4" r=".6" fill="#fff"/><circle cx="25" cy="24.4" r=".6" fill="#fff"/><ellipse cx="12.5" cy="29" rx="2.2" ry="1.3" fill="#f7a8bf"/><ellipse cx="27.5" cy="29" rx="2.2" ry="1.3" fill="#f7a8bf"/><path d="M18.5 29.5q1.5 1.6 3 0" fill="none" stroke="#4a3340" stroke-width="1.2" stroke-linecap="round"/><path d="M34 6l1 2.4 2.4 1-2.4 1-1 2.4-1-2.4-2.4-1 2.4-1z" fill="#ffc000"/></svg>';
 const DOLPHIN='<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 7q2-4 5-4-1 3-1 5" fill="#6fb3e0" stroke="#3d86bd" stroke-width="1.2" stroke-linejoin="round"/><ellipse cx="20" cy="22" rx="14" ry="13" fill="#8cc8ee" stroke="#3d86bd" stroke-width="1.5"/><ellipse cx="20" cy="27" rx="9" ry="6.5" fill="#e6f4fd"/><ellipse cx="20" cy="31" rx="4.5" ry="2.6" fill="#8cc8ee" stroke="#3d86bd" stroke-width="1"/><path d="M13 22q2.2-1.6 4.4 0M22.6 22q2.2-1.6 4.4 0" fill="none" stroke="#244a66" stroke-width="1.4" stroke-linecap="round"/><ellipse cx="12" cy="26" rx="2" ry="1.2" fill="#f4b6c8" opacity=".8"/><ellipse cx="28" cy="26" rx="2" ry="1.2" fill="#f4b6c8" opacity=".8"/><circle cx="34" cy="9" r="1.6" fill="none" stroke="#6fb3e0"/><circle cx="36.5" cy="4.5" r="1" fill="none" stroke="#6fb3e0"/></svg>';
 const CHARS={
  fuuka:{id:'fuuka',name:'ふーか',svg:RABBIT,thinking:'調べてるね…！',
   greet:'やっほー、ふーかだよ🐰✨ ティアラムポータルのことなら、なんでも聞いてね！\n例：「カナールの年末年始の休みは？」「福田屋のキャンセル対応は？」「お届け日変更のお願いメールを作って」'},
  fuuta:{id:'fuuta',name:'ふーた',svg:DOLPHIN,thinking:'えっと…調べてます…',rare:true,
   greet:'あ…こんにちは。ふーた、です🐬 きょうは、ふーかの代わりに…ぼくがお手伝いします。\nわかることなら、ゆっくり答えますね。\n例：「カナールの年末年始の休みは？」「福田屋のキャンセル対応は？」「お届け日変更のお願いメールを作って」'}
 };
 const RARE_RATE=0.1;
 let who=CHARS.fuuka;
 const pick=()=>{who=(new URLSearchParams(location.search).get('ai')==='fuuta'||Math.random()<RARE_RATE)?CHARS.fuuta:CHARS.fuuka};

 const launcher=document.createElement('button');
 launcher.type='button';launcher.id='aiLauncher';launcher.className='aiLauncher';
 launcher.setAttribute('aria-haspopup','dialog');launcher.setAttribute('aria-controls','aiDialog');
 launcher.innerHTML='<span class="aiIcon">'+RABBIT+'</span><span>ふーかに聞く</span>';
 support.before(launcher);

 const dialog=document.createElement('dialog');dialog.id='aiDialog';dialog.className='aiDialog';dialog.setAttribute('aria-labelledby','aiTitle');
 dialog.innerHTML=`<div class="aiHead"><h2 id="aiTitle"><span class="aiAvatar"></span><span class="aiName"></span><span class="aiRare" hidden>レア！</span></h2><div class="aiHeadActions"><button type="button" class="aiReset">新しい会話</button><button type="button" class="aiClose" aria-label="閉じる">×</button></div></div>
 <p class="aiQuota" aria-live="polite"></p><p class="aiNote">使い方・取引先の対応・お客様への文面づくりを手伝います。<strong>回答は必ず元の画面で確認してから</strong>使ってください。お客様の氏名・住所・電話番号・注文番号などは入力しないでください。</p>
 <div class="aiLog" role="log" aria-live="polite"></div>
 <div class="aiChips"><button type="button" data-q="長期休暇の出荷予定の使い方を教えて">使い方</button><button type="button" data-q="福田屋のキャンセル対応を教えて">取引先の対応</button><button type="button" data-q="年末年始のお届けができないことを伝えるお客様向けメールの下書きを作って">お客様への文面</button></div>
 <form class="aiForm"><textarea class="aiInput" rows="2" maxlength="2000" placeholder="質問を入力（Enterで送信、Shift+Enterで改行）" aria-label="質問"></textarea><button type="submit" class="aiSend">送信</button></form>
 <form class="aiPassForm" hidden><label>合言葉<input type="password" class="aiPass" autocomplete="off" required></label><button type="submit">はじめる</button><p class="aiPassNote">社内で共有している合言葉を入力してください。このブラウザに保存されます。</p></form>`;
 document.body.appendChild(dialog);
 const $=s=>dialog.querySelector(s),log=$('.aiLog'),form=$('.aiForm'),input=$('.aiInput'),send=$('.aiSend'),passForm=$('.aiPassForm');
 let history=[],busy=false;

 function pageLabel(){return (document.querySelector('.crumb, #breadcrumb, .topbar .current')?.textContent||document.title||'').trim().slice(0,60)}
 function add(role,text,opts={}){
  const el=document.createElement('div');el.className='aiMsg '+role+(opts.error?' error':'');
  el.innerHTML=(role==='assistant'?'<div class="aiWho"><span class="aiAvatar">'+who.svg+'</span>'+esc(who.name)+'</div>':'')+'<div class="aiBubble">'+(role==='assistant'&&!opts.error?render(text):esc(text).replace(/\n/g,'<br>'))+'</div>';
  if(role==='assistant'&&!opts.error&&!opts.thinking&&!opts.noCopy){const b=document.createElement('button');b.type='button';b.className='aiCopy';b.textContent='コピー';b.onclick=()=>{navigator.clipboard?.writeText(text).then(()=>{b.textContent='コピーしました';setTimeout(()=>b.textContent='コピー',1500)}).catch(()=>{b.textContent='コピーできませんでした'})};el.appendChild(b)}
  log.appendChild(el);log.scrollTop=log.scrollHeight;return el;
 }
 function showPass(on){passForm.hidden=!on;form.hidden=on;$('.aiChips').hidden=on;if(on)setTimeout(()=>$('.aiPass').focus(),0)}
 function greet(){pick();history=[];dialog.classList.toggle('rare',!!who.rare);$('#aiTitle .aiAvatar').innerHTML=who.svg;$('.aiName').textContent=who.name;$('.aiRare').hidden=!who.rare;input.placeholder=who.name+'に質問（Enterで送信、Shift+Enterで改行）';log.innerHTML='';add('assistant',who.greet,{noCopy:true})}

 async function ask(q){
  q=String(q||'').trim();if(!q||busy)return;
  if(!getPass()){showPass(true);return}
  busy=true;send.disabled=true;input.value='';
  add('user',q);history.push({role:'user',content:q});
  const wait=add('assistant',who.thinking,{thinking:true});wait.classList.add('thinking');
  try{
   const ac=new AbortController(),t=setTimeout(()=>ac.abort(),60000);
   const r=await fetch(API+'/chat',{method:'POST',headers:{'Content-Type':'application/json','X-Portal-Pass':getPass()},body:JSON.stringify({messages:history.slice(-24),page:pageLabel(),character:who.id}),signal:ac.signal}).finally(()=>clearTimeout(t));
   const d=await r.json().catch(()=>({}));
   wait.remove();
   if(d.error==='monthly_limit')$('.aiQuota').textContent='今月の上限に達しました';
   if(r.status===401){setPass('');history.pop();add('assistant',d.message||'合言葉が違います。',{error:true});showPass(true);return}
   if(!r.ok||!d.answer){history.pop();add('assistant',d.message||('AIに接続できませんでした（'+r.status+'）。'),{error:true});return}
   history.push({role:'assistant',content:d.answer});add('assistant',d.answer);
   if(typeof d.remaining==='number')$('.aiQuota').textContent='今月の残り '+d.remaining+' 回（上限 '+d.limit+' 回）';
  }catch(e){wait.remove();history.pop();add('assistant',e?.name==='AbortError'?'AIの返事が60秒以内に届きませんでした。もう一度お試しください。':'AIに接続できませんでした。通信状況を確認してください。',{error:true})}
  finally{busy=false;send.disabled=false;input.focus()}
 }

 launcher.onclick=()=>{if(!log.children.length)greet();showPass(!getPass());dialog.showModal();if(getPass())input.focus()};
 $('.aiClose').onclick=()=>dialog.close();
 $('.aiReset').onclick=()=>{greet();input.focus()};
 dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();const c=e.target.closest('[data-q]');if(c)ask(c.dataset.q)});
 form.onsubmit=e=>{e.preventDefault();ask(input.value)};
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();ask(input.value)}});
 passForm.onsubmit=e=>{e.preventDefault();const v=$('.aiPass').value.trim();if(!v)return;setPass(v);$('.aiPass').value='';showPass(false);input.focus()};
 window.portalAI={ask,reset:greet,get character(){return who.id}};
})();
