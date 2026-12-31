// Keep platform previews pinned to the releases that contain their verified assets.
const releaseRepository='Aadigarg111/Boltz'
const releaseTags=Object.freeze({
 'Boltz-Setup-x64.exe':'v0.5.0',
 'Boltz-Android.apk':'v0.5.0',
 'Boltz-macOS-arm64.zip':'v0.3.0',
 'Boltz-macOS-x64.zip':'v0.3.0',
 'Boltz-Linux-x64.tar.gz':'v0.3.0'
})
window.files=Object.fromEntries(Object.entries(releaseTags).map(([name,tag])=>[name,'https://github.com/'+releaseRepository+'/releases/download/'+tag+'/'+name]))
