package com.sirusinsano.dragon;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.Arrays;
import java.util.concurrent.*;
import javax.crypto.*;
import javax.crypto.spec.*;
import android.util.Base64;
import org.json.JSONObject;
import com.neovisionaries.ws.client.*;

// No account token or device key is sent over the discovery channel.
// Accept only an authenticated reply to this particular random challenge.
final class Discovery {
    static byte[] derive(byte[] identity,String label)throws Exception{
        Mac mac=Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(identity,"HmacSHA256"));
        return mac.doFinal(("dragon/mobile/v1/"+label).getBytes(StandardCharsets.UTF_8));
    }
    static String hex(byte[] data){
        StringBuilder result=new StringBuilder();
        for(byte b:data)result.append(Integer.toHexString(256+(b&255)).substring(1));
        return result.toString();
    }
    static String decrypt(byte[] identity,String challenge,String box)throws Exception{
        if(box.length()>180)throw new IOException();
        byte[] raw=Base64.decode(box,Base64.NO_WRAP);
        if(raw.length<29)throw new IOException();
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,new SecretKeySpec(derive(identity,"reply"),"AES"),
            new GCMParameterSpec(128,Arrays.copyOf(raw,12)));
        cipher.updateAAD(challenge.getBytes(StandardCharsets.UTF_8));
        String host=new String(cipher.doFinal(raw,12,raw.length-12),StandardCharsets.US_ASCII);
        if(!host.matches("[a-z0-9-]{1,63}\\.trycloudflare\\.com"))throw new IOException();
        return host;
    }
    static JSONObject frame(String topic,String event,int ref,JSONObject payload)throws Exception{
        return new JSONObject().put("topic",topic).put("event",event).put("ref",String.valueOf(ref)).put("payload",payload);
    }
    static String find(String key)throws Exception{
        byte[] identity=MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.US_ASCII));
        String topic="realtime:dragon-"+hex(derive(identity,"channel"));
        byte[] random=new byte[16];new SecureRandom().nextBytes(random);
        String challenge=hex(random);
        JSONObject config=new JSONObject().put("broadcast",new JSONObject().put("ack",false).put("self",false))
            .put("presence",new JSONObject().put("enabled",false)).put("private",false).put("postgres_changes",new org.json.JSONArray());
        String ask=frame(topic,"broadcast",2,new JSONObject().put("type","broadcast").put("event","locate")
            .put("payload",new JSONObject().put("challenge",challenge))).toString();
        ArrayBlockingQueue<String> result=new ArrayBlockingQueue<>(1);
        WebSocket socket=new WebSocketFactory().setVerifyHostname(true).setConnectionTimeout(5000).setSocketTimeout(7000)
            .createSocket(MobileService.URL).addListener(new WebSocketAdapter(){
                public void onTextMessage(WebSocket ws,String text){
                    if(text.length()>4096)return;
                    try{
                        JSONObject m=new JSONObject(text);
                        if(!topic.equals(m.optString("topic")))return;
                        String event=m.optString("event");
                        JSONObject p=m.getJSONObject("payload");
                        if(event.equals("phx_reply")&&"1".equals(m.optString("ref"))&&"ok".equals(p.optString("status")))ws.sendText(ask);
                        if(event.equals("broadcast")&&"route".equals(p.optString("event")))
                            result.offer(decrypt(identity,challenge,p.getJSONObject("payload").getString("box")));
                    }catch(Exception invalid){/* Ignore malformed and replayed broadcasts. */}
                }
                public void onError(WebSocket ws,WebSocketException error){result.offer("");}
                public void onDisconnected(WebSocket ws,WebSocketFrame a,WebSocketFrame b,boolean r){result.offer("");}
            });
        try{
            socket.connect();
            socket.sendText(frame(topic,"phx_join",1,new JSONObject().put("config",config)).toString());
            String found=result.poll(6,TimeUnit.SECONDS);
            if(found==null||found.isEmpty())throw new IOException("Aguardando o Dragon do PC.");
            return found;
        }finally{socket.disconnect();}
    }
}
