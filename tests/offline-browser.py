"""Exercise the real staged site, service worker, no-network tool export and cache isolation."""
import base64
import http.server
import io
import os
from pathlib import Path
import struct
import threading
import wave
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
original_worker = (DIST / 'sw.js').read_bytes()
assert b'__BOLTZ_BUILD_REVISION__' not in original_worker, 'Build must fingerprint the worker'
state = {'worker': original_worker, 'missing': None}
hits = []

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST), **kwargs)

    def do_GET(self):
        hits.append(self.path.split('?')[0])
        if self.path.split('?')[0] == state['missing']:
            self.send_error(404)
        elif self.path.split('?')[0] == '/sw.js':
            self.send_response(200)
            self.send_header('Content-Type', 'application/javascript')
            self.send_header('Cache-Control', 'no-cache')
            self.end_headers()
            self.wfile.write(state['worker'])
        else:
            super().do_GET()

    def log_message(self, *args):
        pass

def main():
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}'
    try:
        with sync_playwright() as p:
            options = {'headless': True}
            if os.environ.get('BOLTZ_CHROMIUM_EXECUTABLE'):
                options['executable_path'] = os.environ['BOLTZ_CHROMIUM_EXECUTABLE']
            browser = p.chromium.launch(**options)
            ctx = browser.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)
            page = ctx.new_page()
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(origin + '/tools.html')
            # Existing installs must discover an updated worker, even when a legacy
            # worker does not understand the new status protocol.
            state['worker'] = b"self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));"
            page.evaluate("navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>true)")
            page.wait_for_function('!!navigator.serviceWorker.controller')
            state['worker'] = original_worker
            page.get_by_role('link', name='Offline setup').click()
            expect(page.locator('#status')).to_contain_text('Tools are not saved yet.', timeout=60000)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.wait_for_function('!!navigator.serviceWorker.controller')
            # Previously unrelated Voice cache must survive a shell update. No pack actually downloaded.
            page.evaluate("caches.open('boltz-voice-2').then(c=>c.put('./separate-marker',new Response('keep')))")
            assert not any(path.startswith('/models/') for path in hits), hits
            ctx.set_offline(True)
            page.goto(origin + '/')
            expect(page.locator('h1')).to_contain_text('Keep working.')
            expect(page.locator('#status')).to_contain_text('Offline tools not fully saved')
            page.get_by_role('link', name='Image Lab').click()
            expect(page.locator('h1')).to_contain_text('This tool is not saved offline.')
            ctx.set_offline(False)
            page.goto(origin + '/offline.html')
            expect(page.locator('#save')).to_be_enabled()
            # A missing required file must fail explicitly rather than mark a partial shell as saved.
            state['missing'] = '/audio-tools-worker.js'
            page.locator('#save').click()
            expect(page.locator('#status')).to_contain_text('Could not save', timeout=60000)
            state['missing'] = None
            page.locator('#save').click()
            expect(page.locator('#status')).to_contain_text('Saved for offline use', timeout=60000)
            assert not any(path.startswith('/models/') for path in hits), hits
            # Disable network entirely and reopen the real homepage + toolkit.
            ctx.set_offline(True)
            state_before = len(hits)
            page.goto(origin + '/')
            expect(page.locator('#status')).to_contain_text('Offline · saved tools available')
            expect(page.locator('#save')).to_be_disabled()
            page.get_by_role('link', name='Tools ↗').click()
            expect(page.locator('#cards .card[data-ready=true]')).to_have_count(6, timeout=15000)
            page.get_by_role('link', name='Open Image Lab').click()
            fixture = base64.b64decode(page.evaluate("""() => { const c=document.createElement('canvas'); c.width=32;c.height=24;const x=c.getContext('2d');x.fillStyle='blue';x.fillRect(0,0,32,24);return c.toDataURL('image/png').split(',')[1] }"""))
            page.locator('#file').set_input_files({'name':'offline.png','mimeType':'image/png','buffer':fixture})
            expect(page.locator('#generate')).to_be_enabled()
            page.locator('#w').fill('16')
            page.locator('#format').select_option('image/png')
            page.locator('#generate').click()
            with page.expect_download() as download:
                page.locator('#download').click()
            data = download.value.path().read_bytes()
            assert data.startswith(b'\x89PNG\r\n\x1a\n') and struct.unpack('>II', data[16:24]) == (16,12)
            # An authorization-bearing request and an arbitrary API path are never available from the shell.
            assert page.evaluate("fetch('image-tools.html',{cache:'no-store',headers:{Authorization:'Bearer offline-test'}}).then(()=>false,()=>true)")
            assert page.evaluate("fetch('/v1/private',{cache:'no-store'}).then(()=>false,()=>true)")
            assert len(hits) == state_before, hits[state_before:]
            # Update the service worker (equivalent to a new build) and verify the saved tools
            # are refreshed, obsolete shell caches removed, and the separate voice cache retained.
            ctx.set_offline(False)
            page.goto(origin + '/offline.html')
            expect(page.locator('#status')).to_contain_text('Saved for offline use')
            old_keys = page.evaluate('caches.keys()')
            old_shell = [k for k in old_keys if k.startswith('boltz-shell-')]
            assert len(old_shell) == 1, old_keys
            old_rev = old_shell[0].removeprefix('boltz-shell-').encode()
            updated_rev = b'abcdef1234567890abcd' if old_rev != b'abcdef1234567890abcd' else b'0123456789abcdef1234'
            state['worker'] = original_worker.replace(old_rev, updated_rev)
            assert state['worker'] != original_worker
            page.evaluate("navigator.serviceWorker.getRegistration().then(r=>r.update()).then(()=>true)")
            page.wait_for_function("""async expected => (await caches.keys()).includes(expected) && !(await caches.keys()).includes(%s)""" % repr(old_shell[0]), arg='boltz-shell-'+updated_rev.decode(), timeout=60000)
            page.reload()
            expect(page.locator('#status')).to_contain_text('Saved for offline use')
            assert page.evaluate("caches.open('boltz-voice-2').then(c=>c.match('./separate-marker')).then(r=>r.text())") == 'keep'
            ctx.set_offline(True)
            page.goto(origin + '/audio-tools.html')
            assert page.title() == 'Boltz Audio Lab · Private audio tools'
            # The post-update cached worker must encode an actual WAV offline.
            sample = io.BytesIO()
            with wave.open(sample, 'wb') as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(48000)
                w.writeframes(struct.pack('<48000h', *([2000, -2000] * 24000)))
            page.locator('#file').set_input_files({'name':'offline.wav','mimeType':'audio/wav','buffer':sample.getvalue()})
            expect(page.locator('#status')).to_contain_text('Ready.', timeout=30000)
            page.locator('#create').click()
            expect(page.locator('#download')).to_be_visible(timeout=30000)
            with page.expect_download() as download:
                page.locator('#download').click()
            with wave.open(str(download.value.path()), 'rb') as w:
                assert w.getnchannels() == 1 and w.getnframes() == 48000 and w.getframerate() == 48000
            assert not errors, errors
            browser.close()
            print('PASS: real Tools entry, first-install shell, explicit partial-save failure, offline toolkit, actual PNG and WAV exports, no network or private request caching, revision update/preserved voice cache.')
    finally:
        server.shutdown()
        server.server_close()

if __name__ == '__main__':
    main()
