import {setup,assert,delay,fixture,shot} from "./support.mjs";
import {paceConnection} from "./belt-link.mjs";
assert((await fixture()).lod > 200 && Number(process.env.FP_GAME_PORT) !== 34871);
const old=process.argv.includes("--baseline"), slow=process.argv.includes("--slow");
const drop=process.argv.includes("--drop"), png=process.argv.includes("--png");
const during=process.argv.includes("--during");
const app=await setup();
try {
  const page=await app.browser.newPage({viewport:{width:1140,height:760},hasTouch:true,isMobile:true,deviceScaleFactor:1.5});
  page.on("pageerror",err=>{throw err});
  if (process.argv.includes("--trace")) page.on("websocket",ws=>{
    const t=performance.now(),requests=new Set();
    ws.on("framesent",({payload})=>{
      if (typeof payload!=="string") return;
      const a=JSON.parse(payload);
      if(a.mode==="sprite" && !a.steps) {
        requests.add(a.page);
        console.log("ask",Math.round(performance.now()-t),a.ids.join());
      }
    });
    ws.on("framereceived",({payload})=>{
      if (typeof payload!=="string") return;
      const a=JSON.parse(payload);
      if (requests.has(a.page) && a.frame) console.log("result",Math.round(performance.now()-t));
    });
  });
  await paceConnection(page,{down:5000000,up:1000000,pps:0,rtt:10,cold:true});
  if(old) await page.addInitScript(()=>localStorage.setItem("factorypad-robots","on"));
  if(old) await page.route("**/game-icons.js",async route=>{
    const res=await route.fetch();
    await route.fulfill({contentType:"text/javascript",body:await res.text()+
      "\nwindow.oldStats=()=>({ready:!pendingPose&&!queue.size, count:poses.size, bytes:[...poses.values()].reduce((n,v)=>n+(v?v.image.width*v.image.height*4:0),0)})"});
  });
  if (png) await page.addInitScript(()=>{
    const decode=window.createImageBitmap;
    const original=new Map();
    window.alphaChecks=[];
    window.createImageBitmap=async(blob,...args)=>{
      const key=window.mapView?.lod.job?.key;
      const image=await decode(blob,...args);
      if(key && (blob.type==="image/webp" || original.has(key))) {
        const canvas=new OffscreenCanvas(image.width,image.height);
        const ctx=canvas.getContext("2d");
        ctx.drawImage(image,0,0);
        const a=ctx.getImageData(0,0,image.width,image.height).data.filter((_,i)=>i%4===3);
        if (blob.type==="image/webp") {
          original.set(key,a);
          image.close();
          throw Error("Test PNG fallback");
        }
        const alpha=original.get(key);
        window.alphaChecks.push({key,size:a.length,original:alpha.length,diff:alpha.filter((v,i)=>v!==a[i]).length});
        original.delete(key);
      }
      return image;
    };
  });
  await page.goto(app.url+(old?"":"?lod=1"));
  await page.evaluate(async({slow})=>{
    const {MapView}=await import("./atlas.js");
    const draw=MapView.prototype.draw;
    window.statusLod=()=>({...window.oldStats?.(),...mapView.lod?.stats(),fallback:4*mapView.sprites.pixels});
    window.focusLod=(x,px)=>{Object.assign(mapView.camera,{x,px});mapView.moved()};
    MapView.prototype.draw=function(){
      if (!window.mapView && this.onSlow) {
        const hint=this.onSlow;
        window.hints=[];
        this.onSlow=()=>{hints.push(this.lod.ready);hint()};
      }
      window.mapView=this;
      if(!window.t0 && this.active) window.t0=performance.now();
      if(window.stall){const until=performance.now()+43;while(performance.now()<until){}}
      draw.call(this);
      if(!window.first && this.ready && !this.receiving && statusLod().ready)
        window.first={ms:Math.round(performance.now()-t0),rx:traffic.rx,tx:traffic.tx,...statusLod()};
    };
    window.stall=slow;
    window.motion=async(mode,n)=>{
      let prev,dt=[];
      for(let i=0;i<=n;i++){
        await new Promise(requestAnimationFrame);
        const t=performance.now();
        if(prev) dt.push(t-prev);
        prev=t;
        const a=i*Math.PI/45;
        if(mode==="pan") focusLod(Math.sin(a)*9,38);
        else focusLod(Math.sin(a)*3,38+26*Math.sin(a));
      }
      dt.sort((a,b)=>a-b);
      return {mode,p95:+dt[Math.floor(dt.length*.95)].toFixed(1),slow:dt.filter(n=>n>34).length,total:n,art:statusLod()};
    };
  },{slow});
  await page.fill("#code",app.code);
  await page.tap("#join");
  try {await page.waitForFunction(()=>window.first,null,{timeout:15000})}
  catch(e){console.log(await page.evaluate(()=>window.mapView&&statusLod()));throw e}
  console.log("cold",JSON.stringify(await page.evaluate(()=>first)));
  await delay(250);
  await shot(page,old?"lod-before":"lod-after");
  await page.evaluate(()=>focusLod(5,68));
  await delay(1750);
  if (during) await page.waitForFunction(()=>mapView.lod.job?.step && statusLod().fps>0,null,{timeout:15000});
  console.log("loading",JSON.stringify(await page.evaluate(()=>statusLod())));
  if (!old) {
    const info=await page.evaluate(()=>first);
    assert.equal(info.large,0);
    assert.equal(info.failed,0);
    assert(info.count>=15);
    if(png) {
      assert(info.png>=info.count);
      const checks=await page.evaluate(()=>window.alphaChecks);
      console.log("matching alpha",checks);
      assert(checks.length && checks.every(c=>c.size===c.original && !c.diff));
    }
  }
  for(const mode of ["pan","pinch"])console.log(JSON.stringify(await page.evaluate(m=>motion(m,90),mode)));
  await page.evaluate(()=>focusLod(5,68));
  await delay(slow?1500:7300);
  const near=await page.evaluate(()=>statusLod());
  console.log("near",JSON.stringify(near));
  if (!old && !slow) {
    const result=await page.evaluate(()=>{
      const lod=mapView.lod;
      const entries=[...lod.cache.values()].filter(p=>p.id==="assembling-machine-2");
      return {anchors:new Set(entries.map(p=>[p.x,p.y,p.w,p.h].join())).size,
        resolutions:new Set(entries.map(p=>p.image.width)).size, samples:entries.filter(p=>p.step).length};
    });
    console.log("assembly",result);
    assert.equal(result.anchors,1);
    assert(result.resolutions>=2);
    assert(result.samples>=3);
  }
  if (drop) {
    await page.evaluate(()=>{window.stall=true});
    const trace=await page.evaluate(async()=>{
      const samples=[];
      for(let n=0;n<48;n++) {
        await new Promise(requestAnimationFrame);
        focusLod(5+Math.sin(n),68);
        samples.push([mapView.lod.speed,mapView.lod.detail]);
      }
      return [...new Set(samples.map(s=>s.join("/")))];
    });
    console.log("pressure (animation/texture)",trace);
    assert(trace.includes("0/2") && trace.at(-1)==="0/0");
    await page.evaluate(()=>{window.stall=false});
  }
  await shot(page,old?"lod-old-near":"lod-near");
  await page.evaluate(()=>focusLod(0,11));
  if (!old) {
    await delay(2750);
    console.log("default distant",JSON.stringify(await page.evaluate(()=>statusLod())));
    // At DPR 1.5, 11 CSS pixels still exceed 16 source pixels per tile.
    // Verify the smallest tier separately with the most economical setting.
    await page.evaluate(()=>{mapView.lod.setThreshold(200);focusLod(0,10)});
  }
  if (!old && !slow && !drop) {
    const immediate=await page.evaluate(async()=>{
      await new Promise(requestAnimationFrame);
      return statusLod();
    });
    assert(immediate.large>0,"test needs warm high quality images");
    assert.equal(await page.evaluate(()=>[...mapView.lod.views.values()].find(v=>v.moving && v.top.id==="assembling-machine-2").top.tier),0);
  }
  await delay(2750);
  const far=await page.evaluate(()=>statusLod());
  console.log("far",JSON.stringify(far));
  if(!old) {
    const {steps,changed}=await page.evaluate(async()=>{
      const seen=new Map();
      for (let i=0;i<24;i++) {
        const v=[...mapView.lod.views.values()].find(v=>v.moving && v.top.id==="assembling-machine-2");
        if (v?.current && !seen.has(v.current.step)) {
          const im=v.current.image;
          const ctx=new OffscreenCanvas(im.width,im.height).getContext("2d");
          ctx.drawImage(im,0,0);
          seen.set(v.current.step,ctx.getImageData(0,0,im.width,im.height).data);
        }
        await new Promise(r=>setTimeout(r,100));
      }
      const [a,b]=seen.values();
      return {steps:[...seen.keys()],changed:b ? a.filter((v,i)=>Math.abs(v-b[i])>=16).length : 0};
    });
    console.log("distant working poses",steps,"changed channels",changed);
    assert.equal(steps.length,2);
    assert(changed>10);
    assert(far.fps>0 && far.fps<=2);
    assert(far.extraFrames>0);
    await page.evaluate(()=>focusLod(0,8));
    await delay(1500);
    const idle=await page.evaluate(async()=>{
      let n=0;
      const real=mapView.draw;
      // Freeze incoming world changes only for this final idle check.
      // Do not suppress the renderer or its animation timer.
      const accept=mapView.accept;
      mapView.accept=()=>{};
      await new Promise(r=>setTimeout(r,360));
      mapView.draw=function(){n++;real.call(this)};
      await new Promise(r=>setTimeout(r,1200));
      mapView.draw=real;
      mapView.accept=accept;
      return n;
    });
    console.log("chart idle redraws",idle);
    assert.equal(idle,0);
    if (slow || drop) assert.deepEqual(await page.evaluate(()=>window.hints),[true]);
    assert.equal(await page.evaluate(()=>[...mapView.lod.cache.values()].filter(p=>p.tier && p.id.startsWith("assembling-machine")).length),0);
    if(slow){assert.equal(near.tier,0);assert(near.fps>0 && near.fps<1);assert.equal(near.large,0)}
    else {assert(near.tier>=1);assert(near.fps>0);assert(png?near.png>0:near.webp>0)}
  }
} finally {await app.stop()}
