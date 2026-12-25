// This scene contains two orientations of a mod boiler, a charging pad,
// a windmill, nests, patrol units and three inventory test cases.
import {setup,login,assert,delay,fixture,shot} from "./support.mjs";
import {touchDriver} from "./touch.mjs";
import {inflateSync} from "node:zlib";
assert((await fixture()).showcase);
const app=await setup();
try {
  const page=await app.open(true,1140,760);
  const {enter,world,tap,view,pinch}=await touchDriver(page);
  const requests=new Map(), frames=new Map(), positions=new Set(), directions=new Set();
  let errors=0, largest=0;
  page.on("websocket",ws=>{
    ws.on("framesent",({payload})=>{
      if (typeof payload!=="string") return;
      const a=JSON.parse(payload);
      if (a.mode==="sprite") requests.set(a.page,a.ids);
    });
    ws.on("framereceived",({payload})=>{
      if (typeof payload!=="string") return;
      const a=JSON.parse(payload),d=a.data;
      if (d?.error) {console.log("error",a.type,d.error);errors++;}
      if (a.type==="icons" && requests.has(a.page)) {
        const ids=requests.get(a.page);
        [a.frame,...(a.more||[])].forEach((f,i)=>{if (f) frames.set(ids[i],f.icon?"icon":"frame")});
        requests.delete(a.page);
      }
      if (a.type!=="atlas" || !d) return;
      if (d.units?.length) positions.add(JSON.stringify(d.units[0]));
      if (d.packed && a.seq>=1900000000 && a.seq<2000000000) {
        const rows=JSON.parse(inflateSync(Buffer.from(d.packed,"base64")));
        largest=Math.max(largest,rows.length);
      }
      for (let c of Object.values(d.chunks||{})) {
        if (c.packed) c=JSON.parse(inflateSync(Buffer.from(c.packed,"base64")));
        for (const [i,,,dir,,meta] of Object.values(c.objects||{}))
          if(c.types[i-1][0]==="superheat-gas-boiler" && meta?.io?.length) directions.add(dir);
      }
    });
  });
  await login(page,app.code);
  await enter();
  if(await page.locator("#altMode").getAttribute("aria-pressed")!=="true") await tap("#altMode");
  await delay(3200);
  console.log("poses",Object.fromEntries(frames),"positions",positions.size,"port directions",[...directions]);
  await shot(page,"showcase-map");
  // Sample the painted map, including a location where an unrotated port would be wrong.
  const pixels=async()=>page.locator("#screen").evaluate((c,v)=>{
    const ctx=c.getContext("2d"), scale=c.width/c.getBoundingClientRect().width;
    function cyan(x,y) {
      const size=Math.round(.36*v.px*scale);
      const a=ctx.getImageData(c.width/2+(x-v.x)*v.px*scale-size,
        c.height/2+(y-v.y)*v.px*scale-size,size*2,size*2).data;
      for(let i=0;i<a.length;i+=4)
        if(Math.abs(a[i]-32)+Math.abs(a[i+1]-218)+Math.abs(a[i+2]-250)<16) return true;
      return false;
    }
    return [cyan(-6.02,-3.5),cyan(-3.5,-5.98),cyan(-1.52,-4)];
  },await view());
  assert.deepEqual(await pixels(),[true,true,false]);
  await tap("#altMode",850);
  assert.deepEqual(await pixels(),[false,false,false]);
  await tap("#altMode",650);
  const tones=[];
  for(const [x,y,name] of [[-7.5,.5,"input"],[-3.5,.5,"output"],[-.5,3.5,"requests"]]){
    await world(x,y,650);
    await page.waitForSelector("#station .closeStation");
    const data=await page.locator("#station [data-tone]").evaluateAll(nodes=>nodes.map(el=>[el.dataset.slot||el.dataset.request,el.dataset.state,el.dataset.tone]));
    console.log(name,data);
    tones.push(data);
    await shot(page,"showcase-"+name);
    await tap("#station .closeStation",350);
  }
  await pinch(.53);
  await delay(650);
  assert(largest>=40,"Expected a packed swarm of 40 units");
  const red=await page.locator("#screen").evaluate(c=>{
    const a=c.getContext("2d").getImageData(c.width*.79,c.height*.48,c.width*.12,c.height*.2).data;
    let n=0;
    for(let i=0;i<a.length;i+=4)
      if(a[i]>213 && Math.abs(a[i+1]-102)<22 && Math.abs(a[i+2]-80)<22) n++;
    return n;
  });
  assert(red>100,"The compressed swarm must be visible on the canvas");
  assert.equal(errors,0);
  assert(positions.size>=3);
  assert(directions.has(0)&&directions.has(4));
  for (const id of ["biter-spawner","spitter-spawner","superheat-gas-boiler","drone-charging-port","texugo-wind-turbine"])
    assert.equal(frames.get(id),"frame",id);
  for (const id of ["small-biter","medium-biter","big-spitter","behemoth-biter"]) assert.equal(frames.get(id),"icon",id);
  assert.equal(tones[0].filter(([,state,tone])=>state==="ingredient" && tone==="red").length,2);
  assert(tones[1].some(([id,state,tone])=>state==="full" && tone==="yellow"));
  assert(tones[2].some(([id,state,tone])=>id==="iron-plate" && tone==="yellow"));
  assert(tones[2].some(([id,state,tone])=>id==="steel-plate" && tone==="red"));
  assert(!tones[2].some(([id])=>id==="stone"));
  console.log("PASS paired map, ALT pixels, machine drawers and packed swarm",largest);
} finally {await app.stop()}
