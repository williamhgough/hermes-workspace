# Agent Ops MVP Implementation Spec

> **For Hermes:** Use subagent-driven-development skill to extend this route task-by-task.

**Goal:** Add a profile-aware Agent Ops route that shows the real Hermes profiles, their private A2A health, and lightweight swarm annotations inside hermes-workspace.

**Architecture:** `/agent-ops` is a readonly operations surface. `/api/agent-ops` aggregates the Hermes profile registry, `a2a_profiles.json`, and optional `swarm.yaml` membership. The profile registry is identity truth; A2A is a runtime overlay; swarm is annotation only.

**Tech Stack:** TanStack Router, React, React Query, TypeScript, existing Hermes Workspace theme tokens.

---

## Product decisions

1. **Route:** `/agent-ops`, linked from the sidebar, mobile drawer, and Operations header.
2. **Identity source:** `/api/profiles/list` logic via `listProfiles()`.
3. **Runtime overlay:** `~/.hermes/a2a_profiles.json` with `/health` probes against loopback URLs.
4. **Core rooms:** `mimir`, `vector`, `harbor`, `quill`, `forge`, `ledger`, `prompt-engineer`.
5. **Secondary profiles:** Any non-core profiles are shown separately, not hidden from inspection.
6. **Swarm:** `swarm.yaml` can mark a profile as also present in swarm, but it cannot create the profile identity.
7. **MVP exclusions:** no fake nodes, no 3D room map, no profile config editing, no secret display, no historical analytics.

## Data contract

`GET /api/agent-ops` returns:

```ts
{
  ok: true,
  data: {
    generatedAt: string,
    profiles: AgentOpsProfile[],
    events: AgentOpsEvent[],
    summary: {
      total: number,
      totalCore: number,
      configuredA2A: number,
      healthy: number,
      unhealthy: number,
      listed: number,
      active: number,
      otherProfiles: number
    }
  }
}
```

`AgentOpsProfile` intentionally omits env paths, secrets, API keys, and raw config.

## Verification

Run:

```bash
npm test -- src/server/agent-ops.test.ts
npm run build
```

Acceptance:

- `/api/agent-ops` returns real profiles and A2A status.
- `/agent-ops` renders the live feed, profile rooms, detail drawer, and other-profile chips.
- Core profiles are ordered by operating role, not filesystem mtime.
- The JSON response does not include `api_key_env`, secrets, env contents, or raw config.
- Build succeeds without new warnings attributable to this feature.
