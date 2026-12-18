import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {sample,capacity} from './policy.mjs'
export const hub=globalThis[Symbol.for('dragon.pulse')]??= {browsers:new Map(),recent:new Map()}
const nonneg=n=>Number.isFinite(n)&&n>=0?n:0
export function meter(home){
  const totals=new Map()
  let tariffs={}
  try{tariffs=JSON.parse(readFileSync(join(home,'dragon-prices.json'),'utf8'))}catch{}
  function add(id,usage,selection,child){
    if(!usage)return
    const model=selection?.model??'',provider=selection?.provider??''
    const price=tariffs[provider+'/'+model]??(provider==='milion'&&model==='deepseek-v4.1-flash-free'?{input:0,output:0}:null)
    const row=totals.get(id)??{id,child,model,tokens:0,usd:0}
    const a=nonneg(usage.inputTokens),b=nonneg(usage.outputTokens),r=nonneg(usage.cacheReadTokens),w=nonneg(usage.cacheWriteTokens)
    row.tokens+=nonneg(usage.totalTokens)||a+b+r+w
    row.model=model
    if(row.usd!==null&&price&&[price.input,price.output,price.read??price.input,price.write??price.input].every(x=>Number.isFinite(x)&&x>=0))
      row.usd+=(a*price.input+b*price.output+r*(price.read??price.input)+w*(price.write??price.input))/1e6
    else row.usd=null
    totals.delete(id);totals.set(id,row)
    if(totals.size>128)totals.delete(totals.keys().next().value)
  }
  return {add,get:id=>totals.get(id),snapshot(){
    const pc=sample()
    return {pc,limit:capacity(pc,'auto'),rss:Math.round(process.memoryUsage.rss()/1048576),usage:[...totals.values()].slice(-24).reverse()}
  }}
}
