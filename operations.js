"use strict";
// Date controls use the same Korean-local rolling demo dates as the data source.
const calendarState={open:false,month:demoToday.slice(0,7),motion:"all",query:""};
function dateScopeDates(period){return period==="all"?[...new Set(records.map(r=>r.date))]:[period];}
function dateLabel(d){return d.slice(5).replace("-",".");}
function selectOperationDate(value){state.period=value;calendarState.open=false;state.recentTote=null;state.recentItem=null;calendarState.motion="all";calendarState.query="";if(value!=="all")calendarState.month=value.slice(0,7);render();}
function shiftCalendarMonth(delta){
 const [y,m]=calendarState.month.split("-").map(Number),d=new Date(Date.UTC(y,m-1+delta,1));calendarState.month=d.toISOString().slice(0,7);render();
}
function calendarGrid(){
 const [y,m]=calendarState.month.split("-").map(Number),first=new Date(Date.UTC(y,m-1,1)),length=new Date(Date.UTC(y,m,0)).getUTCDate(),counts=new Map();
 toteGroups.forEach(t=>counts.set(t.date,(counts.get(t.date)||0)+1));
 const cells=Array.from({length:first.getUTCDay()},()=>'<span class="calendar-blank"></span>');
 for(let n=1;n<=length;n++){
  const date=calendarState.month+"-"+String(n).padStart(2,"0"),count=counts.get(date)||0,selected=state.period===date;
  cells.push('<button type="button" class="calendar-day '+(selected?"selected ":"")+(date===demoToday?"today ":"")+'" data-operation-date="'+date+'" aria-pressed="'+selected+'" title="'+date+' · '+count+'개 토트"><b>'+n+'</b>'+(count?'<small>'+count+'개</small>':'<small>—</small>')+'</button>');
 }
 return '<div class="date-calendar"><div class="calendar-top"><button class="secondary" data-cal-prev aria-label="이전 달">이전</button><strong>'+y+'년 '+m+'월</strong><button class="secondary" data-cal-next aria-label="다음 달">다음</button></div><div class="calendar-grid">'+["일","월","화","수","목","금","토"].map(d=>'<span class="calendar-weekday">'+d+'</span>').join("")+cells.join("")+'</div><p class="calendar-note">토트 건수 표시 · 날짜 선택 시 해당 일자로 조회</p></div>';
}
function operationDateControl(){
 const options=[["all","전체"],[demoToday,"TODAY · 오늘"],[demoDateOffset(1),"TOMORROW · 내일"],...[1,2,3,4].map(n=>[demoDateOffset(-n),n+"일 전"])];
 if(!options.some(([value])=>value===state.period))options.push([state.period,"지정 날짜"]);
 const dropdown='<select class="date-dropdown" id="operation-date-preset" aria-label="작업일 빠른 선택">'+options.map(([value,label])=>'<option value="'+value+'" '+(state.period===value?"selected":"")+'>'+label+' · '+(value==="all"?dateLabel(demoDateOffset(-7))+' – '+dateLabel(demoDateOffset(1)):dateLabel(value))+'</option>').join("")+'</select>';
 return '<section class="panel date-panel"><div class="panel-head"><div><h2>작업일 조회</h2><p>한국 시간 기준 · '+(state.period==="all"?"전체 기간":state.period)+'</p></div></div><div class="date-picker-line compact-date-line"><label for="operation-date-preset">빠른 선택</label>'+dropdown+'<label for="operation-date-input">직접 날짜 선택</label><input type="date" id="operation-date-input" value="'+(state.period==="all"?demoToday:state.period)+'"><span class="date-snapshot">가상 작업 스냅샷</span></div></section>';
}
function scopedTotes(rows){const ids=new Set(rows.map(r=>r.tote));return toteGroups.filter(t=>ids.has(t.id));}
function motionBadge(t){return '<span class="motion-badge '+t.motion.toLowerCase()+'"><span class="motion-dot"></span>'+motionLabels[t.motion]+'</span>';}
function motionPanel(rows){
 const groups=scopedTotes(rows),counts={MOVING:0,STOPPED:0,DONE:0,PLANNED:0};groups.forEach(t=>counts[t.motion]++);
 const query=calendarState.query.trim().toLowerCase(),filtered=groups.filter(t=>(calendarState.motion==="all"||t.motion===calendarState.motion)&&(!query||[...toteSearchValues(t.id,t.legacy),t.picker,t.pickerName,t.motionCheckpoint].some(v=>v.toLowerCase().includes(query)))).sort((a,b)=>({STOPPED:0,MOVING:1,PLANNED:2,DONE:3}[a.motion]-({STOPPED:0,MOVING:1,PLANNED:2,DONE:3}[b.motion])||b.date.localeCompare(a.date)||b.id.localeCompare(a.id)));
 return '<section class="panel motion-panel"><div class="panel-head"><div><h2>현장 토트 이동 현황</h2><p>선택 작업일의 토트별 이동 상태 · 가상 현장 스냅샷</p></div><span class="tag">DEMO</span></div>'+
 '<div class="motion-kpis">'+Object.entries(counts).map(([key,count])=>'<button class="motion-metric '+key.toLowerCase()+'" data-motion="'+key+'" aria-pressed="'+(calendarState.motion===key)+'"><span>'+motionLabels[key]+'</span><strong>'+count+'<small>개</small></strong></button>').join("")+'</div>'+
 '<div class="motion-controls"><button class="secondary" data-motion="all" aria-pressed="'+(calendarState.motion==="all")+'">전체 '+groups.length+'개</button><form id="motion-search"><input name="motionQuery" aria-label="토트 또는 집품자 검색" placeholder="토트 번호 / 집품자" value="'+escapeHTML(calendarState.query)+'"><button class="primary">조회</button></form><span class="small">검색 결과 '+filtered.length+'개</span></div>'+
 (filtered.length?'<div class="motion-table-scroll tablewrap"><table class="motion-table"><thead><tr><th>토트 번호</th><th>이동 상태</th><th>현재 위치</th><th>정지·이동 사유</th><th>집품자</th><th>작업일</th><th>마지막 기록 시각</th></tr></thead><tbody>'+filtered.map(t=>'<tr><td><button class="tote-link" data-motion-tote="'+t.id+'" title="'+t.id+'">'+toteDisplayId(t.id)+'</button></td><td>'+motionBadge(t)+'</td><td>'+t.motionCheckpoint+'</td><td>'+t.motionReason+'</td><td>'+t.pickerName+'</td><td>'+t.date+'</td><td>'+(t.motionTime||"예정 · 미기록")+'</td></tr>').join("")+'</tbody></table></div>':'<div class="empty">선택한 날짜와 조회 조건에 일치하는 토트가 없습니다.</div>')+'</section>';
}
function bindOperations(){
 document.querySelector("#operation-date-preset")?.addEventListener("change",e=>selectOperationDate(e.target.value));
 document.querySelector("#operation-date-input")?.addEventListener("change",e=>{if(e.target.value)selectOperationDate(e.target.value);});
 document.querySelector("#motion-search")?.addEventListener("submit",e=>{e.preventDefault();calendarState.query=e.target.elements.motionQuery.value;render();});
}
