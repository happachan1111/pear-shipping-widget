'use strict';
/* 長期休暇の出荷予定：連続4日以上の出荷不可（黄色 #FFC000）には、バーの上に「12月29日～1月5日」と期間を表示する。
   表の描画処理（holiday-shipping.js）には手を入れず、描画完了の合図（shipping-grid-drawn）のあとで重ねて表示するだけ。
   ラベルは pointer-events:none なので、マスのクリック・ドラッグ選択はこれまでどおり動く。 */
(()=>{
 const MIN_DAYS=4,CLOSED='#FFC000';
 const md=iso=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||''));return m?Number(m[2])+'月'+Number(m[3])+'日':''};
 function closedRuns(plan){
  const sheet=plan?.sheets?.[0];if(!sheet||!Array.isArray(sheet.cells))return [];
  const dateRow=sheet.cells[plan.dateRow]||[],runs=[];
  const cellAt=(r,c)=>{const m=(sheet.merges||[]).find(m=>r>=m[0]&&r<=m[2]&&c>=m[1]&&c<=m[3]);return sheet.cells[m?m[0]:r]?.[m?m[1]:c]};
  const closed=(r,c)=>{const cell=cellAt(r,c);return !!cell&&String(plan.styles?.[cell.s]?.bg||'').toUpperCase()===CLOSED};
  for(let r=plan.firstSupplier;r<=plan.lastSupplier;r++){
   let start=0;
   for(let c=1;c<=plan.dateCols+1;c++){
    const on=c<=plan.dateCols&&closed(r,c);
    if(on&&!start)start=c;
    if(!on&&start){const end=c-1;if(end-start+1>=MIN_DAYS)runs.push({r,start,end,label:md(dateRow[start]?.v)+'～'+md(dateRow[end]?.v)});start=0}
   }
  }
  return runs;
 }
 function draw(){
  const grid=document.getElementById('grid');if(!grid)return;
  grid.querySelectorAll('.closedRunLabel').forEach(e=>e.remove());
  let plan;try{plan=window.shippingColors?.getTable?.().plan}catch{plan=null}
  if(!plan)return;
  for(const run of closedRuns(plan)){
   if(!run.label.includes('月'))continue;
   for(const table of grid.querySelectorAll('table.weekTable')){
    const tds=[];
    for(let c=run.start;c<=run.end;c++){const b=table.querySelector('.cell[data-r="'+run.r+'"][data-c="'+c+'"]');const td=b?.closest('td');if(td&&!tds.includes(td))tds.push(td)}
    if(!tds.length)continue;
    const host=grid;
    const hb=host.getBoundingClientRect(),a=tds[0].getBoundingClientRect(),z=tds[tds.length-1].getBoundingClientRect();
    const label=document.createElement('span');label.className='closedRunLabel';label.textContent=run.label;label.title='出荷不可 '+run.label;label.setAttribute('aria-hidden','true');
    label.style.left=(a.left-hb.left+host.scrollLeft)+'px';label.style.top=(a.top-hb.top+host.scrollTop)+'px';label.style.width=(z.right-a.left)+'px';label.style.height=a.height+'px';
    host.appendChild(label);
   }
  }
 }
 document.addEventListener('shipping-grid-drawn',()=>requestAnimationFrame(draw));
 window.holidayClosedRuns=closedRuns; // テスト用
})();
