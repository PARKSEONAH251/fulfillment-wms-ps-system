// All records, workers and products are synthetic. No network access.
const products=[
{barcode:"8800000001001",sku:"SKU-1001",name:"데일리 텀블러 500ml"},
{barcode:"8800000001002",sku:"SKU-1002",name:"무선 마우스"},
{barcode:"8800000001003",sku:"SKU-1003",name:"리빙 수납함"},
{barcode:"8800000001004",sku:"SKU-1004",name:"코튼 타월 3매"},
{barcode:"8800000001005",sku:"SKU-1005",name:"휴대용 충전 케이블"},
{barcode:"8800000001006",sku:"SKU-1006",name:"스테인리스 물병"}];
// Randomly generated once for the fictional staff, stable across devices.
const demoCuCodes = ["E855294", "I903946", "W951469", "H525069", "R600119", "X599662", "K666184", "N624710", "H122949", "Z864486", "N731459", "T267008", "T207958", "Q066166", "P350305", "H667399"];
products.forEach((p,i)=>{
 p.inventoryId="INV-FC01-"+String(10001+i);
 p.onShelf=[128,76,56,194,85,97][i];
});
const stages=["PICK","VERIFY","PACK","SHIP"];
const stageNames={PICK:"집품",VERIFY:"검증",PACK:"포장",SHIP:"출고"};
const reasons=["상품 불일치","수량 불일치","바코드 미인식","라벨 불일치"];
const records=[];
// Korean local date; the demo rolls with Today/Tomorrow when reopened.
const demoDateParts=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(p=>[p.type,p.value]));
const demoToday=demoDateParts.year+"-"+demoDateParts.month+"-"+demoDateParts.day;
function demoDateOffset(offset,base=demoToday){
 const d=new Date(base+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);
}
const counts=[24,29,31,26,33,28,35,28,27];
for(let d=0;d<counts.length;d++){for(let i=0;i<counts[d];i++){
 const n=records.length+1, p=products[(n+d)%products.length], date=demoDateOffset(d-7);
 const error=(n%11===0||n%23===0||n%47===0); const held=error&&n%2===0;
 const reason=error?reasons[(n+Math.floor(n/11))%reasons.length]:null;
 const start=13*60+(i*13+d*9)%420, gap=8+n%11, q=1+n%4;
 const time=min=>date+" "+String(Math.floor(min/60)).padStart(2,"0")+":"+String(min%60).padStart(2,"0");
 const packer="DEMO-PACK-"+String((n+3)%8+1).padStart(2,"0");
 const events=stages.map((stage,j)=>{
 const status=held&&j>1?"PENDING":j===1&&error?"FAIL":"PASS";
 return {stage,status,worker:status==="PENDING"?null:(stage==="VERIFY"||stage==="PACK")?packer:"DEMO-"+stage+"-"+String((n+j*3)%8+1).padStart(2,"0"),time:status==="PENDING"?null:time(start+j*gap),reason:j===1?reason:null};
 });
 if(error&&!held){events.splice(2,0,{stage:"VERIFY",status:"PASS",worker:packer,time:time(start+gap+3),reason:null});}
 records.push({...p,id:"OB-"+String(n).padStart(5,"0"),outSku:"OUT-SKU-"+String(n).padStart(5,"0"),tote:"TOTE-"+String(1000+n),date,qty:q,zone:"ZONE-"+["A","B","C"][n%3],status:held?"HOLD":"SHIPPED",error,reason,events,minutes:held?null:gap*3});
}}

// Synthetic delivery model: each outbound row is one item in a shipment.
// Multiple items sharing a shipment go to one fictional destination.
const deliveryServices=["일반배송","당일배송","새벽배송"];
// Outbound packing route is order-level (distinct from the pick-tote work classification).
const packingZones=[
 {id:"AUTO-MULTI",label:"오토멀티",desc:"리빈 포장존",rebin:true},
 {id:"MULTI",label:"멀티",desc:"리빈 포장존",rebin:true},
 {id:"SINGLE",label:"싱글",desc:"박스 팩킹존",rebin:false},
 {id:"SINGLE-MULTI",label:"싱글 멀티",desc:"박스 패킹존",rebin:true},
 {id:"ACE",label:"ACE",desc:"작은 상품 박스 패킹존",rebin:false},
 {id:"AUTOBAG-1.2",label:"오토백 1.2",desc:"오토백 포장존",rebin:false},
 {id:"AUTOBAG-2.4",label:"오토백 2.4",desc:"오토백 포장존",rebin:false},
 {id:"AUTOBAG-3.9",label:"오토백 3.9",desc:"오토백 포장존",rebin:false}
];
const rebinBanks=["A","B","C","D","E"];
const rebinLines=rebinBanks.flatMap(bank=>Array.from({length:14},(_,i)=>bank+(i+1)));
const packZoneLabel=id=>packingZones.find(z=>z.id===id)?.label||id;
const packRouteLabel=o=>packZoneLabel(o.packZone)+(o.rebinLine?" · 리빈 "+o.rebinLine:"");
function demoPackingRoute(n){
 const zone=packingZones[(n-1)%packingZones.length],rebinLine=zone.rebin?rebinLines[(Math.floor((n-1)/packingZones.length)*17)%rebinLines.length]:null;
 return {packZone:zone.id,rebinLine,line:zone.id+(rebinLine?"-"+rebinLine:"")};
}
const deliveryOrders=[];
const toteGroups=[];
// Keep snapshot and live-demo identities in non-overlapping numeric ranges.
const outboundToteId=serial=>"SIM-TOTE-RORT-001-001-"+String(serial).padStart(3,"0");
const toteDisplayId=id=>String(id).startsWith("SIM-TOTE-RORT-001-001-")?"RORT-"+String(id).split("-").at(-1):String(id);
const toteSearchValues=(id,legacy)=>[id,toteDisplayId(id),legacy].filter(Boolean);
const toteIdMatches=(id,legacy,q)=>toteSearchValues(id,legacy).some(v=>v.toLowerCase()===q);
for(const date of [...new Set(records.map(r=>r.date))]){
  const dayRows=records.filter(r=>r.date===date);
  const orderRows=dayRows.slice();
  // Include one shipment with two independently blocked items for regression/demo.
  if(date===demoDateOffset(-6)){
    const a=orderRows.findIndex(r=>r.id==="OB-00045"),b=orderRows.findIndex(r=>r.id==="OB-00046");
    [orderRows[a],orderRows[b]]=[orderRows[b],orderRows[a]];
  }
  for(let offset=0;offset<orderRows.length;offset+=3){
    const items=orderRows.slice(offset,offset+3),n=deliveryOrders.length+1,seq=String(n).padStart(5,"0");
    const legacyLine="OB-"+["A","B","C"][(n-1)%3]+(Math.floor((n-1)/3)%2+1),route=demoPackingRoute(n);
    const tracking="DEMO-TRK-"+seq,orderId="ORDER-"+seq, destination="가상 배송지 "+seq,service=deliveryServices[(n-1)%3];
    const stopped=items.some(r=>r.status==="HOLD");
    for(const r of items){
      Object.assign(r,{orderId,tracking,destination,deliveryService:service,legacyLine,...route});
      if(stopped&&r.status!=="HOLD"){
        r.status="ORDER_HOLD";
        r.minutes=null;
        // Verification may have passed, but the shipment cannot leave while a sibling is stopped.
        const ship=r.events.find(e=>e.stage==="SHIP");
        Object.assign(ship,{status:"PENDING",worker:null,time:null,reason:null});
      }
    }
    deliveryOrders.push({id:orderId,tracking,destination,service,legacyLine,...route,date,items});
  }
  const pickers=[...new Set(dayRows.map(r=>r.events[0].worker))];
  for(const picker of pickers){
    const items=dayRows.filter(r=>r.events[0].worker===picker);
    // One picked tote can contain items destined for several different shipments.
    for(let offset=0;offset<items.length;offset+=4){
      const picked=items.slice(offset,offset+4);
      // Preserve a previously published sample tote identifier for OB-00022.
      const anchor=picked.find(r=>r.id==="OB-00022")||picked[0];
      const anchorNumber=Number(anchor.id.split("-")[1]),legacy="TOTE-"+(1000+anchorNumber),tote=outboundToteId(400+anchorNumber);
      picked.forEach(r=>{r.tote=tote;r.toteLegacy=legacy;});
      toteGroups.push({id:tote,legacy,picker,date,items:picked});
    }
  }
}

// Synthetic worker directory / tote-level process codes (not production WMS definitions).
const demoWorkerNames={
 PICK:["김하늘","이서준","박지우","최민준","정수민","한도윤","윤서연","장유진"],
 PACK:["서지민","김도현","최하린","박서윤","윤지훈","이수아","정현우","한유나"],
 SHIP:["오지수","김지환","이해민","서유빈","박도연","최정우","윤하준","정소희"]
};
function demoWorkerName(worker){
 if(!worker)return null;
 const m=worker.match(/^DEMO-(PICK|VERIFY|PACK|SHIP)-(\d+)$/);
 return m?demoWorkerNames[m[1]==="VERIFY"?"PACK":m[1]][Number(m[2])-1]||worker:worker;
}
function demoCuCode(worker){
 const match=/^DEMO-(PICK|PACK)-(0[1-8])$/.exec(worker||"");
 return match?demoCuCodes[(match[1]==="PACK"?8:0)+Number(match[2])-1]:null;
}
const outboundFormats=["멀티","싱글","팩 2.5","팩 3.9","팩 1.2"];
toteGroups.forEach((t,i)=>{
 const format=outboundFormats[i%outboundFormats.length];
 const workType=format==="싱글"?"싱글":format==="멀티"?(Math.floor(i/5)%2?"오토멀티":"멀티"):i%2?"오토멀티":"멀티";
 const floor=i%2===0?6:4;
 const packingWork=format==="멀티"?(workType==="오토멀티"?"오토멀티 포장":"멀티 포장"):format==="싱글"?"싱글 포장":format+" 포장";
 const packingStation=packingWork+" · "+String(i%8+1).padStart(2,"0")+"번 슈트";
 t.physicalTote="CART-"+String(10001+i);
 t.pickerCu=demoCuCode(t.picker);
 Object.assign(t,{pickerName:demoWorkerName(t.picker),outboundFormat:format,workType,pickFloor:floor,packingWork,packingStation});
 for(const r of t.items){
   Object.assign(r,{physicalTote:t.physicalTote,pickerName:t.pickerName,outboundFormat:format,workType,pickFloor:floor,packingWork,packingStation});
   for(const e of r.events){
     e.workerName=demoWorkerName(e.worker);
     e.workArea=e.stage==="PICK"?floor+"층 집품":e.stage==="VERIFY"||e.stage==="PACK"?packingStation:r.line+" 출고";
   }
 }
});

// Full outbound audit trail with fictional locations and two new workflow events.
const dispatchers=["서민재","이예린","김태윤","정유정"];
const printOperators=["강유나","박지호","한서윤","이민재"];
function shiftDemoTime(value,delta){
 const [date,time]=value.split(" "),[hh,mm]=time.split(":").map(Number);
 const d=new Date(date+"T"+time+":00+09:00");d.setMinutes(d.getMinutes()+delta);
 const local=new Date(d.getTime()+9*3600000);
 return local.toISOString().slice(0,16).replace("T"," ");
}
toteGroups.forEach((t,i)=>{
 const pickStarts=t.items.map(r=>r.events.find(e=>e.stage==="PICK").time).sort();
 const assignment={stage:"ASSIGN",status:"PASS",worker:"DEMO-CTRL-"+String(i%4+1).padStart(2,"0"),workerName:dispatchers[i%4],time:shiftDemoTime(pickStarts[0],-5),workArea:"중앙 관제 · 작업 할당",reason:null,assignee:t.pickerName,assigneeId:t.picker};
 t.assignment=assignment;
 t.items.forEach((r,j)=>{
  const n=Number(r.id.split("-")[1]),location=t.pickFloor+"F-"+["A","B","C","D"][n%4]+String(n%12+1).padStart(2,"0")+"-B"+String((n+j)%18+1).padStart(2,"0")+"-L"+String(n%5+1).padStart(2,"0");
  r.pickLocation=location;r.assignment={...assignment};
  const pick=r.events.find(e=>e.stage==="PICK");pick.workArea=t.pickFloor+"층 · "+location;
 });
 t.pickLocations=[...new Set(t.items.map(r=>r.pickLocation))];
});
deliveryOrders.forEach((o,i)=>{
 const shipped=o.items.every(r=>r.status==="SHIPPED");
 const latestPack=o.items.map(r=>r.events.find(e=>e.stage==="PACK").time).filter(Boolean).sort().at(-1);
 const printTime=shipped&&latestPack?shiftDemoTime(latestPack,2):null;
 const event={stage:"PRINT",status:shipped?"PASS":"PENDING",worker:shipped?"DEMO-PRINT-"+String(i%4+1).padStart(2,"0"):null,workerName:shipped?printOperators[i%4]:null,time:printTime,reason:null,workArea:"운송장 출력 · PRN-"+String(i%4+1).padStart(2,"0"),tracking:o.tracking};
 o.labelPrint=event;
 o.items.forEach(r=>{
  r.labelPrint={...event};
  const ship=r.events.find(e=>e.stage==="SHIP");
  if(shipped&&ship.time<=printTime){
   ship.time=shiftDemoTime(printTime,3);
   const start=r.events.find(e=>e.stage==="PICK").time;
   r.minutes=Math.round((Date.parse(ship.time.replace(" ","T")+"+09:00")-Date.parse(start.replace(" ","T")+"+09:00"))/60000);
  }
 });
});
const auditStageNames={ASSIGN:"중앙 할당",PICK:"집품",VERIFY:"검증",PACK:"포장",PRINT:"운송장 출력",SHIP:"출고 완료"};
function fullOutboundHistory(r){
 return [r.assignment,...r.events.filter(e=>e.stage!=="SHIP"),r.labelPrint,r.events.find(e=>e.stage==="SHIP")].filter(Boolean);
}

// Demo snapshot: historical completed/held work, today's active work, tomorrow's plan.
for(const o of deliveryOrders){
 if(o.date===demoDateOffset(1)){
  for(const r of o.items){
   r.status="PLANNED";r.minutes=null;r.error=false;r.reason=null;
   for(const e of r.events)Object.assign(e,{status:"PENDING",worker:null,workerName:null,time:null,reason:null});
   Object.assign(r.assignment,{status:"PENDING",worker:null,workerName:null,time:null});
   Object.assign(r.labelPrint,{status:"PENDING",worker:null,workerName:null,time:null});
  }
  Object.assign(o.labelPrint,{status:"PENDING",worker:null,workerName:null,time:null});
 }else if(o.date===demoToday&&o.items.every(r=>r.status==="SHIPPED")&&Number(o.id.split("-")[1])%3!==0){
  for(const r of o.items){
   r.status="IN_PROGRESS";r.minutes=null;r.error=false;r.reason=null;
   r.events=r.events.filter((e,i,ev)=>e.stage!=="VERIFY"||i===ev.findIndex(x=>x.stage==="VERIFY"));
   for(const e of r.events.filter(e=>e.stage!=="PICK"))Object.assign(e,{status:"PENDING",worker:null,workerName:null,time:null,reason:null});
   Object.assign(r.labelPrint,{status:"PENDING",worker:null,workerName:null,time:null});
  }
  Object.assign(o.labelPrint,{status:"PENDING",worker:null,workerName:null,time:null});
 }
}
const motionLabels={MOVING:"이동 중",STOPPED:"이동 정지",DONE:"출고 완료",PLANNED:"작업 예정"};
toteGroups.forEach((t,i)=>{
 const scheduled=t.items.every(r=>r.status==="PLANNED"),held=t.items.some(r=>["HOLD","ORDER_HOLD"].includes(r.status)),active=t.items.some(r=>r.status==="IN_PROGRESS");
 const jam=active&&i%3===0;
 const motion=scheduled?"PLANNED":held||jam?"STOPPED":active?"MOVING":"DONE";
 const checkpoint=scheduled?"중앙 할당 대기":motion==="DONE"?"출고 도크":held?"PS 보류 구역":jam?t.pickFloor+"층 합류 컨베이어":t.pickFloor+"층 이송 컨베이어";
 const reason=held?"검증 중단 / 주문 동반 대기":jam?"합류 라인 정체":motion==="MOVING"?"포장 구역 이송":motion==="DONE"?"이송 완료":"예정 작업";
 const observed=t.items.flatMap(r=>[r.assignment,...r.events,r.labelPrint]).filter(e=>e.time).map(e=>e.time).sort().at(-1)||null;
 Object.assign(t,{motion,motionCheckpoint:checkpoint,motionReason:reason,motionTime:observed});
 for(const r of t.items)Object.assign(r,{motion,motionCheckpoint:checkpoint,motionReason:reason,motionTime:observed});
});

// A verifier is the packer. A failed verification never fabricates a PACK completion.
for(const row of records){
 for(const event of row.events)event.cuCode=demoCuCode(event.worker);
 row.inVirtualTote=["IN_PROGRESS","HOLD"].includes(row.status);
}

// Cancelled outbound allocations remain unavailable until the stock is released.
// These FC-01 examples are separate from the active shipment and PS datasets.
const cancelledStock=products.flatMap((p,index)=>Array.from({length:[2,1,0,2,3,1][index]},(_,i)=>{
 const key=index*10+i;
 const worker="DEMO-PICK-"+String(key%8+1).padStart(2,"0");
 const date=demoDateOffset(-i);
 return {barcode:p.barcode,id:"CXL-"+String(80001+key),qty:i+1,
  date,location:"6F-C0"+(index+1)+"-B02-L03",physicalTote:"CART-"+(20000+key),
  virtualTote:"VT-"+(90001+key),picker:demoWorkerName(worker),cuCode:demoCuCode(worker),
  pickedAt:date+" 10:1"+i,cancelledAt:date+" 10:3"+i,status:"OUT"};
}));

// Fixed random suffixes keep this synthetic shipment catalogue consistent across devices.
// Auto-bag machines own their 13-digit waybill and never receive a six-digit alternate.
const issuedNumbers = ["645705", "773166", "696423", "689273", "790863", "1051331693813", "1089516987844", "1058580527996", "688294", "682184", "777417", "677033", "660333", "1057567137828", "1073554687827", "1032799041126", "730966", "696724", "637919", "736527", "665996", "1060216081924", "1037705548598", "1052260301130", "624680", "744563", "651648", "646105", "739154", "1087421240960", "1055238661698", "1008309355108", "629638", "603758", "772443", "686208", "626031", "1074329410986", "1082913401405", "1095139457133", "724038", "628714", "601152", "781578", "607165", "1072150327480", "1046738342840", "1067401071907", "607314", "721001", "672744", "687778", "761351", "1042351796013", "1033887965806", "1051474444491", "673761", "694738", "765972", "620701", "646434", "1043722831410", "1030342783731", "1053757512725", "723811", "673073", "690665", "707106", "680744", "1024071132628", "1039568051031", "1033954002899", "668999", "767882", "690387", "604136", "750240", "1072029135149", "1034337693057", "1066628931568", "616110", "613080", "756749", "636478", "619896", "1048128568963", "1004789633242", "1007856688275", "793968", "688816"];
deliveryOrders.forEach((order,i)=>{
 const number=issuedNumbers[i],machine=number.startsWith("10");
 const ids={shipmentNo:machine?null:number,legacyTracking:order.tracking,tracking:machine?number:order.tracking,
  shipmentType:machine?"포장기계":number.startsWith("7")?"간선":"일반"};
 for(const item of [order,...order.items])Object.assign(item,ids);
 for(const event of [order.labelPrint,...order.items.map(r=>r.labelPrint)])event.tracking=ids.tracking;
});
const pmsIssues=[
 ["과집","SURPLUS"],["오집","MISPICK"],["미집","MISSING"],["과출","OVERAGE"],
 ["크로스","CROSSED"],["파손","DAMAGED"],["수량이슈","RECOUNT"],["바코드오류","BARCODE"],
 ["취소","REVOKED"],["출고검증오류","RECHECK"]
].map(([label,code])=>({label,code}));
function matchesShipment(o,value){
 const q=value.trim().toUpperCase();
 return !!q&&[o.tracking,o.shipmentNo,o.legacyTracking].includes(q);
}
function shipmentLabel(o){
 return o.shipmentNo?o.shipmentType+" · 출고고유번호 "+o.shipmentNo:"포장기계 · 13자리 운송장 전용";
}
