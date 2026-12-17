package com.sirusinsano.dragon;

import android.content.*;
import android.security.keystore.*;
import android.util.Base64;
import java.security.*;
import java.security.cert.X509Certificate;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.*;
import java.io.*;
import java.net.*;
import org.json.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

final class Bridge {
    private static final String ALIAS="DragonMobileDevice";
    final String ip, pin, key;
    Bridge(String ip,String pin,String key) throws Exception {
        if(!ip.matches("100\\.(?:6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\\.[0-9]{1,3}\\.[0-9]{1,3}")
                || !InetAddress.getByName(ip).getHostAddress().equals(ip) || !pin.matches("[a-f0-9]{64}") || !key.matches("[a-f0-9]{64}"))
            throw new IOException("Código de pareamento inválido.");
        this.ip=ip;this.pin=pin;this.key=key;
    }
    static String hash(byte[] bytes)throws Exception{
        StringBuilder s=new StringBuilder();
        for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes)) s.append(String.format(Locale.US,"%02x",b&255));
        return s.toString();
    }
    static Bridge pair(String code)throws Exception{
        String[] parts=code.trim().split("\\|",-1);
        if(parts.length!=4||!parts[0].equals("DH1"))throw new IOException("Confira o código gerado no PC.");
        Bridge bridge=new Bridge(parts[1],parts[2],parts[3]);
        String key=bridge.call(new JSONObject().put("action","pair").put("secret",parts[3])).getString("key");
        return new Bridge(parts[1],parts[2],key);
    }
    SSLSocketFactory sockets()throws Exception{
        SSLContext ctx=SSLContext.getInstance("TLS");
        ctx.init(null,new TrustManager[]{new X509TrustManager(){
            public void checkClientTrusted(X509Certificate[] chain,String type)throws java.security.cert.CertificateException{throw new java.security.cert.CertificateException();}
            public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
            public void checkServerTrusted(X509Certificate[] chain,String type)throws java.security.cert.CertificateException{
                try{
                    chain[0].checkValidity();
                    if(!hash(chain[0].getEncoded()).equals(pin))throw new GeneralSecurityException();
                }catch(Exception e){throw new java.security.cert.CertificateException("Certificado inesperado",e);}
            }
        }},null);
        return ctx.getSocketFactory();
    }
    JSONObject call(JSONObject payload)throws Exception{
        HttpsURLConnection c=(HttpsURLConnection)new URL("https://"+ip+":48781/v1").openConnection(Proxy.NO_PROXY);
        c.setSSLSocketFactory(sockets());
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(6000);c.setReadTimeout(20000);
        c.setRequestMethod("POST");c.setDoOutput(true);
        c.setRequestProperty("Content-Type","application/json");
        if(!"pair".equals(payload.getString("action")))c.setRequestProperty("Authorization","Bearer "+key);
        byte[] bytes=payload.toString().getBytes(StandardCharsets.UTF_8);
        c.setFixedLengthStreamingMode(bytes.length);
        try{
            try(OutputStream out=c.getOutputStream()){out.write(bytes);}
            int status=c.getResponseCode();
            if(status==401||status==403)throw new IOException("Acesso expirado ou revogado. Gere outro QR no PC.");
            if(status==404)throw new IOException("Conversa indisponível.");
            if(status==429)throw new IOException("Muitos pedidos. Aguarde um minuto.");
            if(status!=200)throw new IOException("Dragon indisponível ("+status+").");
            return new JSONObject(read(c,1048576));
        }finally{c.disconnect();}
    }
    static String read(URLConnection c,int limit)throws IOException{
        try(InputStream in=c.getInputStream();ByteArrayOutputStream bytes=new ByteArrayOutputStream()){
            byte[] buf=new byte[8192];
            for(int n;(n=in.read(buf))!=-1;){if(bytes.size()+n>limit)throw new IOException();bytes.write(buf,0,n);}
            return bytes.toString("UTF-8");
        }
    }
    private static SecretKey secret()throws Exception{
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if(store.containsAlias(ALIAS))return (SecretKey)store.getKey(ALIAS,null);
        KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    void save(SharedPreferences pref)throws Exception{
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE,secret());
        byte[] encoded=c.doFinal((ip+"|"+pin+"|"+key).getBytes(StandardCharsets.UTF_8));
        pref.edit().putString("link",Base64.encodeToString(c.getIV(),2)+"."+Base64.encodeToString(encoded,2)).remove("last").apply();
    }
    static Bridge load(SharedPreferences pref){
        try{
            String[] p=pref.getString("link","").split("\\.");
            if(p.length!=2)return null;
            Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE,secret(),new GCMParameterSpec(128,Base64.decode(p[0],2)));
            String[] parts=new String(c.doFinal(Base64.decode(p[1],2)),StandardCharsets.UTF_8).split("\\|");
            return new Bridge(parts[0],parts[1],parts[2]);
        }catch(Exception e){return null;}
    }
}