-- A draft only lives in this mod's local single-player session. It is never
-- stored in a save. Moving a preview cannot place or dismantle anything.
local Camera=require("camera")
local Ops=require("operations")
local Catalog=require("catalog")
local Selection=require("selection")
local Plans=require("plans")
local Draft={}
local Placement=require("placement")
local Guides=require("guides")
local serial,current,stroke=0,nil,nil
local hand={copy="copy-paste-tool",cut="cut-paste-tool",remove="deconstruction-planner",upgrade="upgrade-planner",blueprint="blueprint"}
local function fail(reason) return {error=reason} end
local function tile(pos) return {math.floor(pos.x/32),math.floor(pos.y/32)} end
local function visible(p,pos) return p.force.is_chunk_visible(p.surface,tile(pos)) end
function Draft.reset() current,stroke=nil,nil end
local function begin(p,mode,held)
  serial=serial%2147483646+1
  current={token=serial,mode=mode,held=held,dir=Ops.direction(),surface=p.surface_index,
    force=p.force_index,rows={},types={},parts={},lookup={},targets={}}
  return current
end

local function remember(d,name,kind,w,h,q,n,ghost)
  local key=kind.."\n"..name.."\n"..(q or "normal")
  local i=d.lookup[key]
  if not i then
    i=#d.types+1
    d.types[i]={name,kind,w,h}
    d.lookup[key]=i
    d.rows[i]={id=name,kind=kind,quality=q or "normal",count=0,ghosts=0}
  end
  local row=d.rows[i]
  row.count=row.count+n
  if ghost then row.ghosts=row.ghosts+n end
  return i
end

local function next_upgrade(e,pr)
  if e.type=="tile-ghost" or not pr.next_upgrade or e.to_be_upgraded() then return end
  return pr.next_upgrade.name
end

local function add(p,d,e)
  if not e.valid or not visible(p,e.position) or e.to_be_deconstructed() then return end
  local ghost=e.type=="entity-ghost" or e.type=="tile-ghost"
  if e.force~=p.force and not (e.force.name=="neutral" and (e.type=="tree" or e.type=="simple-entity")) then return end
  if e.type=="character" or e.type=="item-request-proxy" or e.type=="resource" or
     not e.prototype.selectable_in_game and not ghost then return end
  if not ghost and (not e.minable or e.prototype.has_flag("not-deconstructable")) then return end
  local key=e.unit_number or (e.name.."@"..e.position.x..","..e.position.y)
  if d.seen[key] then return end
  d.seen[key]=true
  local pr=ghost and e.ghost_prototype or e.prototype
  local isTile=e.type=="tile-ghost"
  local upgrade=e.force==p.force and next_upgrade(e,pr) or nil
  if d.mode=="upgrade" and not upgrade then return end
  local i=remember(d,pr.name,isTile and "tile" or pr.type,isTile and 1 or pr.tile_width,
    isTile and 1 or pr.tile_height,e.quality and e.quality.name,1,ghost)
  if upgrade and (d.mode=="upgrade" or d.mode=="select") then
    local row=d.rows[i]
    row.to=upgrade
    row.upgrades=(row.upgrades or 0)+1
  end
  d.targets[#d.targets+1]={entity=e,id=pr.name,x=e.position.x,y=e.position.y,
    force=e.force_index,quality=e.quality and e.quality.name,upgrade=upgrade}
  d.parts[#d.parts+1]={i,e.position.x,e.position.y,e.direction}
end

local function cursor(p)
  if p.is_cursor_blueprint() then return Catalog.selected_plan(p,p.cursor_record,p.cursor_stack) end
end
local function signature(stack)
  local entities=stack.get_blueprint_entities() or {}
  local tiles=stack.get_blueprint_tiles() or {}
  return helpers.table_to_json({entities,tiles,stack.blueprint_snap_to_grid or false,
    stack.blueprint_position_relative_to_grid or false,stack.blueprint_absolute_snapping}),entities,tiles
end
local function turn(x,y,d)
  if d==4 then return -y,x elseif d==8 then return -x,-y elseif d==12 then return y,-x end
  return x,y
end
local function shape(d,stack)
  if not stack or not stack.is_blueprint_setup() then return "paste" end
  if stack.get_blueprint_entity_count()>32768 then return "large" end
  local identity,items,tiles=signature(stack)
  if #items+#tiles>32768 then return "large" end
  d.identity=identity
  local x1,y1,x2,y2=math.huge,math.huge,-math.huge,-math.huge
  local function part(pr,name,kind,x,y,dir,w,h,q)
    local t=remember(d,name,kind,w,h,q,1,false)
    if pr and d.rows[t].count==1 then d.types[t][5]=Guides.describe(pr,q,true) end
    if dir%8==4 then w,h=h,w end
    x1,y1=math.min(x1,x-w/2),math.min(y1,y-h/2)
    x2,y2=math.max(x2,x+w/2),math.max(y2,y+h/2)
    d.parts[#d.parts+1]={t,x,y,dir}
    if pr and (pr.build_grid_size or 1)>1 then d.grid=math.max(d.grid or 1,pr.build_grid_size) end
  end
  local poles={}
  for i,v in ipairs(items) do
    local pr=prototypes.entity[v.name]
    if not pr then return "unsupported" end
    local heading=v.orientation and math.floor(v.orientation*16+.5)%16 or v.direction or 0
    part(pr,v.name,pr.type,v.position.x,v.position.y,heading,pr.tile_width,pr.tile_height,v.quality)
    d.parts[i][5]=Guides.override(v,d.dir,d.types[d.parts[i][1]][5])
    if pr.type=="electric-pole" and v.entity_number then poles[v.entity_number]=i end
  end
  -- Entity numbers need not be array indices. Keep copper separate from
  -- circuit wires, and send each saved span once even across preview pages.
  local copper=defines.wire_connector_id.pole_copper
  for _,i in pairs(poles) do
    for _,wire in ipairs(items[i].wires or {}) do
      local a,b=poles[wire[1]],poles[wire[3]]
      if a and b and a~=b and wire[2]==copper and wire[4]==copper then
        if b<a then a,b=b,a end
        local part=d.parts[a]
        local ext=part[5] or {}
        ext.copper=ext.copper or {}
        local found=false
        for _,endIndex in ipairs(ext.copper) do if endIndex==b then found=true;break end end
        if not found then ext.copper[#ext.copper+1]=b end
        part[5]=ext
      end
    end
  end
  for _,v in ipairs(tiles) do
    part(nil,v.name,"tile",v.position.x+.5,v.position.y+.5,0,1,1)
  end
  if #d.parts==0 then return "paste" end
  -- Blueprint entity coordinates are in the source map's reference frame.
  -- Center the footprints, including even-width items and rotated splitters.
  local grid=stack.blueprint_snap_to_grid
  local absolute=grid and stack.blueprint_absolute_snapping
  d.absolute=absolute or nil
  local cx,cy=(x1+x2)/2,(y1+y2)/2
  if grid then cx,cy=grid.x/2,grid.y/2 end
  local dx,dy=turn(cx,cy,d.dir)
  local gx,gy=d.grid or 1,d.grid or 1
  if absolute then
    local offset=stack.blueprint_position_relative_to_grid or {x=0,y=0}
    gx,gy=grid.x,grid.y
    if d.dir%8==4 then gx,gy=gy,gx end
    dx,dy=offset.x+gx/2,offset.y+gy/2
  end
  d.snap={gx,gy,dx%gx,dy%gy}
  for _,v in ipairs(d.parts) do
    v[2],v[3]=turn(v[2]-cx,v[3]-cy,d.dir)
    v[4]=(v[4]+d.dir)%16
  end
end

local function pages(p,d,page)
  if type(page)~="number" or page<0 or page%1~=0 or page>1024 then return fail("invalid") end
  local result={token=d.token,mode=d.mode,dir=d.dir,page=page,snap=d.snap,absolute=d.absolute,total=#d.parts,
    rows={},types={},parts={}}
  local a,b=page*40,page*256
  for i=a+1,math.min(a+40,#d.rows) do
    local row=d.rows[i]
    local pr=row.kind=="tile" and prototypes.tile[row.id] or prototypes.entity[row.id]
    local name,ready=Catalog.label(p,row.kind=="tile" and "tile" or "entity",row.id,pr and pr.localised_name)
    row.name=name
    if not ready then result.waiting=true end
    if row.to then
      local target,translated=Catalog.label(p,"entity",row.to,prototypes.entity[row.to].localised_name)
      row.toName=target
      if not translated then result.waiting=true end
    end
    result.rows[#result.rows+1]=row
    result.types[#result.types+1]=d.types[i]
  end
  if d.mode=="blueprint" then
    for i=b+1,math.min(b+256,#d.parts) do result.parts[#result.parts+1]=d.parts[i] end
  end
  result.last=a+40>=#d.rows and (d.mode~="blueprint" or b+256>=#d.parts)
  return result
end

local function with_blueprint(p,d,cmd)
  local tmp=game.create_inventory(1)
  local ok,result=pcall(function()
    local stack=tmp[1]
    if not stack.set_stack{name="blueprint",count=1} then return "unsupported" end
    local sources,err=Selection.blueprint(p,d.selection,stack,d.mode=="copy")
    if err then return err end
    if not cmd then
      d.sources=sources
      return shape(d,stack)
    end
    if signature(stack)~=d.identity then return "changed" end
    for i,e in pairs(sources) do
      if not e.valid or d.sources[i]~=e or not visible(p,e.position) then return "changed" end
      if d.mode=="cut" and (e.force~=p.force or e.to_be_deconstructed()) then return "changed" end
    end
    if cmd.action=="store" then return Plans.store(p,cmd,stack) end
    if not p.clear_cursor() then return "changed" end
    p.add_to_clipboard(stack)
    p.activate_paste()
    if not p.is_cursor_blueprint() then return "paste" end
    if d.mode=="cut" then
      local group=0
      for _,e in pairs(sources) do
        if e.valid and e.order_deconstruction(p.force,p,group) then group=1 end
      end
    end
    Ops.reset()
  end)
  tmp.destroy()
  if not ok then error(result) end
  return result
end

local operations={copy=true,cut=true,remove=true,upgrade=true}
local function start_selection(p,cmd,held)
  local source=cmd.mode
  if source=="right" then
    if cmd.action~="sweep" or held=="blueprint" then return nil,"invalid" end
    for _,item in pairs(hand) do if held==item then return nil,"changed" end end
  elseif not operations[source] or hand[source]~=held then return nil,"changed" end
  local mode=cmd.code or source
  -- An edited box keeps its original tool in the player's hand. Its action
  -- can be changed on the phone, but it must be reviewed again each time.
  if not operations[mode] and not (source=="right" and mode=="select") then
    return nil,"invalid"
  end
  local selection,err=Selection.start(p,cmd)
  if not selection then return nil,err end
  local d=begin(p,mode,held)
  d.source=source
  d.selection=selection
  return d
end

local function review_selection(p,d)
  local s=d.selection
  if not s.rect and s.size==0 then return fail("invalid") end
  if s.rect and (s.x2-s.x1>256 or s.y2-s.y1>256) then return fail("large") end
  local err
  if d.mode=="copy" or d.mode=="cut" then
    err=with_blueprint(p,d)
  else
    d.seen={}
    err=Selection.each(p,s,function(e) add(p,d,e) end)
    d.seen=nil
    if #d.parts>32768 then err="large" end
  end
  if err then Draft.reset();return fail(err) end
  return pages(p,d,0)
end

local function region(p,cmd,held)
  local d,err=start_selection(p,cmd,held)
  if not d then return fail(err) end
  return review_selection(p,d)
end

local function sweep(p,cmd,held)
  if type(cmd.gesture)~="number" or type(cmd.page)~="number" then return fail("invalid") end
  if cmd.page==0 then
    local d,err=start_selection(p,cmd,held)
    if not d then return fail(err) end
    stroke=d
    d.serial=cmd.gesture
    d.page=0
  end
  local d=stroke
  if not d or d~=current or d.held~=held or d.serial~=cmd.gesture or d.page~=cmd.page or
     d.source~=cmd.mode or d.mode~=(cmd.code or cmd.mode) then return fail("changed") end
  local err=Selection.edit(p,d.selection,cmd.id)
  if err then Draft.reset();return fail(err) end
  d.page=d.page+1
  if not cmd.on then return {next=d.page} end
  stroke=nil
  return review_selection(p,d)
end

local function matches(p,target,upgrade)
  local e=target.entity
  if not e.valid or not visible(p,e.position) or e.to_be_deconstructed() or e.force_index~=target.force or
     e.position.x~=target.x or e.position.y~=target.y then return false end
  local ghost=e.type=="entity-ghost" or e.type=="tile-ghost"
  local pr=ghost and e.ghost_prototype or e.prototype
  if pr.name~=target.id or (e.quality and e.quality.name)~=target.quality then return false end
  return not upgrade or (e.force==p.force and next_upgrade(e,pr)==target.upgrade)
end

local function apply_targets(p,d)
  local upgrade=d.mode=="upgrade"
  for _,target in ipairs(d.targets) do
    if not matches(p,target,upgrade) then return fail("changed") end
  end
  local applied=0
  for _,target in ipairs(d.targets) do
    local e=target.entity
    if e.valid then
      local group=applied==0 and 0 or 1
      local done
      if upgrade then
        done=e.order_upgrade{target={name=target.upgrade,quality=target.quality},
          force=p.force,player=p,undo_index=group}
      else
        done=e.order_deconstruction(p.force,p,group)
      end
      if done then applied=applied+1 end
    end
  end
  if d.source~="right" then p.clear_cursor() end
  return {done=true,mode=d.mode,applied=applied,total=#d.targets}
end

local function snap(v,step,phase) return math.floor((v-phase)/step+.5)*step+phase end
local function confirm(p,d,cmd)
  if d.mode=="select" or d.mode~=(cmd.code or cmd.mode) or (d.source or d.mode)~=cmd.mode or
     #d.parts==0 then return fail("changed") end
  if d.mode=="blueprint" then
    local pos=Camera.input(p,cmd)
    if not pos then return fail("invalid") end
    local s=d.snap
    pos={x=snap(pos.x,s[1],s[3]),y=snap(pos.y,s[2],s[4])}
    local stack=cursor(p)
    if not stack or d.dir~=Ops.direction() or signature(stack)~=d.identity then return fail("changed") end
    local result=Placement.apply(p,d,pos,cmd)
    if result.done then
      p.clear_cursor()
      Ops.reset()
    end
    return result
  elseif d.mode=="copy" or d.mode=="cut" then
    local err=with_blueprint(p,d,cmd)
    if err then return fail(err) end
  else
    return apply_targets(p,d)
  end
  return {done=true,mode=d.mode}
end

function Draft.request(p,cmd,held)
  if p.opened or not cmd.world or cmd.surface~=p.surface.name then return fail("changed") end
  if cmd.action=="region" then return region(p,cmd,held) end
  if cmd.action=="sweep" then return sweep(p,cmd,held) end
  if cmd.action=="preview" and held=="blueprint" then
    local d=begin(p,"blueprint",held)
    local err=shape(d,cursor(p))
    if err then Draft.reset();return fail(err) end
    return pages(p,d,0)
  end
  local d=current
  if not d or d.surface~=p.surface_index or d.force~=p.force_index or d.token~=cmd.token or d.held~=held then
    return fail("changed")
  end
  if d==stroke then return fail("changed") end
  if cmd.action=="more" then
    if cmd.mode=="blueprint" and cmd.gesture and cmd.gesture>0 then
      return Placement.label(p,d,cmd.gesture)
    end
    return pages(p,d,cmd.page)
  end
  if cmd.action=="store" then
    if d.mode~="copy" or d.source~=cmd.mode or #d.parts==0 then return fail("changed") end
    local err=with_blueprint(p,d,cmd)
    if err then return fail(err) end
    Draft.reset()
    if d.source~="right" then p.clear_cursor() end
    return {stored=true}
  end
  if cmd.action=="confirm" then
    Draft.reset()
    local result=confirm(p,d,cmd)
    if d.mode=="blueprint" and result.blocked then current=d end
    return result
  end
  if cmd.action=="discard" then Draft.reset();return {done=true} end
  return fail("invalid")
end
return Draft
