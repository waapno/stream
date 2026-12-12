# Cloudflare Access deployment

The GitHub Pages site is public. Do not use a client-side PIN or a hash embedded in the app as an
access control; visitors can remove it or inspect the bundle. This project deploys its protected
production build to Cloudflare Pages instead.

## Initial setup

1. Ensure the GitHub Actions token has Cloudflare **Workers Scripts: Edit** and **Pages: Write**
   permissions. The workflow creates the `waapno-stream` Pages project and builds the site, but
   skips publishing until access is configured.
2. In Cloudflare **Workers & Pages**, open `waapno-stream` and add `waapno.siphcf.eu` as a custom
   domain. Point its DNS record to `waapno-stream.pages.dev`; remove the old GitHub Pages A records
   if Cloudflare reports a conflict.
3. Enable the Pages **Access policy** for previews. In **Zero Trust → Access → Applications**, edit
   the generated Pages application so its public hostname protects the production hostname
   `waapno-stream.pages.dev`, not only the preview wildcard. Re-enable the preview policy if needed.
4. Create a separate self-hosted Access application for `waapno.siphcf.eu`. Allow only the intended
   email address and enable the One-time PIN identity provider. Protect both hostnames before
   publishing.
5. Add the repository Actions variable `CLOUDFLARE_ACCESS_READY=true`. The next workflow run checks
   that both hosts redirect unauthenticated requests to Access before it publishes the app.
6. Verify that an unauthenticated private browser is challenged on both hostnames and that the
   allowed account can sign in. Only then disable GitHub Pages in the repository settings; otherwise
   the public `github.io` URL remains a bypass.
7. Since the app moves from `/stream/` to the domain root, set the Kick application's registered
   Redirect URL to `https://waapno.siphcf.eu/`.

The PWA uses `standalone` display mode and app icons sized for installation. Install it from the
browser prompt or menu to hide the address bar. On iPhone/iPad, use Safari's **Share → Add to Home
Screen** flow. A normal browser tab cannot reliably hide its URL bar across mobile browsers.
