import shutil,sys
from pathlib import Path
def stage(d):
 d=Path(d);d.mkdir(exist_ok=True,parents=True)
 for p in Path('web').iterdir():
  if p.is_file() and p.name not in ['landing.js','landing.css','index.html','sw.js','downloads.js']:shutil.copy(p,d/p.name)
 (d/'models').mkdir(exist_ok=True)
 for f in Path('web/models').glob('*.gz'):shutil.copy(f,d/'models'/(f.name+'.bin'))
if __name__=='__main__':stage(sys.argv[1])
