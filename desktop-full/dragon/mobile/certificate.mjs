import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {X509Certificate,randomBytes,generateKeyPairSync} from 'node:crypto'
import forge from 'node-forge'
export function certificate(folder,host){
 const cert=join(folder,'cert.der'),key=join(folder,'device.pem')
 try{
  const parsed=new X509Certificate(readFileSync(cert))
  if(parsed.checkIP(host)&&Date.parse(parsed.validTo)>Date.now()+86400000)return {cert:parsed.toString(),key:readFileSync(key)}
 }catch{}
 const pair=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}})
 const x=forge.pki.createCertificate()
 x.publicKey=forge.pki.publicKeyFromPem(pair.publicKey)
 x.serialNumber='01'+randomBytes(15).toString('hex')
 x.validity.notBefore=new Date(Date.now()-60000)
 x.validity.notAfter=new Date(Date.now()+365*86400000)
 const attrs=[{name:'commonName',value:'Dragon Harness'}]
 x.setSubject(attrs);x.setIssuer(attrs)
 x.setExtensions([{name:'subjectAltName',altNames:[{type:7,ip:host},{type:7,ip:'127.0.0.1'}]},{name:'extKeyUsage',serverAuth:true}])
 x.sign(forge.pki.privateKeyFromPem(pair.privateKey),forge.md.sha256.create())
 const pem=forge.pki.certificateToPem(x)
 writeFileSync(key,pair.privateKey,{mode:0o600})
 writeFileSync(cert,new X509Certificate(pem).raw,{mode:0o600})
 return {cert:pem,key:pair.privateKey}
}
