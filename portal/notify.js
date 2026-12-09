/* お知らせ（🔔）：共有データやポータルの更新を知らせる。
   ・画面右上の🔔に一覧と未読の数を出す（ポータルを開いている間は2分ごとに確認）
   ・「パソコンにも通知する」をオンにすると、ポータルを閉じていてもデスクトップ通知が届く（Web Push）
   ・自分で保存した変更は通知しない */
(()=>{
 const API=(window.PORTAL_AI_URL||'https://portal-ai.sasaki-8ef.workers.dev').replace(/\/$/,'');
 const K={last:'tearlum.notify.last.v1',list:'tearlum.notify.list.v1',self:'tearlum.notify.self.v1',mode:'tearlum.notify.mode.v1'};
 const get=(k,d)=>{try{const v=JSON.parse(localStorage.getItem(k));return v??d}catch{return d}};
 const put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const cache=(key,val)=>{try{caches.open('tearlum-notify').then(c=>c.put(key,new Response(JSON.stringify(val)))).catch(()=>{})}catch{}};

 // ── 自分で保存した時刻を覚える（ポータルと各ツールの画面の保存を見張る）
 // 保存が終わったら、すぐにほかの人へ知らせるよう Worker に合図する（少しまとめてから1回）
 let kickTimer=0;function kickSoon(){clearTimeout(kickTimer);kickTimer=setTimeout(()=>{try{fetch(API+'/push/kick',{method:'POST',keepalive:true}).catch(()=>{})}catch{}},1200)}
 function markSelf(){const a=get(K.self,[]).filter(t=>Date.now()-t<3*3600e3);a.push(Date.now());put(K.self,a.slice(-80));cache('self-writes',a.slice(-80))}
 function patch(w){try{if(!w||w.__tearlumNotify||!w.fetch)return;const f=w.fetch;w.__tearlumNotify=true;w.fetch=function(input,init){let write=false;try{const url=String(input&&input.url||input),m=String(init&&init.method||input&&input.method||'GET').toUpperCase();write=m!=='GET'&&m!=='HEAD'&&/workers\.dev/.test(url)&&!/portal-ai/.test(url);if(write)markSelf()}catch{}const p=f.apply(this,arguments);if(write)p.then(r=>{if(r&&r.ok){markSelf();kickSoon()}return r},()=>{});return p}}catch{}}
 function patchFrames(doc=document,depth=0){if(depth>3)return;for(const fr of doc.querySelectorAll('iframe')){try{patch(fr.contentWindow);patchFrames(fr.contentDocument,depth+1)}catch{}}}
 patch(window);setInterval(patchFrames,1500);
 const isSelf=e=>e.row_updated_at>0&&get(K.self,[]).some(t=>Math.abs(e.row_updated_at-t)<90e3);

 // ── 画面（🔔と一覧）
 const top=document.querySelector('.topbar');if(!top)return;
 const bell=document.createElement('button');bell.type='button';bell.id='notifyBell';bell.className='notifyBell';bell.setAttribute('aria-haspopup','true');bell.setAttribute('aria-expanded','false');
 bell.innerHTML='<span aria-hidden="true">🔔</span><span class="notifyLabel">お知らせ</span><b class="notifyCount" hidden></b>';top.appendChild(bell);
 const panel=document.createElement('section');panel.id='notifyPanel';panel.className='notifyPanel';panel.hidden=true;panel.setAttribute('aria-label','お知らせ');
 panel.innerHTML='<div class="notifyHead"><h2>お知らせ</h2><button type="button" class="notifyReadAll">すべて既読</button></div>'
  +'<label class="notifyDesk"><input type="checkbox" class="notifyDeskToggle"><span>この端末（パソコン・スマホ）にも通知する<small class="notifyDeskNote"></small></span></label>'
  +'<div class="notifyTestRow" hidden><button type="button" class="notifyTest">通知のテスト</button><span class="notifyTestMsg"></span></div>'
  +'<ol class="notifyList"></ol><p class="notifyEmpty">新しいお知らせはありません。</p>';
 document.body.appendChild(panel);
 const toastBox=document.createElement('div');toastBox.className='notifyToasts';toastBox.setAttribute('role','status');document.body.appendChild(toastBox);
 const $=s=>panel.querySelector(s);
 const ago=t=>{const m=Math.round((Date.now()-t)/60000);return m<1?'たった今':m<60?m+'分前':m<1440?Math.round(m/60)+'時間前':new Date(t).toLocaleDateString('ja-JP',{month:'numeric',day:'numeric'})};
 const say=e=>e.kind==='today'?'今日の予定':e.kind==='test'?'通知のテスト':e.kind==='update'?'ポータルが新しくなりました':e.label+(e.action?'：'+e.action:'の変更');
 function render(){
  const list=get(K.list,[]),unread=list.filter(x=>!x.read).length,c=bell.querySelector('.notifyCount');
  c.hidden=!unread;c.textContent=unread>99?'99+':unread;bell.classList.toggle('hasUnread',!!unread);bell.setAttribute('aria-label','お知らせ'+(unread?'（未読'+unread+'件）':''));
  $('.notifyList').innerHTML=list.map((x,i)=>'<li class="'+(x.read?'':'unread')+'"><button type="button" data-i="'+i+'"><span class="notifyKind k-'+esc(x.kind)+'">'+esc(x.label)+'</span><span class="notifyText">'+esc(x.title)+(x.action?' <em>'+esc(x.action)+'</em>':'')+'</span><time>'+esc(ago(x.at))+'</time></button></li>').join('');
  $('.notifyEmpty').hidden=!!list.length;
  const mode=get(K.mode,'off'),deny=('Notification' in window)&&Notification.permission==='denied';
  $('.notifyDeskToggle').checked=mode!=='off'&&!deny;$('.notifyDeskToggle').disabled=deny||!('Notification' in window);
  $('.notifyTestRow').hidden=mode!=='push';
  $('.notifyDeskNote').textContent=!('Notification' in window)?'（このブラウザは通知に対応していません）':deny?'（ブラウザで通知がブロックされています。アドレスバーの🔒から許可してください）':mode==='push'?'（ポータルを閉じていても届きます）':mode==='tab'?'（ポータルを開いている間だけ届きます）':'';
 }
 function open(on){panel.hidden=!on;bell.setAttribute('aria-expanded',String(on));if(on){render();const r=bell.getBoundingClientRect();panel.style.top=(r.bottom+6)+'px'}}
 bell.onclick=e=>{e.stopPropagation();open(panel.hidden)};
 document.addEventListener('click',e=>{if(!panel.hidden&&!panel.contains(e.target)&&e.target!==bell)open(false)});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){open(false);bell.focus()}});
 $('.notifyReadAll').onclick=()=>{put(K.list,get(K.list,[]).map(x=>({...x,read:true})));render()};
 $('.notifyList').onclick=e=>{const b=e.target.closest('[data-i]');if(!b)return;const list=get(K.list,[]),x=list[+b.dataset.i];if(!x)return;x.read=true;put(K.list,list);render();open(false);go(x.route)};
 function go(route){if(route&&route!=='#home'&&location.hash!==route)location.hash=route;else if(route==='#home')location.hash='#home'}

 function toast(evs){
  const el=document.createElement('div');el.className='notifyToast';
  const first=evs[0];el.innerHTML='<span aria-hidden="true">🔔</span><div><strong>'+esc(evs.length>1?evs.length+'件のお知らせ':say(first))+'</strong><p>'+esc(evs.length>1?evs.slice(0,3).map(e=>e.label+'：'+e.title).join(' ／ '):first.title)+'</p></div><button type="button">見る</button><button type="button" class="notifyClose" aria-label="閉じる">×</button>';
  el.querySelector('button').onclick=()=>{el.remove();evs.length>1?open(true):go(first.route)};el.querySelector('.notifyClose').onclick=()=>el.remove();
  toastBox.appendChild(el);setTimeout(()=>el.remove(),12000);
 }
 async function desktop(evs){
  if(get(K.mode,'off')!=='tab'||!('Notification' in window)||Notification.permission!=='granted')return; // push のときは sw.js が出す
  const title=evs.length>1?'ティアラムポータル：'+evs.length+'件のお知らせ':say(evs[0]),body=evs.slice(0,3).map(e=>e.title).join('\n');
  try{const reg=await navigator.serviceWorker?.getRegistration?.();if(reg)reg.showNotification(title,{body,tag:'tearlum-'+evs[0].id,data:{route:evs[0].route},icon:'ai-chars/fuuka-face.webp'});else{const n=new Notification(title,{body,tag:'tearlum-'+evs[0].id});n.onclick=()=>{focus();go(evs[0].route);n.close()}}}catch{}
 }

 // ── 新しいお知らせを取りに行く
 let busy=false;
 async function poll(){
  if(busy)return;busy=true;
  try{
   const last=get(K.last,null),r=await fetch(API+'/push/events'+(last===null?'':'?after='+last),{cache:'no-store'});if(!r.ok)return;
   const d=await r.json();
   if(last===null){put(K.last,d.last||0);return}
   if(get(K.last,0)!==last)return; // ほかのタブが先に処理した
   const all=d.events||[];if(!all.length)return;
   const next=Math.max(last,...all.map(e=>e.id));put(K.last,next);
   const evs=all.filter(e=>!isSelf(e));if(!evs.length)return;
   const list=get(K.list,[]),ids=new Set(list.map(x=>x.id));
   for(const e of evs)if(!ids.has(e.id))list.unshift({...e,read:false});
   put(K.list,list.sort((a,b)=>b.id-a.id).slice(0,60));render();toast(evs);desktop(evs);
  }catch{}finally{busy=false}
 }
 window.addEventListener('storage',e=>{if(e.key===K.list)render()});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')poll()});
 setInterval(poll,120e3);setTimeout(poll,1500);render();

 // ── パソコンにも通知する（Web Push。対応していなければ、開いている間だけの通知）
 const pushOK='serviceWorker' in navigator&&'PushManager' in window;
 const b64=s=>{const p='='.repeat((4-s.length%4)%4),b=atob((s+p).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(b,c=>c.charCodeAt(0))};
 async function reg(){return navigator.serviceWorker.register('sw.js?v=3'+(window.PORTAL_AI_URL?'&api='+encodeURIComponent(API):''),{scope:'./'})}
 async function turnOn(){
  const perm=await Notification.requestPermission();if(perm!=='granted'){put(K.mode,'off');render();return}
  put(K.mode,'tab');
  if(pushOK){cache('sw-last-id',get(K.last,0));try{const r=await reg();await navigator.serviceWorker.ready;const key=(await (await fetch(API+'/push/key')).json()).key;
   const sub=(await r.pushManager.getSubscription())||await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64(key)});
   const res=await fetch(API+'/push/subscribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({subscription:sub.toJSON()})});
   if(res.ok)put(K.mode,'push')}catch(e){console.warn('push',e)}}
  render();
  try{const r=await navigator.serviceWorker?.getRegistration?.();r?.showNotification('通知をオンにしました',{body:'ティアラムポータルの更新をお知らせします。',tag:'tearlum-on'})}catch{}
 }
 async function turnOff(){
  put(K.mode,'off');
  try{const r=await navigator.serviceWorker?.getRegistration?.(),sub=await r?.pushManager?.getSubscription();if(sub){await fetch(API+'/push/unsubscribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({endpoint:sub.endpoint})}).catch(()=>{});await sub.unsubscribe()}}catch{}
  render();
 }
 $('.notifyTest').onclick=async()=>{const msg=$('.notifyTestMsg');msg.textContent='送っています…';
  try{const r=await navigator.serviceWorker.getRegistration(),sub=await r?.pushManager?.getSubscription();if(!sub){msg.textContent='この端末は通知の登録がありません。チェックを入れ直してください。';return}
   const res=await fetch(API+'/push/test',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({endpoint:sub.endpoint})}),d=await res.json().catch(()=>({}));
   msg.textContent=d.ok?'送りました。数秒で画面の右下に出ます。出ないときは、Windowsの通知の設定を確認してください。':d.error==='not_subscribed'?'登録が見つかりません。チェックを外して、もう一度入れてください。':'送れませんでした（'+(d.status||res.status)+'）。'}
  catch{msg.textContent='送れませんでした。通信を確認してください。'}};
 $('.notifyDeskToggle').onchange=e=>{e.target.checked?turnOn():turnOff()};
 if(pushOK){reg().catch(()=>{});navigator.serviceWorker.addEventListener('message',e=>{if(e.data&&e.data.type==='tearlum-open')go(e.data.route)})}
 window.portalNotify={poll,render};
})();
