import {readFile, readdir, mkdir, rm, writeFile, cp, copyFile, stat} from "node:fs/promises";
import {resolve} from "node:path";
const root=resolve(import.meta.dirname,".."),dist=resolve(root,"dist");
const source=await stat(resolve(root,"web")).then(()=>resolve(root,"web")).catch(()=>root);
const types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json; charset=utf-8",".webmanifest":"application/manifest+json",".md":"text/markdown; charset=utf-8",".sql":"text/plain; charset=utf-8",".py":"text/plain; charset=utf-8",".png":"image/png",".zip":"application/zip"};
const files={};
for(const name of await readdir(source)){
 const ext=name.slice(name.lastIndexOf("."));if(!types[ext]||name.startsWith("."))continue;
 const f=resolve(source,name);if(!(await stat(f)).isFile())continue;
 files["/"+name]={type:types[ext],content:(await readFile(f)).toString("base64")};
}
const manifest=await readFile(resolve(root,".openai/hosting.json"),"utf8").catch(()=>readFile(resolve(root,"hosting.example.json"),"utf8"));
const config=JSON.parse(manifest);if(config.static||config.d1!=="DB")throw Error("Hosted mode requires Worker manifest and DB binding");
// Use the same fictional worker roster and work rows on the server and clients.
const dataset=await readFile(resolve(source,"data.js"),"utf8");
const code="function warehouseSnapshot(){\n"+dataset+"\nreturn {records,demoCuCodes,demoToday,pmsIssues,toteDisplayId};\n}\nconst ASSET_MAP="+JSON.stringify(files)+";\nconst PORTAL_CSS="+JSON.stringify(await readFile(resolve(root,"worker/portal.css"),"utf8"))+";\n"+await readFile(resolve(root,"worker/index.js"),"utf8");
await rm(dist,{recursive:true,force:true});await mkdir(resolve(dist,"server"),{recursive:true});await mkdir(resolve(dist,".openai"),{recursive:true});
await writeFile(resolve(dist,"server/index.js"),code);
await writeFile(resolve(dist,".openai/hosting.json"),manifest);
await cp(resolve(root,"drizzle"),resolve(dist,"drizzle"),{recursive:true});
console.log("Worker artifact built with "+Object.keys(files).length+" protected assets.");
