# Windows code signing: current state and requirements

This page records how SanctuaryCue's Windows builds are published today and what code signing would involve. It describes the requirements; it is not a plan to adopt signing.

## Current state

SanctuaryCue's installer (`SanctuaryCue-Setup-x.y.z.exe`), portable copy and the program inside them are **not code-signed**. What that means in practice:

| Where | Effect of an unsigned build |
|---|---|
| Downloading in a browser | Edge and Chrome may say the file "isn't commonly downloaded" until it has a download history. |
| Running the installer or portable copy | Microsoft Defender SmartScreen may show "Windows protected your PC" with the publisher **Unknown publisher**; the user chooses *More info → Run anyway*. |
| winget | Installs normally; winget checks the file's SHA-256 against its manifest, not a signature. |
| Automatic updates | electron-updater downloads only from this repository's GitHub releases over HTTPS and checks the SHA-512 in `latest.yml`. With no publisher configured it does not check a signature. |
| Organisations with application control (WDAC, AppLocker, some antivirus) | Policies that allow only signed or known publishers block the app until an administrator allows it. |

How users can check a download: each release lists SHA-256 checksums, and winget's manifest pins the installer's hash.

## What signing would require

**A code-signing certificate.** Since June 2023 the CA/Browser Forum rules require the private key of every publicly trusted code-signing certificate to be kept in hardware (a USB token or a cloud hardware security module), so a certificate can no longer be a file on the build machine. The options:

- **Organisation Validation (OV)** certificate from a certificate authority. Needs a registered organisation (or, with some authorities, an individual identity check). Comes on a hardware token or a cloud HSM service. Yearly fee. SmartScreen reputation still builds up over downloads.
- **Extended Validation (EV)** certificate. Stricter organisation checks; historically gave immediate SmartScreen reputation, which Microsoft stopped granting automatically in 2024. Yearly fee, higher than OV.
- **Microsoft's cloud signing service** (Trusted Signing, in Azure). Microsoft verifies the identity and keeps the keys; signing happens through an Azure account with a monthly fee. Availability depends on the applicant's country and whether it is an organisation or an individual.

**Build changes.** With electron-builder:

- A certificate on a token or HSM: `win.signtoolOptions` (or a custom `sign` script calling the provider's tool), with the token or HSM reachable from the build. Signing in GitHub Actions needs a cloud HSM or cloud signing; a USB token means signing on a local machine.
- Microsoft's service: `win.azureSignOptions` (endpoint, account, certificate profile) and Azure credentials stored as GitHub Actions secrets.
- Every signature needs a **timestamp** (RFC 3161), so it stays valid after the certificate expires.
- `win.publisherName` set to the certificate's subject name. electron-updater then refuses updates signed by anyone else, so the name must stay the same across certificate renewals.

**Process.** Keys and secrets limited to the release workflow; renewal before expiry; a plan for a lost or compromised key (revocation, re-signing).

## What stays the same either way

Signing doesn't change what SanctuaryCue can do on a computer, and doesn't replace the protections in [SECURITY.md](../SECURITY.md): sandboxed pages, checked IPC, the authenticated remote server, HTTPS-only updates from this repository with SHA-512 checks, and dependency and code scanning.
