export function chooseHistory(ledger,items,include,owner){
 for(const {id,blank} of items){
  const known=Object.hasOwn(ledger,id)?ledger[id]:null
  if(include){
   if(known?.skip&&!known.remote&&(!known.owner||known.owner===owner))delete ledger[id]
  }else if(!blank&&!known)ledger[id]={skip:true,owner}
 }
}
