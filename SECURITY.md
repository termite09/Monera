# Security

Monera's whole promise is privacy, so security reports are taken seriously.

## Reporting a problem

**Please don't report security problems in public Discussions or issues.**

Report them privately through GitHub instead: open the repository's **Security** tab and choose
**Report a vulnerability**. Only the maintainer can see the report.

Please include what you found, how to reproduce it, and what someone could do with it. You'll get a
reply as soon as possible, and you'll be credited when the fix ships unless you'd rather not be.

## What counts

Anything that could expose someone's data or account, for example:

- a way for Monera, or anyone else, to read files in someone's Google Drive beyond the ones Monera
  created (it should only ever have the `drive.file` permission);
- financial data leaving the browser for anywhere other than the user's own Google Drive;
- financial data left behind in the browser after signing out;
- problems with sign-in or the session cookie.

## How Monera handles data

There's no Monera server or database. Statements and settings are saved only in a `Monera/` folder in
the user's own Google Drive. The README's [Privacy & Security](README.md#privacy--security) section has
the details.
