# GitHub Pages

GitHub Pages cannot set the response headers in `_headers`. If the static files were published there, the meta content security policy in `index.html` would still apply, and `frame-ancestors` would not. That directive works only as a `Content-Security-Policy` response header.

This repository does not enable GitHub Pages. The header examples stay in `hosting/` until a host that can send them is chosen.
