# Backup and restore (LW-NFR-OPS-007)

The durable copy of a workspace is the `DATA_DIR` directory: `.archjson` models,
`.history/` snapshots, `pages/` wiki, `.comments/` and `.audit/`. The Yjs
session cache (`PERSISTENCE_DIR`) is disposable - it is rebuilt from files on
the next start (LW-FR-DAT-008).

## Backup

Copy the whole `DATA_DIR`:

```sh
tar czf workspace-backup.tar.gz -C /path/to/data-dir .
```

## Restore

Unpack into an empty `DATA_DIR` and start the process:

```sh
mkdir -p /new/data-dir
tar xzf workspace-backup.tar.gz -C /new/data-dir
DATA_DIR=/new/data-dir bun run start
```

`GET /ready` returns 200 when the restored models pass the current schema.
A model whose `$schema` the running version does not accept is reported by
`/ready` with its file path and is never rewritten (LW-NFR-OPS-008).
