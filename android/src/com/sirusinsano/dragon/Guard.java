package com.sirusinsano.dragon;

import android.app.*;
import android.content.*;
import android.os.*;
import android.hardware.biometrics.BiometricPrompt;

final class Guard {
    private final Main activity;
    private CancellationSignal signal;
    Guard(Main context){activity=context;}
    void verify(Runnable unlocked,Runnable canceled){
        if(signal!=null)return;
        signal=new CancellationSignal();
        CancellationSignal current=signal;
        Runnable fail=()->{if(signal==current){signal=null;canceled.run();}};
        try{
            BiometricPrompt.Builder b=new BiometricPrompt.Builder(activity).setTitle("Desbloquear Dragon Harness")
                .setSubtitle("Confirme sua identidade para acessar o computador.");
            if(Build.VERSION.SDK_INT>=30)b.setAllowedAuthenticators(
                android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_STRONG|
                android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL);
            else if(Build.VERSION.SDK_INT>=29)b.setDeviceCredentialAllowed(true);
            else b.setNegativeButton("Cancelar",activity.getMainExecutor(),(d,i)->fail.run());
            b.build().authenticate(current,activity.getMainExecutor(),new BiometricPrompt.AuthenticationCallback(){
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result){
                    if(current==signal&&!activity.isDestroyed()){signal=null;unlocked.run();}
                }
                public void onAuthenticationError(int code,CharSequence msg){fail.run();}
            });
        }catch(Exception ignored){fail.run();}
    }
    void cancel(){CancellationSignal old=signal;signal=null;if(old!=null)old.cancel();}
}