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
  private volatile AudioRecord recorder;
  private volatile InputConnection target;
  VoiceView(Context c, VoiceKeyboard k){
    super(c);keyboard=k;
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
    loadUrl("https://app.boltz.invalid/dictate.html"+(k==null?"":"?keyboard"));
  }
  void send(String code){post(()->evaluateJavascript(code,null));}
  synchronized void stop(){
    AudioRecord a=recorder;recorder=null;
    if(a!=null){try{a.stop();}catch(Exception ignored){}a.release();}
  }
  synchronized boolean record(){
    if(recorder!=null||getContext().checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)!=0)return false;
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
      InputConnection captured=target;
      if(keyboard==null||!keyboard.active||captured==null||keyboard.getCurrentInputConnection()!=captured)return false;
      post(()->{if(keyboard.active&&captured==keyboard.getCurrentInputConnection())captured.commitText(t,1);});
      return true;
    }
    @JavascriptInterface public void copy(String t){post(()->getContext().getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Boltz",t)));}
    @JavascriptInterface public void setup(){post(()->getContext().startActivity(new Intent(Settings.ACTION_INPUT_METHOD_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)));}
    @JavascriptInterface public void switchKeyboard(){post(()->getContext().getSystemService(InputMethodManager.class).showInputMethodPicker());}
    @JavascriptInterface public void remove(){post(()->{if(keyboard!=null&&keyboard.getCurrentInputConnection()!=null)keyboard.getCurrentInputConnection().deleteSurroundingText(1,0);});}
  }
}
