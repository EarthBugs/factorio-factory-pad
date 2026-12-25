local Frames={}
local recipes
function Frames.has(pr)
  if not pr then return false end
  recipes=recipes or prototypes.mod_data["factory-pad-frames"].data
  return recipes[pr.name]~=nil
end
function Frames.reply(p,e)
  local key,request=e.payload:match("^(FPART:%x+:)(.+)$")
  if not key or #key~=39 then return end
  local angle,id=request:match("^(%x)\t([^%c]+)$")
  if not id or #id>180 then return end
  local spec=Frames.has(prototypes.entity[id]) and recipes[id]
  local index=tonumber(angle,16)+1
  local rows=spec and spec[tostring(tonumber(spec.keys:sub(index,index),16))]
  local value=rows and #rows<15800 and spec.keys.."\n"..rows or ""
  helpers.send_udp(e.source_port,key..value,p.index)
end
return Frames
