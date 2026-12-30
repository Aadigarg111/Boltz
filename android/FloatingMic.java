package in.boltzvoice.ime;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.InputMethod;
import android.app.KeyguardManager;
import android.content.*;
import android.graphics.*;
import android.os.*;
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
  private boolean shown, expanded;
  private int anchorX, anchorY;
  private boolean dragging;
  private float downX, downY;
  private int startX,startY;
  // Some keyboards animate after the window event or close without ending input.
  private final Runnable check = new Runnable(){
    public void run(){
      main.removeCallbacks(this);
      try {
        refresh();
        if(wm!=null && eligible())main.postDelayed(this,shown?220:450);
      }catch(RuntimeException unavailable){hide();}
    }
  };
  private final EditorSession editor = new EditorSession();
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
    return EditorSession.permits(info.inputType,true);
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
      layout.gravity=Gravity.TOP|Gravity.LEFT;
      layout.setFitInsetsTypes(0);
      layout.x=0;
      bubble.setOnTouchListener((view,event)->touch(event));
    }
    if(!shown){
      expanded=false;
      int idle=dp(getSharedPreferences("mic",0).getInt("size",56));
      layout.width=layout.height=idle;
      anchorX=getSharedPreferences("mic",0).getInt("anchorX",1000);
      anchorY=getSharedPreferences("mic",0).getInt("anchorY",0);
    }else if(dragging)return;
    int oldX=layout.x,oldY=layout.y,oldWidth=layout.width,oldHeight=layout.height;
    if(shown&&!expanded){layout.width=layout.height=dp(getSharedPreferences("mic",0).getInt("size",56));}
    position(top);
    try{
      if(shown){if(oldX!=layout.x||oldY!=layout.y||oldWidth!=layout.width||oldHeight!=layout.height)wm.updateViewLayout(bubble,layout);}
      else{
        wm.addView(bubble,layout);
        shown=true;editor.open(true);
        bubble.send("window.keyboardShown?.()");
      }
    }catch(RuntimeException ex){hide();}
  }
  private int clamp(int n,int min,int max){return Math.max(min,Math.min(n,Math.max(min,max)));}
  private void position(int top){
    int width=wm.getCurrentWindowMetrics().getBounds().width();
    int left=dp(8),right=Math.max(left,width-layout.width-dp(8));
    int low=dp(24),high=Math.max(low,top-layout.height-dp(8));
    layout.x=left+Math.round((right-left)*anchorX/1000f);
    layout.y=high-Math.round((high-low)*anchorY/1000f);
  }
  private boolean touch(MotionEvent e){
    if(expanded||!shown)return false;
    switch(e.getActionMasked()){
      case MotionEvent.ACTION_DOWN:
        downX=e.getRawX();downY=e.getRawY();startX=layout.x;startY=layout.y;dragging=false;return false;
      case MotionEvent.ACTION_MOVE:
        float dx=e.getRawX()-downX,dy=e.getRawY()-downY;
        if(!dragging&&Math.hypot(dx,dy)<ViewConfiguration.get(this).getScaledTouchSlop())return false;
        if(!dragging){
          dragging=true;
          MotionEvent cancel=MotionEvent.obtain(e);cancel.setAction(MotionEvent.ACTION_CANCEL);
          bubble.onTouchEvent(cancel);cancel.recycle();
        }
        int top=keyboardTop();if(top<0){hide();return true;}
        int left=dp(8),right=Math.max(left,wm.getCurrentWindowMetrics().getBounds().width()-layout.width-dp(8));
        int low=dp(24),high=Math.max(low,top-layout.height-dp(8));
        layout.x=clamp(startX+Math.round(dx),left,right);
        layout.y=clamp(startY+Math.round(dy),low,high);
        anchorX=right>left?Math.round(1000f*(layout.x-left)/(right-left)):0;
        anchorY=high>low?Math.round(1000f*(high-layout.y)/(high-low)):0;
        try{wm.updateViewLayout(bubble,layout);}catch(RuntimeException ex){hide();}
        return true;
      case MotionEvent.ACTION_UP:
      case MotionEvent.ACTION_CANCEL:
        if(!dragging)return false;
        dragging=false;
        getSharedPreferences("mic",0).edit().putInt("anchorX",anchorX).putInt("anchorY",anchorY).apply();
        return true;
      default:return dragging;
    }
  }
  private void hide(){
    editor.close();dragging=false;expanded=false;
    if(shown){
      shown=false; bubble.stop(); bubble.send("window.keyboardHidden?.()");
      try{wm.removeViewImmediate(bubble);}catch(RuntimeException ignored){}
      main.postDelayed(expire,60000);
    }
  }
  long captureSession(){return editor.capture();}
  boolean validSession(long token){return editor.valid(token);}
  boolean insert(long start,String text){
    if(!editor.valid(start)||text==null||text.trim().isEmpty())return false;
    return main.post(()->{
      if(!editor.valid(start))return;
      try{
        if(!eligible() || keyboardTop()<0)return;
        InputMethod.AccessibilityInputConnection conn=getInputMethod().getCurrentInputConnection();
        if(conn!=null)conn.commitText(text,1,null);
      }catch(RuntimeException unavailable){hide();}
    });
  }
  void expand(boolean active){
    long token=editor.capture();
    main.post(()->{
      if(!editor.valid(token)||layout==null||wm==null)return;
      int idle=dp(getSharedPreferences("mic",0).getInt("size",56));
      expanded=active;
      layout.width=active?Math.max(idle,Math.min(dp(224),wm.getCurrentWindowMetrics().getBounds().width()-dp(16))):idle;
      layout.height=active?dp(getSharedPreferences("mic",0).getBoolean("live",true)?88:48):idle;
      int top=keyboardTop();
      if(shown&&top>=0){position(top);try{wm.updateViewLayout(bubble,layout);}catch(RuntimeException ex){hide();}}
    });
  }
  void message(String message){
    long token=editor.capture();
    main.post(()->{if(shown&&editor.valid(token))Toast.makeText(this,message,Toast.LENGTH_SHORT).show();});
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
