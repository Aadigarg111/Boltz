"""Exercise real Studio in Chromium: local audio import, recognition and export."""
import http.server
from pathlib import Path
import subprocess
import tempfile
import threading
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]

class LocalServer(http.server.ThreadingHTTPServer):
    daemon_threads = True

def main():
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / 'synthetic-phrase.wav'
        subprocess.run(['ffmpeg','-v','error','-f','lavfi','-i',
                        'flite=text=Let us meet tomorrow morning.:voice=kal16',
                        '-af','apad=pad_dur=2','-ac','1','-ar','16000',
                        '-c:a','pcm_s16le',str(wav)], check=True)
        handler = lambda *args, **kwargs: http.server.SimpleHTTPRequestHandler(
            *args, directory=str(ROOT / 'dist'), **kwargs)
        server = LocalServer(('127.0.0.1', 0), handler)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        origin = f'http://127.0.0.1:{server.server_port}'
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                ctx = browser.new_context(viewport={'width':390,'height':844},accept_downloads=True)
                requests, errors = [], []
                ctx.on('request', lambda req: requests.append((req.method,req.url)))
                page = ctx.new_page()
                page.on('pageerror',lambda error:errors.append(str(error)))
                page.goto(origin+'/studio.html')
                expect(page.locator('#go')).to_be_disabled()
                page.locator('#file').set_input_files(wav)
                expect(page.locator('#go')).to_be_enabled()
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                # Cancel from actual entry point, confirm no stale completion can overwrite status.
                page.locator('#go').click()
                page.locator('#cancel').click()
                expect(page.locator('#status')).to_contain_text('Cancelled')
                page.locator('#go').click()
                expect(page.locator('#status')).to_contain_text('Done.', timeout=180000)
                cue = page.locator('.cue textarea').first
                expect(cue).to_have_value('Let us meet tomorrow morning.')
                cue.fill('Edited: meet tomorrow morning.')
                for fmt in ('txt','srt','vtt'):
                    with page.expect_download() as info:
                        page.locator(f'[data-format="{fmt}"]').click()
                    dl=info.value
                    assert dl.suggested_filename == f'boltz-transcript.{fmt}'
                    text=Path(dl.path()).read_text(encoding='utf-8')
                    assert 'Edited: meet tomorrow morning.' in text
                    if fmt=='vtt':
                        assert text.startswith('WEBVTT') and '00:00:00.000 -->' in text
                    elif fmt=='srt':
                        assert text.startswith('1\n00:00:00,000 -->')
                # Browser-owned blob URLs for local playback are not uploads.\n                assert requests and all(m=='GET' and (u.startswith(origin+'/') or u.startswith('blob:'+origin+'/')) for m,u in requests), requests
                assert not errors, errors
                browser.close()
                print('Browser Studio local recognition, cancel/retry, editable captions, exports, responsive width and no upload passed.')
        finally:
            server.shutdown()
            server.server_close()
if __name__=='__main__':
    main()
