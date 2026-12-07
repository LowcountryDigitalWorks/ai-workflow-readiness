# Response headers

These files are examples for a static host. This repository does not deploy, and it does not turn hosting on.

`_headers` is the Cloudflare Pages and Netlify file format. Put it at the site root if a host of that kind is used later. `npm run build` copies this file to the build root byte for byte. It is not wired to a host here.

## Content-Security-Policy

The header policy matches the meta policy in `index.html`. `frame-ancestors 'none'` is part of both. Browsers enforce `frame-ancestors` only on a real response header. A meta tag may include it and still ignore it. A host that sends the header is what makes that directive take effect.

## Other headers

- `X-Content-Type-Options: nosniff` stops a browser from guessing a file type that the response did not declare.
- `Referrer-Policy: no-referrer` sends no referrer when the page requests its own files or, if someone later changes the page, when it links away.
- `Permissions-Policy` denies the camera, microphone, geolocation, and the other features listed in `_headers`. The page does not use them.
- `Cross-Origin-Opener-Policy: same-origin` keeps the page in its own browsing context.
- `Cross-Origin-Resource-Policy: same-origin` tells other origins not to load these responses.

## GitHub Pages

GitHub Pages serves the files and does not let this repository set custom response headers. On Pages, the meta content security policy in `index.html` is the fallback. `frame-ancestors` still does nothing until a host sends it as a header. See `github-pages.md`. This repository does not enable Pages.
