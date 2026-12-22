-- Runs as the owner of the setting in the -PairingTest copy only.
_G.remote.add_interface("factory-pad-test",{
  share=function(index)
    local p=game.get_player(index)
    local b=p.gui.top.factory_pad_share
    assert(b and b.get_mod()==script.mod_name)
    Share.click(p,b.name)
  end,
  panel=function(index)
    local f=game.get_player(index).gui.screen.factory_pad_panel
    if not f then return end
    local result={label=f.body.status.caption,action=f.body.factory_pad_toggle.caption}
    local content=f.body.details.children
    if #content==3 then
      result.url=content[2].caption
      result.matrix={}
      for _,row in pairs(content[1].children) do
        local bits=""
        for _,part in pairs(row.children) do
          bits=bits..string.rep(part.sprite:sub(-1),part.style.minimal_width/7)
        end
        table.insert(result.matrix,bits)
      end
    end
    return result
  end,
  toggle=function(index)
    local p=game.get_player(index)
    local key="factory-pad-require-pairing-code"
    p.mod_settings[key]={value=not p.mod_settings[key].value}
    log("PAIR TEST value "..tostring(p.mod_settings[key].value))
  end,
  subnets=function(index,value)
    local p=game.get_player(index)
    p.mod_settings["factory-pad-subnet-exemptions"]={value=value}
  end
})
