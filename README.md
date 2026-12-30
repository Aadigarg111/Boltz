# Boltz

Boltz is a preview of local voice typing for Windows, Android, macOS, Linux and the web. It uses TinyASR in a dedicated worker. It streams 16 kHz microphone samples in 64 ms blocks, keeps the selected model alive and applies text rules on finish. There is no server transcription or API key.

## Use it

- **Windows x64** — Run the unsigned preview installer and open Boltz. Wait for Ready offline. In a text field press Ctrl + Shift + Space, speak, then press the same shortcut again. Keep the same window focused. The shortcut falls back to Ctrl + Alt + B if the first shortcut is unavailable. Windows uses PowerShell for foreground detection and paste.
- **Android 9 or newer** — Use a current Android System WebView. On Android 13+, open Boltz, allow the microphone, choose Set up and enable Boltz floating mic under Accessibility. The service can access screen content and input text. Boltz uses window bounds and editor metadata without requesting existing text. Drag the mic to reposition it above the keyboard. Its position is saved. Tap it to record and preview live text, × to cancel or ✓ to insert at the cursor. Focus changes discard pending input. Fields marked as passwords, number fields and some custom editors are unsupported. Disable the service to hide the mic. As a fallback on Android 9+, enable Boltz Voice in keyboard settings and switch to it. Tap Speak then Insert. Version 0.3 uses a separate package ID from 0.1. The APK declares no internet permission. The temporary preview signing key is unique to each build. Switching preview builds can require uninstalling the previous preview, which removes its local settings and history.
- **macOS** — Select the Apple silicon or Intel archive, extract and open the app. Grant Microphone access and, for automatic paste, Accessibility and Automation if prompted. Use Cmd + Shift + Space. The preview is ad hoc signed and not notarized. Gatekeeper can prevent launch. Use the browser if the OS rejects it.
- **Linux x64** — Extract the archive and run ./Boltz in the extracted folder. Automatic paste needs X11 and xdotool. Use Copy on Wayland. If the distribution does not support the Electron sandbox, use the browser version.
- **iPhone / iPad** — Open the HTTPS editor in Safari. Share → Add to Home Screen. Allow the first app and model downloads to complete. Dictate in the editor and copy the result into your target app. No iOS keyboard extension is included.
- **Web** — Open dictate.html over HTTPS or localhost. The browser fetches verified model files from the same origin on first use. Language packs are cached as space permits. A low quota may evict the previous pack. Keep the editor open during dictation. Private mode and browser data deletion may remove offline data.

Besides the desktop shortcut, the record button works inside the desktop editor. Auto-paste replaces clipboard text. Window checks cannot detect a cursor moving between two fields in the same window. Turn off automatic paste in Settings when dealing with sensitive text. History is optional, stored locally in plain text and can be cleared. The app does not store microphone recordings. Device keyboards, target apps and clipboard services have their own data handling.

## Languages and formatting

Choose English, Hindi, Marathi, Urdu, Russian or Ukrainian. Hinglish beta uses Hindi recognition and a rule-based Roman transliterator. It can miswrite proper names, loan words and vowel sounds. Pick one language per recording. This build does not automatically detect languages.

Use Polished, Casual, Bullet list or Verbatim. In Settings add replacements such as git hub=GitHub and my sign off=Thanks,\\nAadi. Use one mapping per line. Say “new line”, “new paragraph”, “bullet point”, “comma”, “full stop”, “question mark” or “exclamation mark”. In list mode “next item” separates entries. These are deterministic edits, with no cloud rewriting, cross-device sync, selection-aware commands, application-specific AI tone, or team tools.

## Verify and build

Run `bash scripts/models.sh` to download the pinned TinyASR models and verify every engine file. The web build hosts those packs on the same origin. Downloads point to the Android-specific preview and desktop release tags separately. SHA256SUMS inside each release identifies its exact binaries.

1. With Node 24, run `node tests/clean.cjs`, `node tests/engine.cjs` and `node tests/fast.cjs`. The latter two initialize each bundled language and check that silence produces no text. Run `sha256sum -c scripts/engine.sha256` from this directory. To repeat the optional English speech test, supply a mono, little-endian, signed 16-bit 16 kHz raw PCM rendition of whisper.cpp's jfk.wav as an argument to tests/fast.cjs or tests/bench.cjs. The test clip is not included.
2. Run `bash scripts/site.sh dist` for static hosting. For localhost testing use `python3 -m http.server 8080 -d dist`. For an updated shell bump the cache key in web/sw.js.
3. For desktop, start from a clean runtime directory. Use `python3 scripts/runtime.py win32-x64` followed by `python3 scripts/desktop.py runtime out`. Requires Python 3, curl, unzip and NSIS on Linux. Other runtime targets are linux-x64, darwin-arm64 and darwin-x64. Build macOS on a Mac for local codesign. Use a current supported Electron build and regenerate the checksums before a public release.
4. For Android use JDK 17, Android SDK platform 35 and build tools 35.0.0, with ANDROID_HOME set. Run `bash scripts/android.sh`. Supply BOLTZ_KEY and BOLTZ_PASS via a secure build environment to reuse a signing key. Otherwise the script generates an ephemeral preview key.
5. The GitHub workflow tests and builds preview artifacts for pull requests targeting main; desktop packaging is skipped for Android-specific release commits. Main's Android 0.4.1 release job runs only when its head commit contains `[android 0.4.1]`. Vercel runs the static site build.

## Verification limits

Browser tests use an English recording and a simulated Android JavaScript bridge. They exercise streaming recognition, cancellation, insertion requests and offline language switching. Native floating window behavior, microphone access and insertion require testing on a physical device. Some Android distributions restrict sideloaded accessibility services. If Android displays Restricted setting, consult system security guidance; only the device owner can approve accessibility access. The optional voice keyboard works independently of the floating service. Desktop packages are preview builds and require platform testing and release signing.

## Attribution

See web/NOTICE.txt and the included license files for TinyASR, Silero VAD and Manrope. Desktop packages include Electron and Chromium license notices. Electron runtime archives come from the project's GitHub releases and are checked against scripts/electron.sha256.

## Developer API preview (0.5)
Run a local, authenticated speech-to-text and basic English text-to-speech service. See [developer API setup, tests, OpenAPI and provisional India pricing](api/README.md). This is a separate loopback-only prototype, not live billing or a publicly hosted API.
