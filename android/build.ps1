param([string]$OutputDir=(Join-Path $PSScriptRoot 'build'))
$ErrorActionPreference='Stop'
$tools=Join-Path $env:ANDROID_HOME 'build-tools\36.0.0'
$platform=Join-Path $env:ANDROID_HOME 'platforms\android-37.0\android.jar'
$work=Join-Path $OutputDir ([guid]::NewGuid().ToString('N'))
$jar=Join-Path $OutputDir 'zxing-core-3.5.3.jar'
if(!$env:DRAGON_KEYSTORE -or !$env:DRAGON_PASS){throw 'Set DRAGON_KEYSTORE and DRAGON_PASS first.'}
New-Item -ItemType Directory -Path "$work\classes","$work\dex","$work\java" -Force | Out-Null
if(!(Test-Path $jar)){
  & curl.exe -fsSL 'https://repo.maven.apache.org/maven2/com/google/zxing/core/3.5.3/core-3.5.3.jar' -o $jar
}
$sha=[System.Security.Cryptography.SHA256]::Create()
$digest=[BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($jar))).Replace('-','').ToLowerInvariant()
if($digest -ne '8d8064c1636fdaef7189dd9055c7d59950a8940a12f2293956446ec3c109fd82'){throw 'ZXing integrity check failed.'}
$ws=Join-Path $OutputDir 'nv-websocket-client-2.14.jar'
if(!(Test-Path $ws)){ & curl.exe -fsSL 'https://repo.maven.apache.org/maven2/com/neovisionaries/nv-websocket-client/2.14/nv-websocket-client-2.14.jar' -o $ws }
$digest=[BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($ws))).Replace('-','').ToLowerInvariant()
if($digest -ne 'eed0fb6f5ef5db17d087039f1e829cfe827363b2863265258a96f0ed323313b7'){throw 'WebSocket integrity check failed.'}
function Invoke-AndroidStep([string]$file,[string[]]$parameters){
  & $file @parameters
  if($LASTEXITCODE){throw "Error running $file"}
}
$apk=Join-Path $OutputDir 'Dragon-Harness-Android.apk'
Invoke-AndroidStep "$tools\aapt2.exe" @('compile','--dir',"$PSScriptRoot\res",'-o',"$work\res.zip")
$assets=Join-Path $work 'assets'
New-Item -ItemType Directory -Path $assets | Out-Null
foreach($file in 'app.js','config.js','style.css','dragon.svg','index.html'){
  Copy-Item -LiteralPath "$PSScriptRoot\..\desktop\$file" -Destination $assets
}
Copy-Item -LiteralPath "$PSScriptRoot\assets\android.js" -Destination $assets
$html=[IO.File]::ReadAllText("$assets\index.html").Replace('<script src="app.js">','<script src="android.js"></script><script src="app.js">')
[IO.File]::WriteAllText("$assets\index.html",$html,[Text.UTF8Encoding]::new($false))
Invoke-AndroidStep "$tools\aapt2.exe" @('link','-A',$assets,'-o',"$work\base.apk",'-I',$platform,'--manifest',"$PSScriptRoot\AndroidManifest.xml",'--java',"$work\java","$work\res.zip")
# Use only the publishable key already bundled with the app.
$publicConfig=([IO.File]::ReadAllText("$assets\config.js").Split('=',2)[1].Trim().TrimEnd(';')|ConvertFrom-Json)
if($publicConfig.url -notmatch '^https://[a-z0-9]+\.supabase\.co$' -or $publicConfig.key -notmatch '^sb_publishable_[A-Za-z0-9_-]+$'){throw 'Invalid public realtime configuration'}
$realtime=$publicConfig.url.Replace('https://','wss://')+'/realtime/v1/websocket?vsn=1.0.0&apikey='+$publicConfig.key
[IO.File]::WriteAllText("$work\java\MobileService.java",'package com.sirusinsano.dragon; final class MobileService { static final String URL="'+$realtime+'"; }',[Text.UTF8Encoding]::new($false))
$sources=@(Get-ChildItem -Path "$PSScriptRoot\src","$work\java" -File -Filter '*.java' -Recurse|ForEach-Object {$_.FullName})
Invoke-AndroidStep 'javac.exe' (@('-J-Xmx224m','-encoding','UTF-8','-source','8','-target','8','-classpath',"$platform;$jar;$ws",'-d',"$work\classes")+$sources)
Invoke-AndroidStep 'jar.exe' @('cf',"$work\client.jar",'-C',"$work\classes",'.')
Invoke-AndroidStep 'java.exe' @('-Xmx320m','-XX:ActiveProcessorCount=2','-cp',"$tools\lib\d8.jar",'com.android.tools.r8.D8','--release','--min-api','28','--lib',$platform,'--output',"$work\dex","$work\client.jar",$jar,$ws)
Invoke-AndroidStep 'jar.exe' @('uf',"$work\base.apk",'-C',"$work\dex",'classes.dex')
Invoke-AndroidStep "$tools\zipalign.exe" @('-f','4',"$work\base.apk","$work\aligned.apk")
Invoke-AndroidStep 'java.exe' @('-Xmx160m','-jar',"$tools\lib\apksigner.jar",'sign','--ks',$env:DRAGON_KEYSTORE,'--ks-pass','env:DRAGON_PASS','--out',$apk,"$work\aligned.apk")
Invoke-AndroidStep 'java.exe' @('-Xmx160m','-jar',"$tools\lib\apksigner.jar",'verify','--verbose','--print-certs',$apk)
Write-Output $apk
