package com.sirusinsano.dragon;

import android.content.SharedPreferences;
import android.webkit.*;
import android.util.Base64;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

final class Account {
    private static final String ROOT="https://appassets.androidplatform.net/";
    private final SharedPreferences prefs;
    private final Main owner;
    private final WebView view;
    private volatile boolean closed;

    Account(Main activity,WebView web,SharedPreferences preferences) {
        prefs=preferences; owner=activity; view=web;
        WebSettings settings=view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        view.addJavascriptInterface(this,"AndroidAccount");
        view.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest request){
                String url=request.getUrl().toString();
                if(url.startsWith(ROOT)){
                    String file=url.substring(ROOT.length());
                    if(file.matches("index\\.html|app\\.js|config\\.js|android\\.js|style\\.css|dragon\\.svg")){
                        String mime=file.endsWith(".html")?"text/html":file.endsWith(".js")?"application/javascript":file.endsWith(".css")?"text/css":"image/svg+xml";
                        try{return new WebResourceResponse(mime,"UTF-8",owner.getAssets().open(file));}catch(Exception ignored){}
                    }
                }
                if(!request.isForMainFrame()&&url.startsWith("https://kafsaxweqyabwcmacqwc.supabase.co/"))return null;
                return new WebResourceResponse("text/plain","UTF-8",null);
            }
        });
        view.loadUrl(ROOT+"index.html");
    }
    void close(){closed=true;view.removeJavascriptInterface("AndroidAccount");}
    @JavascriptInterface public String read(){
        if(closed)return "null";
        try{
            String[] parts=prefs.getString("cloudSession","").split("\\.");
            Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE,Bridge.secret(),new GCMParameterSpec(128,Base64.decode(parts[0],2)));
            c.updateAAD("dragon-cloud".getBytes(StandardCharsets.UTF_8));
            return new String(c.doFinal(Base64.decode(parts[1],2)),StandardCharsets.UTF_8);
        }catch(Exception e){return "null";}
    }
    @JavascriptInterface public boolean save(String json){
        if(closed||json==null||json.length()>32768)return false;
        if("null".equals(json))return prefs.edit().remove("cloudSession").commit();
        try{
            Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE,Bridge.secret());
            c.updateAAD("dragon-cloud".getBytes(StandardCharsets.UTF_8));
            byte[] encoded=c.doFinal(json.getBytes(StandardCharsets.UTF_8));
            return prefs.edit().putString("cloudSession",Base64.encodeToString(c.getIV(),2)+"."+Base64.encodeToString(encoded,2)).commit();
        }catch(Exception e){return false;}
    }
    @JavascriptInterface public void complete(String json){
        if(closed)return;
        owner.io.execute(()->{
            if(closed)return;
            JSONObject result=new JSONObject();
            HttpsURLConnection c=null;
            try{
                JSONObject args=new JSONObject(json);
                URL url=new URL(args.getString("base").replaceAll("/+$","")+"/chat/completions");
                if(!"https".equals(url.getProtocol())||url.getUserInfo()!=null||url.getQuery()!=null||url.getRef()!=null)throw new IOException();
                c=(HttpsURLConnection)url.openConnection();
                c.setRequestMethod("POST");c.setDoOutput(true);c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(12000);c.setReadTimeout(240000);
                c.setRequestProperty("Authorization","Bearer "+args.getString("key"));
                c.setRequestProperty("Content-Type","application/json");
                byte[] data=new JSONObject().put("model",args.getString("model")).put("messages",args.getJSONArray("messages")).put("stream",false).toString().getBytes(StandardCharsets.UTF_8);
                c.setFixedLengthStreamingMode(data.length);
                try(OutputStream out=c.getOutputStream()){out.write(data);}
                if(c.getResponseCode()!=200)result.put("error","Provedor retornou HTTP "+c.getResponseCode()+".");
                else result.put("text",new JSONObject(Bridge.read(c,2097152)).getJSONArray("choices").getJSONObject(0).getJSONObject("message").getString("content"));
            }catch(Exception e){try{result.put("error","Falha ao conectar ao provedor.");}catch(Exception ignored){}}
            finally{if(c!=null)c.disconnect();}
            owner.runOnUiThread(()->{if(!closed&&view.getUrl()!=null&&view.getUrl().equals(ROOT+"index.html"))view.evaluateJavascript("window.receiveReply("+JSONObject.quote(result.toString())+")",null);});
        });
    }
}
