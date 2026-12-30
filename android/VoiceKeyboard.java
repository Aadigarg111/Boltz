package in.boltzvoice.ime;
import android.inputmethodservice.InputMethodService;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.widget.FrameLayout;
public final class VoiceKeyboard extends InputMethodService {
  private VoiceView view;
  volatile boolean active;
  @Override public View onCreateInputView(){
    if(view!=null){view.stop();view.destroy();}
    FrameLayout frame=new FrameLayout(this);
    view=new VoiceView(this,this);
    frame.addView(view,new FrameLayout.LayoutParams(-1,Math.round(227*getResources().getDisplayMetrics().density)));
    return frame;
  }
  @Override public boolean onEvaluateFullscreenMode(){return false;}
  @Override public void onStartInputView(EditorInfo info,boolean restarting){
    super.onStartInputView(info,restarting);
    int kind=info.inputType&0xfff;
    active=kind!=129&&kind!=145&&kind!=225&&kind!=18;
    if(view!=null)view.send("window.keyboardShown?.()");
  }
  @Override public void onFinishInputView(boolean finishing){
    active=false;if(view!=null){view.stop();view.send("window.keyboardHidden?.()");}
    super.onFinishInputView(finishing);
  }
  @Override public void onDestroy(){if(view!=null){view.stop();view.destroy();}super.onDestroy();}
}
