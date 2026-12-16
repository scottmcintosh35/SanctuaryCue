# Release readiness checklist

Go through this list before a release is published. The Release workflow builds a **draft** when a version tag is pushed. Nobody gets the new version (downloads, automatic updates, the website's buttons) until the draft is published by hand.

Mark each line, or write down why it was skipped. A skipped hardware check goes in the release notes as "not tested on hardware this release".

## 1. Source

- [ ] `package.json` and `package-lock.json` have the new version (`npm install --package-lock-only --ignore-scripts` after editing).
- [ ] The branch is merged into `main`, and main's checks are green: Build check, CodeQL, Dependencies.
- [ ] `npm audit --omit=dev` shows no advisories in what ships. Build-tool advisories are written down with the reason they don't reach users.
- [ ] Open Dependabot pull requests are merged or have a reason to wait (Electron major versions are tested by hand first).
- [ ] No new action in `.github/workflows` is referenced by tag: each one is pinned to a full commit hash, with the version in a comment.

## 2. Automated tests (on a Windows PC)

- [ ] `npm run lint`: no problems.
- [ ] `npm test`: the unit tests, the QR tests and the end-to-end suite all pass.
- [ ] Camera soak: `$env:SANCTUARYCUE_SOAK_SECS = 3600; node tests/e2e.mjs "network cameras over time"`. It passes, and the logged frames waiting, dropped and memory stay flat.

## 3. Build and release files

- [ ] Push the tag (`git tag vX.Y.Z && git push origin vX.Y.Z`) and watch the Release workflow: `gh run watch`.
- [ ] The draft has six files: the installer, its `.blockmap`, the portable copy, `latest.yml`, `SHA256SUMS.txt` and `SanctuaryCue-X.Y.Z-sbom.cdx.json`.
- [ ] Download the draft's files into an empty folder and check them:

  ```powershell
  gh release download vX.Y.Z --dir $env:TEMP\sc-check
  node scripts/verify-release.mjs $env:TEMP\sc-check X.Y.Z
  gh attestation verify $env:TEMP\sc-check\SanctuaryCue-Setup-X.Y.Z.exe --repo scottmcintosh35/SanctuaryCue
  ```

- [ ] The SBOM names SanctuaryCue X.Y.Z, its shipped packages, and the Electron version in `package-lock.json`.

## 4. Install and upgrade (a Windows PC that isn't the build machine)

- [ ] A fresh install from the draft's installer starts, shows the sample library, and Diagnostics shows "✓" for the Library.
- [ ] The portable copy starts from a USB stick.
- [ ] Upgrade: install the previous release, add a song, a schedule, a picture, a theme and a camera, then install the new one over it. Everything is still there, and the phone remote's address and PIN are unchanged.
- [ ] Backups: back up to a folder, delete a song, restore. The song is back, and *before-restore* is listed.

## 5. Hardware and network (written down per release: what was used)

These can't be checked by the automated tests. None of them may be marked as passed unless the real device was used.

- [ ] Projector or second screen: Output, Alt and Foldback screens on real displays, display unplugged and replugged during a service.
- [ ] Phone remote from a real phone on the church Wi-Fi: open, next and previous, blank, the PIN prompt. Windows Firewall prompt answered on a fresh PC.
- [ ] Stream Deck or Bitfocus Companion: buttons sending POST with the key in a `Authorization: Bearer` header, and the old GET form while "Also accept GET" is on.
- [ ] OBS on another PC: the Browser Source overlay with the key, and the OBS connection for scene switching (if used).
- [ ] USB camera, and a Mevo Start through NDI Tools' Webcam Input, for at least an hour of the Stream window (preview, scenes, lower thirds).
- [ ] A network camera (RTSP or SRT) for at least an hour: no growing delay; reconnects after its network cable is pulled and put back.
- [ ] Recording for at least an hour to the real recording drive. The file plays in VLC with sound in sync. A recording stopped by closing SanctuaryCue is still playable.
- [ ] Disk space: a recording on a nearly full USB drive stops with a message and keeps what was recorded.

## 6. Publish

- [ ] Release notes written (what changed, what to know when upgrading, hardware tested or not).
- [ ] `gh release edit vX.Y.Z --notes-file notes.md --draft=false --latest`.
- [ ] Check `https://github.com/scottmcintosh35/SanctuaryCue/releases/latest/download/latest.yml` shows the new version, and the website's download buttons fetch it.
- [ ] An installed copy of the previous version finds the update (Settings → *Check now*), downloads it, and installs it with *⬆ Update to X.Y.Z* → *Restart and install*.
- [ ] winget: only when it's decided to update the winget manifest for this version.

## If something is wrong after publishing

- Make the previous release *latest* again (`gh release edit vPREVIOUS --latest`) and mark the bad one as a pre-release (`gh release edit vX.Y.Z --prerelease`). SanctuaryCue doesn't install pre-releases. Then check that the `latest.yml` address above shows the previous version, and that a copy of the previous version no longer finds an update.
- Copies that already installed the bad version stay on it: SanctuaryCue doesn't install older versions automatically. Fix it in a new patch version, which they then get as an ordinary update.
- Don't delete a published release that people may already have installed.
