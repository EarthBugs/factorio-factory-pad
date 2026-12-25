import {createSocket} from "node:dgram";
import {setup,assert,delay,fixture,shot} from "./support.mjs";
const scene=await fixture(),port=Number(process.env.FP_GAME_PORT);
assert(scene.lod>200 && scene.seed && port && port!==34871);
function trigger(command) {
  const socket=createSocket("udp4");
  socket.send(Buffer.from("PAD-TEST-"+command+":"+scene.seed),port,"127.0.0.1",()=>socket.close());
}
trigger("WARN");
const app=await setup();
try {
  const page=await app.browser.newPage({viewport:{width:1260,height:720},hasTouch:true,isMobile:true});
  page.on("pageerror",e=>{throw e});
  await page.addInitScript(()=>localStorage.setItem("factorypad-alt","on"));
  await page.goto(app.url);
  await page.evaluate(async()=>{
    const {MapView}=await import("./atlas.js");
    const paint=MapView.prototype.draw;
    MapView.prototype.draw=function(){
      window.view=this;
      window.marks=[];
      const g=this.g,draw=g.drawImage;
      g.drawImage=function(image,...args){
        if (image.width===64) for (const [code,canvas] of view.warningIcons) {
          if (image===canvas && Math.abs(args[1]-360)<98) marks.push([code,canvas.dataset.source,...args]);
        }
        return draw.call(this,image,...args);
      };
      try {paint.call(this)} finally {g.drawImage=draw}
    };
  });
  await page.fill("#code",app.code);
  await page.tap("#join");
  await page.waitForFunction(()=>window.view?.ready);
  await page.evaluate(()=>{Object.assign(view.camera,{x:1.5,y:-35.5,px:42});view.moved()});
  await delay(3200);
  const report=async()=>page.evaluate(()=>({marks,alt:view.alt,near:view.near,ready:view.lod.ready}));
  const a=await report();
  console.log("game",(await fixture()).warnings,"map",a);
  await shot(page,"lod-warnings");
  assert(a.ready && a.near);
  for (const code of [1,2,3,6,10]) assert(a.marks.some(([kind,src])=>kind===code && src==="game"),"missing "+code);
  assert(a.marks.some(([kind])=>kind===15));
  await page.tap('button[data-do="alt"]:visible');
  await delay(900);
  const b=await report();
  console.log("ALT toggled",b);
  await shot(page,"lod-warnings-toggle");
  assert.notEqual(a.alt,b.alt);
  assert.notEqual(a.marks.find(m=>m[0]===1)[2],b.marks.find(m=>m[0]===1)[2]);
  trigger("SUPPLY");
  await page.waitForFunction(()=>!marks.some(m=>m[0]===6) && marks.some(m=>m[0]===1),null,{timeout:4800});
  for(let n=0;n<16 && (await fixture()).warnings[3][0]==="no_ammo";n++) await delay(100);
  const turret=(await fixture()).warnings[3];
  assert.notEqual(turret[0],"no_ammo");
  console.log("resolved turret",turret);
  for (const [x,status] of [[-9.5,"not_plugged_in_electric_network"],[-4.5,"no_power"]]) {
    const point=await page.evaluate(x=>{
      const p=view.pixel(x,-35.5),box=view.canvas.getBoundingClientRect();
      return {x:box.left+p.x,y:box.top+p.y};
    },x);
    await page.touchscreen.tap(point.x,point.y);
    const label=page.locator("#station .machineStatus:visible");
    await label.waitFor({timeout:4000});
    console.log("drawer",await label.innerText());
    assert.equal(await label.getAttribute("data-status"),status);
    await page.tap("#station .closeStation");
    await delay(360);
  }
  await page.evaluate(()=>{view.camera.px=8;view.moved()});
  await delay(850);
  const chart=await report();
  assert(!chart.near && !chart.marks.length);
} finally {await app.stop()}
