import {createSocket} from "node:dgram";
import {setup,assert,delay,fixture,shot} from "./support.mjs";
const scene=await fixture(),port=Number(process.env.FP_GAME_PORT);
assert(scene.lod>200 && scene.seed && port && port!==34871);
const app=await setup();
try {
  const page=await app.browser.newPage({viewport:{width:1360,height:814},hasTouch:true,isMobile:true});
  page.on("pageerror",e=>{throw e});
  await page.goto(app.url);
  await page.evaluate(async()=>{
    const {MapView}=await import("./atlas.js");
    const paint=MapView.prototype.draw;
    MapView.prototype.draw=function(){
      window.view=this;
      paint.call(this);
    };
  });
  await page.fill("#code",app.code);
  await page.tap("#join");
  await page.waitForFunction(()=>window.view?.ready);
  async function center(x,y,px) {
    await page.evaluate(c=>{Object.assign(view.camera,c);view.moved()},{x,y,px});
    await delay(700);
    await page.waitForFunction(()=>view.lod.ready && !view.receiving);
    await delay(950);
  }
  const report=()=>page.evaluate(()=>{
    const l=view.lod;
    return {failed:[...l.failed.keys()],images:[...l.views.values()].map(v=>[v.entry.id,v.entry.dir,v.top?.dir,v.top?.tier,v.top?.icon]),cars:view.traffic.filter(t=>t.id).map(t=>[t.kind,t.x,t.y,t.angle])};
  });
  await center(.5,39,38);
  await shot(page,"lod-art");
  const yard=await report();
  assert.deepEqual(yard.images.filter(i=>i[0]==="fast-transport-belt").map(i=>i[1]).sort((a,b)=>a-b),[0,1,2,3,5,6,8,11]);
  assert.deepEqual(yard.images.filter(i=>i[0]==="fast-splitter").map(i=>i[1]).sort(),[4,6]);
  await center(.5,39,36);
  await delay(3000);
  await shot(page,"lod-art-detail");
  await center(0,55,29);
  await shot(page,"lod-track");
  const drive=()=>{
    const socket=createSocket("udp4");
    socket.send(Buffer.from("PAD-TEST-DRIVE:"+scene.seed),port,"127.0.0.1",()=>socket.close());
  };
  if (await page.evaluate(()=>view.traffic.some(t=>t.kind==="locomotive" && t.y<55))) {
    drive();
    await page.waitForFunction(()=>view.traffic.some(t=>t.kind==="locomotive" && t.y>=65));
  }
  drive();
  await page.waitForFunction(()=>view.traffic.some(t=>t.kind==="locomotive" && t.y<57 && t.y>49));
  await shot(page,"lod-driving");
  await page.waitForFunction(()=>view.traffic.some(t=>t.kind==="locomotive" && t.y<48.1));
  await delay(2700);
  await shot(page,"lod-train");
  const train=await report();
  console.log("cars",train.cars,"failed",train.failed,"artwork",train.images.filter(r=>/wagon|rail|locomotive/.test(r[0])));
  assert.equal(train.cars.length,3);
  assert.equal(await page.evaluate(()=>view.swarm.cars.size),3);
  for (const [type,angle] of [["locomotive",.875],["cargo-wagon",.9],["fluid-wagon",.99]]) {
    assert(Math.abs(train.cars.find(t=>t[0]===type)[3]-angle)<.01);
  }
  assert(!yard.failed.length && !train.failed.length);
  for (const name of ["curved-rail-a","curved-rail-b"]) {
    assert.deepEqual(train.images.filter(r=>r[0]===name).map(r=>r[1]).sort(),[0,1,2,3]);
  }
  for (const [snapshot,names] of [[yard,["tree-01","tree-02","tree-03","cliff","beacon","fast-splitter","fast-transport-belt"]],[train,["straight-rail","curved-rail-a","curved-rail-b","locomotive","cargo-wagon","fluid-wagon"]]]) {
    for (const name of names) {
      const frames=snapshot.images.filter(r=>r[0]===name);
      assert(frames.length && frames.every(r=>r[4]===false),"missing game art for "+name);
    }
  }
  await center(0,55,8);
  await shot(page,"lod-train-chart");
  const chart=await report();
  for (const type of ["locomotive","cargo-wagon","fluid-wagon"])
    assert(chart.images.some(([id,,,tier,icon])=>id===type && tier===0 && icon===false),type+" on chart");
} finally {await app.stop()}
