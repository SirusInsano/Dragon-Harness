package com.sirusinsano.dragon;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.os.*;
import android.net.Uri;
import android.database.*;
import android.provider.Settings;
import java.io.*;
import java.net.*;
import javax.net.ssl.HttpsURLConnection;
import java.util.Arrays;
import org.json.*;

public final class UpdateFile extends ContentProvider {
    static final String REPO="SirusInsano/Dragon-Harness";
    static final String NAME="Dragon-Harness-Android.apk";
    static final Uri URI=Uri.parse("content://com.sirusinsano.dragon.update/"+NAME);
    static final String MIME="application/vnd.android.package-archive";
    static File file(Context ctx){return new File(ctx.getCacheDir(),NAME);}
    public boolean onCreate(){return true;}
    public String getType(Uri uri){return URI.equals(uri)?MIME:null;}
    public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{
        if(!URI.equals(uri)||!"r".equals(mode))throw new FileNotFoundException();
        return ParcelFileDescriptor.open(file(getContext()),ParcelFileDescriptor.MODE_READ_ONLY);
    }
    public Cursor query(Uri uri,String[] projection,String sel,String[] args,String order){
        if(!URI.equals(uri))return null;
        MatrixCursor c=new MatrixCursor(new String[]{"_display_name","_size"});
        c.addRow(new Object[]{NAME,file(getContext()).length()});return c;
    }
    public Uri insert(Uri uri,ContentValues v){throw new UnsupportedOperationException();}
    public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
    public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}

    static HttpsURLConnection open(String target)throws IOException{
        URL url=new URL(target);
        for(int i=0;i<6;i++){
            String h=url.getHost();
            if(!url.getProtocol().equals("https")||!(h.equals("api.github.com")||h.equals("github.com")||h.endsWith(".githubusercontent.com")))throw new IOException();
            HttpsURLConnection c=(HttpsURLConnection)url.openConnection();
            c.setRequestProperty("User-Agent","DragonHarness-Android");
            c.setConnectTimeout(9000);c.setReadTimeout(20000);c.setInstanceFollowRedirects(false);
            int status=c.getResponseCode();
            if(status==200)return c;
            String dest=c.getHeaderField("Location");c.disconnect();
            if(status<300||status>399||dest==null)throw new IOException();
            url=new URL(url,dest);
        }
        throw new IOException();
    }
    static PackageInfo validate(Context ctx,File apk)throws Exception{
        PackageManager pm=ctx.getPackageManager();
        PackageInfo old=pm.getPackageInfo(ctx.getPackageName(),PackageManager.GET_SIGNING_CERTIFICATES);
        PackageInfo next=pm.getPackageArchiveInfo(apk.getPath(),PackageManager.GET_SIGNING_CERTIFICATES);
        if(next==null||!ctx.getPackageName().equals(next.packageName)||next.getLongVersionCode()<=old.getLongVersionCode()
           ||next.signingInfo==null||!Arrays.equals(old.signingInfo.getApkContentsSigners(),next.signingInfo.getApkContentsSigners()))
            throw new SecurityException("Assinatura ou versão incorreta");
        return next;
    }
    static String check(Context ctx)throws Exception{
        File apk=file(ctx);
        if(apk.isFile()){
            try{return validate(ctx,apk).versionName;}catch(Exception invalid){apk.delete();}
        }
        HttpsURLConnection c=open("https://api.github.com/repos/"+REPO+"/releases/latest");
        JSONObject release;
        try{release=new JSONObject(Bridge.read(c,1024*1024));}finally{c.disconnect();}
        String tag=release.getString("tag_name");
        String version=ctx.getPackageManager().getPackageInfo(ctx.getPackageName(),0).versionName;
        if(tag.equals("v"+version))return null;
        if(!tag.matches("v[0-9]+\\.[0-9]+\\.[0-9]+"))throw new IOException();
        File tmp=new File(ctx.getCacheDir(),"incoming.apk");
        c=open("https://github.com/"+REPO+"/releases/download/"+tag+"/"+NAME);
        try{
            try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(tmp)){
                byte[] buf=new byte[16384];int total=0;
                for(int n;(n=in.read(buf))!=-1;){if((total+=n)>25*1024*1024)throw new IOException();out.write(buf,0,n);}
            }
            PackageInfo info=validate(ctx,tmp);
            if(!tag.equals("v"+info.versionName)||!tmp.renameTo(apk))throw new IOException();
            return info.versionName;
        }finally{c.disconnect();tmp.delete();}
    }
    static void install(Activity a)throws Exception{
        validate(a,file(a));
        if(!a.getPackageManager().canRequestPackageInstalls()){
            a.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+a.getPackageName())),24);
            return;
        }
        a.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(URI,MIME).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
    }
}