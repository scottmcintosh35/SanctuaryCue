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

How users can check a download, without signing:

- **Checksums:** each release has `SHA256SUMS.txt`, and winget's manifest pins the installer's hash.
- **Build provenance (from 1.35.1):** the Release workflow attests, through GitHub and Sigstore, that the installer, the portable copy and the SBOM were built by this repository's workflow from the tagged commit. Anyone can check a download with the GitHub CLI: `gh attestation verify SanctuaryCue-Setup-1.35.1.exe --repo scottmcintosh35/SanctuaryCue`. This shows where a file came from. It is not an Authenticode signature, so Windows SmartScreen ignores it.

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

## What is prepared in the Release workflow

The workflow (`.github/workflows/release.yml`) has signing steps that **do nothing unless they are switched on**. Today they are off, and every build is unsigned. Preparing them doesn't mean signing is planned: it records exactly what switching it on would take.

Switching on Microsoft's cloud signing (Azure Trusted Signing) would need:

| Where (repository Settings → Secrets and variables → Actions) | Name | Value |
|---|---|---|
| Variable | `WIN_SIGNING` | `azure` (anything else, or not set: unsigned builds) |
| Variable | `AZURE_SIGN_ENDPOINT` | the signing account's regional endpoint, e.g. `https://eus.codesigning.azure.net` |
| Variable | `AZURE_SIGN_ACCOUNT` | the code-signing account name |
| Variable | `AZURE_SIGN_PROFILE` | the certificate profile name |
| Variable | `WIN_PUBLISHER_NAME` | the certificate's subject common name, exactly |
| Secret | `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` | an Azure app registration allowed to sign with that profile (the *Trusted Signing Certificate Profile Signer* role) and nothing else |

With `WIN_SIGNING` set to `azure`:

- the build passes those values to electron-builder as `win.azureSignOptions`, and stops if any is missing;
- `scripts/verify-release.mjs --signed` then checks that the installer and the portable copy have a **Valid** Authenticode signature, and the release is not drafted otherwise.

Things to know before switching it on:

- **Updates and the publisher name.** A signed build records `publisherName`, and from then on electron-updater installs only updates signed with that same name. Changing the name later (new organisation name, a different provider) would stop automatic updates for everyone on the signed versions; they would need to download the new installer by hand. Unsigned installs updating to a signed version are not affected.
- **Switching it off again.** Turning it off after signed releases have gone out has the same effect: signed installs refuse the unsigned update.
- **Other providers.** A certificate from a CA on a cloud HSM (instead of Azure) would use `win.signtoolOptions` or a custom `sign` script, which is not prepared here. A USB token can't be used from GitHub Actions at all.
- **Test first.** Try it in a fork of the repository (set the variables there, push a version tag) and install the result on a clean Windows PC before using it for a real release.

## Review of the prepared configuration (1.35.2)

Checked against the release workflow and `scripts/verify-release.mjs`; nothing was changed, and signing stays off.

| Requirement | State |
|---|---|
| Signs only when configured | yes: only with `WIN_SIGNING` = `azure`; otherwise the *Build (unsigned)* step runs |
| No credentials in the repository | yes: the three Azure values are repository **secrets**, the rest are variables; nothing is committed |
| Fails if signing can't be done | yes: a missing value stops the build before electron-builder runs; a signing error fails electron-builder |
| Signatures verified | yes: `verify-release.mjs --signed` requires a *Valid* Authenticode signature on the installer and the portable copy, or no draft is made |
| Unsigned builds identified | the workflow step is named *Build (unsigned)*; release notes say the build is not code-signed and what Windows shows (RELEASE_CHECKLIST.md §6) |
| Update integrity | unchanged either way: HTTPS from this repository, `latest.yml` SHA-512 checked by electron-updater, `SHA256SUMS.txt`, SBOM, build provenance (`gh attestation verify`) |

No release so far has been signed, and none should be described as signed.

## What stays the same either way

Signing doesn't change what SanctuaryCue can do on a computer, and doesn't replace the protections in [SECURITY.md](../SECURITY.md): sandboxed pages, checked IPC, the authenticated remote server, HTTPS-only updates from this repository with SHA-512 checks, and dependency and code scanning.
