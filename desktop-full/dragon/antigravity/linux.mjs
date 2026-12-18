import {spawn} from 'node:child_process'
import {validVerificationURL} from './sign-in.mjs'
const unavailable=()=>{throw Error('linux')}
export {unavailable as keepLinuxReady,unavailable as warmLinux,unavailable as linuxCommand,unavailable as randomProfile,unavailable as initializeAgent,unavailable as greetingWorkspace,unavailable as mountWorkspace,unavailable as launchAgent}
export async function openVerification(url){if(!validVerificationURL(url))throw Error('invalid');const mac=process.platform==='darwin';const p=spawn(mac?'/usr/bin/open':'rundll32.exe',mac?[url.href]:['url.dll,FileProtocolHandler',url.href],{stdio:'ignore',windowsHide:true});await new Promise((ok,no)=>{p.once('error',no);p.once('spawn',ok)});p.unref()}
