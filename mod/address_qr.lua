-- Fixed QR version 2-L for an ASCII LAN URL (up to 32 bytes). The pairing
-- code stays out of the URL. 34 data bytes, one block, ten parity bytes.
local xor=bit32.bxor
local function multiply(a,b)
  local n=0
  while b>0 do
    if b%2==1 then n=xor(n,a) end
    b=math.floor(b/2)
    a=a*2
    if a>=256 then a=xor(a,285) end
  end
  return n
end

local function bytes(url)
  local data={64+math.floor(#url/16)}
  local tail=#url%16
  for i=1,#url do
    local v=url:byte(i)
    data[#data+1]=tail*16+math.floor(v/16)
    tail=v%16
  end
  data[#data+1]=tail*16
  local pad=236
  while #data<34 do data[#data+1]=pad;pad=253-pad end
  local poly,root={1},1
  for i=1,10 do
    for j=i+1,2,-1 do poly[j]=xor(poly[j] or 0,multiply(poly[j-1],root)) end
    root=multiply(root,2)
  end
  local parity={}
  for _,v in ipairs(data) do
    local first=xor(v,parity[1] or 0)
    for k=1,10 do parity[k]=xor(parity[k+1] or 0,multiply(first,poly[k+1])) end
  end
  for _,v in ipairs(parity) do data[#data+1]=v end
  return data
end

return function(url)
  if #url>32 then return end
  local m={}
  for y=0,24 do m[y]={} end
  local function marker(cx,cy,r)
    for y=math.max(cy-r,0),math.min(cy+r,24) do
      for x=math.max(cx-r,0),math.min(cx+r,24) do
        local d=math.max(math.abs(x-cx),math.abs(y-cy))
        m[y][x]=(r==2 and d~=1 or r==4 and d~=2 and d~=4) and 1 or 0
      end
    end
  end
  marker(3,3,4);marker(21,3,4);marker(3,21,4);marker(18,18,2)
  for i=8,16 do m[6][i]=1-i%2;m[i][6]=1-i%2 end
  -- Format word for level L and checkerboard mask 0, both copies.
  for i=0,14 do
    local bit=bit32.extract(0x77c4,i)
    if i<8 then
      m[i<6 and i or i+1][8]=bit
      m[8][24-i]=bit
    else
      m[8][i==8 and 7 or 14-i]=bit
      m[i+10][8]=bit
    end
  end
  m[17][8]=1
  local data,k,right,up=bytes(url),0,24,true
  while right>0 do
    if right==6 then right=5 end
    for step=0,24 do
      local y=up and 24-step or step
      for x=right,right-1,-1 do
        if m[y][x]==nil then
          local bit=bit32.extract(data[math.floor(k/8)+1] or 0,7-k%8)
          m[y][x]=xor(bit,1-(x+y)%2)
          k=k+1
        end
      end
    end
    right,up=right-2,not up
  end
  return m
end
