# vendor

`xlsx-0.20.3.tgz` is SheetJS, which reads Excel statements in the browser. SheetJS no longer publishes to npm (the npm `xlsx` package is stuck at 0.18.5, which has known security issues), so the official tarball from `cdn.sheetjs.com` is kept here. Installs then never depend on that CDN being up.

To upgrade: download the new tarball from https://cdn.sheetjs.com, put it here, and run `npm install --save-exact file:vendor/<file>.tgz`.
