/* ティアラムポータルの通知（Web Push）を受け取る。画面の読み込み（fetch）には関わらない */
const API=new URL(self.location.href).searchParams.get('api')||'https://portal-ai.sasaki-8ef.workers.dev';
const CACHE='tearlum-notify';
async function readCache(key,d){try{const r=await (await caches.open(CACHE)).match(key);return r?await r.json():d}catch{return d}}
async function writeCache(key,v){try{await (await caches.open(CACHE)).put(key,new Response(JSON.stringify(v)))}catch{}}
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
async function handlePush(){
 const last=await readCache('sw-last-id',null);
 let evs=[],next=last;
 let me='';try{me=(await self.registration.pushManager.getSubscription())?.endpoint||''}catch{}
 try{const d=await (await fetch(API+'/push/events'+(last===null?'?':'?after='+last+'&')+'endpoint='+encodeURIComponent(me),{cache:'no-store'})).json();evs=d.events||[];next=evs.length?Math.max(last||0,...evs.map(x=>x.id)):(last===null?d.last:last)}catch{}
 await writeCache('sw-last-id',next);
 const self_=await readCache('self-writes',[]);
 evs=evs.filter(x=>!(x.row_updated_at>0&&self_.some(t=>Math.abs(x.row_updated_at-t)<90e3)));
 if(!evs.length)return;
 const say=x=>x.kind==='today'?'今日の予定（'+(String(x.title).match(/^(\d+)件/)||[,''])[1]+'件）':x.kind==='test'?'ティアラムポータル：通知のテスト':x.kind==='update'?'ポータルが新しくなりました':x.label+(x.action?'：'+x.action:'の変更');
 const title=evs.length>1?'ティアラムポータル：'+evs.length+'件のお知らせ':say(evs[0]);
 const body=evs.length>1?evs.slice(0,4).map(x=>x.label+'｜'+x.title).join('\n'):evs[0].kind==='today'?String(evs[0].title).replace(/^\d+件：/,'').split('、').map(t=>'・'+t).join('\n'):evs[0].title;
 await self.registration.showNotification(title,{body,tag:'tearlum-'+evs[evs.length-1].id,icon:'ai-chars/fuuka-face.webp',badge:'ai-chars/fuuka-face.webp',data:{route:evs.length>1?'#home':evs[0].route}});
}
self.addEventListener('push',e=>e.waitUntil(handlePush()));
self.addEventListener('notificationclick',e=>{e.notification.close();const route=(e.notification.data&&e.notification.data.route)||'#home';e.waitUntil((async()=>{
 const url=new URL('index.html'+route,self.registration.scope).href;
 const list=await self.clients.matchAll({type:'window',includeUncontrolled:true});
 for(const c of list){if(c.url.startsWith(self.registration.scope)){await c.focus();c.postMessage({type:'tearlum-open',route});return}}
 await self.clients.openWindow(url);
})())});
