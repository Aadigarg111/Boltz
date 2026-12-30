package in.boltzvoice.ime;
import android.webkit.*;
import android.content.*;
import android.media.*;
import android.view.inputmethod.*;
import android.util.Base64;
import android.provider.Settings;
import java.io.*;
public final class VoiceView extends WebView {
  private final VoiceKeyboard keyboard;
  private final FloatingMic floating;
  private volatile long session = -1;
  private volatile boolean disposed;
  private volatile AudioRecord recorder;
  private volatile InputConnection target;
  VoiceView(Context c, VoiceKeyboard k){
    this(c,k,null);
  }
  VoiceView(Context c, VoiceKeyboard k, FloatingMic service){
    super(c);keyboard=k;floating=service;
    setBackgroundColor(service==null?0xFF090A12:0);
    WebSettings s=getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
    s.setAllowContentAccess(false);s.setAllowFileAccess(false);
    setWebViewClient(new WebViewClient(){
      @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r){
        String path=r.getUrl().getPath();
        if("app.boltz.invalid".equals(r.getUrl().getHost())&&path!=null&&path.matches("/(models/)?[a-zA-Z0-9._-]+")&&!path.contains("..")){
          String mime=path.endsWith(".html")?"text/html":path.endsWith(".css")?"text/css":path.endsWith(".js")?"application/javascript":path.endsWith(".svg")?"image/svg+xml":path.endsWith(".woff2")?"font/woff2":path.endsWith(".wasm")?"application/wasm":"application/octet-stream";
          try{return new WebResourceResponse(mime,null,c.getAssets().open(path.substring(1)));}
          catch(IOException ignored){}
        }
        return new WebResourceResponse("text/plain","UTF-8",404,"Missing",null,new ByteArrayInputStream(new byte[0]));
      }
    });
    addJavascriptInterface(new Bridge(),"Voice");
    boolean home=c instanceof MainActivity && !((MainActivity)c).getIntent().getBooleanExtra("editor",false);
    loadUrl("https://app.boltz.invalid/"+(home?"mobile.html":"dictate.html"+(service!=null?"?bubble":k==null?"":"?keyboard")));
  }
  void send(String code){new android.os.Handler(android.os.Looper.getMainLooper()).post(()->{if(!disposed)evaluateJavascript(code,null);});}
  synchronized void dispose(){disposed=true;stop();destroy();}
  synchronized void stop(){
    AudioRecord a=recorder;recorder=null;
    if(a!=null){try{a.stop();}catch(Exception ignored){}a.release();}
  }
  synchronized boolean record(){
    if(disposed||recorder!=null||getContext().checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)!=0)return false;
    if(floating!=null && (session=floating.captureSession())<0)return false;
    if(keyboard!=null){
      if(!keyboard.active)return false;
      target=keyboard.getCurrentInputConnection();if(target==null)return false;
    }
    try{
      int channel=AudioFormat.CHANNEL_IN_MONO,encoding=AudioFormat.ENCODING_PCM_16BIT;
      AudioRecord a=new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION,16000,channel,encoding,Math.max(8192,AudioRecord.getMinBufferSize(16000,channel,encoding)*2));
      recorder=a;a.startRecording();
      if(a.getRecordingState()!=AudioRecord.RECORDSTATE_RECORDING){stop();return false;}
      new Thread(()->{
        byte[] data=new byte[2048];
        try{
          while(recorder==a){
            int n=a.read(data,0,data.length);
            if(n<=0)break;
            String b=Base64.encodeToString(data,0,n,Base64.NO_WRAP);
            post(()->{if(recorder==a)evaluateJavascript("onPcm('"+b+"')",null);});
          }
        }finally{if(recorder==a)post(()->{if(recorder==a){stop();send("stop(true)");}});}
      },"Boltz microphone").start();
      return true;
    }catch(Exception e){stop();return false;}
  }
  public final class Bridge{
    @JavascriptInterface public boolean start(){return record();}
    @JavascriptInterface public void stop(){VoiceView.this.stop();}
    @JavascriptInterface public boolean insert(String t){
      if(floating!=null){floating.insert(session,t);return true;}
      InputConnection captured=target;
      if(keyboard==null||!keyboard.active||captured==null||keyboard.getCurrentInputConnection()!=captured)return false;
      post(()->{if(keyboard.active&&captured==keyboard.getCurrentInputConnection())captured.commitText(t,1);});
      return true;
    }
    @JavascriptInterface public void copy(String t){post(()->getContext().getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Boltz",t)));}
    @JavascriptInterface public boolean granted(){return getContext().checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)==0;}
    @JavascriptInterface public void requestMic(){post(()->{
      if(getContext() instanceof MainActivity)((MainActivity)getContext()).requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO},11);
    });}
    @JavascriptInterface public void details(){post(()->getContext().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,android.net.Uri.parse("package:"+getContext().getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)));}
    @JavascriptInterface public void editor(){post(()->getContext().startActivity(new Intent(getContext(),MainActivity.class).putExtra("editor",true)));}
    @JavascriptInterface public void prefs(boolean on,int size,boolean live){
      getContext().getSharedPreferences("mic",0).edit().putBoolean("on",on).putInt("size",Math.max(44,Math.min(72,size))).putBoolean("live",live).apply();
    }
    @JavascriptInterface public void buzz(){post(()->performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY));}
    @JavascriptInterface public void expand(boolean active){if(floating!=null)floating.expand(active);}
    @JavascriptInterface public void notice(String t){if(floating!=null)floating.message(t);}
    @JavascriptInterface public boolean supportsBubble(){return android.os.Build.VERSION.SDK_INT>=33;}
    @JavascriptInterface public boolean enabled(){
      String list=Settings.Secure.getString(getContext().getContentResolver(),Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
      if(list==null)return false;
      ComponentName expected=new ComponentName(getContext(),FloatingMic.class);
      for(String entry:list.split(":")){
        if(expected.equals(ComponentName.unflattenFromString(entry)))return true;
      }
      return false;
    }
    @JavascriptInterface public void floatingSetup(){
      if(keyboard==null && floating==null && supportsBubble())
        post(()->getContext().startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)));
    }
    @JavascriptInterface public void setup(){post(()->getContext().startActivity(new Intent(Settings.ACTION_INPUT_METHOD_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)));}
    @JavascriptInterface public void switchKeyboard(){post(()->getContext().getSystemService(InputMethodManager.class).showInputMethodPicker());}
    @JavascriptInterface public void remove(){post(()->{if(keyboard!=null&&keyboard.getCurrentInputConnection()!=null)keyboard.getCurrentInputConnection().deleteSurroundingText(1,0);});}
  }
}
