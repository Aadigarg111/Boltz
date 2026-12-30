package in.boltzvoice.ime;
import android.app.Activity;
import android.os.Bundle;
public final class MainActivity extends Activity {
  private VoiceView view;
  @Override public void onCreate(Bundle b){
    super.onCreate(b);view=new VoiceView(this,null);setContentView(view);
    view.setOnApplyWindowInsetsListener((v,i)->{
      v.setPadding(0,i.getSystemWindowInsetTop(),0,i.getSystemWindowInsetBottom());return i;
    });
    if(checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)!=0)
      requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO},11);
  }
  @Override public void onResume(){super.onResume();view.send("window.checkFloating?.()");}
  @Override public void onPause(){view.stop();view.send("stop(true)");super.onPause();}
  @Override public void onDestroy(){view.dispose();super.onDestroy();}
}
