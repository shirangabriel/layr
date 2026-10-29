# Project types (Layr package)

TypeScript helpers for the canvas UI (`types.ts`, `useProjects.ts`).

**Design data does not live here.** Scenes and project metadata belong to the
consumer **workspace** under:

```
<workspace>/.layr/
  active.json
  projects/<id>/project.json
  projects/<id>/scene.json
  state/                 # ephemeral agent protocol (gitignored)
```

Point Layr at a workspace with `LAYR_WORKSPACE` or `layr serve --workspace <path>`.
See [docs/workspace.md](../../docs/workspace.md).
