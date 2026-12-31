// Hosted identity comes only from trusted Sites dispatch; never trust browser-provided role fields.
// ASSET_MAP is generated at build time and is not a publicly served directory.
const normalizeEmail = v => String(v||"").trim().toLowerCase();
const escapeHtml = v => String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const securityHeaders = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin","Content-Security-Policy":"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'"};
function response(body,status=200,type="text/html; charset=utf-8",extra={}){
 return new Response(body,{status,headers:{...securityHeaders,"Content-Type":type,...extra}});
}
const json=(body,status=200)=>response(JSON.stringify(body),status,"application/json; charset=utf-8");
function redirect(url){return new Response(null,{status:303,headers:{...securityHeaders,Location:url}});}
function identity(req){
 const id=req.headers.get("oai-authenticated-user-id"),email=normalizeEmail(req.headers.get("oai-authenticated-user-email"));
 if(!id||!email)return null;
 let display=req.headers.get("oai-authenticated-user-full-name")||email;
 if(req.headers.get("oai-authenticated-user-full-name-encoding")==="percent-encoded-utf-8"){try{display=decodeURIComponent(display)}catch{display=email}}
 return {id,email,display};
}
async function authorize(req,env){
 const user=identity(req);
 if(!user)return {status:401};
 if(!env.WMS_ADMIN_EMAIL||!env.DB)return {status:503};
 if(user.email===normalizeEmail(env.WMS_ADMIN_EMAIL))return {...user,role:"admin",status:200};
 const row=await env.DB.prepare("SELECT display_name, active, cu_code FROM staff_access WHERE email = ?").bind(user.email).first();
 if(!row||row.active!==1)return {status:403};
 return {...user,display:row.display_name,cuCode:row.cu_code,role:"staff",status:200};
}
const signIn="/signin-with-chatgpt?return_to=%2F",signOut="/signout-with-chatgpt?return_to=%2F";
function shell(title,body,js=""){
 return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escapeHtml(title)+' · WMS PS PLUS</title><style>'+PORTAL_CSS+'</style></head><body><main class="portal">'+body+'</main>'+(js?'<script src="'+js+'" defer></script>':'')+'</body></html>';
}
const brand='<div class="brand"><span class="mark">W+</span><div><strong>풀필먼트 WMS PS 오류처리 PLUS</strong><small>OUTBOUND OPERATIONS · DEMO</small></div></div>';
function loginPage(status){
 const title=status===401?"업무 시스템 로그인":status===403?"접근 승인 필요":"접근 관리 서비스 점검";
 const desc=status===401?"등록된 직원 계정으로 로그인하세요.":status===403?"관리자가 등록하고 승인한 직원만 이용할 수 있습니다. 등록된 계정인지 관리자에게 확인해 주세요.":"시스템 관리자에게 문의해 주세요.";
 return shell(title,brand+'<section class="access-card"><span class="eyebrow">SECURE WORKSPACE</span><h1>'+title+'</h1><p>'+desc+'</p>'+(status===401?'<a class="primary" target="_top" href="'+signIn+'">계정으로 로그인</a>':status===403?'<a class="secondary" target="_top" href="'+signOut+'">다른 계정으로 로그인</a>':'')+'<p class="note">가상 업무 시스템 · 실제 쿠팡 내부 서비스와 무관합니다.</p></section>');
}
function home(user){
 return shell("업무 포털",brand+'<section class="access-card"><div class="session"><span class="status-dot"></span> 인증 및 접근 승인 완료</div><h1>'+escapeHtml(user.display)+'님, 안녕하세요.</h1><p>풀필먼트 업무 시스템에 접속할 준비가 되었습니다.</p><div class="identity"><span>계정</span><b>'+escapeHtml(user.email)+'</b><span>권한</span><b>'+ (user.role==="admin"?"시스템 관리자":"승인 직원")+'</b></div><a class="primary" href="/index.html">WMS 운영 대시보드</a><a class="secondary" href="/pda.html">PDA 출고중단 관리</a>'+(user.role==="admin"?'<a class="secondary" href="/admin">직원 계정 등록 및 접근 관리</a>':'')+'<a class="signout" target="_top" href="'+signOut+'">로그아웃</a><p class="note">실제 기업 자료가 아닌 가상 데이터로 운영됩니다.</p></section>');
}
function adminPage(user){
 return shell("직원 접근 관리",brand+'<div class="admin-top"><div><span class="eyebrow">ADMINISTRATION</span><h1>직원 접근 관리</h1><p>승인된 계정만 업무 시스템 이용 가능</p></div><a class="secondary" href="/">업무 포털</a></div><section class="card"><h2>직원 등록</h2><p>신규 등록 시 영문 대문자 한 글자와 숫자 여섯 자리로 된 쿠코드가 자동 발급됩니다. 같은 이메일로 재등록하면 기존 코드를 유지합니다.</p><p>직원의 ChatGPT 계정 이메일을 등록하고, 사이트 공유 설정에서도 해당 직원에게 열람 권한을 부여하세요. 양쪽 승인이 있어야 접속됩니다.</p><form id="staff-form"><label for="staff-name">직원 이름 / 표시명</label><input id="staff-name" name="name" maxlength="80" required placeholder="예: 김가상"><label for="staff-email">로그인 이메일</label><input type="email" id="staff-email" name="email" required maxlength="254" placeholder="staff@example.com"><button class="primary" type="submit">등록 및 승인</button></form><div id="staff-message" role="status" aria-live="polite"></div></section><section class="card"><div class="section-head"><h2>등록 직원</h2><button class="secondary" id="refresh-staff" type="button">새로고침</button></div><div id="staff-list">조회 중…</div></section><section class="card"><h2>접근 변경 이력</h2><div id="staff-audit">조회 중…</div></section><div class="note">관리자 계정: '+escapeHtml(user.email)+' · 관리자 본인의 권한은 직원 목록에서 변경할 수 없습니다.</div>',"/admin-access.js");
}
async function listStaff(env){
 const staff=await env.DB.prepare("SELECT email, display_name, cu_code, active, created_at, updated_at FROM staff_access ORDER BY active DESC, updated_at DESC, email").all();
 const audit=await env.DB.prepare("SELECT target_email, action, occurred_at FROM staff_access_audit ORDER BY event_id DESC LIMIT 30").all();
 return json({staff:staff.results||[],audit:audit.results||[]});
}
function newCuCode(reserved) {
 for(;;){
  const [letter,number]=crypto.getRandomValues(new Uint32Array(2));
  const code=String.fromCharCode(65+letter%26)+String(number%1000000).padStart(6,"0");
  if(!reserved.includes(code))return code;
 }
}
async function changeStaff(req,env,user){
 if(req.headers.get("origin")!==new URL(req.url).origin||!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return json({error:"허용되지 않은 요청입니다."},403);
 const raw=await req.text();if(raw.length>4096)return json({error:"입력이 너무 깁니다."},413);
 let body;try{body=JSON.parse(raw);}catch{return json({error:"요청 형식이 올바르지 않습니다."},400);}
 const email=normalizeEmail(body?.email),name=String(body?.name||"").trim(),action=body?.action;
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!["register","enable","disable"].includes(action))return json({error:"이메일과 작업 유형을 확인하세요."},400);
 if(email===normalizeEmail(env.WMS_ADMIN_EMAIL))return json({error:"관리자 계정은 변경할 수 없습니다."},403);
 const audit=env.DB.prepare("INSERT INTO staff_access_audit(actor_id,target_email,action) VALUES(?,?,?)").bind(user.id,email,action);
 let change;
 if(action==="register"){
  if(!name||name.length>80)return json({error:"직원 이름은 1~80자로 입력하세요."},400);
  const reserved=warehouseSnapshot().demoCuCodes;
  for(let attempt=0;attempt<6;attempt++){
   change=env.DB.prepare("INSERT INTO staff_access(email,display_name,active,cu_code) VALUES(?,?,1,?) ON CONFLICT(email) DO UPDATE SET display_name=excluded.display_name,active=1,cu_code=COALESCE(staff_access.cu_code,excluded.cu_code),updated_at=CURRENT_TIMESTAMP").bind(email,name,newCuCode(reserved));
   try{
    await env.DB.batch([change,audit]);
    const row=await env.DB.prepare("SELECT cu_code FROM staff_access WHERE email=?").bind(email).first();
    return json({ok:true,cuCode:row?.cu_code});
   }catch(err){
    if(!/UNIQUE constraint failed: staff_access.cu_code/i.test(err.message))throw err;
   }
  }
  return json({error:"쿠코드 발급에 실패했습니다. 다시 시도하세요."},503);
 }else{
  const existing=await env.DB.prepare("SELECT email FROM staff_access WHERE email=?").bind(email).first();
  if(!existing)return json({error:"등록된 직원이 없습니다."},404);
  change=env.DB.prepare("UPDATE staff_access SET active=?, updated_at=CURRENT_TIMESTAMP WHERE email=?").bind(action==="enable"?1:0,email);
 }
 await env.DB.batch([change,audit]);return json({ok:true});
}
async function handlePms(req,env,user,url){
 if(req.method==="GET"){
  const barcode=url.searchParams.get("barcode"),cursor=url.searchParams.get("before");
  if(!/^\d{13}$/.test(barcode)||cursor!==null&&!/^[1-9]\d{0,14}$/.test(cursor))return json({error:"상품 바코드와 조회 범위를 확인하세요."},400);
  const page=await env.DB.prepare(`SELECT id,author_cu,barcode,work_date,outbound_id,order_id,shipment_no,waybill,location,
   virtual_tote,physical_tote,pick_cu,pack_cu,stage,issue,code,note,created_at FROM pms_records
   WHERE barcode=? AND id<? ORDER BY id DESC LIMIT 21`).bind(barcode,Number(cursor||Number.MAX_SAFE_INTEGER)).all();
  const rows=page.results||[];
  return json({records:rows.slice(0,20),before:rows.length>20?rows[19].id:null});
 }
 if(req.method!=="POST")return json({error:"지원하지 않는 요청입니다."},405);
 if(req.headers.get("origin")!==url.origin||req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return json({error:"허용되지 않은 요청입니다."},403);
 const raw=await req.text();
 if(raw.length>4096)return json({error:"입력이 너무 깁니다."},413);
 let b;try{b=JSON.parse(raw);}catch{return json({error:"요청 형식을 확인하세요."},400);}
 if(typeof b?.requestId!=="string"||!/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(b.requestId)||
    !["PICK","PACK"].includes(b.stage)||typeof b.note!=="string"||!/^[ -~]{0,160}$/.test(b.note)||
    (b.note.trim()&&!/[a-z]/i.test(b.note)))return json({error:"공정과 영문 메모를 확인하세요."},400);
 const {records,pmsIssues,toteDisplayId}=warehouseSnapshot();
 const issue=pmsIssues.find(item=>item.code===b.code);
 if(!issue)return json({error:"오류 유형을 확인하세요."},400);
 const r=records.find(row=>row.id===b.outboundId&&row.date===b.date&&row.barcode===b.barcode&&row.tote===b.tote);
 const pick=r?.events.find(e=>e.stage==="PICK"&&e.time),pack=r?.events.find(e=>e.stage==="VERIFY"&&e.time);
 if(!pick?.cuCode||!pack?.cuCode)return json({error:"집품·검증 이력을 확인할 수 없습니다. 화면을 새로고침하세요."},409);
 // Resolve both workers, shipment and tote on the server. Never use client-supplied CU codes.
 const saved=await env.DB.prepare(`INSERT INTO pms_records (
   request_id,author_id,author_cu,barcode,work_date,outbound_id,order_id,shipment_no,waybill,location,
   virtual_tote,physical_tote,pick_cu,pack_cu,stage,issue,code,note)
   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(author_id,request_id) DO NOTHING RETURNING id`)
  .bind(b.requestId,user.id,user.cuCode||(user.role==="admin"?"관리자":null),r.barcode,r.date,r.id,r.orderId,
   r.shipmentNo||null,r.tracking,r.pickLocation,toteDisplayId(r.tote),r.physicalTote,
   pick.cuCode,pack.cuCode,b.stage,issue.label,issue.code,b.note.trim()).first();
 if(saved)return json({id:saved.id},201);
 const existing=await env.DB.prepare(`SELECT id FROM pms_records WHERE author_id=? AND request_id=? AND
   work_date=? AND outbound_id=? AND stage=? AND code=? AND note=?`).bind(user.id,b.requestId,r.date,r.id,b.stage,b.code,b.note.trim()).first();
 return existing?json({id:existing.id}):json({error:"이미 사용한 요청 번호입니다. 다시 조회하세요."},409);
}
function assetResponse(path,method){
 const a=ASSET_MAP[path];if(!a)return response("Not found",404,"text/plain; charset=utf-8");
 const body=method==="HEAD"?null:Uint8Array.from(atob(a.content),c=>c.charCodeAt(0));
 return response(body,200,a.type);
}
export default {async fetch(req,env){
 const url=new URL(req.url),path=url.pathname,method=req.method,api=path.startsWith("/api/");
 try{
  const user=await authorize(req,env);
  if(user.status!==200){
   if(api)return json({error:user.status===401?"로그인이 필요합니다":user.status===403?"승인되지 않은 계정입니다":"인증 서비스 점검 중"},user.status);
   if(user.status===401&&path!=="/")return redirect(signIn);
   return response(loginPage(user.status),user.status);
  }
  if(path==="/api/session"&&method==="GET")return json({display:user.display,email:user.email,role:user.role,cuCode:user.cuCode||null});
  if(path==="/api/pms")return await handlePms(req,env,user,url);
  if(path==="/admin"||path.startsWith("/api/admin/")||path==="/admin-access.js"){
   if(user.role!=="admin")return api?json({error:"관리자 권한이 필요합니다."},403):response(loginPage(403),403);
   if(path==="/admin"&&method==="GET")return response(adminPage(user));
   if(path==="/api/admin/staff"&&method==="GET")return await listStaff(env);
   if(path==="/api/admin/staff"&&method==="POST")return await changeStaff(req,env,user);
   if(path==="/admin-access.js"&&["GET","HEAD"].includes(method))return assetResponse(path,method);
   return json({error:"지원하지 않는 요청입니다."},405);
  }
  if(path==="/"&&method==="GET")return response(home(user));
  if(api)return json({error:"요청을 찾을 수 없습니다."},404);
  if(!["GET","HEAD"].includes(method))return response("Method not allowed",405,"text/plain; charset=utf-8");
  return assetResponse(path,method);
 }catch(error){console.error("WMS access request failed",error?.name||"Error");return api?json({error:"접근 관리 서비스 점검 중"},503):response(loginPage(503),503);}
}};
