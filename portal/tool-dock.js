'use strict';
/* ポータルのサポートボタンと、開いた画面の下部バー（保存バー・カレンダーの帯・「＋ 情報を追加」）を同じ行にまとめる。
   画面に下部バーがあるときは、ポータル側の帯（--supportDock）を確保せず、サポートボタンをそのバーの右端に重ねる。
   下部バーがない画面（季節イベントの表など）は、内容に重ならないよう、これまでどおりポータル側の帯を使う。 */
(()=>{
 const app=document.getElementById('app');if(!app)return;
 const DOCKS=[
  {sel:'.supportDock .saveDock',height:d=>d.querySelector('.supportDock')?.offsetHeight},   // 長期休暇の出荷予定
  {sel:'.calendarSupportDock',height:d=>d.querySelector('.calendarSupportDock')?.offsetHeight}, // 運営カレンダー
  {sel:'.floatingAdd',height:()=>72}                                                              // 業務情報
 ];
 let timer=0;
 // classList.add/remove は値が同じでも属性の書き換えになり、下の監視が反応して無限に呼ばれるので、変わるときだけ書き換える
 const setDock=on=>{if(app.classList.contains('toolDock')!==on)app.classList.toggle('toolDock',on)};
 function frameDoc(){const f=document.querySelector('#toolHost iframe');try{return f?.contentDocument||null}catch{return null}}
 function apply(){
  clearTimeout(timer);
  if(app.classList.contains('homeView')){setDock(false);return}
  const d=frameDoc();
  if(!d||!d.body){timer=setTimeout(apply,300);return}
  if(!d.documentElement.classList.contains('inPortal'))d.documentElement.classList.add('inPortal');
  // ポータルのボタンが画面の下部バーにどれだけかぶるか（左のメニューに入っているときは 0）を画面側に伝える
  const f=document.querySelector('#toolHost iframe'),dock=document.getElementById('homeSupportDock');
  if(f&&dock){const fl=f.getBoundingClientRect().left;let r=0;for(const b of dock.children){const x=b.getBoundingClientRect();if(x.width)r=Math.max(r,x.right)}
   const v=Math.max(0,Math.round(r-fl))+'px';if(d.documentElement.style.getPropertyValue('--portalDockInset')!==v)d.documentElement.style.setProperty('--portalDockInset',v)}
  const hit=DOCKS.find(x=>d.querySelector(x.sel));
  if(!hit){setDock(false);return}
  const h=Math.max(56,Math.min(120,Number(hit.height(d))||72));
  if(app.style.getPropertyValue('--toolDock')!==h+'px')app.style.setProperty('--toolDock',h+'px');
  setDock(true);
 }
 // 画面の切り替え（iframe の読み込み）と、ホーム⇔画面の切り替えのたびに見直す
 const bind=()=>{for(const f of document.querySelectorAll('#toolHost iframe'))if(!f.dataset.toolDockBound){f.dataset.toolDockBound='1';f.addEventListener('load',()=>{setTimeout(apply,50);setTimeout(apply,1200)})}};
 new MutationObserver(()=>{bind();apply()}).observe(document.getElementById('toolHost')||document.body,{childList:true,subtree:true});
 bind();
 // 画面の中身が後から描かれる場合（読み込み表示のあとに保存バーが出るなど）に備えて、ときどき見直す（軽い処理）
 setInterval(apply,1500);
 new MutationObserver(apply).observe(app,{attributes:true,attributeFilter:['class']});
 addEventListener('resize',()=>{clearTimeout(timer);timer=setTimeout(apply,150)});
 apply();
})();
