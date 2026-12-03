'use strict';
/* ティアラムポータルAI「ふーか」：サポートメニューの隣の「困ったら聞いてね」ボタンから開くチャット。
   ボタンを押すたびに（会話の途中でなければ）ふーかか、レアキャラのふーたのどちらかが来る。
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


 // キャラクター（デザイン：社内）。ふーか＝SNSと映えが大好きな白ウサギ（鳥取担当）、ふーた＝通販が好きなおっとりシロイルカ（島根担当）
 const IMG=(document.currentScript?.src||location.href).replace(/[^/]*$/,'')+'ai-chars/';
 const face=c=>'<img src="'+IMG+c+'-face.webp" alt="" width="96" height="96">';
 const CHARS={
  fuuka:{id:'fuuka',name:'ふーか',area:'鳥取担当',thinking:'調べてるね…！',
   greet:'やっほー、ふーかだよ🐰✨ 鳥取担当の白ウサギです！\nティアラムポータルのことなら、なんでも聞いてね！\n例：「カナールの年末年始の休みは？」「福田屋のキャンセル対応は？」「お届け日変更のお願いメールを作って」'},
  fuuta:{id:'fuuta',name:'ふーた',area:'島根担当',thinking:'えっと…調べてます…',rare:true,
   greet:'あ…こんにちは。ふーた、です🐬 島根担当のシロイルカです。\nきょうは、ぼくがお手伝いしますね。わかることなら、ゆっくり答えます。\n例：「カナールの年末年始の休みは？」「福田屋のキャンセル対応は？」「お届け日変更のお願いメールを作って」'}
 };
 const RARE_RATE=0.25; // ふーたが出る確率（レア）
 let who=CHARS.fuuka;
 const pick=()=>{const f=new URLSearchParams(location.search).get('ai');who=f==='fuuta'?CHARS.fuuta:f==='fuuka'?CHARS.fuuka:Math.random()<RARE_RATE?CHARS.fuuta:CHARS.fuuka};

 const launcher=document.createElement('button');
 launcher.type='button';launcher.id='aiLauncher';launcher.className='aiLauncher';
 launcher.setAttribute('aria-haspopup','dialog');launcher.setAttribute('aria-controls','aiDialog');
 launcher.innerHTML='<span class="aiFaces"><span class="aiAvatar">'+face('fuuka')+'</span><span class="aiAvatar">'+face('fuuta')+'</span></span><span>困ったら聞いてね</span>';launcher.title='困ったときは、ふーか・ふーたに聞いてね（押すとどちらかが来ます）';
 support.before(launcher);

 const dialog=document.createElement('dialog');dialog.id='aiDialog';dialog.className='aiDialog';dialog.setAttribute('aria-labelledby','aiTitle');
 dialog.innerHTML=`<div class="aiHead"><h2 id="aiTitle"><span class="aiAvatar"></span><span class="aiName"></span><span class="aiRare" hidden>レア！</span></h2><div class="aiHeadActions"><button type="button" class="aiReset">新しい会話</button><button type="button" class="aiClose" aria-label="閉じる">×</button></div></div>
 <p class="aiQuota" aria-live="polite"></p><p class="aiNote">使い方・取引先の対応・お客様への文面づくりを手伝います。<strong>回答は必ず元の画面で確認してから</strong>使ってください。お客様の氏名・住所・電話番号・注文番号などは入力しないでください。</p>
 <div class="aiLog" role="log" aria-live="polite"></div>
 <div class="aiChips"><button type="button" data-t="○○の使い方を教えて！">使い方</button><button type="button" data-t="○○の○○の対応方法教えて">取引先の対応</button><button type="button" data-t="&quot;お問い合わせ内容：○○・対応：○○&quot;これでメールの文面を作って！">お客様への文面</button></div><p class="aiChipHelp" hidden>「○○」を書きかえて送信（Tabで次の「○○」へ）</p>
 <form class="aiForm"><textarea class="aiInput" rows="2" maxlength="2000" placeholder="質問を入力（Enterで送信、Shift+Enterで改行）" aria-label="質問"></textarea><button type="submit" class="aiSend">送信</button></form>
 <form class="aiPassForm" hidden><label>合言葉<input type="password" class="aiPass" autocomplete="off" required></label><button type="submit">はじめる</button><p class="aiPassNote">社内で共有している合言葉を入力してください。このブラウザに保存されます。</p></form>`;
 document.body.appendChild(dialog);
 const $=s=>dialog.querySelector(s),log=$('.aiLog'),form=$('.aiForm'),input=$('.aiInput'),send=$('.aiSend'),passForm=$('.aiPassForm');
 let history=[],busy=false;

 function pageLabel(){return (document.querySelector('.crumb, #breadcrumb, .topbar .current')?.textContent||document.title||'').trim().slice(0,60)}
 // AIが【文面ここから】〜【文面ここまで】で囲んだメール文面は、枠に入れて「文面をコピー」で本文だけコピーできるようにする
 const MAIL_RE=/【文面ここから】\s*\n?([\s\S]*?)\n?\s*【文面ここまで】/g;
 function copyBtn(label,text,cls){const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;b.onclick=()=>{navigator.clipboard?.writeText(text).then(()=>{b.textContent='コピーしました';setTimeout(()=>b.textContent=label,1500)}).catch(()=>{b.textContent='コピーできませんでした'})};return b}
 function add(role,text,opts={}){
  const el=document.createElement('div');el.className='aiMsg '+role+(opts.error?' error':'');
  el.innerHTML=(role==='assistant'?'<div class="aiWho"><span class="aiAvatar">'+face(who.id)+'</span>'+esc(who.name)+'</div>':'');
  const bubble=document.createElement('div');bubble.className='aiBubble';el.appendChild(bubble);
  const ok=role==='assistant'&&!opts.error;
  if(!ok){bubble.innerHTML=esc(text).replace(/\n/g,'<br>')}
  else{
   let last=0,m,mails=0;MAIL_RE.lastIndex=0;
   while((m=MAIL_RE.exec(text))){
    if(m.index>last)bubble.insertAdjacentHTML('beforeend',render(text.slice(last,m.index).trim()));
    const mail=m[1].trim(),box=document.createElement('div');box.className='aiMail';
    const body=document.createElement('div');body.className='aiMailBody';body.textContent=mail;box.appendChild(body);
    box.appendChild(copyBtn('文面をコピー',mail,'aiMailCopy'));bubble.appendChild(box);last=MAIL_RE.lastIndex;mails++;
   }
   if(last<text.length)bubble.insertAdjacentHTML('beforeend',render(text.slice(last).trim()));
   if(!opts.thinking&&!opts.noCopy&&!mails)el.appendChild(copyBtn('コピー',text,'aiCopy'));
  }
  log.appendChild(el);log.scrollTop=log.scrollHeight;return el;
 }
 function showPass(on){passForm.hidden=!on;form.hidden=on;$('.aiChips').hidden=on;if(on)$('.aiChipHelp').hidden=true;if(on)setTimeout(()=>$('.aiPass').focus(),0)}
 function greet(){pick();history=[];dialog.classList.toggle('rare',!!who.rare);$('#aiTitle .aiAvatar').innerHTML=face(who.id);$('.aiName').textContent=who.name;$('.aiRare').hidden=!who.rare;input.placeholder=who.name+'に質問（Enterで送信、Shift+Enterで改行）';log.innerHTML='';const g=add('assistant',who.greet,{noCopy:true});g.classList.add('aiHello');const body=document.createElement('div');body.className='aiHelloBody';body.innerHTML='<img class="aiFull" src="'+IMG+who.id+'-full.webp" alt="'+esc(who.name)+'（'+who.area+'）">';body.appendChild(g.querySelector('.aiBubble'));g.appendChild(body);if(who.rare)g.querySelector('.aiWho').insertAdjacentHTML('beforeend','<span class="aiRareBig">レア！ふーたが来てくれた</span>')}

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
   if(d.error==='monthly_limit'||d.error==='daily_limit')$('.aiQuota').textContent=(d.period==='day'?'今日':'今月')+'の上限に達しました';
   if(r.status===401){setPass('');history.pop();add('assistant',d.message||'合言葉が違います。',{error:true});showPass(true);return}
   if(!r.ok||!d.answer){history.pop();add('assistant',d.message||('AIに接続できませんでした（'+r.status+'）。'),{error:true});return}
   history.push({role:'assistant',content:d.answer});add('assistant',d.answer);
   if(typeof d.remaining==='number')$('.aiQuota').textContent=(d.period==='day'?'今日':'今月')+'の残り '+d.remaining+' 回（上限 '+d.limit+' 回）';
  }catch(e){wait.remove();history.pop();add('assistant',e?.name==='AbortError'?'AIの返事が60秒以内に届きませんでした。もう一度お試しください。':'AIに接続できませんでした。通信状況を確認してください。',{error:true})}
  finally{busy=false;send.disabled=false;input.focus()}
 }

 // パソコンでは画面をふさがない横のパネルで開く（作業しながら聞ける）。スマホは全面で開く
 const wide=()=>matchMedia('(min-width:901px)').matches;
 launcher.onclick=()=>{if(dialog.open){dialog.close();return}if(!history.length)greet();showPass(!getPass());wide()?dialog.show():dialog.showModal();const panel=!dialog.matches(':modal');dialog.classList.toggle('aiPanel',panel);document.getElementById('app')?.classList.toggle('aiOpen',panel);if(getPass())input.focus()};
 $('.aiClose').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>document.getElementById('app')?.classList.remove('aiOpen'));
 $('.aiReset').onclick=()=>{greet();input.focus()};
 dialog.addEventListener('click',e=>{if(e.target===dialog&&dialog.matches(':modal'))dialog.close();const c=e.target.closest('[data-q]');if(c)ask(c.dataset.q);const t=e.target.closest('[data-t]');if(t)useTemplate(t.dataset.t)});
 // 決まった聞き方を質問欄に入れて、最初の「○○」を選んだ状態にする
 function nextBlank(from=0){const i=input.value.indexOf('○○',from);if(i<0)return false;input.focus();input.setSelectionRange(i,i+2);return true}
 function useTemplate(t){input.value=t;$('.aiChipHelp').hidden=false;nextBlank(0)}
 input.addEventListener('keydown',e=>{if(e.key==='Tab'&&!e.shiftKey&&input.value.includes('○○')){const from=input.selectionEnd;if(nextBlank(from)||nextBlank(0))e.preventDefault()}});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&dialog.open&&!dialog.matches(':modal'))dialog.close()});
 form.onsubmit=e=>{e.preventDefault();ask(input.value)};
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();ask(input.value)}});
 passForm.onsubmit=e=>{e.preventDefault();const v=$('.aiPass').value.trim();if(!v)return;setPass(v);$('.aiPass').value='';showPass(false);input.focus()};
 window.portalAI={ask,reset:greet,get character(){return who.id}};
})();
