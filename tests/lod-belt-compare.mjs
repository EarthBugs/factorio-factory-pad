// Browser-only visual check. Read frame zero from the running isolated game,
// pin both columns to the same tier and anchor, change only the bend source.
import {setup,fixture,assert,frame} from "./support.mjs";
const scene=await fixture();
assert(scene.lod>200 && process.env.FP_GAME_PORT==="34885");
const app=await setup();
try {
  const page=await app.browser.newPage({viewport:{width:1218,height:740},hasTouch:true,isMobile:true});
  page.on("pageerror",e=>{throw e});
  await page.goto(app.url);
  await page.evaluate(async()=>{
    const {lod}=await import("./lod.js");
    const {MapView}=await import("./atlas.js");
    const paint=MapView.prototype.draw;
    MapView.prototype.draw=function(){window.view=this;paint.call(this)};
    const end=lod.end;
    const ids=["transport-belt","fast-transport-belt","express-transport-belt","turbo-transport-belt"];
    const columns=["游戏原图","镜像复用"];
    const labels=["普通","高速","极速","超高速"];
    lod.end=function(stamp){
      if (!window.compare) return end.call(this,stamp);
      const g=view.g;
      const get=(id,d)=>lod.pose(id,d,1,"belt-bed",null,null,1,d);
      const poses=ids.map(id=>[0,1,2,3,4,6,10,8,7,5,9,11].map(d=>get(id,d)));
      window.ok=poses.flat().every(p=>p?.tier===2 && !p.icon);
      g.save();
      g.scale(view.width/1160,view.height/740);
      const label=(s,x,y,n,color="#ffe2ab")=>{
        g.fillStyle=color;g.textAlign="center";g.textBaseline="middle";
        g.font="bold "+n+"px Microsoft YaHei, sans-serif";g.fillText(s,x,y);
      };
      function cell(p,x,y,size,mirror=false){
        if(!p)return;
        g.save();g.translate(x,y);g.scale((mirror?-1:1)*size/32,size/32);
        g.drawImage(p.image,p.x,p.y,p.w,p.h);
        g.restore();
      }
      const close=window.compare===1;
      g.fillStyle="#252425";g.fillRect(0,0,1160,72);
      for(let j=0;j<2;j++){
        const x=close?290+580*j:348+j*538;
        label(columns[j],x,37,29);
        if(close) {
          const size=204,at=x+94,y=514;
          const p=poses[1];
          cell(p[0],at,y-size,size);
          cell(p[1],at-size,y,size);
          cell(p[j?5:4],at,y,size,!!j);
        } else {
          for(let i=0;i<4;i++){
            const p=poses[i],y=156+166*i;
            for(let k=0;k<4;k++) cell(p[4+2*k+j],x+(k-1.5)*128,y,98,!!j);
          }
        }
      }
      g.fillStyle="#211f20";g.fillRect(close?578:610,72,4,668);
      if(!close){
        g.fillStyle="#302e2e";g.fillRect(0,72,85,668);
        for(let i=0;i<4;i++){
          label(labels[i],42,156+166*i,20);
          if(i){g.fillStyle="#211f20";g.fillRect(0,71+166*i,1160,2)}
        }
      }
      g.restore();
      end.call(this,stamp);
      if(!window.ok)view.invalidate();
    };
  });
  await page.fill("#code",app.code);
  await page.click("#join");
  await page.waitForFunction(()=>window.view?.ready);
  await page.evaluate(()=>{
    window.compare=1;
    Object.assign(view.camera,{x:-31,y:58,px:100});
    view.moved();
  });
  await page.waitForFunction(()=>window.ok,null,{timeout:45000});
  await frame(page,"belt-compare-joint");
  await page.evaluate(()=>{window.compare=2;view.draw()});
  await frame(page,"belt-compare-all");
} finally {await app.stop()}
