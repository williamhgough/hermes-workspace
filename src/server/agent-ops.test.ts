import { describe, expect, it, vi } from 'vitest'
import {
  CORE_AGENT_PROFILES,
  buildAgentOpsSnapshot,
  type AgentOpsA2AConfig,
  type AgentOpsProfileSummary,
} from './agent-ops'

const profiles: Array<AgentOpsProfileSummary> = [
  {
    name: 'atelier',
    active: false,
    exists: true,
    skillCount: 2,
    sessionCount: 1,
    updatedAt: '2026-05-10T12:00:00.000Z',
  },
  {
    name: 'mimir',
    active: true,
    exists: true,
    model: 'mimir-model',
    provider: 'custom',
    skillCount: 9,
    sessionCount: 4,
    updatedAt: '2026-05-11T03:00:00.000Z',
  },
  {
    name: 'forge',
    active: false,
    exists: true,
    model: 'forge-model',
    skillCount: 7,
    sessionCount: 3,
    updatedAt: '2026-05-11T02:30:00.000Z',
  },
]

const a2aConfig: AgentOpsA2AConfig = {
  defaults: { api_key_env: 'SHOULD_NOT_LEAK' },
  profiles: {
    forge: { model: 'forge', url: 'http://127.0.0.1:8654' },
    ghost: { model: 'ghost', url: 'https://example.com:443/not-loopback?token=secret' },
    mimir: { model: 'mimir', url: 'http://user:pass@127.0.0.1:8650/secret?token=secret' },
    vector: { model: 'vector', url: 'http://127.0.0.1:8651' },
  },
  version: 1,
}

describe('agent-ops snapshot', () => {
  it('uses real profiles with A2A runtime overlay and keeps non-A2A profiles as secondary', async () => {
    const snapshot = await buildAgentOpsSnapshot({
      profiles,
      a2aConfig,
      probe: false,
      now: new Date('2026-05-11T03:30:00.000Z'),
      swarmRoster: {
        version: 1,
        workers: [
          {
            id: 'swarm5',
            name: 'Forge',
            role: 'Builder',
            specialty: 'implementation',
            model: 'worker',
            mission: 'Ship code',
            skills: [],
            capabilities: [],
            preferredTaskTypes: [],
            maxConcurrentTasks: 1,
            acceptsBroadcast: true,
            reviewRequired: false,
          },
        ],
      },
    })

    expect(CORE_AGENT_PROFILES).toContain('mimir')
    expect(snapshot.profiles.map((profile) => profile.name)).toEqual([
      'mimir',
      'vector',
      'harbor',
      'quill',
      'forge',
      'ledger',
      'prompt-engineer',
      'atelier',
    ])
    expect(snapshot.profiles.find((profile) => profile.name === 'mimir')).toMatchObject({
      displayName: 'Mimir',
      role: 'orchestrator',
      core: true,
      workspace: { listed: true, active: true, sessionCount: 4, skillCount: 9 },
      a2a: { configured: true, port: 8650, healthy: null },
    })
    expect(snapshot.profiles.find((profile) => profile.name === 'vector')).toMatchObject({
      core: true,
      workspace: { listed: false },
      a2a: { configured: true, port: 8651 },
    })
    expect(snapshot.profiles.find((profile) => profile.name === 'atelier')).toMatchObject({
      core: false,
      workspace: { listed: true },
      a2a: { configured: false },
    })
    expect(snapshot.profiles.find((profile) => profile.name === 'forge')?.swarm).toMatchObject({
      present: true,
      workerId: 'swarm5',
    })
    expect(JSON.stringify(snapshot)).not.toContain('SHOULD_NOT_LEAK')
    expect(JSON.stringify(snapshot)).not.toContain('user:pass')
    expect(JSON.stringify(snapshot)).not.toContain('token=secret')
    expect(snapshot.profiles.some((profile) => profile.name === 'ghost')).toBe(false)
  })

  it('probes A2A health with loopback health URLs and records latency', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200 })

    const snapshot = await buildAgentOpsSnapshot({
      profiles: profiles.filter((profile) => profile.name === 'mimir'),
      a2aConfig: { profiles: { mimir: a2aConfig.profiles!.mimir! } },
      fetchImpl,
      now: new Date('2026-05-11T03:30:00.000Z'),
    })

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://127.0.0.1:8650/health',
      expect.objectContaining({ method: 'GET' }),
    )
    expect(snapshot.summary.totalCore).toBe(7)
    expect(snapshot.summary.healthy).toBe(1)
    expect(snapshot.profiles[0].a2a.healthy).toBe(true)
    expect(snapshot.profiles[0].a2a.latencyMs).toEqual(expect.any(Number))
  })

  it('builds operational feed items for unhealthy A2A profiles and stale rooms', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error('connection refused'))

    const snapshot = await buildAgentOpsSnapshot({
      profiles: [profiles[1]],
      a2aConfig: { profiles: { mimir: a2aConfig.profiles!.mimir! } },
      fetchImpl,
      now: new Date('2026-05-11T04:00:00.000Z'),
    })

    expect(snapshot.summary.unhealthy).toBe(1)
    expect(snapshot.events.some((event) => event.severity === 'error')).toBe(true)
    expect(snapshot.events[0]).toMatchObject({
      profileName: 'mimir',
      title: 'Mimir A2A health check failed',
    })
  })
})
