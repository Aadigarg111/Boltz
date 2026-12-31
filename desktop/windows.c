// Boltz Windows shortcut and insertion companion. Only discrete shortcut
// events and the target window handles go to the parent. No typed text.
#define WIN32_LEAN_AND_MEAN
#define UNICODE
#include <windows.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <fcntl.h>
#include <io.h>

static DWORD loop;
static volatile LONG recording;
static int trigger, held, swallowed, space, escape;
static BOOL pressed(int vk){return (GetAsyncKeyState(vk)&0x8000)!=0;}
static BOOL control(void){return pressed(VK_LCONTROL)||pressed(VK_RCONTROL);}
static BOOL logo(void){return pressed(VK_LWIN)||pressed(VK_RWIN);}
static BOOL focus(char *out){
 HWND w=GetForegroundWindow();
 GUITHREADINFO g={0};g.cbSize=sizeof(g);
 if(!w||!GetGUIThreadInfo(GetWindowThreadProcessId(w,NULL),&g)||!g.hwndFocus)return FALSE;
 sprintf(out,"%llu:%llu",(unsigned long long)(UINT_PTR)w,(unsigned long long)(UINT_PTR)g.hwndFocus);
 return TRUE;
}
static void begin(void){
 char id[64]="0:0";focus(id);
 held=1;printf("down %s\n",id);
}
static void end(void){if(held){held=0;puts("up");}}
static LRESULT CALLBACK key(int code,WPARAM msg,LPARAM info){
 if(code==HC_ACTION){
  KBDLLHOOKSTRUCT *k=(KBDLLHOOKSTRUCT*)info;
  if(k->flags&LLKHF_INJECTED)goto pass;
  int vk=k->vkCode,up=(k->flags&LLKHF_UP)!=0;
  if(vk==VK_ESCAPE&&(recording||escape)){
   if(!up&&!escape)puts("esc");
   escape=!up;return 1;
  }
  if(vk==VK_SPACE&&(held||space)){
   if(!up&&!space)puts("lock");
   space=!up;return 1;
  }
  if(trigger==VK_MBUTTON||trigger==VK_XBUTTON1||trigger==VK_XBUTTON2)goto pass;
  int win=vk==VK_LWIN||vk==VK_RWIN,ctrl=vk==VK_LCONTROL||vk==VK_RCONTROL;
  int match=trigger==0?(win||ctrl):vk==trigger;
  if(up){
   if(match||((ctrl||vk==VK_LSHIFT||vk==VK_RSHIFT)&&trigger>='A'&&trigger<='Z'))end();
   if(vk==swallowed){swallowed=0;return 1;}
  }else if(match){
   if(swallowed==vk)return 1;
   int hit=trigger==0?(win?control():logo()):trigger>=VK_F8?1:control()&&pressed(VK_SHIFT);
   if(!held&&hit&&(!trigger||trigger>=VK_F8||!logo())){
    begin();swallowed=vk;return 1;
   }
  }
 }
pass:return CallNextHookEx(NULL,code,msg,info);
}
static LRESULT CALLBACK mouse(int code,WPARAM msg,LPARAM info){
 if(code==HC_ACTION){
  int middle=msg==WM_MBUTTONDOWN||msg==WM_MBUTTONUP;
  if(middle||msg==WM_XBUTTONDOWN||msg==WM_XBUTTONUP){
   MSLLHOOKSTRUCT *m=(MSLLHOOKSTRUCT*)info;
   int button=middle?VK_MBUTTON:HIWORD(m->mouseData)==XBUTTON1?VK_XBUTTON1:VK_XBUTTON2;
   if(button==trigger&&!(m->flags&LLMHF_INJECTED)){
    if(msg==WM_MBUTTONUP||msg==WM_XBUTTONUP)end();else if(!held)begin();
    return 1;
   }
  }
 }
 return CallNextHookEx(NULL,code,msg,info);
}
static DWORD WINAPI watchParent(void *unused){
 int ch;
 while((ch=getchar())!=EOF)InterlockedExchange(&recording,ch=='1');
 PostThreadMessage(loop,WM_QUIT,0,0);return 0;
}
static int watch(int vk){
 if(!(vk==0||vk==VK_F8||vk==VK_F9||vk==VK_F10||
    (vk>='A'&&vk<='Z')||vk==VK_MBUTTON||vk==VK_XBUTTON1||vk==VK_XBUTTON2))return 1;
 trigger=vk;loop=GetCurrentThreadId();MSG m;
 PeekMessage(&m,NULL,0,0,PM_NOREMOVE);
 HHOOK keyboard=SetWindowsHookEx(WH_KEYBOARD_LL,key,GetModuleHandle(NULL),0);
 HHOOK buttons=vk>=VK_MBUTTON&&vk<=VK_XBUTTON2?
   SetWindowsHookEx(WH_MOUSE_LL,mouse,GetModuleHandle(NULL),0):NULL;
 if(!keyboard||(vk>=VK_MBUTTON&&vk<=VK_XBUTTON2&&!buttons))return 2;
 HANDLE reader=CreateThread(NULL,0,watchParent,NULL,0,NULL);
 if(!reader)return 3;
 CloseHandle(reader);puts("ready");
 while(GetMessage(&m,NULL,0,0)>0){TranslateMessage(&m);DispatchMessage(&m);}
 UnhookWindowsHookEx(keyboard);if(buttons)UnhookWindowsHookEx(buttons);
 return 0;
}

static BOOL same(const char *id){
 char now[64];return focus(now)&&!strcmp(id,now);
}
// Retain the complete set of movable clipboard formats, or leave it alone
// when a format (e.g. an owner-drawn object) can't be restored safely.
typedef struct {UINT type; HGLOBAL data;} Clip;
static Clip saved[96];
static int count;
static BOOL snapshot(void){
 SIZE_T budget=32*1024*1024;
 UINT fmt=0;
 for(;;){
  SetLastError(ERROR_SUCCESS);
  fmt=EnumClipboardFormats(fmt);
  if(!fmt)return GetLastError()==ERROR_SUCCESS;
  if(fmt==CF_BITMAP&&IsClipboardFormatAvailable(CF_DIB))continue;
  if(fmt==CF_BITMAP||fmt==CF_PALETTE||fmt==CF_METAFILEPICT||fmt==CF_ENHMETAFILE||
     (fmt>=CF_OWNERDISPLAY&&fmt<=CF_DSPENHMETAFILE)||
     (fmt>=CF_PRIVATEFIRST&&fmt<=CF_GDIOBJLAST)||count==96)return FALSE;
  HANDLE src=GetClipboardData(fmt);
  SIZE_T size=src?GlobalSize(src):0;
  if(!size||size>budget)return FALSE;
  budget-=size;
  HGLOBAL dst=GlobalAlloc(GMEM_MOVEABLE,size);
  void *a=GlobalLock(src),*b=dst?GlobalLock(dst):NULL;
  if(a&&b)memcpy(b,a,size);
  if(a)GlobalUnlock(src);
  if(b)GlobalUnlock(dst);
  if(!a||!b){if(dst)GlobalFree(dst);return FALSE;}
  saved[count++]=(Clip){fmt,dst};
 }
}
static BOOL openClip(HWND owner){
 for(int i=0;i<20;i++){if(OpenClipboard(owner))return TRUE;Sleep(12);}
 return FALSE;
}
static int paste(const char *id){
 _setmode(_fileno(stdin),_O_BINARY);
 static WCHAR text[65537];
 size_t n=fread(text,sizeof(WCHAR),65537,stdin);
 if(!n||n>65536||!same(id))return 1;
 for(int i=0;i<80&&(control()||logo()||pressed(VK_SHIFT)||pressed(VK_MENU));i++)Sleep(15);
 if(control()||logo()||pressed(VK_SHIFT)||pressed(VK_MENU)||!same(id))return 1;
 HWND owner=CreateWindowEx(0,L"STATIC",L"Boltz",0,0,0,0,0,HWND_MESSAGE,NULL,GetModuleHandle(NULL),NULL);
 if(!owner||!openClip(owner))return 2;
 if(!snapshot()||!same(id)){CloseClipboard();return 2;}
 HGLOBAL tmp=GlobalAlloc(GMEM_MOVEABLE,(n+1)*sizeof(WCHAR));
 void *p=tmp?GlobalLock(tmp):NULL;
 if(!p){CloseClipboard();return 2;}
 memcpy(p,text,(n+1)*sizeof(WCHAR));GlobalUnlock(tmp);
 if(!EmptyClipboard()){CloseClipboard();return 2;}
 BOOL ok=SetClipboardData(CF_UNICODETEXT,tmp)!=NULL;
 // Exclude the temporary transcript from Windows clipboard history and sync.
 UINT exclude=RegisterClipboardFormatW(L"ExcludeClipboardContentFromMonitorProcessing");
 if(ok&&exclude){
  HGLOBAL marker=GlobalAlloc(GMEM_MOVEABLE|GMEM_ZEROINIT,sizeof(DWORD));
  if(marker&&!SetClipboardData(exclude,marker))GlobalFree(marker);
 }
 DWORD seq=GetClipboardSequenceNumber();
 CloseClipboard();
 INPUT in[4]={0};
 for(int i=0;i<4;i++){
  in[i].type=INPUT_KEYBOARD;
  in[i].ki.wVk=(i==0||i==3)?VK_CONTROL:'V';
  if(i>=2)in[i].ki.dwFlags=KEYEVENTF_KEYUP;
 }
 if(ok&&same(id)&&!control()&&!logo()&&!pressed(VK_SHIFT)&&!pressed(VK_MENU)&&seq==GetClipboardSequenceNumber()){
  ok=SendInput(4,in,sizeof(INPUT))==4;
  Sleep(400);
 }else ok=FALSE;
 if(!openClip(owner))return 3;
 if(seq==GetClipboardSequenceNumber()){
  if(!EmptyClipboard())ok=FALSE;
  else for(int i=0;i<count;i++)if(!SetClipboardData(saved[i].type,saved[i].data))ok=FALSE;
 }
 CloseClipboard();DestroyWindow(owner);
 return ok?0:4;
}
int main(int argc,char **argv){
 setvbuf(stdout,NULL,_IONBF,0);
 if(argc==3&&!strcmp(argv[1],"watch"))return watch(atoi(argv[2]));
 if(argc==3&&!strcmp(argv[1],"paste"))return paste(argv[2]);
 if(argc==2&&!strcmp(argv[1],"focus")){char id[64];if(focus(id)){puts(id);return 0;}}
 return 1;
}
