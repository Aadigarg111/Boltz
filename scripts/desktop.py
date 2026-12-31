from pathlib import Path
import shutil,sys,subprocess,plistlib,os,json,re
from stage import stage
version=json.loads(Path('desktop/package.json').read_text())['version']
if not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+',version):raise ValueError('Desktop release version must be numeric x.y.z')
root=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]).resolve()
out.mkdir(exist_ok=True,parents=True)
for d in root.glob('electron-v40.0.0-*'):
 if not d.is_dir():continue
 mac='darwin' in d.name
 res=d/'Electron.app/Contents/Resources' if mac else d/'resources'
 (res/'default_app.asar').unlink(missing_ok=True)
 a=res/'app';a.mkdir(exist_ok=True)
 for f in ['main.cjs','preload.cjs','meter.cjs','bar.html','gesture.cjs','windows.cjs','package.json']:shutil.copy('desktop/'+f,a/f)
 stage(a/'web')
 if mac:
  info=res.parent/'Info.plist'; data=plistlib.loads(info.read_bytes())
  data.update(CFBundleDisplayName='Boltz',CFBundleName='Boltz',CFBundleIdentifier='in.boltzvoice.desktop',NSMicrophoneUsageDescription='Boltz transcribes speech locally while recording.')
  info.write_bytes(plistlib.dumps(data))
  if sys.platform!='darwin':raise RuntimeError('Use macOS with codesign to build the Mac release')
  subprocess.run(['codesign','--deep','--force','--sign','-',str(d/'Electron.app')],check=True)
  (d/'Electron.app').rename(d/'Boltz.app')
  subprocess.run(['zip','-qyr1',str(out/('Boltz-macOS-'+d.name.split('-')[-1]+'.zip')),'Boltz.app','LICENSE','LICENSES.chromium.html'],cwd=d,check=True)
 elif 'win32' in d.name:
  cc=os.environ.get('BOLTZ_WINDOWS_CC','x86_64-w64-mingw32-gcc')
  subprocess.run([cc,'-O2','-s','-Wall','-o',str(a/'BoltzInput.exe'),'desktop/windows.c','-luser32'],check=True)
  if (d/'electron.exe').exists():(d/'electron.exe').rename(d/'Boltz.exe')
  clean=out/'uninstall.nsh'
  with clean.open('w') as fp:
   for p in sorted(d.rglob('*'),key=lambda x:-len(x.parts)):
    fp.write(('RMDir' if p.is_dir() else 'Delete')+' "$INSTDIR\\'+str(p.relative_to(d)).replace('/','\\')+'"\n')
  subprocess.run(['makensis','-V2','-DVERSION='+version,'-DSOURCE='+str(d),'-DCLEANUP='+str(clean),'-DOUTPUT='+str(out/'Boltz-Setup-x64.exe'),'desktop/setup.nsi'],check=True)
 else:
  if (d/'electron').exists():(d/'electron').rename(d/'Boltz')
  subprocess.run(['tar','czf',str(out/'Boltz-Linux-x64.tar.gz'),'-C',str(d),'.'],check=True)
