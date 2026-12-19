package com.sirusinsano.dragon;

import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.view.*;
import android.widget.*;
import android.webkit.*;
import android.os.*;
import android.text.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import java.util.UUID;
import java.util.concurrent.*;
import org.json.*;

public final class Main extends Activity {
    static final int BG=0xff0d1118,CARD=0xff19222d,MINT=0xff68ecd0,INK=0xffeaf1f6,SUB=0xff9baec3;
    final ExecutorService io=Executors.newSingleThreadExecutor(),updates=Executors.newSingleThreadExecutor();
    final Handler ui=new Handler(Looper.getMainLooper());
    SharedPreferences prefs;
    LinearLayout root,body;
    EditText input;
    ScrollView scroll;
    TextView status,send,badge,title;
    Bridge bridge;
    String id="",draft="",request="",version="",available="",model="",activity="";
    boolean visible,running,sending,updating,loading;
    int epoch=0;
    long cursor=-1,period=5000;
    final Runnable refresh=()->history();
    int dp(int v){return Math.round(v*getResources().getDisplayMetrics().density);}
    GradientDrawable shape(int c,int radius){
        GradientDrawable g=new GradientDrawable();g.setColor(c);g.setCornerRadius(dp(radius));return g;
    }
    TextView label(String s,int size,int c,boolean strong){
        TextView v=new TextView(this);
        v.setText(s);v.setTextSize(size);v.setTextColor(c);
        if(strong)v.setTypeface(Typeface.DEFAULT_BOLD);
        v.setGravity(Gravity.CENTER_VERTICAL);v.setLineSpacing(dp(2),1);
        return v;
    }
    TextView action(String s,boolean filled,View.OnClickListener fn){
        TextView v=label(s,15,filled?BG:INK,true);
        v.setGravity(Gravity.CENTER);v.setMinHeight(dp(48));v.setMinWidth(dp(48));
        v.setPadding(dp(13),0,dp(13),0);v.setBackground(shape(filled?MINT:CARD,16));
        v.setOnClickListener(fn);v.setFocusable(true);return v;
    }
    LinearLayout layout(boolean column){
        LinearLayout v=new LinearLayout(this);v.setOrientation(column?1:0);
        if(!column)v.setGravity(Gravity.CENTER_VERTICAL);return v;
    }
    void place(LinearLayout p,View v,int w,int h,int space,float weight){
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(w,h,weight);
        if(p.getOrientation()==1)lp.topMargin=dp(space);else lp.leftMargin=dp(space);
        p.addView(v,lp);
    }
    ImageView logo(int size){
        ImageView v=new ImageView(this);v.setImageResource(R.drawable.dragon);
        v.setMinimumWidth(dp(size));v.setMinimumHeight(dp(size));return v;
    }
    void say(String msg){Toast.makeText(this,msg,Toast.LENGTH_LONG).show();}
    protected void onCreate(Bundle saved){
        super.onCreate(saved);
        prefs=getSharedPreferences("private",MODE_PRIVATE);
        try{version=getPackageManager().getPackageInfo(getPackageName(),0).versionName;}catch(Exception ignored){}
        root=layout(true);root.setBackgroundColor(BG);
        getWindow().setStatusBarColor(BG);getWindow().setNavigationBarColor(BG);
        if(Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view,in)->{
                Insets i=in.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                int x=web==null?dp(16):0,y=web==null?dp(12):0;
                view.setPadding(i.left+x,i.top+y,i.right+x,i.bottom+y);return WindowInsets.CONSUMED;
            });
        }else root.setPadding(dp(16),dp(12),dp(16),dp(12));
        setContentView(root);
        bridge=Bridge.load(prefs);
        locked=prefs.getBoolean("biometric",false);
        if(locked){getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);root.setVisibility(View.INVISIBLE);}
        getSystemService(android.net.ConnectivityManager.class).registerDefaultNetworkCallback(networks);
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0,this::back);
    }
    final Guard guard=new Guard(this);
    boolean locked,retrying,probing,started;
    long retryMs=2000;
    WebView panel;
    String pendingDownload;
    final ExecutorService monitor=Executors.newSingleThreadExecutor();
    final Runnable heartbeat=()->probe();
    final android.net.ConnectivityManager.NetworkCallback networks=new android.net.ConnectivityManager.NetworkCallback(){
        public void onAvailable(android.net.Network network){
            ui.post(()->{if(visible&&!locked){retryMs=2000;nextProbe(1200);}});
        }
    };
    void nextProbe(long ms){
        ui.removeCallbacks(heartbeat);
        if(visible&&!locked&&bridge!=null)ui.postDelayed(heartbeat,ms);
    }
    void probe(){
        if(!visible||locked||bridge==null||probing)return;
        if(retrying){workspace();return;}
        final Bridge b=bridge;final int gen=epoch;
        probing=true;
        monitor.execute(()->{
            try{
                JSONObject r=b.call(new JSONObject().put("action","ping"));
                boolean access=r.optBoolean("full");
                final Tunnel test=tunnel;
                boolean intact=test==null||test.alive();
                ui.post(()->{
                    probing=false;
                    if(!visible||locked||gen!=epoch||bridge!=b){nextProbe(5000);return;}
                    retryMs=2000;
                    if(full&&web!=null&&(!access||!intact)){workspace();return;}
                    if(web!=null)status.setText("●  PC");
                    nextProbe(45000);
                });
                Alerts.poll(this);
            }catch(Exception e){
                ui.post(()->{
                    probing=false;
                    if(gen==epoch&&web!=null)status.setText("Reconectando…");
                    nextProbe(retryMs);retryMs=Math.min(60000,retryMs*2);
                });
            }
        });
    }
    protected void onStart(){
        super.onStart();
        if(locked){
            guard.verify(()->{
                locked=false;root.setVisibility(View.VISIBLE);
                if(!started)launch();
                check(false);
                nextProbe(800);
            },()->{if(!isDestroyed())finish();});
        }else if(!started)launch();
        if(!locked)check(false);
    }
    void launch(){
        started=true;
        if(bridge==null)pairScreen();else workspace();
    }
    protected void onStop(){
        if(prefs.getBoolean("biometric",false)){
            locked=true;
            root.setVisibility(View.INVISIBLE);
        }
        super.onStop();
    }
    void protection(){
        final boolean enable=!prefs.getBoolean("biometric",false);
        guard.verify(()->{
            prefs.edit().putBoolean("biometric",enable).apply();
            if(enable)getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else if(bridge!=null)getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            say(enable?"Proteção ativada.":"Proteção desativada.");
        },()->say("Confira a biometria ou o bloqueio de tela do aparelho."));
    }
    void enableAlerts(){
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},71);return;
        }
        Alerts.schedule(this,true);
        if(!prefs.getBoolean("alerts",false))say("Permita as notificações nas configurações do Android.");
        else{say("Avisos periódicos ativados.");nextProbe(1500);}
    }
    void closePanel(){
        if(panel==null)return;
        root.removeView(panel);panel.stopLoading();panel.destroy();panel=null;
        if(web!=null){web.setVisibility(View.VISIBLE);if(visible)web.onResume();}
        if(status!=null&&web!=null)status.setText("●  PC");
    }
    void showPanel(String section){
        if(tunnel==null||web==null){say("Libere o app completo no PC para acessar a central.");return;}
        closePanel();
        final String origin=tunnel.url+"dragon/";
        WebView p=new WebView(this);panel=p;
        p.setBackgroundColor(BG);
        p.getSettings().setJavaScriptEnabled(true);
        p.getSettings().setAllowFileAccess(false);
        p.getSettings().setAllowContentAccess(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(p,false);
        p.setWebViewClient(new WebViewClient(){
            public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                String dest=r.getUrl().toString();
                if(r.hasGesture()&&dest.startsWith(origin+"save/"))saveAs(dest,"entrega","application/octet-stream");
                return true;
            }
            public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                String dest=r.getUrl().toString();
                if(dest.startsWith(origin)||dest.startsWith("data:image/"))return null;
                return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",null,null);
            }
        });
        p.setDownloadListener((url,ua,disposition,mime,size)->{
            if(url.startsWith(origin+"save/"))saveAs(url,URLUtil.guessFileName(url,disposition,mime),mime);
        });
        web.onPause();web.setVisibility(View.GONE);
        place(root,p,-1,0,0,1);
        p.loadUrl(origin+"#"+section);
    }
    void saveAs(String url,String filename,String mime){
        android.net.Uri parsed=android.net.Uri.parse(url);
        String suggested=parsed.getQueryParameter("name");
        if(suggested!=null&&suggested.length()<=160&&suggested.matches("[^/\\\\\\p{Cntrl}]+")&&!suggested.startsWith("."))filename=suggested;
        url=parsed.buildUpon().clearQuery().fragment(null).build().toString();
        if(tunnel==null||pendingDownload!=null||!url.startsWith(tunnel.url+"dragon/save/")||!url.substring(url.lastIndexOf('/')+1).matches("[a-f0-9-]{36}"))return;
        pendingDownload=url;
        try{startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType(mime==null?"application/octet-stream":mime)
                .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,filename.replaceAll("[/\\\\\\\\]","_")),73);}
        catch(Exception ex){pendingDownload=null;say("Selecione um gerenciador de arquivos.");}
    }
    void download(android.net.Uri dest){
        String url=pendingDownload;pendingDownload=null;
        if(dest==null||!"content".equals(dest.getScheme())||url==null||tunnel==null||!url.startsWith(tunnel.url+"dragon/save/"))return;
        final Tunnel owner=tunnel;
        say("Baixando do PC…");
        updates.execute(()->{
            try{
                owner.save(url,getContentResolver(),dest);
                ui.post(()->say("Arquivo salvo."));
            }catch(Exception e){ui.post(()->say("Download incompleto. Confira a conexão e tente de novo."));}
        });
    }
    protected void onResume(){super.onResume();visible=true;if(panel!=null)panel.onResume();else if(web!=null)web.onResume();history();nextProbe(4000);}
    protected void onPause(){visible=false;ui.removeCallbacks(heartbeat);if(panel!=null)panel.onPause();if(web!=null)web.onPause();ui.removeCallbacks(refresh);super.onPause();}
    protected void onDestroy(){epoch++;guard.cancel();getSystemService(android.net.ConnectivityManager.class).unregisterNetworkCallback(networks);closeWorkspace();monitor.shutdownNow();io.shutdownNow();updates.shutdownNow();super.onDestroy();}
    public void onBackPressed(){back();}
    void back(){if(account!=null){launch();return;}if(panel!=null)closePanel();else if(web!=null&&web.canGoBack())web.goBack();else if(bridge!=null&&!id.isEmpty())chat("");else finish();}
    Tunnel tunnel;
    WebView web;
    ValueCallback<android.net.Uri[]> chooser;
    boolean full;
    void closeWorkspace(){
        if(account!=null){account.close();account=null;root.removeView(accountView);accountView.destroy();accountView=null;}
        closePanel();retrying=false;
        if(chooser!=null){chooser.onReceiveValue(null);chooser=null;}
        if(web!=null){
            root.removeView(web);
            web.stopLoading();web.destroy();web=null;
        }
        if(tunnel!=null){
            CookieManager.getInstance().setCookie(tunnel.url,"dragon=; Path=/; HttpOnly; Max-Age=0; SameSite=Strict");
            tunnel.close();tunnel=null;
        }
        full=false;
    }
    void workspace(){
        id="";header();full=true;
        if(!prefs.getBoolean("biometric",false))getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        status.setText("Abrindo o Dragon no PC…");
        place(body,logo(62),dp(62),dp(62),26,0);
        place(body,label("Seu espaço de trabalho",25,INK,true),-1,-2,16,0);
        place(body,new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal),-1,dp(8),18,0);
        ((ProgressBar)body.getChildAt(2)).setIndeterminate(true);
        final int gen=epoch;
        final Bridge b=bridge;
        io.execute(()->{
            Tunnel attempt=null;
            try{
                attempt=new Tunnel(b,prefs.getInt("port",0));
                String token=attempt.start();
                final Tunnel ready=attempt;
                runOnUiThread(()->{
                    if(gen!=epoch){ready.close();return;}
                    if(token==null){ready.close();unavailable(true);return;}
                    tunnel=ready;
                    prefs.edit().putInt("port",ready.port()).apply();
                    CookieManager.getInstance().setCookie(ready.url,"dragon="+token+"; Path=/; HttpOnly; SameSite=Strict",ok->{
                        if(gen!=epoch)return;
                        if(ok)showWeb(ready.url);else unavailable(false);
                    });
                });
            }catch(Exception ex){
                if(attempt!=null)attempt.close();
                runOnUiThread(()->{if(gen==epoch){unavailable(false);if(retryMs<=4000)failure(ex);}});
            }
        });
    }
    void unavailable(boolean lock){
        header();full=true;
        retrying=!lock;if(retrying){nextProbe(retryMs);retryMs=Math.min(60000,retryMs*2);}
        status.setText(lock?"Celular pareado":"Conexão interrompida");
        place(body,logo(64),dp(64),dp(64),28,0);
        place(body,action("Acessar histórico na nuvem",false,v->showAccount()),-1,-2,14,0);
        place(body,label(lock?"Libere o Dragon completo":"Reconecte ao PC",25,INK,true),-1,-2,20,0);
        place(body,label(lock?"No computador, abra Aplicativo → Parear celular e escolha “Liberar modelos e ferramentas”. Isso dá a este aparelho acesso aos projetos, sessões e ferramentas do PC. Só precisa fazer uma vez por pareamento.":"Confira a rede e deixe o Dragon aberto no PC. O celular procura o endereço do PC automaticamente.",16,SUB,false),-1,-2,12,0);
        place(body,action(lock?"Já liberei no PC":"Tentar novamente",true,v->workspace()),-1,-2,24,0);
        place(body,action("Ler novo QR",false,v->scan()),-1,-2,8,0);
        place(body,action("Abrir conversa leve",false,v->chat(prefs.getString("last",""))),-1,-2,12,0);
    }
    void showWeb(String url){
        root.removeAllViews();
        LinearLayout bar=layout(false);
        bar.setBackgroundColor(0xff151517);
        bar.setPadding(dp(12),0,dp(6),0);
        place(bar,logo(24),dp(24),dp(24),0,0);
        place(bar,label("Dragon Harness",15,INK,true),0,-2,9,1);
        status=label("Conectando…",12,MINT,false);status.setSingleLine(true);
        place(bar,status,-2,-2,4,0);
        TextView opts=action("•••",false,v->menu());opts.setContentDescription("Opções do celular");
        opts.setBackgroundColor(Color.TRANSPARENT);
        place(bar,opts,-2,dp(44),4,0);
        place(root,bar,-1,-2,0,0);
        badge=action("",true,v->install());place(root,badge,-1,-2,0,0);showVersion();
        WebView w=new WebView(this);web=w;
        w.setBackgroundColor(0xff151517);
        w.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        WebSettings settings=w.getSettings();
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);
        settings.setDomStorageEnabled(true);settings.setJavaScriptEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptThirdPartyCookies(w,false);
        w.setWebViewClient(new WebViewClient(){
            public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                String dest=r.getUrl().toString();
                if(dest.equals(url)||dest.startsWith(url+"#"))return false;
                if(r.isForMainFrame()&&r.hasGesture()&&dest.startsWith("https://")){
                    try{startActivity(new Intent(Intent.ACTION_VIEW,r.getUrl()));}catch(Exception ignored){}
                }
                return true;
            }
            public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                String dest=r.getUrl().toString();
                if(dest.startsWith(url)||dest.startsWith("data:")||dest.startsWith("blob:"))return null;
                return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",null,null);
            }
            public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){
                if(v==web&&r.isForMainFrame())ui.post(()->{if(v==web)unavailable(false);});
            }
            public void onReceivedHttpError(WebView v,WebResourceRequest r,WebResourceResponse resp){
                if(v==web&&resp.getStatusCode()==403&&r.isForMainFrame())ui.post(()->{if(v==web)unavailable(false);});
            }
            public void onPageFinished(WebView v,String page){if(v==web)status.setText("●  PC");}
        });
        w.setWebChromeClient(new WebChromeClient(){
            public boolean onShowFileChooser(WebView view,ValueCallback<android.net.Uri[]> callback,FileChooserParams p){
                if(view!=web||chooser!=null||!url.equals(view.getUrl()))return false;
                Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,p.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                try{chooser=callback;startActivityForResult(pick,42);return true;}
                catch(Exception ex){chooser=null;return false;}
            }
        });
        place(root,w,-1,0,0,1);
        root.requestApplyInsets();
        retryMs=2000;nextProbe(30000);
        w.loadUrl(url);
    }
    void header(){
        closeWorkspace();root.requestApplyInsets();
        epoch++;loading=false;ui.removeCallbacks(refresh);root.removeAllViews();
        LinearLayout row=layout(false);
        place(row,logo(39),dp(39),dp(39),0,0);
        LinearLayout text=layout(true);
        title=label("Dragon Harness",19,INK,true);
        status=label("PC  ·  Rede privada",12,MINT,false);status.setSingleLine(true);
        place(text,title,-1,-2,0,0);place(text,status,-1,-2,0,0);
        place(row,text,0,-2,10,1);
        TextView options=action("•••",false,v->menu());options.setContentDescription("Opções");
        place(row,options,-2,-2,6,0);place(root,row,-1,-2,0,0);
        badge=action("",true,v->install());place(root,badge,-1,-2,10,0);showVersion();
        scroll=new ScrollView(this);body=layout(true);
        body.setPadding(0,dp(12),0,dp(16));scroll.addView(body);
        place(root,scroll,-1,0,8,1);
    }
    Account account;
    WebView accountView;
    void showAccount(){
        header();full=false;
        status.setText("Conta e sincronização");
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        root.removeView(scroll);
        accountView=new WebView(this);
        accountView.setBackgroundColor(BG);
        place(root,accountView,-1,0,0,1);
        account=new Account(this,accountView,prefs);
    }
    void pairScreen(){
        id="";header();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        place(body,logo(74),dp(74),dp(74),26,0);
        place(body,action("Entrar ou criar conta",true,v->showAccount()),-1,dp(50),15,0);
        place(body,label("Conecte seu PC",29,INK,true),-1,-2,20,0);
        place(body,label("Acesse os projetos, modelos, arquivos e ferramentas do Dragon pelo celular. As tarefas rodam no seu PC.",16,SUB,false),-1,-2,8,0);
        LinearLayout steps=layout(true);steps.setBackground(shape(CARD,22));
        steps.setPadding(dp(18),dp(16),dp(18),dp(18));
        String[] items={"Abra o Dragon no PC e confira a rede.","No Dragon, abra Aplicativo → Parear celular.","Leia o QR e libere o app completo no PC."};
        for(int n=0;n<items.length;n++){
            LinearLayout row=layout(false);
            place(row,label("0"+(n+1),14,MINT,true),dp(33),-2,0,0);
            place(row,label(items[n],15,INK,false),0,-2,0,1);place(steps,row,-1,-2,n==0?0:17,0);
        }
        place(body,steps,-1,-2,22,0);
        place(body,action("Ler QR do PC",true,v->scan()),-1,dp(54),22,0);
        place(body,action("Inserir código",false,v->manual()),-1,-2,10,0);
        place(body,label("Pareie apenas com um PC de confiança.",13,SUB,false),-1,-2,16,0);
    }
    void scan(){
        if(checkSelfPermission(android.Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{android.Manifest.permission.CAMERA},11);
        else startActivityForResult(new Intent(this,Scan.class),12);
    }
    public void onRequestPermissionsResult(int n,String[] p,int[] r){
        super.onRequestPermissionsResult(n,p,r);
        if(n==71){if(r.length>0&&r[0]==PackageManager.PERMISSION_GRANTED)enableAlerts();else say("Notificações desativadas.");return;}
        if(n==11&&r.length>0&&r[0]==PackageManager.PERMISSION_GRANTED)scan();
        else say("Use Inserir código se preferir conectar sem câmera.");
    }
    protected void onActivityResult(int n,int result,Intent data){
        super.onActivityResult(n,result,data);
        if(n==73)download(result==RESULT_OK&&data!=null?data.getData():null);
        if(n==42&&chooser!=null){
            android.net.Uri[] files=WebChromeClient.FileChooserParams.parseResult(result,data);
            if(result==RESULT_OK&&data!=null&&data.getClipData()!=null){
                ClipData items=data.getClipData();
                files=new android.net.Uri[items.getItemCount()];
                for(int i=0;i<files.length;i++)files[i]=items.getItemAt(i).getUri();
            }
            if(files!=null)for(android.net.Uri uri:files)if(uri==null||!"content".equals(uri.getScheme())||(getPackageName()+".update").equals(uri.getAuthority())){files=null;break;}
            chooser.onReceiveValue(files);chooser=null;
        }
        if(n==12&&result==RESULT_OK&&data!=null)connect(data.getStringExtra("code"));
        if(n==24&&getPackageManager().canRequestPackageInstalls())install();
    }
    void manual(){
        EditText code=new EditText(this);
        code.setSingleLine();code.setHint("Código de uso único");code.setInputType(129);code.setSaveEnabled(false);
        code.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Código do PC").setView(code)
            .setPositiveButton("Conectar",(d,i)->connect(code.getText().toString())).setNegativeButton("Cancelar",null).create();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);dialog.show();
    }
    void connect(String code){
        if(loading)return;
        loading=true;status.setText("Verificando o PC…");int gen=epoch;
        io.execute(()->{
            try{
                Bridge result=Bridge.pair(code);result.save(prefs);
                runOnUiThread(()->{if(gen==epoch){bridge=result;workspace();}});
            }catch(Exception err){runOnUiThread(()->{if(gen==epoch){loading=false;status.setText("Não conectado");failure(err);}});}
        });
    }
    void chat(String session){
        if(!prefs.getBoolean("biometric",false))getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        id=session;cursor=-1;running=false;sending=false;period=5000;model="";activity="";
        prefs.edit().putString("last",id).apply();header();
        status.setText("Conectando ao PC…");
        if(id.isEmpty()){
            place(body,label("Conversas",26,INK,true),-1,-2,6,0);
            place(body,label("Iniciadas pelo celular",14,SUB,false),-1,-2,2,0);
            place(root,action("＋  Nova conversa",true,v->create()),-1,dp(52),0,0);
            list();
        }else{
            LinearLayout row=layout(false);
            TextView back=action("‹",false,v->chat(""));back.setTextSize(24);back.setContentDescription("Conversas");
            place(row,back,dp(48),-2,0,0);
            input=new EditText(this);input.setHint("Mensagem ao Dragon");input.setTextColor(INK);input.setHintTextColor(SUB);
            input.setTextSize(15);input.setMinHeight(dp(48));input.setMaxLines(5);input.setBackground(shape(CARD,16));
            input.setPadding(dp(14),dp(10),dp(12),dp(10));input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(8000)});
            place(row,input,0,-2,8,1);
            send=action("↑",true,v->{if(running)stop();else message();});
            send.setTextSize(23);send.setContentDescription("Enviar");
            place(row,send,dp(48),dp(48),8,0);place(root,row,-1,-2,0,0);history();
        }
    }
    interface Response {void show(JSONObject v)throws Exception;}
    void call(String action,JSONObject args,Response ok,Runnable error){
        final int gen=epoch;final Bridge b=bridge;final String session=id;
        io.execute(()->{
            try{
                JSONObject answer=b.call(args.put("action",action).put("id",session));
                runOnUiThread(()->{if(gen==epoch)try{ok.show(answer);}catch(Exception ex){error.run();}});
            }catch(Exception ex){runOnUiThread(()->{
                if(gen!=epoch)return;
                status.setText("Sem conexão  ·  Toque para tentar");
                status.setOnClickListener(v->{if(full)workspace();else if(id.isEmpty())list();else history();});
                if(!action.equals("history")||period<10000)failure(ex);
                error.run();
            });}
        });
    }
    void failure(Exception ex){
        String msg=ex.getMessage();
        if(msg!=null&&(msg.startsWith("Acesso ")||msg.startsWith("Confira ")||msg.startsWith("Dragon ")||msg.startsWith("Código ")))say(msg);
        else say("Confira a conexão do PC. A reconexão é automática no aparelho pareado.");
    }
    void list(){
        if(loading)return;loading=true;
        call("list",new JSONObject(),answer->{
            loading=false;status.setText("●  PC conectado");status.setOnClickListener(null);
            while(body.getChildCount()>2)body.removeViewAt(2);
            JSONArray rows=answer.getJSONArray("sessions");
            if(rows.length()==0)place(body,label("Comece uma conversa para enviar sua primeira tarefa ao PC.",16,SUB,false),-1,-2,40,0);
            for(int n=0;n<rows.length();n++){
                JSONObject row=rows.getJSONObject(n);String target=row.getString("id");
                TextView button=action(row.getString("title"),false,v->chat(target));
                button.setGravity(Gravity.START|Gravity.CENTER_VERTICAL);button.setPadding(dp(17),dp(15),dp(17),dp(15));
                place(body,button,-1,-2,10,0);
            }
        },()->loading=false);
    }
    void create(){
        if(loading)return;loading=true;
        call("new",new JSONObject(),answer->chat(answer.getString("id")),()->loading=false);
    }
    void message(){
        String text=input.getText().toString().trim();
        if(sending||text.isEmpty())return;
        if(!draft.equals(text)||request.isEmpty()){draft=text;request=UUID.randomUUID().toString();}
        sending=true;input.setEnabled(false);send.setEnabled(false);status.setText("Enviando…");
        JSONObject json=new JSONObject();
        try{json.put("text",text).put("requestId",request);}catch(Exception e){return;}
        call("send",json,a->{
            request="";draft="";sending=false;input.setEnabled(true);send.setEnabled(true);input.setText("");
            cursor=-1;history();
        },()->{sending=false;input.setEnabled(true);send.setEnabled(true);});
    }
    void stop(){
        call("stop",new JSONObject(),v->history(),()->{});
    }
    void schedule(){
        ui.removeCallbacks(refresh);
        if(visible&&!id.isEmpty())ui.postDelayed(refresh,period);
    }
    void history(){
        if(bridge==null||id.isEmpty()||loading||!visible)return;
        loading=true;ui.removeCallbacks(refresh);
        JSONObject json=new JSONObject();
        try{json.put("cursor",cursor);}catch(Exception ignored){}
        call("history",json,a->{
            loading=false;running=a.optBoolean("running");period=running?1700:11500;
            model=a.optString("model");activity=a.optString("activity",activity);
            status.setOnClickListener(null);
            status.setText(a.optBoolean("pending")?"Aguardando confirmação no PC":running?
                "Em execução"+(activity.isEmpty()?"…":"  ·  "+activity):"●  "+(model.isEmpty()?"PC conectado":model));
            send.setText(running?"■":"↑");send.setContentDescription(running?"Interromper":"Enviar");
            cursor=a.optLong("cursor",-1);
            if(a.has("messages")){
                boolean bottom=body.getHeight()-scroll.getScrollY()-scroll.getHeight()<dp(120);
                body.removeAllViews();JSONArray messages=a.getJSONArray("messages");
                if(messages.length()==0){
                    place(body,label("O que vamos fazer?",24,INK,true),-1,-2,26,0);
                    place(body,label("Envie uma tarefa. O Dragon trabalha no PC e responde aqui.",16,SUB,false),-1,-2,9,0);
                }
                for(int n=0;n<messages.length();n++){
                    JSONObject m=messages.getJSONObject(n);
                    String role=m.getString("role");boolean mine=role.equals("user");
                    TextView author=label(mine?"Você":role.equals("assistant")?"Dragon":"Aviso",13,mine?SUB:MINT,true);
                    if(mine)author.setGravity(Gravity.END);
                    place(body,author,-1,-2,16,0);
                    TextView line=label(m.getString("text"),16,INK,false);
                    line.setTextIsSelectable(true);line.setLineSpacing(dp(3),1);
                    if(mine){line.setBackground(shape(CARD,17));line.setPadding(dp(14),dp(11),dp(14),dp(11));}
                    LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-2,-2);
                    lp.gravity=mine?Gravity.END:Gravity.START;lp.topMargin=dp(6);if(mine)lp.leftMargin=dp(32);
                    body.addView(line,lp);
                }
                if(bottom)scroll.post(()->scroll.scrollTo(0,body.getHeight()));
            }
            schedule();
        },()->{loading=false;period=Math.min(60000,period*2);schedule();});
    }
    void menu(){
        String[] options=bridge==null?new String[]{"Minha conta e histórico","Parear PC","Buscar atualizações","Abrir GitHub"}:
            new String[]{"Minha conta e histórico",panel!=null?"Voltar ao chat":"Painel de agentes","Navegador do agente","Arquivos e vídeos",prefs.getBoolean("alerts",false)?"Desativar avisos":"Ativar avisos",prefs.getBoolean("biometric",false)?"Desativar proteção":"Ativar biometria",full?"Reconectar ao Dragon":"Abrir Dragon completo","Conversas leves","Buscar atualizações","Abrir GitHub","Desconectar este celular"};
        new AlertDialog.Builder(this).setTitle("Dragon Harness  "+version).setItems(options,(d,i)->{
            switch(options[i]){
                case "Minha conta e histórico":showAccount();break;
                case "Parear PC":pairScreen();break;
                case "Voltar ao chat":closePanel();break;
                case "Painel de agentes":showPanel("agents");break;
                case "Navegador do agente":showPanel("browser");break;
                case "Arquivos e vídeos":showPanel("files");break;
                case "Ativar avisos":enableAlerts();break;
                case "Desativar avisos":Alerts.schedule(this,false);say("Avisos desativados.");break;
                case "Ativar biometria":case "Desativar proteção":protection();break;
                case "Abrir Dragon completo":case "Reconectar ao Dragon":workspace();break;
                case "Conversas leves":chat("");break;
                case "Buscar atualizações":check(true);break;
                case "Abrir GitHub":startActivity(new Intent(Intent.ACTION_VIEW,android.net.Uri.parse("https://github.com/"+UpdateFile.REPO)));break;
                default:new AlertDialog.Builder(this).setMessage("Esquecer este PC e revogar o acesso do celular?").setPositiveButton("Desconectar",(a,n)->{
                    call("disconnect",new JSONObject(),ok->forget(),()->{
                        forget();say("Acesso local removido. Se o PC estiver offline, revogue também pelo atalho do PC.");
                    });
                }).setNegativeButton("Cancelar",null).show();
            }
        }).show();
    }
    void forget(){Alerts.schedule(this,false);closeWorkspace();WebStorage.getInstance().deleteAllData();CookieManager.getInstance().removeAllCookies(null);prefs.edit().remove("port").remove("link").remove("last").apply();bridge=null;draft=request="";pairScreen();}
    void showVersion(){
        if(badge==null)return;
        badge.setVisibility(available.isEmpty()?View.GONE:View.VISIBLE);
        badge.setText("Instalar atualização  "+available);
    }
    void check(boolean force){
        if(updating)return;
        updating=true;
        if(force)say("Consultando o GitHub…");
        updates.execute(()->{
            try{
                String next=UpdateFile.check(this);
                prefs.edit().putLong("checked",System.currentTimeMillis()).apply();
                runOnUiThread(()->{available=next==null?"":next;showVersion();if(next==null&&force)say("Você já está na versão atual.");updating=false;});
            }catch(Exception e){runOnUiThread(()->{updating=false;if(force)say("Não foi possível verificar esta versão.");});}
        });
    }
    void install(){try{UpdateFile.install(this);}catch(Exception ex){say("Atualização inválida ou instalador indisponível.");}}
}
