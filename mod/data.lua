-- Solid blocks for the local sharing panel. No external image downloads.
for i=0,1 do
  local v=1-i
  data:extend{{type="sprite",name="factory-pad-cell-"..i,
    filename="__core__/graphics/white-square.png",size=10,
    tint={r=v,g=v,b=v,a=1},flags={"gui-icon"}}}
end
