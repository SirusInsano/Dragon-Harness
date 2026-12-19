package com.sirusinsano.dragon;

import java.net.*;
import java.io.*;
import java.util.Arrays;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.*;
import com.neovisionaries.ws.client.*;

// Both routes transport the original TLS stream. Only a derived routing
// credential goes in the outer handshake. Never send the device key there.
final class Route {
    final String local;
    private volatile String remote;
    private final boolean paired;
    private long nextLookup;
    private boolean initial;
    private volatile long retryLocal;
    Route(String endpoints,boolean paired)throws IOException {
        this.paired=paired;
        this.initial=paired;
        String[] pair=endpoints.split(",",-1);
        if(pair.length!=2)throw new IOException("Gere um novo QR no Dragon do PC.");
        local=pair[0];remote=pair[1];
        if(!local.equals("-")&&(!local.matches("(?:10|192\\.168|172\\.(?:1[6-9]|2[0-9]|3[01]))\\.[0-9.]{3,11}")
            ||!local.matches("[0-9]{1,3}(?:\\.[0-9]{1,3}){3}")||!InetAddress.getByName(local).getHostAddress().equals(local)))
            throw new IOException("Rede local inválida.");
        if(!remote.equals("-")&&!remote.matches("[a-z0-9-]{1,63}\\.trycloudflare\\.com"))
            throw new IOException("Endereço remoto inválido.");
        if(!paired&&local.equals("-")&&remote.equals("-"))throw new IOException("Sem conexão.");
    }
    SSLSocket open(SSLSocketFactory tls,String key)throws Exception {
        if(!local.equals("-")&&(remote.equals("-")||System.nanoTime()>=retryLocal)){
            Socket direct=new Socket(Proxy.NO_PROXY);
            try{
                direct.connect(new InetSocketAddress(local,48781),remote.equals("-")?5000:1200);
                return verify(tls,direct,3500);
            }catch(Exception e){
                close(direct);
                if(remote.equals("-"))throw e;
                retryLocal=System.nanoTime()+60000000000L;
            }
        }
        String endpoint=select(key,null);
        try{
            return verify(tls,websocket(key,endpoint),15000);
        }catch(Exception failed){
            if(!paired)throw failed;
            String updated=select(key,endpoint);
            if(updated.equals(endpoint))throw failed;
            return verify(tls,websocket(key,updated),15000);
        }
    }
    // Serialize lookups across WebView sockets. Retry only connection setup,
    // never replay a POST after any application bytes have been sent.
    private synchronized String select(String key,String failed)throws Exception{
        if(!paired)return remote;
        if(failed!=null&&!failed.equals(remote))return remote;
        if(initial||failed!=null||remote.equals("-")){
            initial=false;
            if(System.nanoTime()>=nextLookup){
                try{remote=Discovery.find(key);}
                catch(Exception unavailable){
                    if(remote.equals("-"))throw unavailable;
                }finally{nextLookup=System.nanoTime()+4000000000L;}
            }
        }
        if(remote.equals("-"))throw new IOException("Aguardando o Dragon do PC.");
        return remote;
    }
    private SSLSocket verify(SSLSocketFactory tls,Socket raw,int timeout)throws Exception{
        try{
            SSLSocket s=(SSLSocket)tls.createSocket(raw,"dragon.local",48781,true);
            s.setSoTimeout(timeout);
            s.setTcpNoDelay(true);
            s.startHandshake();
            s.setSoTimeout(0);
            return s;
        }catch(Exception e){close(raw);throw e;}
    }
    private static void close(Socket s){try{s.close();}catch(Exception ignored){}}
    private Socket websocket(String key,String endpoint)throws Exception{
        String hash=Bridge.hash(key.getBytes(StandardCharsets.US_ASCII));
        String proof=Bridge.hash(("dragon-ws:"+hash).getBytes(StandardCharsets.US_ASCII));
        InetAddress loop=InetAddress.getByName("127.0.0.1");
        try(ServerSocket pair=new ServerSocket(0,1,loop)){
            Socket client=new Socket(loop,pair.getLocalPort());
            try{
                pair.setSoTimeout(1500);
                Socket pipe=pair.accept();
                try{
                    if(pipe.getPort()!=client.getLocalPort())throw new IOException();
                    pipe.setTcpNoDelay(true);
                    OutputStream down=pipe.getOutputStream();
                    WebSocket ws=new WebSocketFactory().setVerifyHostname(true).setConnectionTimeout(8000).setSocketTimeout(15000)
                        .createSocket("wss://"+endpoint+"/dragon")
                        .addHeader("X-Dragon-Route",proof).setPingInterval(20000).setFrameQueueSize(8)
                        .addListener(new WebSocketAdapter(){
                            public void onBinaryMessage(WebSocket w,byte[] data)throws Exception{down.write(data);}
                            public void onDisconnected(WebSocket w,WebSocketFrame a,WebSocketFrame b,boolean r){close(pipe);}
                            public void onError(WebSocket w,WebSocketException x){close(pipe);}
                            public void handleCallbackError(WebSocket w,Throwable t){close(pipe);}
                        });
                    try{
                        ws.connect();
                        ws.getSocket().setSoTimeout(0);
                        Thread sender=new Thread(()->{
                            byte[] buffer=new byte[32768];
                            try(InputStream in=pipe.getInputStream()){
                                for(int n;ws.isOpen()&&(n=in.read(buffer))!=-1;)ws.sendBinary(Arrays.copyOf(buffer,n));
                            }catch(IOException ignored){}finally{close(pipe);ws.disconnect();}
                        },"Dragon-stream");
                        sender.setDaemon(true);sender.start();
                        return client;
                    }catch(Exception e){ws.disconnect();throw e;}
                }catch(Exception e){close(pipe);throw e;}
            }catch(Exception e){close(client);throw e;}
        }
    }
}
