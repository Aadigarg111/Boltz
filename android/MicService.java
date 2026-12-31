package in.boltzvoice.ime;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.os.*;

// A user gesture requests a recording. AudioRecord is opened only after Android
// has accepted foreground promotion. All owner changes run on the main thread.
public final class MicService extends Service {
  private static VoiceView owner;
  private static int request;
  private static volatile MicService running;
  private static volatile boolean armed;
  private static final String CHANNEL="boltz_recording";
  private static final String STOP="in.boltzvoice.android.STOP";
  private static final Handler main=new Handler(Looper.getMainLooper());
  private static final Runnable timeout=()->fail();
  private static final Runnable idle=()->{if(armed&&owner==null)disarm();};

  static boolean ready(){return armed&&running!=null;}
  static void arm(Context context){
    if(owner!=null)return;
    if(armed){disarm();return;}
    armed=true;
    launch(context);
  }
  static void request(VoiceView view,int id){
    if(owner!=null){view.result(id,false);return;}
    owner=view;request=id;
    main.removeCallbacks(idle);
    main.postDelayed(timeout,5000);
    if(running!=null)running.promote();
    else launch(view.getContext());
  }
  private static void launch(Context context){
    try{context.startForegroundService(new Intent(context,MicService.class));}
    catch(RuntimeException denied){fail();}
  }
  private static void fail(){
    VoiceView view=owner;owner=null;
    main.removeCallbacks(timeout);
    if(view!=null)view.result(request,false);
    disarm();
  }
  private static void disarm(){
    armed=false;
    main.removeCallbacks(idle);
    if(running!=null){
      MicService old=running;running=null;
      old.stopForeground(STOP_FOREGROUND_REMOVE);
      old.stopSelf();
    }
  }
  static void release(VoiceView view){
    if(owner!=view)return;
    owner=null;main.removeCallbacks(timeout);
    if(armed&&running!=null)running.promote();else disarm();
  }
  private void promote(){
    if(owner==null&&!armed){disarm();return;}
    try{
      NotificationManager nm=getSystemService(NotificationManager.class);
      nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Voice typing",NotificationManager.IMPORTANCE_LOW));
      PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,MicService.class).setAction(STOP),PendingIntent.FLAG_IMMUTABLE);
      Notification n=new Notification.Builder(this,CHANNEL)
        .setSmallIcon(android.R.drawable.ic_btn_speak_now)
        .setContentTitle(owner==null?"Boltz is ready":"Boltz is listening")
        .setContentText(owner==null?"Microphone off. Tap Stop to end this session.":"Tap Stop to cancel dictation.")
        .setOngoing(true).addAction(new Notification.Action.Builder(null,"Stop",stop).build()).build();
      if(Build.VERSION.SDK_INT>=30)startForeground(31,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
      else startForeground(31,n);
    }catch(RuntimeException denied){fail();return;}
    if(owner==null){
      main.removeCallbacks(idle);main.postDelayed(idle,10*60*1000L);
    }else{
      main.removeCallbacks(timeout);
      VoiceView v=owner;
      boolean ok=v.openSession(request);
      v.result(request,ok);
      if(!ok)release(v);
    }
  }
  @Override public int onStartCommand(Intent i,int flags,int id){
    running=this;
    if(i==null||STOP.equals(i.getAction())){
      VoiceView active=owner;owner=null;disarm();
      if(active!=null){active.stop();active.send("window.stopRecording?.()");}
    }else promote();
    return START_NOT_STICKY;
  }
  @Override public IBinder onBind(Intent i){return null;}
  @Override public void onDestroy(){
    if(running==this){
      VoiceView active=owner;running=null;armed=false;owner=null;
      main.removeCallbacks(timeout);main.removeCallbacks(idle);
      if(active!=null){active.stop();active.send("window.stopRecording?.()");}
    }
    super.onDestroy();
  }
}
