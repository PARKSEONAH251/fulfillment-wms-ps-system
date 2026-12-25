import test from "node:test";
import assert from "node:assert/strict";
import worker from "../dist/server/index.js";
const origin="https://wms.example.test";
const staff=new Map(),audit=[];
const env={WMS_ADMIN_EMAIL:"admin@example.test",DB:{prepare(sql){
 return {bind(...args){return {async first(){return staff.get(args[0])||null;},async all(){return {results:sql.includes("staff_access_audit")?audit:[...staff.values()]};},async run(){
  if(sql.startsWith("INSERT INTO staff_access(")){staff.set(args[0],{email:args[0],display_name:args[1],active:1});}
  else if(sql.startsWith("UPDATE staff_access")){staff.get(args[1]).active=args[0];}
  else if(sql.startsWith("INSERT INTO staff_access_audit")){audit.push({target_email:args[1],action:args[2]});}
 }}} ,async all(){return {results:sql.includes("staff_access_audit")?audit:[...staff.values()]};}};
},async batch(stmts){for(const s of stmts)await s.run();}}};
const req=(path,email,method="GET",body,requestOrigin=origin)=>new Request(origin+path,{method,headers:{...(email?{"oai-authenticated-user-id":"demo-"+email,"oai-authenticated-user-email":email}:{}),...(body?{"Content-Type":"application/json",Origin:requestOrigin}:{})},...(body?{body:JSON.stringify(body)}:{})});
const call=(path,email,method,body,requestOrigin)=>worker.fetch(req(path,email,method,body,requestOrigin),env);
test("No unauthenticated or unapproved asset and API access",async()=>{
 assert.equal((await call("/",null)).status,401);
 assert.equal((await call("/index.html",null)).status,303);
 for(const path of ["/","/index.html","/pda.html","/data.js","/wms-plus-source.zip","/api/session","/api/admin/staff","/admin-access.js"])assert.equal((await call(path,"unregistered@example.test")).status,403,path);
});
test("Admin registers, worker cannot administer, revoke immediately",async()=>{
 const admin="admin@example.test",person="staff@example.test";
 assert.equal((await call("/",admin)).status,200);
 assert.equal((await call("/admin",admin)).status,200);
 assert.equal((await call("/api/admin/staff",admin,"POST",{action:"register",email:person,name:"가상 직원"},"https://other.example.test")).status,403);
 assert.equal((await call("/api/admin/staff",admin,"POST",{action:"register",email:admin,name:"admin"})).status,403);
 assert.equal((await call("/api/admin/staff",admin,"POST",{action:"register",email:person,name:"가상 직원"})).status,200);
 assert.equal((await call("/pda.html",person)).status,200);
 assert.equal((await call("/data.js",person)).status,200);
 assert.equal((await call("/admin",person)).status,403);
 assert.equal((await call("/api/admin/staff",person,"POST",{action:"disable",email:person})).status,403);
 assert.equal((await call("/api/admin/staff",admin,"POST",{action:"disable",email:person})).status,200);
 assert.equal((await call("/index.html",person)).status,403);
 assert.equal(audit.length,2);
 assert.equal((await call("/api/admin/staff",admin,"POST",{action:"enable",email:person})).status,200);
 assert.equal((await call("/index.html",person)).status,200);
});
