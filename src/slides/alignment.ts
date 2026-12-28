import {bounds,distance,type Boxes,type Geometry} from './arrange'
import {position,surfaceHeight,surfaceWidth,type StyledBlock} from './scale'

export const alignActions=['左对齐','水平居中','右对齐','顶端对齐','垂直居中','底端对齐','横向均分','纵向均分','等宽','等高','等大小'] as const
export type Alignment=typeof alignActions[number]
export type Layer='置顶'|'置底'|'上移一层'|'下移一层'
export function layers(blocks:StyledBlock[],ids:number[],action:Layer) {
  const items=blocks.flatMap((b,i)=>b.free?[i]:[]).sort((a,b)=>(blocks[a].z||1)-(blocks[b].z||1))
  const chosen=items.filter(i=>ids.includes(i))
  const rest=items.filter(i=>!ids.includes(i))
  const at=action==='置顶'?rest.length:action==='置底'?0:
    Math.max(0,items.indexOf(chosen[0])+(action==='上移一层'?1:-1))
  rest.splice(at,0,...chosen)
  return new Map(rest.map((id,i)=>[id,i+1]))
}

export function align(sizes:Boxes,action:Alignment) {
  const box=bounds(sizes)
  const first=[...sizes.values()][0]
  const results=new Map<number,Geometry>()
  const vertical=action==='纵向均分'
  const start=vertical?'y':'x', length=vertical?'h':'w'
  const ordered=[...sizes].sort((a,b)=>a[1][start]-b[1][start])
  const space=(box[length]-ordered.reduce((n,[,b])=>n+b[length],0))/(ordered.length-1)
  let cursor=box[start]
  for (const [id,b] of ordered) {
    let {x,y,w,h}=b
    switch(action) {
      case '左对齐': x=box.x;break
      case '水平居中': x=box.x+(box.w-w)/2;break
      case '右对齐': x=box.x+box.w-w;break
      case '顶端对齐': y=box.y;break
      case '垂直居中': y=box.y+(box.h-h)/2;break
      case '底端对齐': y=box.y+box.h-h;break
      case '横向均分': x=cursor;break
      case '纵向均分': y=cursor;break
      case '等高': h=first.h;break
      case '等宽': w=first.w;break
      case '等大小': w=first.w;h=first.h;break
    }
    cursor+=b[length]+space
    results.set(id,{...position(x,Math.min(y,surfaceHeight-h),w),h})
  }
  return results
}

type Hint={shift:number;line?:number;gap?:number}
export function snap(sizes:Boxes,peers:Boxes,dx:number,dy:number,margin:number) {
  const box=bounds(sizes)
  function axis(horizontal:boolean,delta:number) {
    const start=horizontal?'x':'y',len=horizontal?'w':'h'
    const max=horizontal?surfaceWidth:surfaceHeight
    const size=box[len],here=box[start]+delta
    const other=[...peers.values()].sort((a,b)=>a[start]-b[start])
    let nearest:Hint|undefined
    function check(h:Hint) {
      if(Math.abs(h.shift)<=5 && (!nearest || Math.abs(h.shift)<Math.abs(nearest.shift))) nearest=h
    }
    const anchors=[0,max/2,max,...(horizontal?[margin,max-margin]:[])]
    for(const item of other) anchors.push(item[start],item[start]+item[len]/2,item[start]+item[len])
    for(const line of anchors) for(const point of [here,here+size/2,here+size]) check({line,shift:line-point})
    for(let i=1;i<other.length;i++) {
      const a=other[i-1],b=other[i]
      const end=a[start]+a[len],gap=b[start]-end
      if(gap<0) continue
      if(gap>size) check({shift:end+(gap-size)/2-here,gap:(gap-size)/2})
      check({shift:b[start]+b[len]+gap-here,gap})
      check({shift:a[start]-size-gap-here,gap})
    }
    return nearest
  }
  const x=axis(true,dx),y=axis(false,dy)
  const offset=distance(sizes,dx+(x?.shift||0),dy+(y?.shift||0))
  return {...offset,x,y}
}
