-- Increase only if the Windows side must do something new. UI-only releases
-- keep the previous minimum. tools/mod.ps1 inserts the web content fingerprint.
local Browser={minimum="0.3.1",hash="@WEB_HASH@"}

local function parts(v)
  if type(v)~="string" or #v>17 then return end
  local a,b,c=v:match("^(%d+)%.(%d+)%.(%d+)$")
  if a and #a<=5 and #b<=5 and #c<=5 then return {tonumber(a),tonumber(b),tonumber(c)} end
end

function Browser.compatible(v)
  local got,need=parts(v),parts(Browser.minimum)
  if not got then return false,"?" end
  for i=1,3 do
    if got[i]~=need[i] then return got[i]>need[i],v end
  end
  return true,v
end

-- Only announce the active release. No paths, code or credentials on this channel.
function Browser.reply(p,e)
  local token,v=e.payload:match("^FPWEB:(%x+):([%d%.]+)$")
  if not token or #token~=32 or not parts(v) then return end
  helpers.send_udp(e.source_port,"FPWEB:"..token..":"..script.active_mods[script.mod_name]..":"..
    Browser.minimum..":"..Browser.hash,p.index)
  return v
end
return Browser
