-- Only loaded by the disposable phone test. No assets leave the local game.
local sample=table.deepcopy(data.raw.item["iron-plate"])
sample.name="pad-test-chip"
sample.subgroup="pad-test-parts"
sample.localised_name={"","测试零件"}
data:extend({
  {type="item-group",name="pad-test-special",localised_name={"","测试扩展"},order="zz",
    icon="__base__/graphics/icons/iron-plate.png",icon_size=64},
  {type="item-subgroup",name="pad-test-parts",group="pad-test-special",order="a"},
  sample
})
