# Contributing

## Reporting a problem

**Never post or send your Activision export file.** It holds your email, gamertags, purchases and login locations. This project does not accept export files by any channel.

A useful report has three things:

1. Where on the site the problem is.
2. What you saw and what you expected, in words.
3. Whether the bundled sample file shows the same problem.

## Changing the code

- No build step and no dependencies beyond the copy of d3 in `vendor/`.
- The page must make no network requests. Keep to the Content Security Policy in `index.html`: no inline scripts and no inline `style` attributes.
- The policy cannot stop navigation or WebRTC. Never add code that opens or moves to another address, and never use `RTCPeerConnection`.
- Never commit an export file, or numbers taken from one. Test against `sample/sample-export.html`.
- Run `node tests/check.js` before sending a change. It must report no failed calculations and no draw failures.
- Format with Prettier. The settings are in `.prettierrc.json`.
- Every calculation carries a plain description of what it does. Keep it true when the calculation changes.

## If an export is posted anyway

Notes for the maintainer.

1. Delete the issue. Editing is not enough, because the edit history keeps the old text.
2. Ask GitHub Support to remove the uploaded file. A file link can outlive the issue.
3. Tell the person to treat the file as exposed.
