"use strict";
// Shared PC/PDA inventory history. The product summary and the filtered work rows
// intentionally have different scopes. Neither the page nor the filter changes stock.
const Inventory = (() => {
 const model={barcode:"",filter:"all",page:1,selected:""};
 const names={HOLD:"검증 중단",ORDER_HOLD:"동반 대기",SHIPPED:"출고 완료",IN_PROGRESS:"집품 완료",PLANNED:"예정"};
 const escape=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const sum=rows=>rows.reduce((s,r)=>s+r.qty,0);
 function lookup(input){
  const barcode=String(input).trim();
  const product=products.find(p=>p.barcode===barcode);
  if(!product)return null;
  const rows=records.filter(r=>r.barcode===barcode&&r.status!=="PLANNED")
   .sort((a,b)=>b.events[0].time.localeCompare(a.events[0].time)||b.id.localeCompare(a.id));
  const onTote=rows.filter(r=>r.inVirtualTote);
  const packed=rows.filter(r=>r.status==="ORDER_HOLD");
  const shipped=rows.filter(r=>r.status==="SHIPPED");
  const out=cancelledStock.filter(c=>c.barcode===barcode&&c.status==="OUT");
  return {product,rows,onTote,packed,shipped,out,stock:product.onShelf+sum(onTote)+sum(packed)+sum(out)};
 }
 function flow(r){
  const pick=r.events.find(e=>e.stage==="PICK"&&e.time);
  const verify=r.events.filter(e=>e.stage==="VERIFY"&&e.time);
  const pack=r.events.find(e=>e.stage==="PACK"&&e.time);
  const ship=r.events.find(e=>e.stage==="SHIP"&&e.time);
  return {pick,verify,packer:verify[0]||pack,pack,ship};
 }
 function start(value,selected=""){
  Object.assign(model,{barcode:String(value).trim(),page:1,filter:"all",selected});
  if(selected){
   const i=lookup(model.barcode)?.rows.findIndex(r=>r.id===selected)??-1;
   if(i>=0)model.page=Math.floor(i/10)+1;
   else model.selected="";
  }
 }
 function summary(x){
  const p=x.product;
  const fields=[["상품명",p.name],["SKU ID",p.sku],["인벤토리 ID",p.inventoryId],["센터 재고 현황",x.stock+"개"]];
  const line=(key,value)=>`<tr><th scope="row">${key}</th><td>${value}</td></tr>`;
  const carts=[...new Set([...x.onTote,...x.out].map(r=>r.physicalTote))];
  const virtual=[...new Set([...x.onTote.map(r=>toteDisplayId(r.tote)),...x.out.map(r=>r.virtualTote)])];
  return `<section class="iv-box"><div class="iv-h"><h2>상품 정보</h2><span>FC-01 · 가상 재고</span></div>
    <div class="iv-fields">${fields.map(([k,v])=>`<div><span>${k}</span><b>${v}</b></div>`).join("")}</div>
    <table class="iv-summary"><tbody>
     ${line("센터 재고 구성",`가용 ${p.onShelf}개 · 집품 및 검증 중 ${sum(x.onTote)}개 · 포장 후 대기 ${sum(x.packed)}개 · OUT ${sum(x.out)}개`)}
     ${line("OUT권 수 · 가용화 대기",`${x.out.length}건 · ${sum(x.out)}개 <small>출고 취소 후 가용 재고로 전환되기 전</small>`)}
     ${line("가상 토트 담김",virtual.length?`있음 · ${virtual.join(", ")}`:"없음")}
     ${line("실물 카트 토트 번호",carts.join(", ")||"현재 담긴 토트 없음")}
    </tbody></table>
    ${x.out.length?`<details class="iv-out"><summary>OUT 이력 ${x.out.length}건 보기</summary>
     ${x.out.map(c=>`<article><b>${c.id} · ${c.qty}개</b>
      <p>집품 ${c.pickedAt} · ${c.picker} · ${c.cuCode}</p>
      <p>${c.location}에서 ${c.physicalTote}에 집품 · ${c.virtualTote}</p>
      <p>취소 ${c.cancelledAt} · OUT권 수 · 가용화 대기</p></article>`).join("")}
    </details>`:""}
   </section>`;
 }
 const who=e=>e?`${e.workerName} · ${e.cuCode}`:"미진행";
 const clock=e=>e?.time?.slice(11)||"—";
 function pmsForm(r,f){
  if(!f.pick?.cuCode||!f.packer?.cuCode)return '<p>집품과 검증 담당자가 모두 기록되면 PMS를 작성할 수 있습니다.</p>';
  return `<form id="iv-pms" class="iv-pms">
   <h3>PMS 작성 · ${r.id}</h3><p>${r.name} · ${r.physicalTote}</p>
   <fieldset><legend>오류가 발생한 공정</legend>
    <label><input type="radio" name="stage" value="PICK" required> PICK · ${who(f.pick)}</label>
    <label><input type="radio" name="stage" value="PACK" required> PACK · ${who(f.packer)}</label>
   </fieldset>
   <label for="iv-issue">오류 유형</label>
   <select id="iv-issue" name="code" required><option value="">유형 선택</option>
    ${pmsIssues.map(i=>`<option value="${i.code}">${i.label} · ${i.code}</option>`).join("")}
   </select>
   <label for="iv-note">영문 메모 (선택)</label>
   <input id="iv-note" name="note" type="text" maxlength="160" placeholder="예시  One unit missing" autocomplete="off">
   <output aria-live="polite">공정과 유형을 선택하세요.</output>
   <button class="iv-go" type="submit" disabled>PMS 서버 저장</button>
   <p role="status"></p>
  </form>`;
 }
 function pmsHistory(){
  return `<section class="iv-box iv-reports"><div class="iv-h"><h2>이 상품의 PMS 기록</h2>
   <button type="button" data-pms-refresh>새로고침</button></div>
   <p role="status">서버 조회 중…</p><div class="iv-report-list"></div>
   <button type="button" data-pms-next hidden>이전 기록 더 보기</button></section>`;
 }
 function pmsEntry(item){
  const date=new Date(item.created_at.replace(" ","T")+"Z").toLocaleString("ko-KR",{timeZone:"Asia/Seoul",hour12:false});
  const cu=item.stage==="PICK"?item.pick_cu:item.pack_cu;
  return `<article><div class="iv-h"><b>#${item.id} · ${escape(item.stage)} · ${escape(item.code)} · ${escape(cu)}</b><span>${escape(item.issue)}</span></div>
   ${item.note?`<p>${escape(item.note)}</p>`:""}
   <p>작업일 ${escape(item.work_date)} · ${escape(item.outbound_id)} · ${escape(item.shipment_no||item.waybill)}</p>
   <p>${escape(item.location)} → ${escape(item.physical_tote)} · ${escape(item.virtual_tote)}</p>
   <p>PICK ${escape(item.pick_cu)} · PACK ${escape(item.pack_cu)}</p>
   <small>작성 ${escape(item.author_cu||"승인 직원")} · ${date} (한국 시간)</small></article>`;
 }
 async function pmsRequest(path,options){
  const unavailable="승인된 배포 사이트에 로그인하면 PMS를 조회하고 저장할 수 있습니다.";
  if(location.protocol==="file:")throw Error(unavailable);
  const res=await fetch("/api/pms"+path,{credentials:"same-origin",cache:"no-store",...options});
  if(!res.headers.get("content-type")?.includes("application/json"))throw Error(unavailable);
  const data=await res.json();
  if(!res.ok)throw Error(data.error||"PMS 요청을 처리하지 못했습니다.");
  return data;
 }
 function bindPms(host){
  const reports=host.querySelector(".iv-reports");
  if(!reports)return;
  const barcode=model.barcode,row=records.find(r=>r.id===model.selected);
  const list=reports.querySelector(".iv-report-list"),status=reports.querySelector("[role=status]");
  const refresh=reports.querySelector("[data-pms-refresh]"),more=reports.querySelector("[data-pms-next]");
  const form=host.querySelector("#iv-pms"),save=form?.querySelector("button");
  let before=null,revision=0,ready=false,saving=false,requestId=null;
  function setReady(value){
   ready=value;
   if(save)save.disabled=!ready||saving;
  }
  async function read(append=false){
   const rev=++revision;
   refresh.disabled=more.disabled=true;
   status.textContent="서버 조회 중…";
   try{
    const data=await pmsRequest("?barcode="+encodeURIComponent(barcode)+(append?"&before="+before:""));
    if(rev!==revision)return;
    if(!append)list.replaceChildren();
    list.insertAdjacentHTML("beforeend",data.records.map(pmsEntry).join(""));
    before=data.before;
    more.hidden=!before;
    status.textContent=list.childElementCount?"최근 등록순 · PC와 PDA 공유":"등록된 PMS가 없습니다.";
    setReady(true);
   }catch(err){
    if(rev!==revision)return;
    status.textContent=err.message;
    if(!append){list.replaceChildren();more.hidden=true;}
    setReady(false);
   }finally{
    if(rev===revision)refresh.disabled=more.disabled=false;
   }
  }
  refresh.onclick=()=>read();
  more.onclick=()=>read(true);
  read();
  if(!form)return;
  const {stage,code,note}=form.elements,msg=form.querySelector("[role=status]");
  function preview(){
   const f=flow(row);
   return stage.value&&code.value?[stage.value,code.value,(stage.value==="PICK"?f.pick:f.packer).cuCode,note.value.trim()].filter(Boolean).join(" · "):"공정과 유형을 선택하세요.";
  }
  form.oninput=()=>{
   requestId=null;
   form.querySelector("output").textContent=preview();
   msg.textContent=ready?"":"서버 연결 후 저장할 수 있습니다.";
  };
  form.onsubmit=async e=>{
   e.preventDefault();
   if(!ready||saving)return;
   if(!/^[ -~]*$/.test(note.value)||(note.value.trim()&&!/[a-z]/i.test(note.value))){
    msg.textContent="메모는 영어로 작성하세요. 숫자와 기호도 함께 쓸 수 있습니다.";note.focus();return;
   }
   const label=preview();
   saving=true;
   const fields=[...form.querySelectorAll("input,select,button")];
   fields.forEach(field=>field.disabled=true);
   msg.textContent="저장 중…";
   try{
    requestId??=crypto.randomUUID();
    const result=await pmsRequest("",{method:"POST",headers:{"Content-Type":"application/json"},
     body:JSON.stringify({requestId,barcode,date:row.date,outboundId:row.id,tote:row.tote,stage:stage.value,code:code.value,note:note.value.trim()})});
    requestId=null;
    form.reset();
    form.querySelector("output").textContent="공정과 유형을 선택하세요.";
    msg.textContent="PMS #"+result.id+" 저장 완료 · "+label;
    await read();
   }catch(err){msg.textContent="저장을 확인할 수 없습니다. "+err.message;}
   finally{fields.forEach(field=>field.disabled=false);saving=false;setReady(ready);}
  };
 }
 function detail(r){
  const f=flow(r);
  const steps=[
   ["PICK · 집품",f.pick,`${r.pickLocation}에서 ${r.physicalTote}에 ${r.qty}개 집품 · 가상 토트 ${toteDisplayId(r.tote)}`],
   ...f.verify.map((e,i)=>[i?"PACK · 재검증":"PACK · 검증",e,e.status==="FAIL"?e.reason+" · 검증 실패":"검증 통과"]),
   ["PACK · 포장",f.pack,f.pack?r.packingStation:"포장 미완료"],
   ["운송장 출력",r.labelPrint.time?r.labelPrint:null,r.labelPrint.time?r.tracking:"출력 대기"],
   ["출고",f.ship,names[r.status]]
  ];
  return `<section class="iv-detail" id="iv-detail" tabindex="-1">
   <div class="iv-h"><h3>${r.id} · 이동 이력</h3><button type="button" data-iv-close>접기</button></div>
   <p>${r.orderId} · ${r.tracking} · ${r.qty}개</p>
   <p>${shipmentLabel(r)} <button type="button" data-iv-print="${r.orderId}">운송장 재출력</button></p>
   <ol>${steps.map(([name,e,text])=>`<li class="${e?.status==="FAIL"?"iv-fail":!e?"iv-wait":""}">
    <div><b>${name}</b><time>${e?.time||"미진행"}</time></div>
    ${e?`<strong>${e.workerName} · ${e.cuCode||e.worker}</strong>`:""}<p>${text}</p></li>`).join("")}</ol>
   ${pmsForm(r,f)}
   </section>`;
 }
 function history(x){
  const options=[["all","전체",x.rows],["errors","검증 오류",x.rows.filter(r=>r.error)],["tote","토트 내",x.onTote],["shipped","출고 완료",x.shipped]];
  const rows=options.find(([id])=>id===model.filter)[2],pages=Math.max(1,Math.ceil(rows.length/10));
  const startIndex=(model.page-1)*10;
  const cells=["작업일 / 출고 번호","수량","집품 로케이션","가상 토트 / 담김","실물 카트 토트","PICK · 집품자 / 시각","PACK · 검증자 / 시각","상태"];
  const body=rows.slice(startIndex,startIndex+10).map(r=>{
   const f=flow(r),expanded=model.selected===r.id;
   const values=[
    `<span>${r.date}</span><button class="iv-link" data-iv-row="${r.id}" aria-expanded="${expanded}">${r.id}</button>`,
    r.qty+"개",r.pickLocation,`${toteDisplayId(r.tote)}<small>${r.inVirtualTote?"담김":"이동 완료"}</small>`,r.physicalTote,
    who(f.pick)+`<small>${clock(f.pick)}</small>`,
    who(f.packer)+`<small>${f.packer?"검증 "+clock(f.packer)+" · ":""}${f.pack?"포장 "+clock(f.pack):"포장 미완료"}</small>`,
    `<b class="iv-state ${r.status}">${names[r.status]}</b>${r.error?`<small>${r.reason}</small>`:""}`
   ];
   return `<tr class="iv-row${expanded?" iv-current":""}">${values.map((v,i)=>`<td data-label="${cells[i]}">${v}</td>`).join("")}</tr>`+
     (expanded?`<tr class="iv-expanded"><td colspan="${cells.length}">${detail(r)}</td></tr>`:"");
  }).join("");
  return `<section class="iv-box"><div class="iv-h"><h2>재고 이동 이력 · ${rows.length}건</h2><span>최근 집품순 · 한국 시간</span></div>
   <div class="iv-tabs">${options.map(([id,label,list])=>`<button data-iv-filter="${id}" aria-pressed="${model.filter===id}">${label} ${list.length}</button>`).join("")}</div>
   <p>출고 번호를 선택하면 이동 이력을 확인하고 PMS를 작성할 수 있습니다.</p>
   ${body?`<div class="iv-scroller"><table class="iv-table"><thead><tr>${cells.map(c=>"<th>"+c+"</th>").join("")}</tr></thead><tbody>${body}</tbody></table></div>`:'<p class="iv-empty">해당하는 이동 이력이 없습니다.</p>'}
   ${pages>1?`<div class="iv-pages"><button data-iv-page="${model.page-1}" ${model.page===1?"disabled":""}>이전</button><span>${model.page} / ${pages}</span><button data-iv-page="${model.page+1}" ${model.page===pages?"disabled":""}>다음</button></div>`:""}
  </section>`;
 }
 function view(){
  const x=lookup(model.barcode);
  return `<div class="iv"><h1>재고이력조회</h1><p>상품 바코드로 센터 재고와 출고 흐름을 확인합니다.</p>
    <section class="iv-box">
     <form id="iv-search"><label for="iv-code">상품 바코드</label><div class="iv-input">
      <input id="iv-code" name="barcode" inputmode="numeric" autocomplete="off" placeholder="바코드 스캔 또는 입력" required maxlength="48" value="${escape(model.barcode)}">
      <button class="iv-go">조회</button></div></form>
     <div class="iv-samples"><button data-iv-example="8800000001005">샘플 8800000001005</button><button data-iv-example="">초기화</button></div>
    </section>
    <details class="iv-box iv-reprint"><summary>출고고유번호로 운송장 재출력</summary>
     <form id="iv-waybill"><label for="iv-number">일반·간선 6자리 또는 포장기계 운송장 13자리</label>
     <div class="iv-input"><input id="iv-number" name="number" inputmode="numeric" autocomplete="off" required maxlength="32" placeholder="출고고유번호 또는 운송장">
     <button class="iv-go">조회</button></div><p role="status"></p></form>
     <small>예시 · 일반 ${issuedNumbers[0]} / 간선 ${issuedNumbers[1]} / 포장기계 ${issuedNumbers[5]}</small>
    </details>
    ${x?summary(x)+pmsHistory()+history(x):model.barcode?'<div class="iv-box" role="status">일치하는 상품이 없습니다. 바코드를 확인하세요.</div>':""}
   </div>`;
 }
 function bind(root){
  const host=root.querySelector(".iv");
  if(!host)return;
  bindPms(host);
  function update(focus,scroll=false){
   host.outerHTML=view();
   bind(root);
   const target=root.querySelector(focus);
   target?.focus({preventScroll:true});
   if(scroll)target?.scrollIntoView({block:"nearest"});
  }
  host.querySelector("#iv-search").addEventListener("submit",e=>{
   e.preventDefault();start(e.target.elements.barcode.value);
   update("#iv-code");root.querySelector("#iv-code").select();
  });
  host.querySelector("#iv-waybill").addEventListener("submit",e=>{
   e.preventDefault();
   const o=PDA.orders.find(o=>matchesShipment(o,e.target.elements.number.value));
   e.target.querySelector("[role=status]").textContent=o?"":"일치하는 출고 건이 없습니다.";
   if(o)showWaybill(o);
  });
  host.addEventListener("click",e=>{
   const b=e.target.closest("button");if(!b)return;
   const d=b.dataset;
   if(d.ivPrint){showWaybill(PDA.getOrder(d.ivPrint));return;}
   if("ivExample" in d){start(d.ivExample);update("#iv-code");}
   else if(d.ivFilter){Object.assign(model,{page:1,selected:"",filter:d.ivFilter});update('[data-iv-filter][aria-pressed="true"]',true);}
   else if(d.ivPage){Object.assign(model,{page:Number(d.ivPage),selected:""});update(".iv-link",true);}
   else if(d.ivRow||"ivClose" in d){
    const id=d.ivRow||model.selected;
    model.selected=d.ivRow&&model.selected!==id?id:"";
    update(model.selected?"#iv-detail":'[data-iv-row="'+id+'"]',true);
   }
  });
 }
 return {view,bind,start,flow,lookup,model};
})();
