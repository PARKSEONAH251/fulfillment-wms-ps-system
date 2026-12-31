"use strict";
// Representative orders are fictional examples tied to simulation groups, not a conversion of MK to physical order counts.
function demoCustomer(n,prefix="SIM"){
 const names=["김하늘","박서연","이민준","최지우","정다은","한서준","오수빈","윤지호"];
 return {id:prefix+"-CUST-"+String(n).padStart(4,"0"),name:"가상 "+names[(n-1)%names.length]};
}
function sampleLiveOrder(i){
 const n=i+1,seq=String(n).padStart(5,"0"),customer=demoCustomer(n);
 return {id:"SIM-ORDER-"+seq,customer,service:deliveryServices[i%deliveryServices.length],tracking:"SIM-TRK-"+seq,items:Array.from({length:i%3+1},(_,k)=>({...products[(i+k*2)%products.length],qty:1+(i+k)%3}))};
}
function requestStatus(motion){return {MOVING:"진행 중",STOPPED:"출고 중단",DONE:"출고 완료",PLANNED:"작업 예정"}[motion];}
function requestOrders(period,live=period===demoToday){
 if(live)return liveOutbound.jobs.filter(j=>j.motion!=="PLANNED").map(j=>({...j.order,date:demoToday,time:liveTime(j.arrival),motion:j.motion,groupId:j.id,totes:[j.id],weight:j.weight,picker:j.picker,reason:j.reason})).sort((a,b)=>b.time.localeCompare(a.time));
 return deliveryOrders.filter(o=>period==="all"||o.date===period).map(o=>{
  const n=Number(o.id.split("-").at(-1)),customer=demoCustomer(n,"HIST"),motion=o.items.some(r=>["HOLD","ORDER_HOLD"].includes(r.status))?"STOPPED":o.items.every(r=>r.status==="PLANNED")?"PLANNED":o.items.every(r=>r.status==="SHIPPED")?"DONE":"MOVING";
  const pick=o.items.flatMap(r=>r.events.filter(e=>e.stage==="PICK"&&e.time)).map(e=>e.time).sort()[0];
  const time=pick?shiftDemoTime(pick,-15).slice(-5):"예정";
  return {id:o.id,customer,date:o.date,time,motion,tracking:o.tracking,service:o.service,items:o.items,totes:[...new Set(o.items.map(r=>r.tote))],picker:[...new Set(o.items.map(r=>r.pickerName))].join(", "),reason:requestStatus(motion)};
 }).sort((a,b)=>b.date.localeCompare(a.date)||b.time.localeCompare(a.time)||b.id.localeCompare(a.id));
}
const requestUi={period:null,query:"",status:"all",page:1,selected:null};
function requestFiltered(rows){
 const q=requestUi.query.trim().toLowerCase();
 return rows.filter(o=>(requestUi.status==="all"||o.motion===requestUi.status)&&(!q||[o.id,o.customer.id,o.customer.name,o.tracking,...o.totes.flatMap(t=>[t,toteDisplayId(t)]),...o.items.flatMap(i=>[i.name,i.sku,i.barcode])].some(x=>String(x).toLowerCase().includes(q))));
}
function requestKpi(value,sub,icon="▤"){
 return '<button type="button" class="kpi kpi-request" data-open-requests aria-haspopup="dialog" title="출고 요청 주문 목록 열기"><span class="kpi-top">전체 출고 요청<span class="kpi-icon">'+icon+'</span></span><strong>'+value+'</strong><small>'+sub+'</small><span class="kpi-request-link">주문 목록 보기</span></button>';
}
function requestList(){
 const orders=requestOrders(requestUi.period,requestUi.live),matches=requestFiltered(orders),pageSize=15,pages=Math.max(1,Math.ceil(matches.length/pageSize));requestUi.page=Math.max(1,Math.min(pages,requestUi.page));
 const live=requestUi.live,summary=live?mk(orders.reduce((a,o)=>a+o.weight,0))+" 유입 · 대표 주문 "+orders.length+"개":orders.length+"개 배송 주문 · "+orders.reduce((a,o)=>a+o.items.length,0)+"개 상품 작업행";
 return '<div class="request-results-head"><b>'+summary+'</b><span>'+matches.length+'개 조회 · '+(live?liveTime(liveOutbound.minute)+" 모의 시각":"작업일 스냅샷")+'</span></div>'+
 (matches.length?'<div class="tablewrap request-table"><table><thead><tr><th>주문 번호</th><th>주문자</th><th>접수 시각</th><th>주문 상품</th><th>배송 서비스</th><th>토트</th><th>상태</th></tr></thead><tbody>'+matches.slice((requestUi.page-1)*pageSize,requestUi.page*pageSize).map(o=>'<tr class="'+(requestUi.selected===o.id?"selected-row":"")+'"><td><button class="tote-link" data-request-order="'+o.id+'">'+o.id+'</button></td><td><b>'+escapeHTML(o.customer.name)+'</b><small class="worker-code">'+o.customer.id+'</small></td><td>'+o.date.slice(5)+' '+o.time+'</td><td>'+escapeHTML(o.items[0].name)+(o.items.length>1?" 외 "+(o.items.length-1)+"품목":"")+'<small class="worker-code">총 '+o.items.reduce((a,i)=>a+i.qty,0)+'개 (가상)</small></td><td>'+o.service+'</td><td>'+o.totes.map(t=>toteDisplayId(t)).join(", ")+'</td><td><span class="motion-badge '+o.motion.toLowerCase()+'">'+requestStatus(o.motion)+'</span></td></tr>').join("")+'</tbody></table></div><div class="request-pagination"><button class="secondary" data-request-page="'+(requestUi.page-1)+'" '+(requestUi.page===1?"disabled":"")+'>이전</button><span>'+requestUi.page+' / '+pages+' 페이지</span><button class="secondary" data-request-page="'+(requestUi.page+1)+'" '+(requestUi.page===pages?"disabled":"")+'>다음</button></div>':'<div class="empty">검색 조건에 일치하는 주문이 없습니다.</div>');
}
function requestDetail(){
 const o=requestOrders(requestUi.period,requestUi.live).find(o=>o.id===requestUi.selected);
 if(!o)return '<div class="request-hint">주문 번호를 선택하면 주문한 전체 상품과 작업 정보를 확인할 수 있습니다.</div>';
 return '<section class="request-detail"><div class="panel-head"><div><h3>'+o.id+' · 주문 상세</h3><p>'+escapeHTML(o.customer.name)+' · '+o.customer.id+'</p></div><span class="motion-badge '+o.motion.toLowerCase()+'">'+requestStatus(o.motion)+'</span></div><div class="detail-grid">'+[["접수 시각",o.date+" "+o.time],["배송 서비스",o.service],["운송장",o.tracking],["토트 번호",o.totes.map(toteDisplayId).join(", ")],["집품자",o.picker],["공정 상태",o.reason||requestStatus(o.motion)]].map(([k,v])=>'<div><small>'+k+'</small><b>'+escapeHTML(v)+'</b></div>').join("")+'</div><div class="tablewrap"><table><thead><tr><th>상품명</th><th>SKU ID</th><th>상품 바코드</th><th>수량</th></tr></thead><tbody>'+o.items.map(i=>'<tr><td>'+escapeHTML(i.name)+'</td><td>'+i.sku+'</td><td class="mono">'+i.barcode+'</td><td>'+i.qty+'개</td></tr>').join("")+'</tbody></table></div><p class="live-note">전체 원본 토트 ID: '+o.totes.join(", ")+'</p></section>';
}
function refreshRequests(){
 const d=document.querySelector("#request-dialog");if(!d?.open)return;
 const list=d.querySelector("#request-results"),detail=d.querySelector("#request-detail");
 if(list){const old=list.querySelector(".request-table"),left=old?.scrollLeft||0;list.innerHTML=requestList();const table=list.querySelector(".request-table");if(table)table.scrollLeft=left;}
 if(detail)detail.innerHTML=requestDetail();
}
function openRequests(snapshot=false){
 const d=document.querySelector("#request-dialog");if(!d)return;
 Object.assign(requestUi,{period:state.period,live:state.period===demoToday&&!snapshot,query:"",status:"all",page:1,selected:null});
 d.innerHTML='<header class="history-dialog-head"><div><h2 id="request-title">전체 출고 요청 · 주문 목록</h2><p>'+(requestUi.live?"TODAY · 실시간 가상 주문":requestUi.period==="all"?"전체 기간 · 스냅샷":requestUi.period+" · 스냅샷")+'</p></div><button class="secondary" data-close-requests>닫기</button></header><div class="history-dialog-body"><p class="request-notice">'+(requestUi.live?"각 유입 토트 그룹의 대표 가상 주문이며, MK를 실제 주문 건수로 환산한 목록이 아닙니다.":"선택 작업일의 가상 배송 주문입니다. 주문 번호별로 한 번씩 표시하며 상품 행은 상세에서 확인합니다.")+' 주문자 및 상품 내역은 모두 가상입니다.</p><form class="request-filters" id="request-filters"><input name="query" placeholder="주문자, 주문번호, 상품, 토트 검색" aria-label="주문 검색"><select name="status" aria-label="출고 상태"><option value="all">전체 상태</option>'+Object.keys(motionLabels).map(m=>'<option value="'+m+'">'+requestStatus(m)+'</option>').join("")+'</select><button class="primary" type="submit">조회</button></form><div id="request-results">'+requestList()+'</div><div id="request-detail">'+requestDetail()+'</div></div>';
 d.querySelector("#request-filters").addEventListener("submit",e=>{e.preventDefault();requestUi.query=e.target.elements.query.value;requestUi.status=e.target.elements.status.value;requestUi.page=1;requestUi.selected=null;refreshRequests();});
 d.showModal();
}
function requestClick(b){
 if("openRequests" in b.dataset){openRequests(b.dataset.openRequests==="snapshot");return true;}
 if("closeRequests" in b.dataset){document.querySelector("#request-dialog")?.close();return true;}
 if(b.dataset.requestOrder){requestUi.selected=b.dataset.requestOrder;refreshRequests();document.querySelector("#request-detail")?.scrollIntoView({behavior:"smooth",block:"nearest"});return true;}
 if(b.dataset.requestPage){requestUi.page=Number(b.dataset.requestPage);refreshRequests();return true;}
 return false;
}
