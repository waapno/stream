# GitHub Pages password gate

The site stays hosted on GitHub Pages, with `waapno.siphcf.eu` bound to GitHub Pages. The workflow
also deploys the chat relay to Cloudflare Workers; it does not move the website or change its DNS.

## Configure the JSONBin verifier

1. Create a JSONBin bin containing the password record generated in the next step. Enable read-only
   access for the bin.
2. From the repository root, run `node scripts/create-password-record.mjs` in an interactive
   terminal. Enter a password of at least 12 characters twice, then copy the printed JSON into the
   bin. Prefer a long, unique passphrase.
3. Add the bin ID as the GitHub Actions variable `JSONBIN_BIN_ID` and its read-only access key as
   the Actions secret `JSONBIN_READ_KEY`.
4. The Pages workflow checks that both values exist, builds the JSONBin gate, and deploys to
   GitHub Pages. If either value is missing, deployment stops and the previous site remains live.

The app reads the record using the read-only key and verifies the password with PBKDF2-SHA256. The
key is included in the public static app bundle because browser code must use it; only use a key
restricted to read this bin. The password field allows browser password managers to save and
autofill the password; their syncing between mobile and PC depends on the browser's password manager
and its sync settings. Separately, after the first successful unlock, the app remembers that browser
locally and skips the password prompt on later loads. It stores only a marker tied to the current
verifier hash, not the raw password. Each browser/profile must be unlocked once. The app asks again
if the verifier changes or that browser's site data is cleared. Private-browsing settings may
prevent this local storage.

## Security limits

This is a convenience lock, not strong access control. GitHub Pages serves the app and JavaScript
publicly. Visitors can inspect or change the client-side code, fetch the verifier, and attempt
offline password guesses. The lock can discourage casual access, but cannot protect private data
or meet the earlier requirement that access must not be bypassable by editing HTML.

For real access control, use Cloudflare Access in front of a Cloudflare-hosted site. That requires
moving the website off GitHub Pages and changing the custom-domain binding; GitHub Pages and
Cloudflare Pages cannot both serve the same custom domain at once.

Settings includes a fullscreen button where the browser supports the Fullscreen API. On iPhone and
iPad, a regular Safari tab cannot enter page fullscreen or hide its address bar; install the PWA
with Safari's **Share → Add to Home Screen** flow instead. Launching the installed app uses the
`standalone` display mode and hides browser chrome. Android can use the fullscreen button or install
the app from the browser prompt/menu.
