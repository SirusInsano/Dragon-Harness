package com.sirusinsano.dragon;

import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.*;
import org.json.JSONObject;

// A loopback-only WebView transport. The PC checks a temporary HttpOnly
// credential, exact Host and Origin on HTTP and WebSocket requests alike.
final class Tunnel implements Closeable {
    private final Set<Socket> active=Collections.newSetFromMap(new ConcurrentHashMap<Socket,Boolean>());
    private final ExecutorService pool=Executors.newCachedThreadPool();
    private final Semaphore budget=new Semaphore(10);
    private final ServerSocket listener;
    private final Bridge bridge;
    private final SSLSocketFactory tls;
    final String url;
    Tunnel(Bridge b,int port)throws Exception{
        bridge=b;
        tls=b.sockets();
        ServerSocket local;
        InetAddress loop=InetAddress.getByName("127.0.0.1");
        try{local=new ServerSocket(port,10,loop);}
        catch(BindException busy){local=new ServerSocket(0,10,loop);}
        listener=local;
        url="http://127.0.0.1:"+listener.getLocalPort()+"/";
    }
    int port(){return listener.getLocalPort();}
    String start()throws Exception{
        JSONObject reply=bridge.call(new JSONObject().put("action","workspace").put("port",port()));
        if(!reply.optBoolean("enabled"))return null;
        String token=reply.getString("token");
        if(!token.matches("[0-9a-f]{64}"))throw new IOException();
        pool.execute(()->{
            while(!listener.isClosed()){
                try{
                    Socket client=listener.accept();
                    if(!budget.tryAcquire()||listener.isClosed()){drop(client);continue;}
                    active.add(client);
                    try{pool.execute(()->connect(client));}
                    catch(RejectedExecutionException done){drop(client);return;}
                }catch(IOException done){return;}
            }
        });
        session=token;return token;
    }
    private volatile String session;
    private HttpURLConnection request(String address)throws Exception{
        if(listener.isClosed()||session==null||!address.startsWith(url+"dragon/"))throw new IOException();
        HttpURLConnection c=(HttpURLConnection)new URL(address).openConnection(Proxy.NO_PROXY);
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(6000);
        c.setReadTimeout(25000);
        c.setRequestProperty("Cookie","dragon="+session);
        c.setRequestProperty("Accept-Encoding","identity");
        return c;
    }
    boolean alive(){
        try{
            HttpURLConnection c=request(url+"dragon/status");
            try{return c.getResponseCode()==200;}finally{c.disconnect();}
        }catch(Exception e){return false;}
    }
    void save(String address,android.content.ContentResolver resolver,android.net.Uri target)throws Exception{
        HttpURLConnection c=request(address);
        try{
            long size=c.getContentLengthLong();
            if(c.getResponseCode()!=200||size<1||size>512L*1024*1024)throw new IOException();
            try(InputStream in=c.getInputStream();OutputStream out=resolver.openOutputStream(target,"wt")){
                if(out==null)throw new IOException();
                byte[] bytes=new byte[65536];long received=0;
                for(int n;(n=in.read(bytes))!=-1;){
                    if((received+=n)>size)throw new IOException();
                    out.write(bytes,0,n);
                }
                if(received!=size)throw new EOFException();
            }
        }finally{c.disconnect();}
    }
    private void connect(Socket client){
        try(SSLSocket up=(SSLSocket)tls.createSocket()){
            active.add(up);
            try{
                if(listener.isClosed())return;
                up.connect(new InetSocketAddress(bridge.ip,48781),6000);
                up.setSoTimeout(10000);
                up.setTcpNoDelay(true);
                client.setTcpNoDelay(true);
                up.startHandshake();
                up.setSoTimeout(0);
                pool.execute(()->pump(up,client));
                pump(client,up);
            }finally{active.remove(up);}
        }catch(Exception ignored){}finally{drop(client);budget.release();}
    }
    private void pump(Socket src,Socket dst){
        try{
            InputStream in=src.getInputStream();
            OutputStream out=dst.getOutputStream();
            byte[] bytes=new byte[32768];
            for(int n;(n=in.read(bytes))!=-1;)out.write(bytes,0,n);
        }catch(IOException ignored){}finally{drop(src);drop(dst);}
    }
    private void drop(Socket s){
        active.remove(s);
        try{s.close();}catch(IOException ignored){}
    }
    public void close(){
        try{listener.close();}catch(IOException ignored){}
        for(Socket s:active)drop(s);
        pool.shutdownNow();
    }
}
