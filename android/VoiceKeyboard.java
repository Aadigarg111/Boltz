package in.boltzvoice.ime;

import android.inputmethodservice.InputMethodService;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.widget.FrameLayout;

public final class VoiceKeyboard extends InputMethodService {
  private VoiceView view;
  private final EditorSession editor = new EditorSession();

  long captureSession(){return editor.capture();}
  boolean validSession(long token){return editor.valid(token);}

  private void invalidate(){
    editor.close();
    if(view!=null){
      view.stop();
      view.send("window.keyboardHidden?.()");
    }
  }

  @Override public View onCreateInputView(){
    invalidate();
    if(view!=null)view.dispose();
    FrameLayout frame=new FrameLayout(this);
    view=new VoiceView(this,this);
    frame.addView(view,new FrameLayout.LayoutParams(-1,Math.round(227*getResources().getDisplayMetrics().density)));
    return frame;
  }
  @Override public boolean onEvaluateFullscreenMode(){return false;}

  // An editor can restart without the input-view hiding and may even reuse
  // its InputConnection proxy. Treat every logical editor start as new.
  @Override public void onStartInput(EditorInfo info,boolean restarting){
    invalidate();
    super.onStartInput(info,restarting);
  }
  @Override public void onStartInputView(EditorInfo info,boolean restarting){
    invalidate();
    super.onStartInputView(info,restarting);
    boolean permitted=info!=null && info.packageName!=null && EditorSession.permits(info.inputType,false);
    editor.open(permitted);
    if(view!=null&&permitted)view.send("window.keyboardShown?.()");
  }
  @Override public void onFinishInputView(boolean finishing){
    invalidate();
    super.onFinishInputView(finishing);
  }
  @Override public void onFinishInput(){
    invalidate();
    super.onFinishInput();
  }
  @Override public void onDestroy(){
    editor.close();
    if(view!=null){view.dispose();view=null;}
    super.onDestroy();
  }
}
