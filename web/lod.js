// A slot is a shared prototype, direction, image size and original timeline
// index. No entity position, animation quality or display scale in the key.
const MiB = 1024 * 1024;
const levels = [2, 4, 8, 16, 30];
const now = () => performance.now();
// Low nibble selects the game sheet. Mirror bits are canvas transforms only,
// so both hands use one network request, decoded bitmap and animation clock.
const X=16;
const cliffs={
  north_to_south:0,west_to_east:1,east_to_west:2,south_to_north:3,
  west_to_north:4,north_to_east:5,east_to_south:6,south_to_west:7,
  west_to_south:8,north_to_west:9,east_to_north:10,south_to_east:11,
  west_to_none:12,none_to_east:12|X,east_to_none:13,none_to_west:13|X,
  north_to_none:14,none_to_north:14|X,south_to_none:15,none_to_south:15|X
};
const immediate=/^(?:(?:legacy-|elevated-)?(?:straight-rail|half-diagonal-rail|curved-rail(?:-a|-b)?)|rail-ramp|transport-belt|underground-belt|linked-belt|splitter|belt-bed|cliff)$/;
export function artDirection(kind, dir, meta) {
  const d = (dir >> 2) & 3;
  if (kind === "transport-belt")
    return meta?.bend < 0 ? [6|X,8,11,5|X][d] : meta?.bend > 0 ? [6,5,11|X,8|X][d] : d;
  // Rails are lit differently on opposite sides. Always use the game's
  // actual direction sheet, including during the first low-res pass.
  if (kind.endsWith("straight-rail") || kind.endsWith("half-diagonal-rail")) return dir&6;
  if (kind.includes("curved-rail-")) return dir&14;
  if (kind==="cliff") return cliffs[meta?.cliff?.replaceAll("-","_")] ?? 0;
  if (kind==="tree" || kind==="plant") return meta?.tree ?? 0;
  if (kind === "pipe") return meta?.mask || 0;
  // Output hoods are indexed by the buried side, opposite belt travel.
  // Keep the bed and cargo in the original travel direction.
  if (kind === "underground-belt" || kind === "linked-belt")
    return meta?.out ? ((d + 2) % 4) * 4 + 1 : d * 4;
  if (kind.startsWith("loader")) return d*4 + (meta?.out ? 1 : 0);
  if (meta?.angle != null && (kind === "locomotive" || kind.endsWith("-wagon") || kind.endsWith("-robot")))
    return Math.round(meta.angle * 16) & 15;
  return dir & 15;
}
function distance(value, previous, edges) {
  while (previous < edges.length && value > edges[previous]) previous++;
  while (previous && value < edges[previous-1] * .86) previous--;
  return previous;
}
// Power-of-two subdivision reuses every sparse sample at the next level.
// The phase always comes from the original clock, even after a pause.
function samples(pose, level) {
  if (pose.count < 2) return 1;
  if (level<=0) return 2;
  const wanted = levels[level] * pose.count / pose.rate;
  return Math.min(pose.count, 64, 2 ** Math.max(1, Math.round(Math.log2(wanted))));
}
const index = (pose,n,i) => Math.floor(i * pose.count / n);
const slot = (id,dir,tier,step=0) => ({id,dir,tier,step,key: [dir,tier,step,id].join(":")});
class MapArt {
  constructor() {
    this.threshold=80;
    this.warned=false;
    this.limit = (navigator.deviceMemory <= 4 ? 24 : 48) * MiB;
    this.page = 1500000000;
    this.connect();
  }
  connect(send) {
    this.stop();
    clearTimeout(this.gc);
    this.gc=null;
    for (const p of this.cache?.values() || []) p.image.close?.();
    this.cache = new Map();
    this.blobs = new Map();
    this.failed = new Set();
    this.send = send;
    this.bytes = this.blobBytes = this.webp = this.png = this.evicted = 0;
    this.detail = this.speed = this.size = this.rate = 0;
    this.panUntil = this.blocked = this.lastChange = 0;
    this.history = [];
    this.timing = [];
    this.ready = this.pngOnly = false;
  }
  stop() {
    this.primed=false;
    this.views=null;
    this.previous=null;
    this.headroom=0;
    this.history=[];
    this.renderFps=0;
    this.ready=false;
    this.qualification=0;
    clearTimeout(this.timer);
    clearTimeout(this.job?.timer);
    this.job = this.map = null;
    this.drawing = false;
    if (this.cache?.size && !this.gc) this.collectLater();
    this.hud?.remove();
    this.hud = null;
  }
  move() { this.panUntil = now() + 110; this.qualification=0; }
  setThreshold(percent) {
    if (!Number.isFinite(percent) || percent<50 || percent>200) return;
    this.threshold=percent;
    this.rate=0;
    this.resetDistance=true;
    this.qualification=0;
    this.map?.invalidate();
  }
  begin(map) {
    this.map = map;
    this.burst=0;
    this.time = now();
    this.drawing = true;
    this.previous=this.views;
    this.views = new Map();
    this.fps = this.tier = 0;
    this.due = Infinity;
    // Use pixels in the actual backing canvas, including the render scale
    // chosen on high-DPI devices. Art with an 80px cap can be undersampled
    // before a small building reaches the usual 16px/tile boundary.
    this.pixels=map.near ? map.camera.px*map.dpr*100/this.threshold : 0;
    this.rate = distance(this.pixels,this.rate,[16,24,32,48]);
    this.texture=0;
    this.needDetail=false;
    this.canRise=this.time<this.headroom && this.time>=this.blocked;
    this.animation = Math.min(this.rate,this.speed);
  }
  // During drawing even hundreds of copies of a machine share one choice.
  pose(id, dir=0, flags=0, kind="", meta, g, area=1, direction=artDirection(kind,dir,meta), rectangular=false) {
    if (!this.send || !id) return;
    const v = direction & 15;
    const exact = rectangular || immediate.test(kind);
    const signal=kind==="rail-signal" || kind==="rail-chain-signal";
    const state=signal ? (kind==="rail-signal" ? {yellow:1,red:2} : {yellow:1,green:2,blue:3})[meta?.signal]||0 : 0;
    const moving = this.map?.near && !signal && !meta?.preview && kind!=="roboport" && kind!=="logistic-container" && !(flags & (1|8|16)) &&
      ((flags & 4) || kind === "transport-belt" || kind === "splitter" || kind==="belt-bed" || kind === "radar");
    const key = v+":"+state+":"+id;
    // A dragged blueprint also paints between full map paints. Preserve
    // the selected direction and size, and register newly visible parts.
    if (!this.drawing) {
      const previous=this.views?.get(key);
      if (!previous && this.map?.active) this.map.invalidate();
      return previous?.top || this.cache.get(slot(id,exact ? v : 0,0).key);
    }
    let view = this.views.get(key);
    if (!view) {
      const base = slot(id,exact ? v : 0,0);
      const initial = this.cache.get(base.key);
      const angle = exact ? v : parseInt(initial?.keys?.[v] || "0",16);
      const entry = slot(id,angle,0,state<(initial?.count||1) ? state : 0);
      let still = this.cache.get(entry.key) || initial;
      if (initial && still===initial && angle && (kind==="locomotive" || kind.endsWith("-wagon"))) {
        for (let delta=1;delta<=8;delta++) {
          const nearest=this.cache.get(slot(id,(angle+delta)&15,0).key) ||
            this.cache.get(slot(id,(angle-delta)&15,0).key);
          if (nearest) { still=nearest; break; }
        }
      }
      if (initial) initial.last = this.time;
      if (still) still.last = this.time;
      let top = still;
      let size=0,texture=0;
      const prior=this.previous?.get(key);
      if (still?.dir === angle && still.step===entry.step) {
        const middle=this.cache.get(slot(id,angle,1,entry.step).key);
        const density=still.density;
        size=distance(this.pixels,this.resetDistance ? 0 : prior?.texture||0,[density,middle?.density || density*2]);
        texture=Math.min(size,this.detail,this.canRise ? 2 : prior?.texture||0);
        this.texture=Math.max(this.texture,texture);
        for (let t=1;t<=texture;t++) {
          const higher = this.cache.get(slot(id,angle,t,entry.step).key);
          if (higher) top = higher;
        }
        top.last = this.time;
        if (texture<size) this.needDetail=true;
        this.tier = Math.max(this.tier,top.tier);
      }
      const animation=Math.min(this.animation,this.canRise ? 4 : prior?.animation||0);
      view = {base, entry, top, size, texture, animation, priority:area, moving:false, checks:0};
      this.views.set(key,view);
    }
    if (g && view.priority < area * 1.9 && view.checks++<12) {
      const m = g.getTransform(), c = this.map.canvas;
      const radius = Math.abs(m.e/c.width-.5)+Math.abs(m.f/c.height-.5);
      view.priority = Math.max(view.priority, area * (2-Math.min(1,radius)));
    }
    if (!view.top || view.top.count<2 || view.top.dir!==view.entry.dir) return view.top;
    if (kind==="roboport" && this.map.near && !(flags&1) && !meta?.preview) {
      view.hatch=true;
      if (!view.warm) {
        view.warm=true;
        const p=view.top;
        for(let i=1,n=2**Math.min(view.animation,3);i<=n;i++) {
          const f=this.cache.get(slot(id,p.dir,p.tier,Math.round(i*(p.count-1)/n)).key);
          if (f) f.last=this.time;
        }
      }
      const t=meta?.hatch||0;
      if (!t) return view.top;
      this.due=Math.min(this.due,view.animation>=3 ? 33 : 75);
      const p=view.top;
      // The same prototype can have open and closed bays in one paint.
      for (let divisions=2**Math.min(view.animation,3);divisions>=1;divisions/=2) {
        const step=Math.round(Math.round(t*divisions)*(p.count-1)/divisions);
        const frame=this.cache.get(slot(id,p.dir,p.tier,step).key);
        if (frame) {frame.last=this.time;return frame;}
      }
      return p;
    }
    if (!moving) return view.top;
    if (!view.moving) {
      view.moving = true;
      view.current = this.chooseFrame(view);
    }
    return view.current;
  }
  chooseFrame(view) {
    const top = view.top;
    // Keep the two tiny frames resident even while HD is playing. They are
    // also the fallback while the next resolution only has its still.
    const low = this.cache.get(view.entry.key);
    const second = this.cache.get(slot(top.id,top.dir,0,Math.floor(top.count/2)).key);
    if (second) second.last=this.time;
    for (let level=view.animation;level>=-1;level--) {
      const p=level<0 ? low : top;
      if (!p || (level<0 && !top.tier)) break;
      const n = samples(p,level);
      if (n<2) continue;
      let fps = n*p.rate/p.count;
      if (n===2) {
        // Skip whole cycles plus half a cycle. Sampling at an arbitrary
        // fixed interval could hit the very same pose on every refresh.
        const cap=this.speed ? levels[Math.max(0,level)] : .8;
        fps/=1+2*Math.max(0,Math.ceil((fps/cap-1)/2));
      }
      const phase=this.time*.001*fps;
      let visible = p;
      const at = Math.floor(phase)%n;
      let i=1;
      for (;i<n;i++) {
        const image = this.cache.get(slot(p.id,p.dir,p.tier,index(p,n,i)).key);
        if (!image) break;
        image.last = this.time;
        if (i===at) visible = image;
      }
      if (i===n) {
        this.fps = Math.max(this.fps, fps);
        this.due = Math.min(this.due,1000*(1-phase%1)/fps);
        return visible;
      }
    }
    return top;
  }
  missing(req) { return !this.cache.has(req.key) && !this.failed.has(req.key); }
  plan(views) {
    // Only zero-direction requests may use the launcher's six-ID batch.
    // Visible track and belt shapes are also mandatory for first paint.
    this.ready = false;
    const batch=new Map();
    for (const v of views) if (this.missing(v.base)) {
      if (v.base.dir) {
        if (!batch.size) return v.base;
        break;
      }
      if (this.blobs.has(v.base.key)) return v.base;
      batch.set(v.base.id,v.base);
      if (batch.size===6) break;
    }
    if (batch.size) {
      const first=batch.values().next().value;
      first.ids=[...batch.keys()];
      return first;
    }
    if (!this.map.ready || (!this.primed && this.map.receiving)) return;
    this.primed=true;
    this.ready = true;
    for (const v of views) if (v.top && this.missing(v.entry)) return v.entry;
    const room = this.limit - this.bytesInUse;
    // A second small frame is part of the working-state indication, even
    // under sustained load. Never block the viewport's initial stills.
    for (const {entry,moving,hatch} of views) if (moving || hatch) {
      const p=this.cache.get(entry.key);
      if (!p || p.bytes>room) continue;
      const req=slot(p.id,p.dir,0,hatch ? p.count-1 : Math.floor(p.count/2));
      if (this.missing(req)) return req;
    }
    if (this.time < this.panUntil || this.time < this.blocked) {
      this.due = Math.min(this.due, Math.max(this.panUntil,this.blocked)-this.time+1);
      return;
    }
    // Approval is per visible pose and tier, not per HTTP round trip.
    // Finish the approved stills even when a quiet map stops sampling.
    // Sustained slow frames still block the queue above.
    for (let t=1;t<=this.texture;t++) for (const {top:p,entry,texture} of views) {
      if (!p || t>texture || p.dir!==entry.dir || p.step!==entry.step || p.tier>=t) continue;
      if (p.bytes*4**(t-p.tier)>room) continue;
      const next = slot(p.id,p.dir,t,p.step);
      if (this.missing(next)) return next;
    }
    // An animated belt or machine still draws its tiny fallback until
    // a second frame at the approved size is ready. Complete that pair
    // without requiring another FPS qualification for the same texture.
    for (const {top:p,moving} of views) if (moving && p.tier && p.bytes<=room) {
      const pair=slot(p.id,p.dir,p.tier,Math.floor(p.count/2));
      if (this.missing(pair)) return pair;
    }
    if (!this.canRise) return;
    for (let level=0;level<=this.animation;level++) for (const {top:p,moving,animation,hatch} of views) {
      if (animation<level) continue;
      if (hatch && level<=3) {
        const n=2**level;
        for (let i=1;i<=n;i+=2) {
          const req=slot(p.id,p.dir,p.tier,Math.round(i*(p.count-1)/n));
          if (this.missing(req) && p.bytes<=room) return req;
        }
      }
      if (!moving) continue;
      const n=samples(p,level);
      if (n<=1 || n*p.bytes>this.limit*.5) continue;
      let needed=0, first;
      for (let i=1;i<n;i++) {
        const req = slot(p.id,p.dir,p.tier,index(p,n,i));
        const cached = this.cache.get(req.key);
        if (!cached && !first && !this.failed.has(req.key)) first = req;
        if (cached?.last!==this.time) needed+=p.bytes;
      }
      if (first && needed<=room) return first;
    }
  }
  // Take one sample per actual paint. The next compositor callback captures
  // long raster/decode work, not the intentional delay to the next animation.
  measure(map,stamp) {
    const started = this.time;
    const cpu=now()-started;
    const loaded=this.ready;
    requestAnimationFrame(next=>{
      if (this.map!==map || !map.active || document.hidden) return;
      // rAF timestamps use the compositor clock. Callback dispatch overhead
      // must not turn every 60 Hz refresh into a 17-18 ms "miss".
      const elapsed = Math.max(next-stamp,cpu);
      if (elapsed<=0 || elapsed>1000) return;
      this.timing.push(elapsed);
      if (this.timing.length>120) this.timing.shift();
      this.history.push({at:started,ms:elapsed,loaded});
      this.history = this.history.filter(x=>x.at>=started-1100);
      const recent = this.history.filter(x=>x.at>=started-390 && x.at>this.lastChange);
      const active=this.history.filter(x=>x.loaded && x.at>=started-600);
      const average=active.reduce((sum,s)=>sum+s.ms,0)/active.length;
      // A single missed refresh on a 60 Hz desktop used to invalidate the
      // whole window. Keep real FPS for diagnostics and downshifts, but
      // tolerate isolated missed vsyncs when qualifying the next tier.
      const regular=active.filter(s=>s.ms<25);
      const stable=regular.length>=active.length*.9 &&
        regular.reduce((sum,s)=>sum+s.ms,0)<=regular.length*(1000/60+.02);
      if (elapsed>34 || !stable) this.headroom=0;
      // Very slow devices may produce fewer than five paints in 600 ms.
      if (active.length>=3 || (active.length>=2 && average>=200)) {
        this.renderFps=1000/average;
        if (!this.warned && loaded && average>1000/30+.02 && started-active[0].at>=250) {
          this.warned=true;
          map.onSlow?.();
        }
      }
      const bad = recent.filter(x=>x.ms>34).length;
      const stalled=this.history.filter(x=>x.at>this.lastChange).slice(-3);
      if ((stalled.length===3 && stalled.every(s=>s.ms>=100)) ||
          (recent.length>=5 && (bad>=recent.length*.3 || recent.reduce((a,b)=>a+b.ms,0)>recent.length*28))) {
        this.blocked=started+1150;
        if (this.speed) this.speed=Math.max(0,this.speed-2);
        else if (this.detail) this.detail--;
        this.lastChange=started;
        this.headroom=0;
        map.invalidate();
        return;
      }
      // 0.02 ms accommodates timestamp rounding and nominal 59.94 Hz panels.
      if (!loaded || !this.ready || this.blocked>started || active.length<9 || started-active[0].at<250 ||
          !stable || active.some(s=>s.ms>34)) return;
      const resumed=this.headroom<=started;
      this.headroom=started+700;
      if (started-this.lastChange<300) {if (resumed) map.invalidate();return;}
      if (this.detail<2 || this.speed<4) {
        this.speed=Math.min(4,this.speed+1);
        this.detail=Math.min(2,this.detail+1);
        this.lastChange=started;
        map.invalidate();
      } else if (resumed) map.invalidate();
    });
  }
  end(stamp) {
    this.drawing=false;
    this.resetDistance=false;
    const map=this.map;
    if (!map || !this.send) return;
    const views=[...this.views.values()].sort((a,b)=>b.priority-a.priority);
    this.bytesInUse=0;
    for (const item of this.cache.values()) if (item.last===this.time) this.bytesInUse+=item.bytes;
    const next=this.plan(views);
    if (this.job && this.job.key!==next?.key && !this.job.decoding &&
        !views.some(v=>v.base.key===this.job.key || v.entry.key===this.job.key) &&
        (!this.job.ids || !views.some(v=>this.job.ids.includes(v.base.id)))) {
      clearTimeout(this.job.timer);
      this.job=null;
    }
    if (!this.job && next) this.start(next);
    const qualify = this.ready && (this.needDetail ||
      views.some(v=>v.moving && (!this.speed || this.rate>v.animation)));
    if (this.panUntil>this.time || this.fps || this.job || qualify) this.measure(map,stamp || this.time);
    // A visible, active animation can request a short qualification burst.
    // A purely static map waits for a real paint (input or arriving art).
    if (!qualify || next || this.job) this.qualification=0;
    else if (!this.qualification) this.qualification=this.time;
    if (qualify && this.time>=this.blocked && (!this.qualification || this.time-this.qualification<3500))
      this.due=Math.min(this.due,16);
    clearTimeout(this.timer);
    if (Number.isFinite(this.due))
      this.timer=setTimeout(()=>{ if (map.active) map.invalidate(); },Math.max(1,this.due-9));
    if (this.cache.size && !this.gc) this.collectLater();
    if (location.search.includes("lod=1")) this.show();
  }
  start(req) {
    req.attempts=0;
    this.job=req;
    const packed=this.blobs.get(req.key);
    if (packed) this.decode(req,packed);
    else this.ask(req);
  }
  ask(req) {
    if (this.job!==req) return;
    req.page=++this.page;
    req.attempts++;
    this.send({type:"icons",mode:"sprite",ids:req.ids || [req.id],page:req.page,
      steps:(req.step*16+req.dir)*4+req.tier,code:this.pngOnly?"png":"webp"});
    req.timer=setTimeout(()=>this.receive(req.page,null,true),2200);
  }
  receive(page,frame,retry,more) {
    const req=this.job;
    if (!req || page!==req.page || req.decoding) return;
    clearTimeout(req.timer);
    if (retry && req.attempts<42) {
      req.timer=setTimeout(()=>this.ask(req),Math.min(100,req.attempts<=3 ? 3*req.attempts : 7*req.attempts));
      return;
    }
    if (req.ids && Array.isArray(more)) {
      for (let i=1;i<req.ids.length;i++) {
        const packed=this.pack(more[i-1]);
        if (packed) this.keep(slot(req.ids[i],0,0).key,packed);
      }
    }
    const packed=this.pack(frame);
    if (packed) this.decode(req,packed);
    else this.finish(req);
  }
  pack(frame) {
    const type=frame?.webp ? "webp":"png", data=frame?.[type];
    if (!data || data.length>600000 || ![frame.x,frame.y,frame.w,frame.h].every(Number.isFinite))
      return;
    try {
      const blob=new Blob([Uint8Array.from(atob(data),ch=>ch.charCodeAt(0))],{type:"image/"+type});
      const {x,y,w,h,icon,keys,count,rate}=frame;
      this[type]++;
      return {blob,x,y,w,h,icon,keys,count:count||1,rate:rate||60};
    } catch { return; }
  }
  keep(key,packed) {
    if (this.blobs.has(key)) return;
    this.blobs.set(key,packed);
    this.blobBytes+=packed.blob.size;
    while (this.blobBytes>16*MiB) {
      const old=this.blobs.keys().next().value;
      this.blobBytes-=this.blobs.get(old).blob.size;
      this.blobs.delete(old);
    }
  }
  async decode(req,packed) {
    req.decoding=true;
    let image;
    try {
      if (typeof createImageBitmap==="function") image=await createImageBitmap(packed.blob);
      else {
        image=new Image();
        const url=URL.createObjectURL(packed.blob);
        try { image.src=url; await image.decode(); } finally { URL.revokeObjectURL(url); }
      }
    } catch {
      if (this.job!==req) return;
      image=null;
      if (packed.blob.type==="image/webp" && !req.retried) {
        req.retried=true;
        req.ids=null;
        if (this.blobs.delete(req.key)) this.blobBytes-=packed.blob.size;
        req.decoding=false;
        req.attempts=0;
        this.pngOnly=true;
        return this.ask(req);
      }
    }
    if (this.job!==req) { image?.close?.(); return; }
    this.finish(req,image,packed);
  }
  finish(req,image,packed) {
    this.job=null;
    if (image) {
      const {blob,...meta}=packed;
      this.keep(req.key,packed);
      const bytes=image.width*image.height*4;
      const density=32*Math.sqrt(image.width*image.height/(meta.w*meta.h));
      this.cache.set(req.key,{...meta,id:req.id,dir:req.dir,tier:req.tier,image,bytes,density,last:now(),step:req.step});
      this.bytes+=bytes;
      this.collect();
    } else this.failed.add(req.key);
    if (this.map?.active) this.map.invalidate();
    // Drain at most three small, already transferred stills per paint. Do
    // not start speculative high resolution decodes or another network batch.
    if (this.map?.active && req.tier+req.dir+req.step===0 && ++this.burst<3) {
      for (const {base} of this.views.values()) {
        if (this.missing(base) && this.blobs.has(base.key)) {
          this.start(base);
          break;
        }
      }
    }
  }
  collectLater() {
    this.gc=setTimeout(()=>{
      this.gc=null;
      this.collect();
      if ([...this.cache.values()].some(p=>!this.map || p.last!==this.time)) this.collectLater();
      if (this.hud) this.show();
    },800);
  }
  collect() {
    const t=now();
    const list=this.bytes>this.limit ? [...this.cache].sort((a,b)=>a[1].last-b[1].last) : this.cache;
    for (const [key,p] of list) {
      if (this.map && p.last===this.time) continue;
      if (this.bytes<=this.limit && t-p.last<(p.step || p.tier ? 1500 : 10000)) continue;
      this.bytes-=p.bytes;
      this.cache.delete(key);
      p.image.close?.();
      this.evicted++;
    }
  }
  stats() {
    const all=[...this.cache.values()];
    const times=this.timing.slice().sort((a,b)=>a-b);
    return {ready:this.ready,count:all.length,bytes:this.bytes,large:all.filter(p=>p.tier).length,
      extraFrames:all.filter(p=>p.step).length,
      p95:+(times[Math.floor(times.length*.95)]||0).toFixed(1),slow:times.filter(t=>t>34).length,paints:times.length,
      tier:this.tier,fps:+this.fps.toFixed(1),renderFps:Math.round(this.renderFps),webp:this.webp,png:this.png,failed:this.failed.size,
      detail:this.detail,speed:this.speed,loading:!!this.job,evicted:this.evicted};
  }
  show() {
    if (!this.hud) {
      this.hud=document.createElement("output");
      this.hud.style.cssText="position:fixed;z-index:100;top:13%;left:12%;background:#181818d9;color:#fff2cf;font:13px monospace;padding:5px;pointer-events:none";
      document.body.append(this.hud);
    }
    const a=this.stats();
    this.hud.style.whiteSpace="pre-line";
    this.hud.textContent="LOD "+a.tier+" · "+a.fps+" fps · "+(a.bytes/MiB).toFixed(1)+" MiB"+(a.loading?" ↓":"")+
      "\n"+a.renderFps+" FPS · P95 "+a.p95+" ms · >34 ms "+a.slow+"/"+a.paints;
  }
}
export const lod = new MapArt();
