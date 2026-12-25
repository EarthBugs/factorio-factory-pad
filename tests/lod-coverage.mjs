// Supply the raw prototype dump from the same isolated mod profile.
import {readFile} from "node:fs/promises";
import {setup,login,assert,fixture} from "./support.mjs";
const env=await fixture();
assert((env.showcase || env.lod) && process.env.FP_GAME_PORT && process.env.FP_GAME_PORT!=="34871");
const dump=JSON.parse(await readFile(process.argv[2],"utf8"));
const names=[...new Set(Object.values(dump).flatMap(g=>Object.values(g).map(o=>o?.place_result).filter(n=>typeof n==="string")))];
const app=await setup();
try {
  const page=await app.browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.addInitScript(()=>{
    window.WebSocket=class extends WebSocket {
      constructor(...args) { super(...args); window.testLink=this; }
    };
  });
  await page.goto(app.url);
  await login(page,app.code);
  await page.waitForFunction(()=>document.querySelector("#screen")?.dataset.eye);
  const result=await page.evaluate(async names=>{
    let seq=1800000000;
    const missing=[], icons=[], transparent=[], webp=[];
    const c=new OffscreenCanvas(80,80), ctx=c.getContext("2d",{willReadFrequently:true});
    function ask(ids,steps) {
      return new Promise((resolve,reject)=>{
        const page=++seq;
        function poll(){testLink.send(JSON.stringify({type:"icons",mode:"sprite",page,ids,steps,code:"webp"}))}
        function reply(e){
          if(typeof e.data!=="string")return;
          const m=JSON.parse(e.data);
          if(m.type!=="icons" || m.page!==page) return;
          if(m.retry) {setTimeout(poll,35);return}
          testLink.removeEventListener("message",reply);
          clearTimeout(timeout);
          resolve([m.frame,...(m.more||[])]);
        }
        const timeout=setTimeout(()=>reject(Error(ids.join())),12000);
        testLink.addEventListener("message",reply);
        poll();
      });
    }
    for(let k=0;k<names.length;k+=5){
      const ids=names.slice(k,k+5);
      const frames=await ask(ids,0);
      for(const [i,id] of ids.entries()){
        const p=frames[i];
        if(!p){missing.push(id);continue}
        if(p.icon)icons.push(id);
        if(p.webp)webp.push(id);
        const blob=new Blob([Uint8Array.from(atob(p.webp||p.png),ch=>ch.charCodeAt(0))],{type:p.webp?"image/webp":"image/png"});
        const img=await createImageBitmap(blob);
        ctx.clearRect(0,0,80,80);
        ctx.drawImage(img,0,0);
        if(!ctx.getImageData(0,0,80,80).data.some((v,j)=>j%4===3 && v))transparent.push(id);
        img.close();
      }
    }
    const extra=[];
    for(const id of ["cargo-landing-pad","space-platform-hub"]) {
      if(!names.includes(id) && id!=="cargo-landing-pad")continue;
      for(const tier of [0,1,2]){
        const [p]=await ask([id],tier);
        if(!p || p.icon){extra.push([id,tier]);continue}
        const img=await createImageBitmap(new Blob([Uint8Array.from(atob(p.webp||p.png),ch=>ch.charCodeAt(0))]));
        ctx.clearRect(0,0,80,80);
        ctx.drawImage(img,0,0,80,80);
        img.close();
        const solid=ctx.getImageData(16,16,48,48).data.filter((v,j)=>j%4===3 && v>128).length;
        if(solid<48*48*.7)extra.push([id,tier,solid]);
      }
    }
    for (const [id,dir,step] of [["inserter",1,0],["inserter",2,0],["inserter",3,0],["electromagnetic-plant",0,100],
      ["superheat-gas-boiler",4,0],["curved-rail-a",2,0],["transport-belt",6,8],["locomotive",8,0]]) {
      if(!names.includes(id)&&id!=="curved-rail-a")continue;
      const [m]=await ask([id],(step*16+dir)*4+1);
      if(!m||m.icon)extra.push([id,dir,step]);
    }
    return {total:names.length,webp:webp.length,missing,icons,transparent,extra};
  },names);
  console.log("coverage",result);
  assert.deepEqual(result.extra,[]);
  assert.deepEqual(result.icons,[]);
  assert.equal(result.webp,names.length);
  assert.deepEqual(result.transparent,[]);
} finally {await app.stop()}
