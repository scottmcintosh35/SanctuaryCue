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

- **Pages are sandboxed** (context isolation, sandbox, no Node), and reach Windows only through a narrow bridge. Each bridge channel names who may use it: only the main window for almost everything.
- **Windows and navigation** are allow-listed; web links open in the browser; SongSelect and YouTube run in their own sessions with every permission denied.
- **Camera, microphone and screen capture** are allowed only for SanctuaryCue's own pages, and screen capture only for a recording window capturing itself.
- **The remote server** is off until switched on. The phone remote, OBS and control links each have their own credential (a PIN, or a 144-bit random key), compared in constant time, with addresses locked out after repeated wrong tries. Control links need separate permission for cameras, stream privacy and recording. Requests are checked for method, command, parameters and size; cross-site requests are refused; connections, request time and body size are limited. It can be limited to this computer or one network. **Never forward its port to the internet.**
- **Stream privacy can be locked** so that nothing outside the SanctuaryCue computer (remotes, control links, scenes) can turn it off.
- **Secrets**: network camera passwords are encrypted with Windows' data protection and removed from logs; the diagnostic log never holds song words, PINs, keys or passwords.
- **Files**: backups go only to folders chosen in a dialog, written to a temporary file first and verified; imported schedules and backups are checked before use.
- **Updates** come from this repository's GitHub releases only, never downgrade, and never install a pre-release.
- **Supply chain**: Dependabot, CodeQL, dependency review and npm audit run on this repository.

Release builds are not code-signed; see [docs/CODE_SIGNING.md](docs/CODE_SIGNING.md) for what that means and what signing would involve.
