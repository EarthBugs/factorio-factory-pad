-- The browser only needs localised names. The original game supplies its own
-- graphics in the native picker, so no item artwork is shipped or extracted.
local Catalog = {}
local rows, allowed, translations, language
local page_size = 32

local function eligible(item)
  if item.hidden then return false end
  if item.type == "rail-planner" then return true end
  if item.place_as_tile_result then return true end
  local entity = item.place_result
  return entity and not entity.flags["not-blueprintable"] and entity.selectable_in_game
end

local function prepare(p)
  if rows and language == p.locale then return end
  language = p.locale
  rows, allowed, translations = {}, {}, {}
  local labels, keys, groups = {}, {}, {}
  for id, item in pairs(prototypes.item) do
    if eligible(item) then
      local group = item.group
      local row = {id=id, name=id, category=group.name, section=item.subgroup.name}
      allowed[id] = true
      rows[#rows+1] = row
      -- prototypes.item is already ordered by group, subgroup and item.
      if not groups[group.name] then
        local g = {name=group.name}
        groups[group.name] = g
        labels[#labels+1], keys[#keys+1] = group.localised_name, g
      end
      row.group = groups[group.name]
      labels[#labels+1], keys[#keys+1] = item.localised_name, row
    end
  end
  local ids = p.request_translations(labels)
  for i, id in ipairs(ids) do translations[id] = keys[i] end
end

script.on_event(defines.events.on_string_translated, function(e)
  if not translations or not translations[e.id] then return end
  if e.translated and #e.result > 0 and #e.result <= 512 then
    translations[e.id].name = e.result
  end
  translations[e.id] = nil
end)

function Catalog.page(p, page)
  prepare(p)
  if next(translations) then return {waiting=true} end
  local items = {}
  for i=page*page_size+1, math.min((page+1)*page_size, #rows) do
    local r = rows[i]
    items[#items+1] = {id=r.id, name=r.name, group=r.group.name, category=r.category, section=r.section}
  end
  return {page=page, total=#rows, last=(page+1)*page_size >= #rows, items=items}
end

function Catalog.pick(p, id)
  prepare(p)
  if allowed[id] and p.clear_cursor() then p.cursor_ghost = id end
end

return Catalog
