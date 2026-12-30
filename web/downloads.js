// Set the release repository when deploying a public build.
const releaseRepository='Aadigarg111/Boltz'
window.files=Object.fromEntries(Array.from(document.querySelectorAll('[data-file]'),el=>[el.dataset.file,'https://github.com/'+releaseRepository+'/releases/download/'+(el.dataset.file==='Boltz-Android.apk'?'android-v0.4.1':'v0.3.0')+'/'+el.dataset.file]))
