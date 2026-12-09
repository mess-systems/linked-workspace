# Demo measurements (lw-chg-019, task 1.1)

Local Docker measurements of the workspace image on 2026-12-06, run only locally. The
one-session test on the maintainer's Cloudflare account was **not run**: it needs the
maintainer's explicit OK. The instance type default below is therefore provisional from
the local numbers; the maintainer's first test on Cloudflare decides it.

Method: `docker build -t lw-measure:base .` from the repository Dockerfile, then
`docker run -p 8810:8080 lw-measure:base` with `docker stats` sampling and timed
readiness polls; layout runs used the model CLI inside the container
(`render:fixture`, which runs the ELK layout and the headless PNG render).

## Results

| Measurement | Value |
|---|---|
| Image size (compressed layers as reported by docker) | 1.25 GB |
| Container start to `/ready` | 369 ms, 370 ms, 593 ms across three runs |
| Idle server memory (RSS, 30 s sample) | 47 to 51 MiB |
| Idle server CPU | 0.0 to 0.3 % of one core |
| Layout + render of the 35-node cloud template | 137 ms wall, peak 17.8 % CPU, RSS about 51 MiB |
| Layout + render of the 7-node demo model | 147 ms wall (process start included) |

An open editor adds one Yjs WebSocket per visitor; the server-side cost of an open but
idle editor is covered by the idle numbers above (the socket keeps the process awake but
uses no CPU). The canvas layout itself runs in the visitor's browser (elkjs), so the
container does not pay for it; the headless render above is the worst-case server-side
layout cost.

## Decision from these numbers

- Memory stays far under 1 GiB in all measurements, so the provisional instance type is
  `basic` (1/4 vCPU, 1 GiB, 4 GiB), set as `CONTAINER_INSTANCE` in `wrangler.jsonc`. The
  1.25 GB image fits the 4 GB instance disk. **The maintainer's first one-session test on
  Cloudflare decides the final type** (`basic` if memory stays safely under 1 GiB,
  otherwise `standard-1`).
- The monthly budget default stays `MONTHLY_CONTAINER_MINUTES: 6000` for `basic`
  (100 container-hours, about 2.1 USD above the subscription at the worst-case rates on
  the Containers pricing page, leaving at least 2 USD of the 5 USD ceiling for Worker
  requests, Durable Object duration and logs) and 3000 for `standard-1`.

## Cloudflare one-session test

Not run (needs the maintainer's explicit OK). When run: cold start time, real memory
under one editor, whether `basic` is enough, and whether Containers cost appears in
Billable Usage (task 5.4) are recorded here.
