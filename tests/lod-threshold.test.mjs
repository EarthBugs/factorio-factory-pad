import test from "node:test";
import assert from "node:assert/strict";
import {lod} from "../web/lod.js";

test("detail waits for 60 FPS, low FPS hint waits for first paint and survives reconnect", () => {
  let clock=100, hints=0;
  const map={active:true,invalidate(){},onSlow(){hints++}};
  const original=globalThis.performance;
  globalThis.performance={now:()=>clock};
  globalThis.document={hidden:false};
  const sample=(fps,n)=>{
    const ms=1000/fps;
    globalThis.requestAnimationFrame=cb=>cb(clock+ms);
    for (let i=0;i<n;i++) {
      lod.time=clock;
      lod.measure(map,clock);
      clock+=ms;
    }
  };
  try {
    lod.connect(()=>{});
    lod.map=map;
    sample(18,24);
    assert.equal(hints,0);
    lod.ready=true;
    sample(30,80);
    sample(45,100);
    sample(59,100);
    assert.equal(lod.speed+lod.detail,0);
    assert.equal(hints,0);
    sample(60,180);
    assert.equal(lod.detail,2);
    assert.equal(lod.speed,4);
    sample(25,90);
    assert.equal(hints,1);
    assert.equal(lod.detail+lod.speed,0);
    lod.connect(()=>{});
    lod.map=map;
    lod.ready=true;
    sample(18,24);
    assert.equal(hints,1);
  } finally {
    globalThis.performance=original;
    delete globalThis.requestAnimationFrame;
    delete globalThis.document;
    lod.stop();
  }
});

test("threshold is per texture, follows canvas density, and ignores cached detail without headroom",()=>{
  lod.connect(()=>{});
  const map={near:true,camera:{px:0},dpr:1.5};
  for(const [id,density] of [["small",16],["large",12]]) {
    for(let tier=0;tier<=2;tier++)lod.cache.set("0:"+tier+":0:"+id,{id,tier,dir:0,step:0,count:1,density:density*2**tier});
  }
  lod.detail=2;
  const tiers=(px)=>{
    map.camera.px=px;
    lod.begin(map);
    return ["small","large"].map(id=>lod.pose(id).tier);
  };
  assert.deepEqual(tiers(24),[0,0]);
  lod.headroom=Infinity;
  assert.deepEqual(tiers(8),[0,0]);
  assert.deepEqual(tiers(9),[0,1]);
  assert.deepEqual(tiers(11),[1,1]);
  assert.deepEqual(tiers(17),[1,2]);
  assert.deepEqual(tiers(22),[2,2]);
  assert.deepEqual(tiers(21),[2,2]);
  assert.deepEqual(tiers(10),[1,1]);
  assert.deepEqual(tiers(6),[0,0]);
  lod.map=null;
  lod.setThreshold(200);
  assert.deepEqual(tiers(16),[0,0]);
  lod.map=null;
  lod.setThreshold(50);
  assert.deepEqual(tiers(16),[2,2]);
  lod.cache.clear();
  lod.stop();
});
