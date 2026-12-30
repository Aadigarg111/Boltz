"""Exercise real Studio in Chromium: local audio import, recognition and export."""
import http.server
from pathlib import Path
import subprocess
import tempfile
import threading
import wave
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
        # Two exact 12-second windows with actual speech at the start of each.
        # This gives a deterministic checkpoint and a second genuine cue.
        multi = Path(tmp) / 'two-windows.wav'
        with wave.open(str(wav), 'rb') as source:
            assert source.getnchannels() == 1 and source.getsampwidth() == 2 and source.getframerate() == 16000
            window = source.readframes(source.getnframes())
        assert len(window) <= 12*16000*2
        window += b'\x00'*(12*16000*2-len(window))
        with wave.open(str(multi), 'wb') as target:
            target.setparams((1,2,16000,0,'NONE','not compressed'))
            target.writeframes(window+window)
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
                page.locator('#file').set_input_files(multi)
                # Cancel through the real button after the first actual cue
                # arrives, before the page consumes another worker message.
                page.evaluate("""() => {
                    const observer = new MutationObserver(() => {
                        if (document.querySelector('.cue textarea')) {
                            observer.disconnect();
                            document.querySelector('#cancel').click();
                        }
                    });
                    observer.observe(document.querySelector('#cues'), {childList:true});
                }""")
                page.locator('#go').click()
                expect(page.locator('#status')).to_contain_text('Resume from 00:00:12', timeout=180000)
                expect(page.locator('#go')).to_have_text('Resume transcription')
                expect(page.locator('.cue textarea')).to_have_count(1)
                assert page.locator('#progress').evaluate('(el) => el.value') == 50
                cue = page.locator('.cue textarea').first
                expect(cue).to_have_value('Let us meet tomorrow morning.')
                cue.fill('Edited: meet tomorrow morning.')
                # Language change cannot silently mix two models/languages.
                page.locator('#lang').select_option('hi')
                expect(page.locator('#go')).to_have_text('Transcribe again')
                expect(cue).to_have_value('Edited: meet tomorrow morning.')
                page.locator('#lang').select_option('en')
                expect(page.locator('#go')).to_have_text('Resume transcription')
                # Explicitly declining destructive restart preserves edits.
                page.once('dialog', lambda dialog: dialog.dismiss())
                page.locator('#restart').click()
                expect(cue).to_have_value('Edited: meet tomorrow morning.')
                expect(page.locator('#go')).to_have_text('Resume transcription')
                page.locator('#go').click()
                expect(page.locator('#status')).to_contain_text('Done.', timeout=180000)
                expect(page.locator('.cue textarea')).to_have_count(2)
                expect(cue).to_have_value('Edited: meet tomorrow morning.')
                expect(page.locator('.cue textarea').nth(1)).to_have_value('Let us meet tomorrow morning.')
                assert page.locator('#progress').evaluate('(el) => el.value') == 100
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                for fmt in ('txt','srt','vtt'):
                    with page.expect_download() as info:
                        page.locator(f'[data-format="{fmt}"]').click()
                    dl=info.value
                    assert dl.suggested_filename == f'boltz-transcript.{fmt}'
                    text=Path(dl.path()).read_text(encoding='utf-8')
                    assert text.count('Edited: meet tomorrow morning.') == 1
                    assert text.count('Let us meet tomorrow morning.') == 1
                    if fmt=='vtt':
                        assert text.startswith('WEBVTT') and '00:00:00.000 --> 00:00:12.000' in text
                        assert '00:00:12.000 --> 00:00:24.000' in text
                    elif fmt=='srt':
                        assert text.startswith('1\n00:00:00,000 --> 00:00:12,000')
                        assert '2\n00:00:12,000 --> 00:00:24,000' in text
                # Browser-owned blob URLs for local playback are not uploads.
                assert requests and all(m=='GET' and (u.startswith(origin+'/') or u.startswith('blob:'+origin+'/')) for m,u in requests), requests
                assert not errors, errors
                browser.close()
                print('Browser Studio actual two-window recognition, cancel/checkpoint/resume, retained edits, restart and language guards, exports, responsive width and no upload passed.')
        finally:
            server.shutdown()
            server.server_close()
if __name__=='__main__':
    main()
