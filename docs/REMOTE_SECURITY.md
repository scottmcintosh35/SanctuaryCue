# Remote control security

How the phone remote, the OBS Browser Source and the Stream Deck / Companion control links are protected, what plain HTTP still leaves open, and why HTTPS isn't offered yet. The server itself is described in [ARCHITECTURE.md](ARCHITECTURE.md#remote-server).

## Credentials

| Client | Credential | How it's sent |
|---|---|---|
| Phone remote | 6-digit PIN | `x-pin` header (the phone page does this) |
| OBS Browser Source | OBS key (144 bits) | `?key=` in the address (OBS can't add headers) |
| Control links | Control-link key (144 bits) | `Authorization: Bearer <key>` (preferred), `x-key`, or `?key=` |

- Made by the operating system's secure random generator; compared in constant time; 8 wrong tries lock an address out for a minute.
- **Stored encrypted** (1.35.1): in `remote.json` the PIN and keys are encrypted with Windows' data protection (DPAPI through Electron's `safeStorage`), readable only by the same Windows account on the same computer. If the file is copied to another account or computer, they can't be read: SanctuaryCue makes new ones and logs it. Going back to a version before 1.35.1 also makes new ones (that version can't read the encrypted values), so OBS and Companion would need the new addresses.
- Never written to the log: request addresses are logged with `pin=***` and `key=***`. The end-to-end suite checks
  the whole run's log for the PIN, both keys and the camera passwords it used (1.35.2).
- Not in Diagnostics or its saved report: Diagnostics' *Remote and security* section comes from a status that has no
  PIN, key or address carrying one (1.35.2). The PIN and keys reach only the console window, which shows them.

### When Windows can't encrypt them (1.35.2)

`safeStorage` can be unavailable: a temporary or guest profile, SanctuaryCue started as another user (Run as…) or
from a service or scheduled task, or a profile restored from an image. The PIN and keys are then saved as plain text
in `remote.json` (as before 1.35.1), so phones, OBS, Stream Deck and Companion keep working. SanctuaryCue now says so:

- 📱 Phone remote: a warning at the top, with **How to fix this…**;
- ☀ Sunday check: the Remote control step warns;
- 🩺 Diagnostics → *Remote and security*: "PIN and keys: not encrypted".

**Strict security** (📱 Phone remote → *Network*, off unless ticked; `strictSecure` in `remote.json`): while Windows
can't encrypt, the server listens on this computer only (`127.0.0.1`) and shows no phone addresses. OBS and Companion
on the same computer keep working; phones and other computers can't connect. When encryption is available again the
setting has no effect.

**What is reported is what was stored (1.35.3).** "Encrypted" means the PIN and keys in `remote.json` were encrypted
when it was last written, not only that Windows says it could. SanctuaryCue encrypts, reads the result back, and only
then writes it. If encrypting fails although Windows says it can, they are stored unencrypted (as when it can't), and
everything above applies: the warnings say *encrypting failed*, and Strict security moves the server to this computer
at once (and refuses requests from other computers even before the move completes). They are encrypted again on the
next save that works.

**A settings file that can't be written (1.35.3).** If `remote.json` can't be saved (no permission, disk full, the
file in use), the change still takes effect: a new PIN or key works and the old one is refused. But the file keeps
the old ones, so after SanctuaryCue restarts **the old one would work again**. Phone remote, the Sunday check and
Diagnostics say so ("the remote settings could not be saved"); fix the cause, then change any remote setting to save
again. The temporary file is removed, and the messages never contain the PIN or keys.

Network camera passwords: a password Windows can't encrypt, or that can't be written, is refused ("could not be
saved") and the stored ones are left as they were (1.35.3: written to a temporary file and renamed).

Fixing it: sign in to Windows with your own account, don't start SanctuaryCue as another user or from a service, sign
out and in after a profile was copied. SanctuaryCue encrypts the PIN and keys by itself the next time it saves them
once Windows can. Making a **New PIN** and **New key** afterwards is wise, since the plain-text ones may have been
copied.

### Rotation and revocation

| What | How | Effect |
|---|---|---|
| Phone PIN | Phone remote → **New PIN** | phones must enter the new PIN |
| Control-link key | Phone remote → **New key** | every button with the old key stops at once |
| OBS key | Stream overlay → **New key** | open OBS sources are disconnected and need the new address |
| Old PIN addresses (before 1.35) | **Move to the new addresses…**, then turn them off | the PIN stops working on OBS and control links |
| Everything | turn the phone remote, OBS overlay and control links off | the server stops |

### Installs from before 1.35

They kept their 4-digit PIN, and the PIN still works on the OBS and control-link addresses (*old PIN addresses*), so nothing set up earlier stopped working. 1.35.1 adds:

- a warning at the top of 📱 Phone remote and in the ☀ Sunday check while old PIN addresses are on, or the PIN has only 4 digits;
- **Move to the new addresses…**, an assistant that gives the new OBS address and the control-link key, shows whether OBS or a control link has used an old address since SanctuaryCue started (and from which computer), and only at the end turns old addresses off and makes a new 6-digit PIN. Until that last step, everything keeps working.

## Control links: POST and GET

Commands that change something should be sent with **POST**. GET addresses can be opened by accident: a browser preview, a chat app fetching a link, a link checker. New installs accept POST only; installs that already had control links keep accepting GET (*Also accept GET* in 📱 Phone remote) until the operator unticks it. `GET /api/state` (read only) always works.

## Requests from web pages

A web page the operator visits must not be able to drive SanctuaryCue. Refused:

- any request whose `Origin` isn't this server, or whose `Sec-Fetch-Site` is `cross-site` or `same-site` (this catches `<img src=…>` and links, which send no `Origin`);
- any request whose `Host` is a web site's name (`evil.example`): this stops DNS rebinding. Addresses, `localhost` and plain computer names (`CHURCH-PC`, `church-pc.local`) are accepted;
- `OPTIONS` (no CORS), and JSON bodies without `Content-Type: application/json` (which a page can't send to another site without CORS).

Companion, Stream Deck, OBS and `curl` send none of these headers and are unaffected.

## Request bodies

Counted in bytes as they arrive (4 KB at most), decoded as strict UTF-8, JSON objects only. A body cut off half way runs nothing. An error while handling a body is answered with 500 and logged; the server carries on.

## What plain HTTP still leaves open

The server speaks HTTP, not HTTPS. Anyone who can **see the traffic** on the network between the computer and a phone, OBS or Companion can:

- read the PIN or the key, and then use them (within the permissions given to control links);
- read what's on the screens (the phone remote and the OBS feed show the live words).

Seeing the traffic usually means being on the same Wi-Fi network (an open or shared network), or having access to the network equipment. It does not include the internet, as long as the port isn't forwarded.

What reduces it:

- Put the computer, Companion and OBS on the **production network**, not the congregation's Wi-Fi; choose that network under 📱 Phone remote → *Network* (or *This computer only* when Companion and OBS run on the same computer).
- Use a Wi-Fi network with a password (WPA2/WPA3), and client isolation on guest networks.
- **Never forward the port** to the internet.
- Give control links only the permissions they need (cameras, privacy, recording are separate ticks).
- If a key may have been seen, make a new one (**New key**); for the phone PIN, **New PIN**.

## HTTPS: evaluated, not added

| Option | Problem |
|---|---|
| A self-signed certificate made by SanctuaryCue | Phones show a full-page security warning, again after each new certificate. OBS's Browser Source refuses it unless OBS is started with a flag that turns certificate checks off for every source. Companion and Stream Deck plug-ins may need a setting to accept it. Volunteers would learn to click through warnings, which is worse. |
| A trusted certificate | Needs a domain name pointing at the computer and renewing every few months: not practical for a computer on a church network. |
| A certificate from the church's own certificate authority | Works where IT manages the phones and computers; a small church usually doesn't. |

So HTTPS isn't offered (re-checked for 1.35.2). If it is added later it should be optional, off by default, never bypass certificate checks in SanctuaryCue itself, and be documented with the OBS and Companion settings it needs.
