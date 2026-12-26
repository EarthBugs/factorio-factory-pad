import test from "node:test";
import assert from "node:assert/strict";
import {lod,artDirection} from "../web/lod.js";

test("tunnel mouths face each other while treads keep their travel direction", () => {
  for (const kind of ["underground-belt","linked-belt"]) {
    for (const dir of [0,4,8,12]) {
      assert.equal(artDirection(kind,dir,{out:0}),dir);
      assert.equal(artDirection(kind,dir,{out:1}),(dir^8)+1);
      assert.equal(artDirection(kind,dir,{out:true,preview:true}),(dir^8)+1);
      assert.equal(artDirection("belt-bed",dir+2,{out:1}),dir+2);
    }
  }
});

test("rectangular buildings need their own first-frame direction even with north cached", () => {
  lod.connect(()=>{});
  const id="steam-engine", map={near:true,camera:{px:60},dpr:1};
  const north={id,dir:0,tier:0,step:0,count:1,density:16,keys:"000044448888cccc"};
  lod.cache.set("0:0:0:"+id,north);
  for (const dir of [4,8,12]) {
    lod.begin(map);
    const draw=()=>lod.pose(id,dir,1,"generator",{preview:true},null,15,undefined,true);
    assert.equal(draw(),undefined);
    const req=lod.plan([...lod.views.values()]);
    assert.equal(req.dir,dir);
    assert.equal(req.tier,0);
    lod.drawing=false;
    assert.equal(draw(),undefined);
    lod.cache.set(req.key,{...north,dir});
    lod.begin(map);
    assert.equal(draw().dir,dir);
  }
  lod.begin(map);
  assert.equal(lod.pose(id,4,0,"generator")?.dir,4);
  lod.cache.clear();
  lod.stop();
});

test("eight turns share four belt animations and never borrow the default direction",()=>{
  const id="fast-transport-belt";
  lod.connect(()=>{});
  lod.headroom=Infinity;
  const map={near:true,camera:{px:60},dpr:1};
  for (let tier=0;tier<=2;tier++) {
    lod.begin(map);
    lod.detail=tier;
    for(const dir of [5,6,8,11]) {
      lod.cache.set([dir,tier,0,id].join(":"),{id,dir,tier,step:0,count:1,density:16*2**tier});
    }
    for(const [bend,expected] of [[-1,[22,8,11,21]],[1,[6,5,27,24]]]) {
      for(let i=0;i<4;i++) {
        assert.equal(artDirection("transport-belt",4*i,{bend}),expected[i]);
        const p=lod.pose(id,4*i,0,"transport-belt",{bend});
        assert.equal(p.dir,expected[i]&15);
        assert.equal(p.tier,tier);
      }
    }
    assert.equal(lod.views.size,4);
  }
  lod.cache.clear();
  lod.stop();
});

test("an idle map finishes an approved texture tier without authorizing a new one",()=>{
  lod.connect(()=>{});
  const map={near:true,ready:true,camera:{px:100},dpr:1};
  const id="straight-rail";
  lod.cache.set("0:0:0:"+id,{id,dir:0,tier:0,step:0,count:1,density:16,bytes:1024});
  lod.bytesInUse=1024;
  lod.headroom=Infinity;
  lod.detail=1;
  lod.begin(map);
  lod.pose(id,0,0,id);
  lod.headroom=0;
  lod.detail=2;
  lod.begin(map);
  lod.pose(id,0,0,id);
  const views=[...lod.views.values()];
  assert.equal(views[0].texture,1);
  assert.equal(lod.plan(views).tier,1);
  lod.blocked=Infinity;
  assert.equal(lod.plan(views),undefined);
  lod.cache.clear();
  lod.stop();
});

test("first visible rail shape keeps its own lighting at all three levels",()=>{
  lod.connect(()=>{});
  const map={near:true,camera:{px:60},dpr:1};
  lod.headroom=Infinity;
  for (const prefix of ["","elevated-"]) {
    for (const kind of ["curved-rail-a","curved-rail-b","straight-rail","half-diagonal-rail"]) {
      const id=prefix+kind;
      for (let dir=0;dir<(kind.startsWith("curved")?16:8);dir+=2) {
        assert.equal(artDirection(id,dir),dir);
        lod.begin(map);
        lod.pose(id,dir,0,id);
        const first=lod.plan([...lod.views.values()]);
        assert.equal(first.dir,dir);
        assert.equal(first.tier,0);
        for(let tier=0;tier<=2;tier++){
          lod.cache.set([dir,tier,0,id].join(":"),{id,tier,dir,step:0,count:1,density:16*2**tier});
          lod.detail=tier;
          lod.begin(map);
          const pose=lod.pose(id,dir,0,id);
          assert.equal(pose.dir,dir);
          assert.equal(pose.tier,tier);
        }
      }
    }
  }
  lod.cache.clear();
  lod.stop();
});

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
  lod.threshold=100;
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
