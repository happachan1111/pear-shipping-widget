'use strict';
/* ポータルが新しくなったら「更新してください」と案内する
   ・開いたときの portal/changelog.json のいちばん上の id を覚えておき、5分ごと（と画面に戻ったとき）に見直す
   ・新しい id が増えていたら、画面の下に案内を出す。「今すぐ更新」で再読み込み、「あとで」で30分しまう
   ・changelog.json に新しい項目を上に足すと、ここで案内が出る（🔔の通知と同じ仕組みの元データ） */
(()=>{
 if(window.top!==window)return;
 const URL_='changelog.json',EVERY=5*60e3,LATER=30*60e3;
 let base=null,latest=null,snoozeUntil=0,lastCheck=0,box=null;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 async function top(){const r=await fetch(URL_+'?t='+Date.now(),{cache:'no-store',credentials:'omit'});if(!r.ok)throw Error(r.status);const d=await r.json();return (Array.isArray(d.entries)?d.entries:[])}
 async function check(force){
  const now=Date.now();if(!force&&now-lastCheck<60e3)return;lastCheck=now;
  let list;try{list=await top()}catch{return}
  if(!list.length)return;
  if(base===null){base=list[0].id;return}
  if(list[0].id===base)return;
  const i=list.findIndex(e=>e.id===base);
  latest=(i<0?list.slice(0,3):list.slice(0,i));
  if(Date.now()>=snoozeUntil)show();
 }
 function style(){
  if(document.getElementById('updateNoticeStyle'))return;
  const s=document.createElement('style');s.id='updateNoticeStyle';
  s.textContent='.updateNotice{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483000;width:min(560px,calc(100vw - 24px));box-sizing:border-box;display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 14px;border-radius:14px;background:#123b63;color:#fff;box-shadow:0 10px 30px rgb(0 0 0/.28);font-size:14px;line-height:1.5}'+
   '.updateNotice[hidden]{display:none}.updateNotice .unText{flex:1 1 260px;min-width:0;display:flex;flex-direction:column;gap:2px}.updateNotice .unText strong{font-size:15px}'+
   '.updateNotice .unWhat{font-size:12px;color:#d6e6f5;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}.updateNotice .unHint{font-size:12px;color:#ffe6a6}'+
   '.updateNotice .unBtns{display:flex;gap:8px;flex:0 0 auto;margin-left:auto}.updateNotice button{min-height:38px;padding:6px 14px;border-radius:10px;font:inherit;font-weight:700;cursor:pointer;border:1px solid #fff}'+
   '.updateNotice .unNow{background:#fff;color:#123b63}.updateNotice .unLater{background:transparent;color:#fff;border-color:#9fbcd8;font-weight:400}'+
   '@media print{.updateNotice{display:none!important}}';
  document.head.appendChild(s);
 }
 function show(){
  style();
  if(!box){box=document.createElement('div');box.className='updateNotice';box.setAttribute('role','alert');document.body.appendChild(box)}
  const what=(latest||[]).map(e=>e.title).filter(Boolean)[0]||'';
  box.innerHTML='<div class="unText"><strong>ポータルが新しくなりました。更新してください</strong>'+(what?'<span class="unWhat">'+esc(what)+'</span>':'')+'<span class="unHint">入力中のものがあれば、先に保存してから押してください。</span></div>'+
   '<div class="unBtns"><button type="button" class="unLater">あとで</button><button type="button" class="unNow">今すぐ更新</button></div>';
  box.hidden=false;
  box.querySelector('.unNow').onclick=reload;
  box.querySelector('.unLater').onclick=()=>{snoozeUntil=Date.now()+LATER;box.hidden=true};
 }
 async function reload(){
  try{const reg=await navigator.serviceWorker?.getRegistration?.('../');await reg?.update?.()}catch{}
  location.reload();
 }
 // あとでの30分が過ぎたら、もう一度出す
 setInterval(()=>{if(latest&&box&&box.hidden&&Date.now()>=snoozeUntil)show()},60e3);
 setInterval(()=>check(true),EVERY);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check(false)});
 addEventListener('focus',()=>check(false));
 addEventListener('online',()=>check(true));
 check(true);
 window.__portalUpdateCheck=()=>check(true); // 確認用
})();
