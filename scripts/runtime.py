"""Fetch verified Electron packages into a fresh runtime directory."""
from pathlib import Path
import subprocess,sys,hashlib,tempfile
target=sys.argv[1]
root=Path('runtime')
root.mkdir(exist_ok=True)
for line in Path('scripts/electron.sha256').read_text().splitlines():
 sha,name=line.split(' *')
 if not name.endswith('-'+target+'.zip'):continue
 with tempfile.TemporaryDirectory() as tmp:
  z=Path(tmp)/name
  subprocess.run(['curl','--retry','3','-fL','https://github.com/electron/electron/releases/download/v40.0.0/'+name,'-o',str(z)],check=True)
  if hashlib.sha256(z.read_bytes()).hexdigest()!=sha:raise ValueError('Electron checksum mismatch')
  dest=root/z.stem;dest.mkdir()
  subprocess.run(['unzip','-q',str(z),'-d',str(dest)],check=True)
 break
else:raise ValueError(target)
