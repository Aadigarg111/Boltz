# Boltz

Boltz is a preview of local voice typing for Windows, Android, macOS, Linux and the web. It uses TinyASR in a dedicated worker. It streams 16 kHz microphone samples in 64 ms blocks, keeps the selected model alive and applies text rules on finish. There is no server transcription or API key.

## Use it

- **Windows x64** — Run the unsigned preview installer and open Boltz. Wait for Ready offline. In a text field press Ctrl + Shift + Space, speak, then press the same shortcut again. Keep the same window focused. The shortcut falls back to Ctrl + Alt + B if the first shortcut is unavailable. Windows uses PowerShell for foreground detection and paste.
- **Android 9 or newer** — Use a current Android System WebView. Open Boltz, allow microphone access, choose Set up voice keyboard, enable Boltz Voice and select it from the system keyboard picker. Tap Speak then Insert. The APK declares no internet permission. The temporary preview signing key is unique to each build. Switching preview builds can require uninstalling the previous preview, which removes its local settings and history.
- **macOS** — Select the Apple silicon or Intel archive, extract and open the app. Grant Microphone access and, for automatic paste, Accessibility and Automation if prompted. Use Cmd + Shift + Space. The preview is ad hoc signed and not notarized. Gatekeeper can prevent launch. Use the browser if the OS rejects it.
- **Linux x64** — Extract the archive and run ./Boltz in the extracted folder. Automatic paste needs X11 and xdotool. Use Copy on Wayland. If the distribution does not support the Electron sandbox, use the browser version.
- **iPhone / iPad** — Open the HTTPS editor in Safari. Share → Add to Home Screen. Allow the first app and model downloads to complete. Dictate in the editor and copy the result into your target app. No iOS keyboard extension is included.
- **Web** — Open dictate.html over HTTPS or localhost. The browser fetches model files from dkaraush.github.io on first use. Language packs are cached as space permits. A low quota may evict the previous pack. Keep the editor open during dictation. Private mode and browser data deletion may remove offline data.

Besides the desktop shortcut, the record button works inside the desktop editor. Auto-paste replaces clipboard text. Window checks cannot detect a cursor moving between two fields in the same window. Turn off automatic paste in Settings when dealing with sensitive text. History is optional, stored locally in plain text and can be cleared. The app does not store microphone recordings. Device keyboards, target apps and clipboard services have their own data handling.

## Languages and formatting

Choose English, Hindi, Marathi, Urdu, Russian or Ukrainian. Hinglish beta uses Hindi recognition and a rule-based Roman transliterator. It can miswrite proper names, loan words and vowel sounds. Pick one language per recording. This build does not automatically detect languages.

Use Polished, Casual, Bullet list or Verbatim. In Settings add replacements such as git hub=GitHub and my sign off=Thanks,\\nAadi. Use one mapping per line. Say “new line”, “new paragraph”, “bullet point”, “comma”, “full stop”, “question mark” or “exclamation mark”. In list mode “next item” separates entries. These are deterministic edits, with no cloud rewriting, cross-device sync, selection-aware commands, application-specific AI tone, Android bubble or team tools.

## Verify and build

The source includes the exact WASM binaries, compressed packs, speech detector and fonts. SHA256SUMS identifies the five original preview downloads. The public site template uses GitHub Releases for download links. Adjust web/downloads.js to your actual release repository before hosting it. The private preview uses the owner's saved downloads.

1. With Node 24, run `node tests/clean.cjs`, `node tests/engine.cjs` and `node tests/fast.cjs`. The latter two initialize each bundled language and check that silence produces no text. Run `sha256sum -c scripts/engine.sha256` from this directory. To repeat the optional English speech test, supply a mono, little-endian, signed 16-bit 16 kHz raw PCM rendition of whisper.cpp's jfk.wav as an argument to tests/fast.cjs or tests/bench.cjs. The test clip is not included.
2. Run `bash scripts/site.sh dist` for static hosting. For localhost testing use `python3 -m http.server 8080 -d dist`. For an updated shell bump the cache key in web/sw.js.
3. For desktop, start from a clean runtime directory. Use `python3 scripts/runtime.py win32-x64` followed by `python3 scripts/desktop.py runtime out`. Requires Python 3, curl, unzip and NSIS on Linux. Other runtime targets are linux-x64, darwin-arm64 and darwin-x64. Build macOS on a Mac for local codesign. Use a current supported Electron build and regenerate the checksums before a public release.
4. For Android use JDK 17, Android SDK platform 35 and build tools 35.0.0, with ANDROID_HOME set. Run `bash scripts/android.sh`. Supply BOLTZ_KEY and BOLTZ_PASS via a secure build environment to reuse a signing key. Otherwise the script generates an ephemeral preview key.
5. To create a new private repository, run Publish-GitHub.ps1 from the extracted project with Git and GitHub CLI installed and signed in. The included Actions workflow creates test artifacts on a push to main. Pushing a v-prefixed release tag creates a GitHub release with the packages. These GitHub steps have not been run in this preview.

## Verification limits

An approximately 11-second English recording gave the expected words. In three faster SIMD runs with a loaded model, the first partial came after feeding 900 ms of audio in 100 ms chunks. The final engine call took 88–89 ms. These measurements exclude microphone startup, any backlog, OS automation and pasting. Full audio processing took 6.8–7.1 s on this test host. Device performance will vary. The standard SIMD fallback took 11.9–12.4 s on the same clip.

The browser editor and mobile layout were inspected. The Android signature and input method manifest were verified. OS builds have not undergone physical-device testing. The macOS ad hoc signing tool warned about helper bundle metadata and could not validate the CMS signature. Apple tooling is required to validate or re-sign the app. Windows is unsigned. For production, test every target, use stable signing identities and notarize macOS releases.

## Attribution

See web/NOTICE.txt and the included license files for TinyASR, Silero VAD and Manrope. Desktop packages include Electron and Chromium license notices. Electron runtime archives come from the project's GitHub releases and are checked against scripts/electron.sha256.
