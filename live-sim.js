"use strict";
// All volumes are synthetic milli-MK, not a conversion to physical units or tote counts.
const liveConfig={target:1250,max:2000,day:1440,step:2,interval:1000};
class LiveOutbound {
 constructor(){
  this.seed=24719;this.minute=-1;this.running=true;this.attempts=[];this.jobs=[];
  const n=320;
  for(let i=0;i<n;i++){
   const arrival=Math.floor(i*liveConfig.day/n),weight=Math.floor((i+1)*liveConfig.target/n)-Math.floor(i*liveConfig.target/n);
   this.jobs.push({id:"SIM-TOTE-RORT-001-001-"+String(i+11).padStart(3,"0"),arrival,weight,order:sampleLiveOrder(i),phase:"planned",motion:"PLANNED",next:arrival,events:[],failed:false,completed:null,picker:"가상 집품자 "+String(i%24+1).padStart(2,"0"),floor:i%3===0?"6층":"4층",line:"PACK-"+String(i%12+1).padStart(2,"0")});
  }
  this.advance(1169);
 }
 rand(){this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;return this.seed/4294967296;}
 delay(lo,hi){return lo+Math.floor(this.rand()*(hi-lo+1));}
 log(j,motion,phase,where,reason,next){
  j.motion=motion;j.phase=phase;j.where=where;j.reason=reason;j.next=next;j.last=this.minute;
  j.events.push({minute:this.minute,motion,where,reason});
 }
 attempt(j,kind){
  const failed=this.rand()<(kind==="scan"?.075:.045);
  this.attempts.push({minute:this.minute,id:j.id,kind,failed});j.failed ||= failed;
  return failed;
 }
 process(j){
  const t=this.minute;
  if(j.phase==="planned") this.log(j,"MOVING","pick",j.floor+" 집품 구역","신규 주문 접수 · 집품 시작",t+this.delay(8,23));
  else if(j.phase==="pick") this.log(j,"MOVING","scan",j.line,"포장 라인 도착 · 바코드 검증 대기",t+this.delay(2,6));
  else if(j.phase==="scan"){
   if(this.attempt(j,"scan"))this.log(j,"STOPPED","scan",j.line,"PACK 바코드 검증 실패 · PS 재검증 대기",t+this.delay(5,14));
   else this.log(j,"MOVING","print",j.line,"바코드 검증 정상 · 자동 운송장 출력 요청",t+this.delay(2,5));
  }else if(j.phase==="print"){
   if(this.attempt(j,"print"))this.log(j,"STOPPED","print",j.line+" 프린터","운송장 자동 출력 실패 · 재출력 대기",t+this.delay(4,12));
   else this.log(j,"MOVING","dispatch","출고 컨베이어","운송장 출력 정상 · 출고 이동",t+this.delay(5,16));
  }else if(j.phase==="dispatch"){
   j.completed=t;this.log(j,"DONE","done","출고 완료 구역","출고 완료",Infinity);
  }
 }
 advance(minutes){
  for(let k=0;k<minutes&&this.minute<liveConfig.day;k++){
   this.minute++;
   for(const j of this.jobs)if(j.next<=this.minute)this.process(j);
  }
  if(this.minute>=liveConfig.day)this.running=false;
 }
 stats(){
  const incoming=this.jobs.filter(j=>j.motion!=="PLANNED"),done=incoming.filter(j=>j.motion==="DONE"),hourly=done.filter(j=>j.completed>this.minute-60);
  const sum=js=>js.reduce((a,j)=>a+j.weight,0),volume=sum(incoming),completed=sum(done),hourVol=sum(hourly);
  const counts={MOVING:0,STOPPED:0,DONE:0,PLANNED:0};this.jobs.forEach(j=>counts[j.motion]++);
  const attempts=this.attempts.filter(a=>a.minute>this.minute-60),byKind=kind=>{const x=attempts.filter(a=>a.kind===kind);return {total:x.length,fail:x.filter(a=>a.failed).length};};
  const scan=byKind("scan"),print=byKind("print");
  return {volume,completed,held:sum(incoming.filter(j=>j.motion==="STOPPED")),recovered:sum(done.filter(j=>j.failed)),counts,scan,print,attempts:attempts.length,fail:scan.fail+print.fail,avg:hourVol?hourly.reduce((a,j)=>a+(j.completed-j.arrival)*j.weight,0)/hourVol:null,hourVol};
 }
}
let liveOutbound=new LiveOutbound();
const liveUi={filter:"all",query:""};
// The full ID is the canonical key; the short ID is only a presentation alias.
const liveShortId=id=>"RORT-"+id.split("-").at(-1);
function liveDBSnapshot(){
 return {work_date:demoToday,as_of_minute:liveOutbound.minute,
  simulation_groups:liveOutbound.jobs.map(j=>({id:j.id,arrival_minute:j.arrival,volume_milli_mk:j.weight,completed_minute:j.completed,motion:j.motion})),
  simulation_demo_orders:liveOutbound.jobs.filter(j=>j.motion!=="PLANNED").map(j=>({id:j.order.id,group_id:j.id,customer_id:j.order.customer.id,customer_name:j.order.customer.name,delivery_service:j.order.service,tracking:j.order.tracking})),
  simulation_demo_order_items:liveOutbound.jobs.filter(j=>j.motion!=="PLANNED").flatMap(j=>j.order.items.map(i=>({order_id:j.order.id,sku:i.sku,barcode:i.barcode,name:i.name,qty:i.qty}))),
  simulation_attempts:liveOutbound.attempts.map(a=>({group_id:a.id,minute:a.minute,kind:a.kind,failed:Number(a.failed)})),
  simulation_motion_events:liveOutbound.jobs.flatMap(j=>j.events.map(e=>({group_id:j.id,minute:e.minute,motion:e.motion,checkpoint:e.where,reason:e.reason})))};
}
const mk=v=>(v/1000).toFixed(3)+" MK",liveTime=m=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0"),livePct=(a,b)=>b?(100*a/b).toFixed(1)+"%":"—";
function liveKpis(){
 const s=liveOutbound.stats();
 return '<div class="kpis live-kpis">'+
 requestKpi(mk(s.volume),"오늘 누적 · 계획 "+mk(liveConfig.target))+
 kpi("통합 출고 완료율",livePct(s.completed,s.volume),mk(s.completed)+" 완료 · 오류 물량 포함 분모","✓")+
 kpi("검증 오류율",livePct(s.fail,s.attempts),s.fail+" / "+s.attempts+"회 · 최근 60분","◇")+
 kpi("평균 처리 시간",(s.avg===null?"—":s.avg.toFixed(1)+"분"),"최근 60분 완료 · "+mk(s.hourVol),"◷")+
 '</div><div class="live-detail-strip"><span>센터 일일 평균 <b>1~1.5 MK</b> · MAX <b>2 MK</b></span><span>PACK 스캔 오류 <b>'+s.scan.fail+'/'+s.scan.total+'회 ('+livePct(s.scan.fail,s.scan.total)+')</b></span><span>자동 출력 오류 <b>'+s.print.fail+'/'+s.print.total+'회 ('+livePct(s.print.fail,s.print.total)+')</b></span><span>현재 정지 <b>'+mk(s.held)+'</b> · 오류 후 완료 <b>'+mk(s.recovered)+'</b></span></div>';
}
function liveClock(){return '<span class="live-running '+(liveOutbound.running?"":"paused")+'">'+(liveOutbound.running?"● LIVE":"● PAUSED")+'</span> <strong>'+liveTime(liveOutbound.minute)+'</strong><small>모의 시각 · 1초 = 2분</small>';}
function liveDashboardKpis(){return '<section class="live-overview"><div class="live-toolbar"><div id="live-clock">'+liveClock()+'</div><div><button class="secondary" data-live-action="toggle">'+(liveOutbound.running?"일시정지":"재생")+'</button> <button class="secondary" data-live-action="reset">초기화</button></div></div><div id="live-kpis">'+liveKpis()+'</div><p class="live-note">가상 주문 유입 및 공정 이벤트를 기반으로 갱신됩니다. MK는 입력받은 운영량 단위 그대로 사용하며 실제 주문·토트 수로 환산하지 않습니다.</p></section>';}
function liveMotionCards(){
 const {counts}=liveOutbound.stats();
 return Object.entries(counts).map(([key,count])=>'<button class="motion-metric '+key.toLowerCase()+'" data-live-motion="'+key+'" aria-pressed="'+(liveUi.filter===key)+'"><span>'+motionLabels[key]+'</span><strong>'+count+'<small>그룹</small></strong></button>').join("");
}
function liveMotionRows(){
 const q=liveUi.query.toLowerCase().trim(),priority={STOPPED:0,MOVING:1,DONE:2,PLANNED:3};
 const matches=liveOutbound.jobs.filter(j=>(liveUi.filter==="all"||j.motion===liveUi.filter)&&(!q||[j.id,liveShortId(j.id),j.picker,j.line,j.floor].some(v=>v.toLowerCase().includes(q)))).sort((a,b)=>priority[a.motion]-priority[b.motion]||(a.motion==="PLANNED"?a.arrival-b.arrival:(b.last??0)-(a.last??0)));
 return '<p class="live-note">검색 결과 '+matches.length+'개 그룹 · 최근/우선 상태 최대 30개 표시</p>'+(matches.length?'<table class="motion-table"><thead><tr><th>출고 RORT 토트 번호</th><th>이동 상태</th><th>현재 위치</th><th>정지·이동 사유</th><th>집품자</th><th>모의 물량</th><th>마지막 기록</th></tr></thead><tbody>'+matches.slice(0,30).map(j=>'<tr><td><button class="tote-link" data-live-tote="'+j.id+'" title="'+j.id+'">'+liveShortId(j.id)+'</button></td><td>'+motionBadge(j)+'</td><td>'+(j.where||"할당 대기")+'</td><td>'+(j.reason||"주문 유입 예정 "+liveTime(j.arrival))+'</td><td>'+j.picker+'</td><td>'+mk(j.weight)+'</td><td>'+(j.last===undefined?"—":liveTime(j.last))+'</td></tr>').join("")+'</tbody></table>':'<div class="empty">조회 조건에 일치하는 그룹이 없습니다.</div>');
}
function liveMotionPanel(){return '<section class="panel motion-panel"><div class="panel-head"><div><h2>현장 토트 이동 현황</h2><p>출고 전용 RORT 토트 그룹 · 이동·정지·완료 실시간 갱신</p></div><button class="secondary" data-live-export>DB용 JSON</button></div><div class="motion-kpis" id="live-motion-cards">'+liveMotionCards()+'</div><div class="motion-controls"><button class="secondary" data-live-motion="all" aria-pressed="'+(liveUi.filter==="all")+'">전체 그룹</button><form id="live-motion-search"><input name="query" placeholder="RORT-011 또는 전체 토트 번호" aria-label="출고 RORT 토트 번호 / 집품자 / PACK 라인 검색" value="'+escapeHTML(liveUi.query)+'"><button class="primary">조회</button></form></div><div class="motion-table-scroll tablewrap" id="live-motion-rows">'+liveMotionRows()+'</div><p class="live-note">짧은 토트 번호는 화면 표시용입니다. 전체 원본 ID는 상세 이력과 DB용 JSON에서 확인할 수 있습니다. 그룹은 가상 물량 단위입니다.</p></section>';}
function updateLive(){
 if(state.page!=="dashboard"||state.period!==demoToday)return;
 const parts=[["#live-clock",liveClock],["#live-kpis",liveKpis],["#live-motion-cards",liveMotionCards],["#live-motion-rows",liveMotionRows]];
 for(const [id,fn] of parts){const el=document.querySelector(id);if(el){const scroll=el.scrollTop,left=el.scrollLeft;el.innerHTML=fn();el.scrollTop=scroll;el.scrollLeft=left;}}
 const toggle=document.querySelector('[data-live-action="toggle"]');if(toggle)toggle.textContent=liveOutbound.running?"일시정지":"재생";
 const all=document.querySelector('[data-live-motion="all"]');if(all)all.setAttribute("aria-pressed",String(liveUi.filter==="all"));
 if(requestUi.live)refreshRequests();
}
function bindLive(){document.querySelector("#live-motion-search")?.addEventListener("submit",e=>{e.preventDefault();liveUi.query=e.target.elements.query.value;updateLive();});}
function liveClick(b){
 if("liveExport" in b.dataset){download(JSON.stringify(liveDBSnapshot(),null,2),"simulation-totes-db.json","application/json");return true;}
 if(b.dataset.liveAction){if(b.dataset.liveAction==="reset"){liveOutbound=new LiveOutbound();liveUi.filter="all";liveUi.query="";render();}else{if(liveOutbound.minute>=liveConfig.day)liveOutbound=new LiveOutbound();else liveOutbound.running=!liveOutbound.running;updateLive();}return true;}
 if(b.dataset.liveMotion){liveUi.filter=b.dataset.liveMotion;updateLive();return true;}
 if(b.dataset.liveTote){openLiveTote(b.dataset.liveTote);return true;}
 return false;
}
function openLiveTote(id){
 const j=liveOutbound.jobs.find(j=>j.id===id),dialog=document.querySelector("#outbound-history-dialog");if(!j||!dialog)return;
 dialog.innerHTML='<div class="history-dialog-head"><div><h2>출고 RORT 토트 이동 이력</h2><p>'+liveShortId(j.id)+' · '+mk(j.weight)+' · '+liveTime(liveOutbound.minute)+' 기준</p></div><button class="secondary" data-close-history>닫기</button></div><div class="history-dialog-body"><div class="history-summary"><div class="live-full-id"><small>내부 원본 ID</small><b class="mono">'+j.id+'</b></div><strong>'+j.picker+' · '+j.floor+' · '+j.line+'</strong>'+motionBadge(j)+'</div><ol class="history-flow">'+j.events.map(e=>'<li class="history-flow-step '+(e.motion==="STOPPED"?"failed":"")+'"><span class="history-marker">'+(e.motion==="STOPPED"?"!":"✓")+'</span><div class="history-flow-card"><strong>'+liveTime(e.minute)+' · '+e.where+'</strong><p>'+e.reason+'</p></div></li>').join("")+'</ol>'+(j.events.length?"":'<p>주문 유입 예정: '+liveTime(j.arrival)+'</p>')+'<p class="live-note">선택 시점의 모의 이력이며 실제 작업자와 연결되지 않습니다.</p></div>';
 if(!dialog.open)dialog.showModal();
}
