# Boltz

Boltz is a preview of local voice typing for Windows, Android, macOS, Linux and the web. It uses TinyASR in a dedicated worker. It streams 16 kHz microphone samples in 32 ms blocks with AudioWorklet (64 ms in the browser fallback), keeps the selected model alive and applies text rules on finish. Speech recognition runs on the device. You can opt into online editing after recognition.

The home page focuses on voice typing. The tools, labs and developer pages are unlisted but remain available at their existing URLs. Download links point to the last published native previews, which can differ from a local build.

## Use it

- **Windows x64 preview 0.4** — Run the unsigned installer and wait for Ready offline. Focus a field and hold Ctrl + Win. Speak after the chime and release to insert. For hands-free, add Space while holding or quickly press the shortcut twice. Press again to finish. Esc or × discards the recording. Tap or hold the microphone on the movable bar. Drag its center to move it. Closing the editor leaves Boltz in the tray. Right-click the tray icon to hide the bar or quit. Settings includes F8–F10, Ctrl + Shift + a letter, middle mouse and mouse side buttons. The selected shortcut is reserved globally. Ctrl + Shift + Space remains a toggle, with Ctrl + Alt + B as fallback. The Windows helper emits only shortcut events and window handles.
- **Android 13+ preview 0.5** — Use an up-to-date Android System WebView. Grant microphone permission, review the Accessibility disclosure, opt in and enable Boltz floating mic in Android settings. Return and tap Start using Boltz. Android grants screen access. Boltz uses keyboard bounds and editor metadata without requesting existing text. Drag the bubble to either edge, hold to speak and release to insert, or slide up to cancel. Tap once for hands-free and finish with ✓ or cancel with ×. If the cursor doesn't move, check for missing text before tapping Paste to retry. The target app may have accepted your words without reporting cursor movement. Switching editors discards pending input. The bubble hides for fields marked as passwords, private editors and non-text inputs. Incorrectly labeled fields may evade detection.
- **Android troubleshooting** — If Android restricts background recording, open Having trouble recording? and start a mic session while Boltz is visible. Notifications are optional and provide a Stop action. The session ends after ten idle minutes. Recording starts only on request. Review Accessibility and battery settings if the bubble disappears. The optional Boltz Voice keyboard and in-app editor support Android 9+. Save transcripts before uninstalling a preview. Disposable signing keys may prevent an in-place upgrade.
- **macOS** — Select the Apple silicon or Intel archive, extract and open the app. Grant Microphone access and, for automatic paste, Accessibility and Automation if prompted. Use Cmd + Shift + Space. The preview is ad hoc signed and not notarized. Gatekeeper can prevent launch. Use the browser if the OS rejects it.
- **Linux x64** — Extract the archive and run ./Boltz in the extracted folder. Automatic paste needs X11 and xdotool. Use Copy on Wayland. If the distribution does not support the Electron sandbox, use the browser version.
- **iPhone / iPad** — Open the HTTPS editor in Safari. Share → Add to Home Screen. Allow the first app and model downloads to complete. Dictate in the editor and copy the result into your target app. No iOS keyboard extension is included.
- **Web** — Open dictate.html over HTTPS or localhost. The browser fetches verified model files from the same origin on first use. Language packs are cached as space permits. A low quota may evict the previous pack. Keep the editor open during dictation. Private mode and browser data deletion may remove offline data.

Windows checks the foreground window and focused control on paste and attempts to restore ordinary clipboard formats. If focus changes, the clipboard cannot be saved safely or the app runs elevated, you may need to copy the transcript manually. A cursor or field change inside the same browser window can be invisible to these checks. On macOS and Linux auto-paste replaces clipboard text. Turn off automatic paste in Settings when dealing with sensitive text. Optional history is local plain text. The app does not save microphone recordings. Device keyboards, target apps and clipboard services have their own data handling.

## Languages and formatting

Choose English, Hindi, Marathi, Urdu, Russian or Ukrainian. Hinglish beta uses Hindi recognition and a rule-based Roman transliterator. It can miswrite proper names, loan words and vowel sounds. Pick one language per recording. This build does not automatically detect languages.

Polished mode uses the recognizer’s sentence boundaries and local language rules to add end punctuation, recognize common questions and capitalize sentences. English also adds commas after common greetings and before some conjunctions. The rules can misread ambiguous speech, so check important transcripts before sharing. Tap Finish to apply formatting or use Clean up in the editor. Other modes are Casual, Bullet list and Verbatim. In Settings add replacements such as git hub=GitHub and my sign off=Thanks,\\nAadi. Use one mapping per line. Say “new line”, “new paragraph”, “bullet point”, “comma”, “full stop”, “question mark” or “exclamation mark”. In list mode “next item” separates entries.

## Voice commands and optional AI cleanup

Say “command uppercase hello world” or “command bullet list tea next item milk” to format new words. In the Boltz editor select text or leave the selection empty for the whole draft. Tap Command and say “replace Monday with Friday”, “lowercase”, “title case”, “remove punctuation” or “delete last word”. These English commands run locally. Editing existing text in another app is outside their scope.

Online AI cleanup is off by default. For English dictation in Polished mode it sends up to 1,000 characters, including expanded snippets, to https://boltz.aadigarg.in/api/cleanup. The Boltz server runs a quantized T5 grammar model in memory. No microphone audio, external AI provider or client API key is involved. Keep it off for sensitive content. Other languages, oversized requests and failed requests use local formatting. Always check important edits.

For the optional server run `npm ci --ignore-scripts`, `bash scripts/correction.sh` and `node tests/voice-edit.cjs`. The pinned English [T5-Efficient-TINY grammar correction model by visheratin](https://huggingface.co/visheratin/t5-efficient-tiny-grammar-correction) is MIT licensed. The function bounds execution time and concurrency and has an in-memory per-instance request limit. Apply shared rate limits for a larger deployment. The local transcription API in api/README.md is separate.

## Verify and build

Run `bash scripts/models.sh` to download the pinned TinyASR models and verify every engine file. The web build hosts those packs on the same origin. Downloads point to the Android-specific preview and desktop release tags separately. SHA256SUMS inside each release identifies its exact binaries.

1. With Node 24, run `node tests/clean.cjs`, `node tests/engine.cjs` and `node tests/fast.cjs`. The latter two initialize each bundled language and check that silence produces no text. Run `sha256sum -c scripts/engine.sha256` from this directory. To repeat the optional English speech test, supply a mono, little-endian, signed 16-bit 16 kHz raw PCM rendition of whisper.cpp's jfk.wav as an argument to tests/fast.cjs or tests/bench.cjs. The test clip is not included.
2. Run `bash scripts/site.sh dist` for static hosting. For localhost testing use `python3 -m http.server 8080 -d dist`. For an updated shell bump the cache key in web/sw.js.
3. For desktop, start from a clean runtime directory. Use `python3 scripts/runtime.py win32-x64` followed by `python3 scripts/desktop.py runtime out`. Requires Python 3, curl, unzip, NSIS and gcc-mingw-w64-x86-64 on Linux for a Windows installer. Other runtime targets are linux-x64, darwin-arm64 and darwin-x64. Build macOS on a Mac for local codesign. Use a current supported Electron build and regenerate the checksums before a public release.
4. For Android use JDK 17, Android SDK platform 35 and build tools 35.0.0, with ANDROID_HOME set. Run `bash scripts/android.sh`. Supply BOLTZ_KEY and BOLTZ_PASS via a secure build environment to reuse a signing key. Otherwise the script generates an ephemeral preview key.
5. The GitHub workflow tests and builds preview artifacts for pull requests targeting main; desktop packaging is skipped for Android-specific release commits. The separate Android stable signing workflow is manually dispatched from main after the owner configures its protected environment. It never publishes an ephemeral build. Vercel runs the static site build.

## Persistent Android release signing (owner setup)

Do this once on a trusted computer. Generate a dedicated PKCS12 key named `boltz` with a strong password (keytool prompts privately; never put the password in shell history):

```sh
keytool -genkeypair -keystore boltz-release.p12 -storetype PKCS12 -alias boltz -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Boltz Android Release"
keytool -list -v -keystore boltz-release.p12 -alias boltz
```

- Keep the keystore outside the repository. Back up the encrypted keystore and password separately in secure owner-controlled storage, with a recovery check. Losing the key prevents future upgrades.
- In GitHub repository Settings → Environments, create `android-release`, restrict deployment branches to main, and require owner review where supported. Do not grant untrusted code or contributors access. Use Environment secrets `BOLTZ_KEYSTORE_B64` (base64 encoding of the binary keystore) and `BOLTZ_PASS` (keystore password). Base64 is **not encryption**. Never commit, upload to chat, paste into logs or transmit the keystore/password elsewhere. Configure them directly in GitHub's secret entry UI.
- Set Environment variable `BOLTZ_CERT_SHA256` to the certificate SHA-256 fingerprint printed by keytool (public certificate fingerprint, not private key). The build never publishes when the fingerprint differs.
- Run **Android stable signing** from main, initially with Publish unchecked. Verify the produced stable-signed APK on a test device, and test an in-place upgrade using the same certificate and an increasing versionCode. Afterwards explicitly dispatch with Publish checked to publish that version; the workflow rejects 0.4.1 and versionCode ≤ 6. Do not reuse existing tags. Update website Android link only after the release is available.
- Pull requests and regular pushes generate **EPHEMERAL-PREVIEW** artifacts without access to release credentials. They are never published by the stable release workflow. No repository secrets have been created by this source change.

## Verification limits

Browser checks include an English recording and a simulated Android JavaScript bridge. To run the responsive Chromium suite, install Playwright, build the site and run `node tests/browser.cjs dist`. Set `CHROMIUM_PATH` for a system Chromium executable. They exercise streaming recognition, cancellation, insertion requests and offline language switching. Native floating window behavior, microphone access and insertion require testing on a physical device. Some Android distributions restrict sideloaded accessibility services. If Android displays Restricted setting, consult system security guidance; only the device owner can approve accessibility access. The optional voice keyboard works independently of the floating service. Desktop packages are preview builds and require platform testing and release signing.

## Attribution

See web/NOTICE.txt and the included license files for TinyASR, Silero VAD and the Manrope and Instrument Serif typefaces. Desktop packages include Electron and Chromium license notices. Electron runtime archives come from the project's GitHub releases and are checked against scripts/electron.sha256.

## Developer API preview (0.5)
Run a local, authenticated speech-to-text and basic English text-to-speech service. See [developer API setup, tests, OpenAPI and provisional India pricing](api/README.md). This is a separate loopback-only prototype, not live billing or a publicly hosted API.
