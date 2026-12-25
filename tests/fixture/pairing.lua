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
    if f.body.details.guide then
      local guide=f.body.details.guide
      for _,name in ipairs({"factory_pad_download","factory_pad_launch"}) do
        if guide[name] then
          assert(guide[name].read_only)
          Share.click(game.get_player(index),name)
        end
      end
      result.setup={url=guide.factory_pad_download.text,launch=guide.factory_pad_launch and guide.factory_pad_launch.text,
        asset=guide.children[3].caption[3],sections=#guide.children}
    end
    if #content==3 then
      local box=f.body.access
      result.request=box.choices.visible and box.request.caption[2] or nil
      result.ranges=box.line.ranges.text
      result.required=box.factory_pad_code.state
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
  decision=function(index,allow)
    local p=game.get_player(index)
    local box=p.gui.screen.factory_pad_panel.body.access
    assert(box.choices.visible)
    Share.click(p,allow and "factory_pad_accept" or "factory_pad_deny")
  end,
  preferences=function()
    return {code=local_settings.code.mirrored,ranges=local_settings.ranges.pending or local_settings.ranges.mirrored}
  end,
  toggle=function(index)
    local p=game.get_player(index)
    Share.change("code",not local_settings.code.mirrored)
  end,
  subnets=function(index,value)
    local p=game.get_player(index)
    Share.change("ranges",value)
  end
})
