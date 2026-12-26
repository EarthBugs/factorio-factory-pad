// Exercise the real draw path and local sprite sheets on the isolated LOD map.
import {setup, fixture, assert, frame} from "./support.mjs";
const scene = await fixture();
assert(scene.lod > 200 && process.env.FP_GAME_PORT === "34885");
const app = await setup();
try {
  const page = await app.browser.newPage({viewport:{width:1000,height:580},hasTouch:true});
  await page.goto(app.url);
  await page.evaluate(async () => {
    const {lod} = await import("./lod.js");
    const {object} = await import("./atlas.js");
    const end = lod.end;
    lod.end = function(stamp) {
      const map = this.map;
      if (!map.ready) return end.call(this,stamp);
      const g = map.g;
      this.views.clear();
      // Exercise all tiers without depending on the test machine's refresh rate.
      this.canRise = true;
      this.blocked = 0;
      this.detail = window.target || 0;
      this.pixels = 160;
      g.save();
      g.setTransform(1,0,0,1,0,0);
      g.fillStyle = "#514b40";
      g.fillRect(0,0,g.canvas.width,g.canvas.height);
      g.scale(g.canvas.width/800,g.canvas.height/480);
      const machine = ["steam-engine","generator",3,5,{still:true}];
      const belt = ["fast-underground-belt","underground-belt",1,1,{still:true}];
      function draw(pr,x,y,d,meta) {
        g.save();
        g.translate(x,y);
        if (pr===belt) g.scale(2,2);
        object(g,pr,d,0,0,meta);
        g.restore();
      }
      for (const d of [0,4,8,12]) {
        const x = 100 + 50*d;
        draw(machine,x,135,d);
        const dx = Math.round(Math.sin(d*Math.PI/8))*52;
        const dy = -Math.round(Math.cos(d*Math.PI/8))*52;
        draw(belt,x-dx,360-dy,d,{out:0});
        draw(belt,x+dx,360+dy,d,{out:1});
      }
      const entries = [...this.views.values()];
      window.baseDirs = entries.filter(v=>v.base.id==="steam-engine").map(v=>v.base.dir);
      window.complete = entries.length===16 && entries.every(v=>v.top && !v.top.icon && v.top.dir===v.base.dir && v.top.tier===this.detail);
      if (window.complete) window.horizontal = entries.filter(v=>v.base.id==="steam-engine").map(v=>v.top.w>v.top.h);
      g.restore();
      end.call(this,stamp);
      if (!window.complete) map.invalidate();
    };
  });
  await page.fill("#code", app.code);
  await page.click("#join");
  await page.waitForFunction(()=>window.baseDirs);
  assert.deepEqual(await page.evaluate(()=>window.baseDirs),[0,4,8,12]);
  await page.waitForFunction(()=>window.complete,null,{timeout:20000});
  await frame(page,"lod-orientation");
  assert.deepEqual(await page.evaluate(()=>window.horizontal),[false,true,false,true]);
  for(const tier of [1,2]) {
    await page.evaluate(async t=>{
      window.target=t;
      window.complete=false;
      (await import("./lod.js")).lod.map.invalidate();
    },tier);
    await page.waitForFunction(()=>window.complete,null,{timeout:20000});
    assert.deepEqual(await page.evaluate(()=>window.horizontal),[false,true,false,true]);
    await frame(page,"lod-orientation-"+tier);
  }
  console.log("PASS four first-paint footprints and eight tunnel hoods with four moving beds");
} finally { await app.stop(); }
