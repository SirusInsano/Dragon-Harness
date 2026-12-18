let pending
window.receiveReply=value=>{pending?.(JSON.parse(value));pending=null}
window.device={platform:'android',read:async()=>JSON.parse(AndroidAccount.read()),save:async o=>AndroidAccount.save(JSON.stringify(o)),complete:args=>new Promise(resolve=>{pending=resolve;AndroidAccount.complete(JSON.stringify(args))})}