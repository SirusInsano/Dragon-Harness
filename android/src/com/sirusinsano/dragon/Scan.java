package com.sirusinsano.dragon;

import android.app.*;
import android.content.*;
import android.os.*;
import android.view.*;
import android.widget.*;
import android.hardware.Camera;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;

@SuppressWarnings("deprecation")
public final class Scan extends Activity implements SurfaceHolder.Callback, Camera.PreviewCallback {
    Camera camera;
    long last;
    SurfaceView surface;
    boolean ready;
    protected void onCreate(Bundle state){
        super.onCreate(state);
        FrameLayout root=new FrameLayout(this);
        surface=new SurfaceView(this);
        surface.getHolder().addCallback(this);
        root.addView(surface);
        TextView t=new TextView(this);
        t.setText("Aponte a câmera para o QR do Dragon no PC");
        t.setTextColor(0xffffffff);t.setBackgroundColor(0xcc111b21);t.setGravity(Gravity.CENTER);
        t.setTextSize(16);t.setPadding(24,60,24,44);
        root.addView(t,new FrameLayout.LayoutParams(-1,-2,Gravity.TOP));
        setContentView(root);
    }
    public void surfaceCreated(SurfaceHolder holder){ready=true;start();}
    public void surfaceChanged(SurfaceHolder h,int format,int w,int height){}
    public void surfaceDestroyed(SurfaceHolder h){ready=false;release();}
    protected void onResume(){super.onResume();if(ready)start();}
    protected void onPause(){release();super.onPause();}
    void release(){
        if(camera!=null){camera.setPreviewCallback(null);camera.stopPreview();camera.release();camera=null;}
    }
    void start(){
        if(camera!=null)return;
        try{
            camera=Camera.open();camera.setDisplayOrientation(90);
            Camera.Parameters p=camera.getParameters();
            if(p.getSupportedFocusModes().contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE))
                p.setFocusMode(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE);
            Camera.Size best=null;
            for(Camera.Size s:p.getSupportedPreviewSizes())if(s.width<=1280&&(best==null||s.width>best.width))best=s;
            if(best!=null)p.setPreviewSize(best.width,best.height);
            camera.setParameters(p);
            camera.setPreviewDisplay(surface.getHolder());camera.setPreviewCallback(this);camera.startPreview();
        }catch(Exception e){Toast.makeText(this,"Câmera indisponível. Cole o código.",Toast.LENGTH_LONG).show();finish();}
    }
    public void onPreviewFrame(byte[] data,Camera c){
        if(camera==null||isFinishing()||SystemClock.elapsedRealtime()-last<300)return;
        last=SystemClock.elapsedRealtime();
        try{
            Camera.Size s=c.getParameters().getPreviewSize();
            LuminanceSource lum=new PlanarYUVLuminanceSource(data,s.width,s.height,0,0,s.width,s.height,false);
            String code=new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(lum))).getText();
            if(code.startsWith("DH2|")){setResult(RESULT_OK,new Intent().putExtra("code",code));finish();}
        }catch(ReaderException|RuntimeException ignored){}
    }
}
