// Set the release repository when deploying a public build.
const releaseRepository='Aadigarg111/Boltz'
window.files=Object.fromEntries(Array.from(document.querySelectorAll('[data-file]'),el=>[el.dataset.file,'https://github.com/'+releaseRepository+'/releases/download/v0.2.0/'+el.dataset.file]))
