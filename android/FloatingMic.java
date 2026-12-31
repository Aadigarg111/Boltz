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
  static volatile boolean connected;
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
    connected=true;wm=getSystemService(WindowManager.class);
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
      @Override public void onUpdateSelection(int a,int b,int c,int d,int start,int end){
        super.onUpdateSelection(a,b,c,d,start,end);
        if(pending!=null&&(a!=c||b!=d)){
          boolean visible=retryVisible;
          clearPending();
          if(visible&&bubble!=null)bubble.send("clearRecovery()");
        }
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
    return EditorSession.allowsBubble(info.inputType,info.imeOptions);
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
    if(wm==null||!getSharedPreferences("mic",0).getBoolean("consent",false)||!getSharedPreferences("mic",0).getBoolean("on",false)||!eligible()){hide();return;}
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
      anchorX=getSharedPreferences("mic",0).getInt("anchorX",1000)<500?0:1000;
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
  private boolean touching,holding;
  private final Runnable hold=()->{
    if(shown&&touching&&!dragging){
      holding=true;
      bubble.send("window.bubbleGesture?.('hold')");
    }
  };
  private void finishTouch(){
    main.removeCallbacks(hold);touching=false;holding=false;dragging=false;
  }
  private boolean touch(MotionEvent e){
    if(!shown||expanded&&!touching)return false;
    switch(e.getActionMasked()){
      case MotionEvent.ACTION_DOWN:
        downX=e.getRawX();downY=e.getRawY();startX=layout.x;startY=layout.y;
        touching=true;dragging=holding=false;main.postDelayed(hold,235);return true;
      case MotionEvent.ACTION_MOVE:
        if(!touching)return false;
        if(holding)return true;
        float dx=e.getRawX()-downX,dy=e.getRawY()-downY;
        if(!dragging&&Math.hypot(dx,dy)<ViewConfiguration.get(this).getScaledTouchSlop())return true;
        main.removeCallbacks(hold);dragging=true;
        int top=keyboardTop();if(top<0){hide();return true;}
        int left=dp(8),right=Math.max(left,wm.getCurrentWindowMetrics().getBounds().width()-layout.width-dp(8));
        int low=dp(24),high=Math.max(low,top-layout.height-dp(8));
        layout.x=clamp(startX+Math.round(dx),left,right);
        layout.y=clamp(startY+Math.round(dy),low,high);
        anchorX=layout.x<(left+right)/2?0:1000;
        anchorY=high>low?Math.round(1000f*(high-layout.y)/(high-low)):0;
        try{wm.updateViewLayout(bubble,layout);}catch(RuntimeException ex){hide();}
        return true;
      case MotionEvent.ACTION_UP:
      case MotionEvent.ACTION_CANCEL:
        if(!touching)return false;
        if(dragging){
          getSharedPreferences("mic",0).edit().putInt("anchorX",anchorX).putInt("anchorY",anchorY).apply();
          main.post(check);
        }else if(e.getActionMasked()==MotionEvent.ACTION_CANCEL||holding&&Math.abs(e.getRawY()-downY)>dp(85)){
          bubble.send("window.bubbleGesture?.('cancel')");
        }else if(holding)bubble.send("window.bubbleGesture?.('release')");
        else bubble.send("window.bubbleGesture?.('tap')");
        finishTouch();return true;
      default:return touching;
    }
  }
  private void hide(){
    editor.close();finishTouch();clearPending();expanded=false;
    if(shown){
      shown=false; bubble.stop(); bubble.send("window.keyboardHidden?.()");
      try{wm.removeViewImmediate(bubble);}catch(RuntimeException ignored){}
      main.postDelayed(expire,60000);
    }
  }
  long captureSession(){return editor.capture();}
  boolean validSession(long token){return editor.valid(token);}
  // AccessibilityInputConnection.commitText returns void. Watch selection
  // movement, without fetching the field's contents, before offering a retry.
  private String pending;
  private long pendingToken=-1;
  private boolean retryVisible;
  private final Runnable confirm=()->{
    if(pending!=null&&shown&&editor.valid(pendingToken)){
      retryVisible=true;
      bubble.send("window.pasteFailed?.()");
      message("Text missing? Tap Paste once. Otherwise dismiss with ×.");
    }
  };
  private void clearPending(){
    main.removeCallbacks(confirm);pending=null;pendingToken=-1;retryVisible=false;
  }
  boolean insert(long start,String text){
    if(!editor.valid(start)||text==null||text.trim().isEmpty())return false;
    return main.post(()->{
      if(!editor.valid(start))return;
      clearPending();
      try{
        if(!eligible()||keyboardTop()<0){hide();return;}
        pending=text;pendingToken=start;
        InputMethod.AccessibilityInputConnection conn=getInputMethod().getCurrentInputConnection();
        if(conn==null){confirm.run();return;}
        conn.commitText(text,1,null);
        main.postDelayed(confirm,1000);
      }catch(RuntimeException unavailable){confirm.run();}
    });
  }
  void recovery(boolean show){
    long token=editor.capture();
    main.post(()->{
      if(!editor.valid(token))return;
      if(!show)clearPending();
      if(show&&!retryVisible){bubble.send("clearRecovery()");return;}
      resize(show,true);
    });
  }
  boolean retryPaste(long token){
    if(!editor.valid(token))return false;
    return main.post(()->{
      if(!editor.valid(token)||token!=pendingToken||pending==null||!retryVisible)return;
      String text=pending;clearPending();
      try{
        if(!eligible()||keyboardTop()<0)return;
        InputMethod.AccessibilityInputConnection conn=getInputMethod().getCurrentInputConnection();
        if(conn==null)throw new IllegalStateException();
        conn.commitText(text,1,null);
      }catch(RuntimeException unavailable){message("Could not paste. Check the text field.");}
    });
  }
  void expand(boolean active){resize(active,false);}
  private void resize(boolean active,boolean recovery){
    long token=editor.capture();
    main.post(()->{
      if(!editor.valid(token)||layout==null||wm==null)return;
      int idle=dp(getSharedPreferences("mic",0).getInt("size",56));
      if(active&&!recovery)clearPending();
      expanded=active;
      layout.width=active?Math.max(idle,Math.min(dp(224),wm.getCurrentWindowMetrics().getBounds().width()-dp(16))):idle;
      layout.height=active?dp(!recovery&&getSharedPreferences("mic",0).getBoolean("live",true)?88:48):idle;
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
    connected=false;hide();discard();main.removeCallbacksAndMessages(null);
    if(wm!=null)unregisterReceiver(screen);
    wm=null;
    super.onDestroy();
  }
}
