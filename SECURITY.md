# Security

## Supported versions

Only the latest release of SanctuaryCue gets security fixes. The installed version updates itself (Settings → Updates); the portable copy says when a new version is out.

## Reporting a vulnerability

Please **don't** open a public issue. Use GitHub's private reporting instead: [Report a vulnerability](https://github.com/scottmcintosh35/SanctuaryCue/security/advisories/new) (Security tab → Advisories → Report a vulnerability).

Include what an attacker could do, the steps to reproduce, and the SanctuaryCue version (shown in ⚙ Settings, under Updates). You'll get an answer within a week. Once it's fixed and released, the advisory is published, with credit if you want it.

## What's in scope

- The desktop app: its pages, the bridge between them and Windows (`preload.js`), and the desktop shell (`main.js`, `desktop/`).
- The remote server it can run on the local network: the phone remote, the OBS Browser Source and the control links.
- Files it reads: schedules (`.sancue`), backups, EasyWorship and PowerPoint imports.
- The update mechanism and the release workflow.

Not in scope: problems that need someone already in control of the Windows account, FFmpeg / NDI Tools / PowerPoint themselves, or the remote server deliberately exposed to the internet (it is made for a church's local network only; see below).

## How SanctuaryCue protects itself

- **Pages are sandboxed** (context isolation, sandbox, no Node), and reach Windows only through a narrow bridge. Each bridge channel names who may use it (only the main window for almost everything) and how large its arguments may be. Calls are accepted only from SanctuaryCue's own registered windows, from their main frame, showing SanctuaryCue's own page.
- **Windows and navigation** are allow-listed; web links open in the browser; SongSelect and YouTube run in their own sessions with every permission denied.
- **Camera, microphone and screen capture** are allowed only for SanctuaryCue's own pages, and screen capture only for a recording window capturing itself.
- **The remote server** is off until switched on. The phone remote, OBS and control links each have their own credential (a PIN, or a 144-bit random key), stored encrypted with Windows' data protection, compared in constant time, with addresses locked out after repeated wrong tries. Control links take the key in a header and change things only with POST (GET can be allowed for older buttons). Installs updated from older versions are warned about old PIN addresses and 4-digit PINs, and walked through moving to the new ones. Control links need separate permission for cameras, stream privacy and recording. Requests are checked for method, command, parameters and size (counted as the body arrives); requests from other web sites and DNS-rebinding hosts are refused; connections, request time and body size are limited. It can be limited to this computer or one network. It uses plain HTTP, so anyone who can watch the network can read a PIN or key: see [docs/REMOTE_SECURITY.md](docs/REMOTE_SECURITY.md). **Never forward its port to the internet.**
- **Private screen content stays on private screens** (1.37.2). Sermon notes, stage messages and PowerPoint speaker notes are never in what public screens, the Stream and Production windows or the OBS page are sent: that is built from an explicit list of the slide fields screens draw, then scrubbed of private fields at any depth. Each confidence monitor gets only its own part, from the main process. A confidence, pastor or livestream output goes full screen only on a confirmed display set for it (each display says what it may show), is never moved to another display by itself, and is hidden at once if any part of its window lands on a display it may not be on. With no display of its own it falls back only to a confirmed display set for the operator, never to whatever display Windows makes primary (1.37.3), and is hidden if there is none. Content shown on a public display by mistake is in scope.
- **Stream privacy can be locked** so that nothing outside the SanctuaryCue computer (remotes, control links, scenes) can turn it off.
- **Secrets**: network camera passwords are encrypted with Windows' data protection and removed from logs; the diagnostic log never holds song words, PINs, keys or passwords.
- **Files**: backups go only to folders chosen in a dialog, written to a temporary file first and verified; imported schedules and backups are checked before use; a much smaller or unreadable library never silently replaces a good backup.
- **Updates** come from this repository's GitHub releases only, never downgrade, and never install a pre-release.
- **Supply chain**: Dependabot, CodeQL, dependency review and npm audit run on this repository; workflow actions are pinned to commit hashes.
- **Releases** are built by GitHub Actions from the tagged commit, come with SHA-256 checksums, a CycloneDX SBOM and a build-provenance attestation (`gh attestation verify <file> --repo scottmcintosh35/SanctuaryCue`), and are checked before the draft is made. They are published by hand after [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md).

Release builds are not code-signed; see [docs/CODE_SIGNING.md](docs/CODE_SIGNING.md) for what that means and what signing would involve.
