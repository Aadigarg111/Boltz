package in.boltzvoice.ime;
import android.app.Activity;
import android.os.Bundle;
import android.widget.FrameLayout;
public final class MainActivity extends Activity {
  private VoiceView view;
  @Override public void onCreate(Bundle b){
    super.onCreate(b);
    FrameLayout frame=new FrameLayout(this);
    frame.setBackgroundColor(0xff101114);
    frame.setOnApplyWindowInsetsListener((v,i)->{
      v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;
    });
    view=new VoiceView(this,null);frame.addView(view,new FrameLayout.LayoutParams(-1,-1));setContentView(frame);
  }
  void toggleSession(){
    if(!MicService.ready()&&android.os.Build.VERSION.SDK_INT>=33&&
       checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=0&&
       !getSharedPreferences("mic",0).getBoolean("askedNotifications",false)){
      getSharedPreferences("mic",0).edit().putBoolean("askedNotifications",true).apply();
      requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},12);
      return;
    }
    MicService.arm(this);
  }
  @Override public void onRequestPermissionsResult(int code,String[] p,int[] r){
    super.onRequestPermissionsResult(code,p,r);
    if(code==12&&!MicService.ready()&&!isFinishing()){
      MicService.arm(this);
      view.postDelayed(()->view.send("window.checkFloating?.()"),600);
    }
    view.send("window.checkFloating?.()");
  }
  @Override public void onBackPressed(){
    view.evaluateJavascript("window.backPage?.()",result->{if(!"true".equals(result))finish();});
  }
  @Override public void onResume(){super.onResume();view.send("window.checkFloating?.()");}
  @Override public void onPause(){view.stop();view.send("window.stopRecording?.()");super.onPause();}
  @Override public void onDestroy(){view.dispose();super.onDestroy();}
}
