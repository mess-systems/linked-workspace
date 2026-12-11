# Icon packs

Vendor icons are data: a pack is a directory with `manifest.json` plus SVG assets,
loaded at startup from `apps/workspace/public/icons/packs` (or `LW_ICON_PACKS_DIR`).
The repository ships only own-drawn CC0 packs; third-party artwork with unclear
redistribution terms (for example the official AWS Architecture Icons) must NOT be
committed here.

## Installing a local vendor pack (official AWS look)

1. Download the official package yourself from <https://aws.amazon.com/architecture/icons/>
   (the ZIP contains no license file; use is governed by that page and the AWS Site
   Terms - diagram use, no redistribution grant).
2. Create a directory outside the repository, e.g. `~/lw-icon-packs/aws-official/`,
   and copy the SVGs you need into it (keep the original file names).
3. Write `manifest.json` next to them; see
   [`examples/icon-pack-aws-official.manifest.json`](examples/icon-pack-aws-official.manifest.json).
   The manifest `id` must equal the directory name; `license` and `source` are
   mandatory and must state the true terms (the example records the AWS diagram-use
   terms and links to the official page).
4. Point the workspace at your packs directory and restart:
   `LW_ICON_PACKS_DIR=~/lw-icon-packs bun run dev` (server), or
   `bun run cli -- render:fixture -- --packs-dir ~/lw-icon-packs ...` (headless).
   Elements with `properties.provider = "aws"` and a matching `properties.kind`
   then render the official icons; unmatched elements keep the fallback shape.

Packs are loaded once at startup; invalid manifests are skipped with a warning.
Adding or editing a pack never requires code changes.
