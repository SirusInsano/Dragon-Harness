package com.sirusinsano.dragon;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.os.*;
import java.util.concurrent.*;
import org.json.*;

public final class Alerts extends JobService {
    static final int JOB=3108;
    static final String CHANNEL="dragon_tasks";
    private static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile JobParameters running;

    static void schedule(Context c,boolean enable){
        SharedPreferences p=c.getSharedPreferences("private",MODE_PRIVATE);
        JobScheduler scheduler=c.getSystemService(JobScheduler.class);
        if(!enable){
            scheduler.cancel(JOB);
            p.edit().putBoolean("alerts",false).remove("since").remove("pending").apply();
            c.getSystemService(NotificationManager.class).cancelAll();
            return;
        }
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Atividade do Dragon",NotificationManager.IMPORTANCE_DEFAULT));
        if(!nm.areNotificationsEnabled())return;
        if(scheduler.getPendingJob(JOB)==null){
            int result=scheduler.schedule(new JobInfo.Builder(JOB,new ComponentName(c,Alerts.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15*60*1000L).setPersisted(true).build());
            if(result!=JobScheduler.RESULT_SUCCESS)return;
        }
        p.edit().putBoolean("alerts",true).putLong("since",p.getLong("since",System.currentTimeMillis())).apply();
    }
    public boolean onStartJob(JobParameters params){
        running=params;
        worker.execute(()->{
            try{if(running==params)poll(this);}
            catch(Exception ignored){}
            new Handler(getMainLooper()).post(()->{if(running==params){running=null;jobFinished(params,false);}});
        });
        return true;
    }
    public boolean onStopJob(JobParameters params){running=null;return false;}
    static synchronized void poll(Context c)throws Exception{
        SharedPreferences prefs=c.getSharedPreferences("private",MODE_PRIVATE);
        if(!prefs.getBoolean("alerts",false))return;
        Bridge b=Bridge.load(prefs);
        if(b==null)return;
        JSONObject response=b.call(new JSONObject().put("action","alerts").put("since",prefs.getLong("since",System.currentTimeMillis())));
        if(!prefs.getBoolean("alerts",false))return;
        int pending=response.getInt("pending"),done=response.getInt("done"),failed=response.getInt("failed");
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        if(pending==0)nm.cancel(13);
        else if(pending!=prefs.getInt("pending",0))notice(c,13,"O Dragon precisa de você","Há uma pergunta ou autorização pendente no PC.");
        if(done+failed>0)notice(c,14,"Atividade do Dragon",done+" tarefa(s) concluída(s) · "+failed+" com erro ou limite de tokens.");
        prefs.edit().putLong("since",response.getLong("now")).putInt("pending",pending).apply();
    }
    static void notice(Context c,int id,String title,String text){
        PendingIntent view=PendingIntent.getActivity(c,1,new Intent(c,Main.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        c.getSystemService(NotificationManager.class).notify(id,new Notification.Builder(c,CHANNEL)
            .setSmallIcon(android.R.drawable.stat_notify_chat).setContentTitle(title).setContentText(text)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(view).setAutoCancel(true).build());
    }
}