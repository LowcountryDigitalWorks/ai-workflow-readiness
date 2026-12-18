# GitHub Pages

GitHub Pages cannot set the response headers in `_headers`. If the static files were published there, the meta content security policy in `index.html` would still apply, and `frame-ancestors` would not. That directive works only as a `Content-Security-Policy` response header.

The production build sets Vite `base` to `./`. In `dist/index.html`, the script, stylesheet, and icon URLs are relative to the page. A static file host can place that folder on a subpath and the page still loads its own files. Runtime behavior and the content security policy are unchanged. The build does not add a `<base>` element.

This repository does not enable GitHub Pages and does not deploy. The header examples stay in `hosting/` until a host that can send them is chosen.
