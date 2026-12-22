local Camera = {}
local gesture

function Camera.reset()
  gesture = nil
end

function Camera.point(p, u, v)
  if type(u)~="number" or type(v)~="number" or u<0 or v<0 or u>1 or v>1 then return end
  local d, center=p.display_resolution,p.position
  local px=32*p.display_density_scale*p.zoom
  return {x=center.x+(u-0.5)*d.width/px,y=center.y+(v-0.5)*d.height/px}
end

-- Data mode owns a separate viewport on the phone. Coordinates are absolute
-- map positions on the currently verified surface. Native-video mode keeps
-- using the host's camera and fractions of the game window.
function Camera.input(p,cmd,first)
  local x,y=cmd.x,cmd.y
  if first then x,y=cmd.ax,cmd.ay end
  if not cmd.world then return Camera.point(p,x,y) end
  if cmd.surface~=p.surface.name or type(x)~="number" or type(y)~="number"
     or math.abs(x)>=1000000 or math.abs(y)>=1000000 then return end
  return {x=x,y=y}
end

-- Each packet describes the entire gesture so a missing intermediate datagram
-- cannot accumulate drift. The same map point stays under the fingers.
function Camera.view(p, request)
  if p.controller_type ~= defines.controllers.remote then return end
  local d = p.display_resolution
  local unit = 32 * p.display_density_scale
  if not gesture or gesture.id ~= request.gesture or gesture.surface ~= p.surface_index
     or gesture.width ~= d.width or gesture.height ~= d.height then
    local pos, zoom = p.position, p.zoom
    gesture = {
      id=request.gesture, surface=p.surface_index, width=d.width, height=d.height, zoom=zoom,
      x=pos.x + (request.ax-0.5)*d.width/(unit*zoom),
      y=pos.y + (request.ay-0.5)*d.height/(unit*zoom)
    }
  end
  if request.scale ~= 1 or p.zoom ~= gesture.zoom then
    p.zoom = gesture.zoom * request.scale
  end
  local px = unit * p.zoom
  local x = gesture.x - (request.x-0.5)*d.width/px
  local y = gesture.y - (request.y-0.5)*d.height/px
  -- Only the camera is moved. A physical controller must never reach teleport.
  if math.abs(x) < 1000000 and math.abs(y) < 1000000 then p.teleport({x=x, y=y}) end
end

return Camera
