# pipeline/

Project-owned configuration of the factory checks. Copier creates these files once and never overwrites them.

`forbidden.json` extends the built-in rules of `check:forbidden`:

- `patterns`: more rules, each `{ "label": "...", "regex": "...", "hint": "...", "paths": ["glob"], "ignorePaths": ["glob"] }`. Typical entries: names of employers or other organisations, internal product names, personal mail domains. Keep real private values out of this file too: a pattern file in a public repository is itself public, so describe the shape of the value (a regex) and not the value, or keep that rule in a private fork of the config.
- `disable`: labels of built-in rules that this project turns off. Say why in the pull request.
- `urlHosts.hosts`: public hosts that may appear in links, added to the built-in list.
- `language.allowPaths`: where non-English text is allowed (localisation catalogs).
- `ignorePaths`: files that are never scanned.

Inline exception for one line: add `pipeline-allow:<label>` (or `pipeline-allow:*`) to the line, with a reason next to it.

Built-in labels: `private-ipv4`, `home-path`, `private-dns-suffix`, `pipe-to-tail`, `long-dash`, `merge-conflict-marker`, `url-host-not-allowlisted`, `non-english-text`.
