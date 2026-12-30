package in.boltzvoice.ime;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.InputMethod;
import android.app.KeyguardManager;
import android.content.*;
import android.graphics.*;
import android.os.*;
import android.text.InputType;
import android.view.*;
import android.view.accessibility.*;
import android.view.inputmethod.EditorInfo;
import android.widget.Toast;

// Android 13+ accessibility input connection. Only window types and bounds are
// needed to locate the IME. Never traverse nodes or request the field's text.
public final class FloatingMic extends AccessibilityService {
  private WindowManager wm;
  private VoiceView bubble;
  private WindowManager.LayoutParams layout;
  private final Handler main = new Handler(Looper.getMainLooper());
  private final Runnable expire = () -> discard();
  private boolean shown;
  // Some keyboards animate after the window event or close without ending input.
  private final Runnable check = new Runnable(){
    public void run(){
      main.removeCallbacks(this);
      refresh();
      if(wm!=null && eligible())main.postDelayed(this,shown?220:450);
    }
  };
  private volatile long session;
  private volatile boolean allowed;
  private final BroadcastReceiver screen = new BroadcastReceiver(){
    public void onReceive(Context context, Intent intent){hide();}
  };
  @Override protected void onServiceConnected(){
    wm=getSystemService(WindowManager.class);
    registerReceiver(screen,new IntentFilter(Intent.ACTION_SCREEN_OFF),RECEIVER_NOT_EXPORTED);
    main.post(check);
  }
  @Override public InputMethod onCreateInputMethod(){
    return new InputMethod(this){
      @Override public void onStartInput(EditorInfo info,boolean restarting){
        super.onStartInput(info,restarting);
        hide();
        main.post(check);
      }
      @Override public void onFinishInput(){
        hide();
        super.onFinishInput();
      }
    };
  }
  public void onAccessibilityEvent(AccessibilityEvent e){main.removeCallbacks(check);main.post(check);}
  public void onInterrupt(){hide();}
  private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
  private boolean eligible(){
    InputMethod method=getInputMethod();
    if(method==null || !method.getCurrentInputStarted() || method.getCurrentInputConnection()==null ||
       getSystemService(KeyguardManager.class).isKeyguardLocked() || !getSystemService(PowerManager.class).isInteractive())return false;
    EditorInfo info=method.getCurrentInputEditorInfo();
    if(info==null || info.packageName==null)return false;
    int kind=info.inputType & InputType.TYPE_MASK_CLASS;
    int variant=info.inputType & InputType.TYPE_MASK_VARIATION;
    return kind==InputType.TYPE_CLASS_TEXT && variant!=InputType.TYPE_TEXT_VARIATION_PASSWORD &&
        variant!=InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD && variant!=InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD;
  }
  private int keyboardTop(){
    Rect r=new Rect();
    for(AccessibilityWindowInfo window:getWindows()){
      if(window.getType()==AccessibilityWindowInfo.TYPE_INPUT_METHOD){
        window.getBoundsInScreen(r);
        if(r.height()>dp(60) && r.top>dp(80))return r.top;
      }
    }
    // Some keyboards report a full-screen input-method window.
    WindowMetrics metrics=wm.getCurrentWindowMetrics();
    int ime=metrics.getWindowInsets().getInsets(WindowInsets.Type.ime()).bottom;
    return ime>dp(60)?metrics.getBounds().height()-ime:-1;
  }
  private void refresh(){
    if(wm==null||!getSharedPreferences("mic",0).getBoolean("on",true)||!eligible()){hide();return;}
    int top=keyboardTop();
    if(top<0){hide();return;}
    main.removeCallbacks(expire);
    if(bubble==null){
      bubble=new VoiceView(this,null,this);
      bubble.setBackgroundColor(Color.TRANSPARENT);
      layout=new WindowManager.LayoutParams(dp(56),dp(56),WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL|
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,PixelFormat.TRANSLUCENT);
      layout.gravity=Gravity.TOP|Gravity.RIGHT;
      layout.setFitInsetsTypes(0);
      layout.x=dp(14);
    }
    int y=Math.max(dp(24),top-dp(164));
    if(shown && y==layout.y)return;
    layout.y=y;
    try{
      if(shown)wm.updateViewLayout(bubble,layout);
      else{
        layout.width=layout.height=dp(getSharedPreferences("mic",0).getInt("size",56));
        wm.addView(bubble,layout);
        shown=true;allowed=true;
        bubble.send("window.keyboardShown?.()");
      }
    }catch(RuntimeException ex){hide();}
  }
  private void hide(){
    allowed=false; session++;
    if(shown){
      shown=false; bubble.stop(); bubble.send("window.keyboardHidden?.()");
      try{wm.removeViewImmediate(bubble);}catch(IllegalArgumentException ignored){}
      main.postDelayed(expire,60000);
    }
  }
  long captureSession(){return allowed?session:-1;}
  void insert(long start,String text){
    main.post(()->{
      if(!allowed || start!=session || !eligible() || keyboardTop()<0 || text.trim().isEmpty())return;
      InputMethod.AccessibilityInputConnection conn=getInputMethod().getCurrentInputConnection();
      if(conn!=null)conn.commitText(text,1,null);
    });
  }
  void expand(boolean active){
    main.post(()->{
      if(layout==null)return;
      int idle=dp(getSharedPreferences("mic",0).getInt("size",56));
      layout.width=active?Math.min(dp(322),getResources().getDisplayMetrics().widthPixels-dp(24)):idle;
      layout.height=active?dp(getSharedPreferences("mic",0).getBoolean("live",true)?132:56):idle;
      if(shown)wm.updateViewLayout(bubble,layout);
    });
  }
  void message(String message){
    main.post(()->{if(shown)Toast.makeText(this,message,Toast.LENGTH_SHORT).show();});
  }
  private void discard(){
    if(!shown && bubble!=null){bubble.dispose();bubble=null;}
  }
  @Override public void onDestroy(){
    hide();discard();main.removeCallbacksAndMessages(null);
    if(wm!=null)unregisterReceiver(screen);
    wm=null;
    super.onDestroy();
  }
}
