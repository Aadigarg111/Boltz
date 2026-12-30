$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
gh auth status
if ($LASTEXITCODE -ne 0) { throw "Sign in with gh auth login and run again." }
if (!(Test-Path ".git")) {
 git init -b main
 if ($LASTEXITCODE -ne 0) {throw "Git initialization failed"}
 git add -- .
 git commit -m "Boltz offline dictation preview"
 if ($LASTEXITCODE -ne 0) {throw "Set up your Git name and email before publishing."}
}
if (git remote) { throw "This checkout already has a remote. No changes made." }
gh repo create Boltz --private --source . --push --remote origin
if ($LASTEXITCODE -ne 0) { throw "Repository setup did not complete. Check your GitHub account and permissions." }
