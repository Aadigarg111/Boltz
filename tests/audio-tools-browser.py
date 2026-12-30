import http.server
from pathlib import Path
import tempfile, threading, wave, struct, math
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
def main():
 with tempfile.TemporaryDirectory() as tmp:
  fixture=Path(tmp)/'stereo.wav'
  with wave.open(str(fixture),'wb') as w:
   w.setnchannels(2);w.setsampwidth(2);w.setframerate(48000)
   w.writeframes(b''.join(struct.pack('<hh',int(7000*math.sin(2*math.pi*440*i/48000)) if 12000<=i<84000 else 0,int(3500*math.sin(2*math.pi*440*i/48000)) if 12000<=i<84000 else 0) for i in range(96000)))
  handler=lambda *a,**kw:http.server.SimpleHTTPRequestHandler(*a,directory=str(ROOT/'dist'),**kw)
  server=http.server.ThreadingHTTPServer(('127.0.0.1',0),handler);threading.Thread(target=server.serve_forever,daemon=True).start()
  origin=f'http://127.0.0.1:{server.server_port}'
  try:
   with sync_playwright() as p:
    browser=p.chromium.launch(headless=True)
    ctx=browser.new_context(viewport={'width':390,'height':844},accept_downloads=True)
    req=[];err=[];ctx.on('request',lambda r:req.append((r.method,r.url)));page=ctx.new_page();page.on('pageerror',lambda e:err.append(str(e)))
    page.goto(origin+'/audio-tools.html');expect(page.locator('#create')).to_be_disabled()
    page.locator('#file').set_input_files(fixture)
    expect(page.locator('#status')).to_contain_text('Ready.',timeout=30000)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.locator('#silence').click();expect(page.locator('#duration')).to_have_text('1.600 s selected')
    page.locator('#reset').click()
    page.locator('#start').fill('0.5');page.locator('#end').fill('1.5')
    expect(page.locator('#duration')).to_have_text('1.000 s selected')
    page.locator('#create').click();expect(page.locator('#output')).to_contain_text('192044 bytes',timeout=30000)
    with page.expect_download() as d:page.locator('#download').click()
    with wave.open(str(d.value.path()),'rb') as w:
     assert w.getnchannels()==2 and w.getframerate()==48000 and w.getnframes()==48000 and w.getsampwidth()==2
    page.locator('#channels').select_option('mono');page.locator('#normalize').check();page.locator('#create').click();expect(page.locator('#output')).to_contain_text('96044 bytes',timeout=30000)
    with page.expect_download() as d:page.locator('#download').click()
    with wave.open(str(d.value.path()),'rb') as w:
     assert w.getnchannels()==1 and w.getnframes()==48000
     assert 29000<max(abs(x[0]) for x in struct.iter_unpack('<h',w.readframes(w.getnframes())))<29300
    assert req and all(m=='GET' and (u.startswith(origin+'/') or u.startswith('blob:'+origin+'/')) for m,u in req),req
    assert not err,err
    browser.close()
    print('Audio Lab browser waveform, silence trim, exact WAV export, mono normalization, mobile viewport, no external transfer passed.')
  finally:server.shutdown();server.server_close()
if __name__=='__main__':main()
