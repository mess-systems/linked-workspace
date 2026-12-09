# linked-workspace: one process (UI + Yjs + APIs).
FROM oven/bun:1.4.4
WORKDIR /app

COPY package.json bun.lock ./
COPY packages/arch-access/package.json packages/arch-access/
COPY packages/arch-agent/package.json packages/arch-agent/
COPY packages/arch-cli/package.json packages/arch-cli/
COPY packages/arch-collab/package.json packages/arch-collab/
COPY packages/arch-core/package.json packages/arch-core/
COPY packages/arch-export/package.json packages/arch-export/
COPY packages/arch-import/package.json packages/arch-import/
COPY packages/arch-render/package.json packages/arch-render/
COPY apps/workspace/package.json apps/workspace/
COPY deploy/cloudflare/package.json deploy/cloudflare/
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

# Seed default workspace data into the image (overridden by volume in compose),
# plus the sample workspace of the public demo (the Worker sets DATA_DIR=/data/demo-workspace).
RUN mkdir -p /data/workspace /data/demo-workspace /data/yjs && \
    if [ -d tools/fixtures/workspace ]; then cp -a tools/fixtures/workspace/. /data/workspace/; fi && \
    if [ -d tools/fixtures/demo-workspace ]; then cp -a tools/fixtures/demo-workspace/. /data/demo-workspace/; fi && \
    chown -R bun:bun /data

ENV PORT=8080
ENV DATA_DIR=/data/workspace
ENV PERSISTENCE_DIR=/data/yjs
ENV LINKED_WORKSPACE_REPO_ROOT=/app

# Run as the unprivileged bun user shipped with the base image (LW-NFR-SEC-007).
USER bun
EXPOSE 8080
CMD ["bun", "run", "start"]
