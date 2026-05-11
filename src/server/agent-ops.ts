import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { listProfiles, type ProfileSummary } from './profiles-browser'
import { readSwarmRoster, type SwarmRoster, type SwarmRosterWorker } from './swarm-roster'

export const CORE_AGENT_PROFILES = [
  'mimir',
  'vector',
  'harbor',
  'quill',
  'forge',
  'ledger',
  'prompt-engineer',
] as const

export type CoreAgentProfile = (typeof CORE_AGENT_PROFILES)[number]

export type AgentOpsProfileSummary = Pick<
  ProfileSummary,
  | 'name'
  | 'active'
  | 'exists'
  | 'model'
  | 'provider'
  | 'skillCount'
  | 'sessionCount'
  | 'updatedAt'
>

export type AgentOpsA2AConfig = {
  version?: number
  defaults?: Record<string, unknown>
  profiles?: Record<
    string,
    {
      model?: string
      url?: string
    }
  >
}

type SnapshotOptions = {
  profiles?: Array<AgentOpsProfileSummary>
  a2aConfig?: AgentOpsA2AConfig
  swarmRoster?: SwarmRoster
  probe?: boolean
  fetchImpl?: typeof fetch
  now?: Date
  timeoutMs?: number
}

export type AgentOpsA2AStatus = {
  configured: boolean
  url: string | null
  port: number | null
  healthy: boolean | null
  statusCode: number | null
  latencyMs: number | null
  lastCheckedAt: string | null
  error: string | null
}

export type AgentOpsWorkspaceStatus = {
  listed: boolean
  active: boolean
  exists: boolean
  model: string | null
  provider: string | null
  skillCount: number
  sessionCount: number
  updatedAt: string | null
}

export type AgentOpsSwarmStatus = {
  present: boolean
  workerId: string | null
  workerName: string | null
  role: string | null
  specialty: string | null
}

export type AgentOpsStatus =
  | 'active'
  | 'idle'
  | 'waiting'
  | 'blocked'
  | 'offline'
  | 'error'

export type AgentOpsProfile = {
  name: string
  displayName: string
  role: string
  core: boolean
  status: AgentOpsStatus
  statusLabel: string
  lastActivityAt: number | null
  activityLabel: string
  workspace: AgentOpsWorkspaceStatus
  a2a: AgentOpsA2AStatus
  swarm: AgentOpsSwarmStatus
}

export type AgentOpsEvent = {
  id: string
  profileName: string
  profileDisplayName: string
  severity: 'info' | 'success' | 'warning' | 'error'
  title: string
  detail: string
  timestamp: number
}

export type AgentOpsSnapshot = {
  generatedAt: string
  profiles: Array<AgentOpsProfile>
  events: Array<AgentOpsEvent>
  summary: {
    total: number
    totalCore: number
    configuredA2A: number
    healthy: number
    unhealthy: number
    listed: number
    active: number
    otherProfiles: number
  }
}

const ROLE_LABELS: Record<string, string> = {
  mimir: 'orchestrator',
  vector: 'memory and retrieval',
  harbor: 'ops and routing',
  quill: 'writing and review',
  forge: 'build and debug',
  ledger: 'finance and records',
  'prompt-engineer': 'prompt systems',
  atelier: 'design input',
  signal: 'ambient signals',
  cipher: 'security analysis',
  default: 'workspace profile',
}

const STATUS_PRIORITY: Record<AgentOpsEvent['severity'], number> = {
  error: 0,
  warning: 1,
  success: 2,
  info: 3,
}

function getHermesRoot(): string {
  return process.env.HERMES_HOME ?? path.join(os.homedir(), '.hermes')
}

export function readAgentOpsA2AConfig(): AgentOpsA2AConfig {
  const configPath = path.join(getHermesRoot(), 'a2a_profiles.json')
  if (!fs.existsSync(configPath)) return { profiles: {} }
  try {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as AgentOpsA2AConfig
    return {
      version: typeof parsed.version === 'number' ? parsed.version : undefined,
      profiles:
        parsed.profiles && typeof parsed.profiles === 'object'
          ? parsed.profiles
          : {},
    }
  } catch {
    return { profiles: {} }
  }
}

function normalizeProfileName(value: string): string {
  return value.trim().toLowerCase()
}

function profileToken(value: string): string {
  return normalizeProfileName(value).replace(/[^a-z0-9]+/g, '')
}

function displayNameForProfile(name: string): string {
  return name
    .split(/[-_]+/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function roleForProfile(name: string, profile: AgentOpsProfileSummary | undefined): string {
  return ROLE_LABELS[name] ?? profile?.provider ?? 'Hermes profile'
}

function parsePort(url: string | undefined): number | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.port ? Number(parsed.port) : null
  } catch {
    return null
  }
}

function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  return (
    host === 'localhost' ||
    host === '::1' ||
    /^127(?:\.\d{1,3}){3}$/.test(host)
  )
}

function normalizeLoopbackBaseUrl(url: string | undefined): { url: string | null; error: string | null } {
  if (!url) return { url: null, error: null }
  try {
    const parsed = new URL(url)
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { url: null, error: 'A2A URL must use http or https' }
    }
    if (!isLoopbackHostname(parsed.hostname)) {
      return { url: null, error: 'A2A URL must resolve to loopback' }
    }
    return { url: parsed.origin, error: null }
  } catch {
    return { url: null, error: 'Invalid A2A URL' }
  }
}

function readTimestamp(value: string | undefined | null): number | null {
  if (!value) return null
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? null : parsed
}

function formatActivityLabel(timestamp: number | null, now: Date): string {
  if (!timestamp) return 'No profile activity yet'
  const diffMs = Math.max(0, now.getTime() - timestamp)
  const minutes = Math.floor(diffMs / 60_000)
  if (minutes < 1) return 'Updated just now'
  if (minutes < 60) return `Updated ${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `Updated ${hours}h ago`
  const days = Math.floor(hours / 24)
  return `Updated ${days}d ago`
}

function findSwarmWorker(
  profileName: string,
  roster: SwarmRoster | undefined,
): SwarmRosterWorker | null {
  const wanted = profileToken(profileName)
  if (!roster?.workers?.length) return null
  return (
    roster.workers.find((worker) => {
      const tokens = [worker.id, worker.name, worker.role, worker.specialty]
        .filter(Boolean)
        .map(profileToken)
      return tokens.includes(wanted)
    }) ?? null
  )
}

function sortProfileNames(names: Array<string>, profileMap: Map<string, AgentOpsProfileSummary>): Array<string> {
  const coreIndex = new Map<string, number>(CORE_AGENT_PROFILES.map((name, index) => [name, index]))
  return [...names].sort((left, right) => {
    const leftCore = coreIndex.get(left)
    const rightCore = coreIndex.get(right)
    if (leftCore !== undefined || rightCore !== undefined) {
      if (leftCore === undefined) return 1
      if (rightCore === undefined) return -1
      return leftCore - rightCore
    }
    const leftProfile = profileMap.get(left)
    const rightProfile = profileMap.get(right)
    if (leftProfile?.active && !rightProfile?.active) return -1
    if (!leftProfile?.active && rightProfile?.active) return 1
    const leftUpdated = readTimestamp(leftProfile?.updatedAt) ?? 0
    const rightUpdated = readTimestamp(rightProfile?.updatedAt) ?? 0
    if (leftUpdated !== rightUpdated) return rightUpdated - leftUpdated
    return left.localeCompare(right)
  })
}

async function probeA2AHealth(
  baseUrl: string | null,
  fetchImpl: typeof fetch,
  timeoutMs: number,
  checkedAt: string,
): Promise<Pick<AgentOpsA2AStatus, 'healthy' | 'statusCode' | 'latencyMs' | 'lastCheckedAt' | 'error'>> {
  if (!baseUrl) {
    return {
      healthy: false,
      statusCode: null,
      latencyMs: null,
      lastCheckedAt: checkedAt,
      error: 'Missing A2A URL',
    }
  }

  const startedAt = Date.now()
  try {
    const response = await fetchImpl(`${baseUrl}/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
    })
    const latencyMs = Math.max(0, Date.now() - startedAt)
    return {
      healthy: response.ok,
      statusCode: response.status,
      latencyMs,
      lastCheckedAt: checkedAt,
      error: response.ok ? null : `HTTP ${response.status}`,
    }
  } catch (error) {
    const latencyMs = Math.max(0, Date.now() - startedAt)
    return {
      healthy: false,
      statusCode: null,
      latencyMs,
      lastCheckedAt: checkedAt,
      error: error instanceof Error ? error.message : 'A2A probe failed',
    }
  }
}

function deriveProfileStatus(
  workspace: AgentOpsWorkspaceStatus,
  a2a: AgentOpsA2AStatus,
  now: Date,
): Pick<AgentOpsProfile, 'status' | 'statusLabel'> {
  if (a2a.configured && a2a.healthy === false) {
    return { status: 'error', statusLabel: 'Error' }
  }
  if (!workspace.listed && !a2a.configured) {
    return { status: 'offline', statusLabel: 'Offline' }
  }
  if (a2a.configured && a2a.healthy === true) {
    const updatedAt = readTimestamp(workspace.updatedAt)
    if (updatedAt && now.getTime() - updatedAt < 15 * 60_000) {
      return { status: 'active', statusLabel: 'Active' }
    }
    return { status: 'idle', statusLabel: 'Idle' }
  }
  if (a2a.configured && a2a.healthy === null) {
    return { status: 'waiting', statusLabel: 'Waiting' }
  }
  return { status: 'idle', statusLabel: 'Idle' }
}

function buildEventForProfile(
  profile: AgentOpsProfile,
  now: Date,
): AgentOpsEvent {
  const timestamp = profile.lastActivityAt ?? now.getTime()
  if (profile.a2a.configured && profile.a2a.healthy === false) {
    return {
      id: `${profile.name}:a2a-error`,
      profileName: profile.name,
      profileDisplayName: profile.displayName,
      severity: 'error',
      title: `${profile.displayName} A2A health check failed`,
      detail: profile.a2a.error ?? 'Loopback health check failed.',
      timestamp: now.getTime(),
    }
  }
  if (profile.a2a.configured && profile.a2a.healthy === true) {
    return {
      id: `${profile.name}:a2a-ok`,
      profileName: profile.name,
      profileDisplayName: profile.displayName,
      severity: profile.status === 'active' ? 'success' : 'info',
      title:
        profile.status === 'active'
          ? `${profile.displayName} room is active`
          : `${profile.displayName} room is reachable`,
      detail: profile.a2a.latencyMs === null
        ? 'A2A health is healthy.'
        : `A2A health responded in ${profile.a2a.latencyMs}ms.`,
      timestamp,
    }
  }
  if (profile.core && !profile.a2a.configured) {
    return {
      id: `${profile.name}:a2a-missing`,
      profileName: profile.name,
      profileDisplayName: profile.displayName,
      severity: 'warning',
      title: `${profile.displayName} is missing A2A mapping`,
      detail: 'Profile exists, but no loopback A2A endpoint is configured.',
      timestamp,
    }
  }
  return {
    id: `${profile.name}:profile-listed`,
    profileName: profile.name,
    profileDisplayName: profile.displayName,
    severity: 'info',
    title: `${profile.displayName} profile is listed`,
    detail: `${profile.workspace.sessionCount} sessions, ${profile.workspace.skillCount} skills indexed.`,
    timestamp,
  }
}

export async function buildAgentOpsSnapshot(options: SnapshotOptions = {}): Promise<AgentOpsSnapshot> {
  const now = options.now ?? new Date()
  const generatedAt = now.toISOString()
  const probe = options.probe ?? true
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? 1_200
  const profiles = options.profiles ?? listProfiles()
  const a2aConfig = options.a2aConfig ?? readAgentOpsA2AConfig()
  const roster = options.swarmRoster ?? readSwarmRoster()

  const profileMap = new Map(
    profiles.map((profile) => [normalizeProfileName(profile.name), profile]),
  )
  const a2aProfiles = a2aConfig.profiles ?? {}
  const a2aMap = new Map(
    Object.entries(a2aProfiles).map(([name, config]) => [
      normalizeProfileName(name),
      config,
    ]),
  )
  const allNames = new Set<string>([
    ...CORE_AGENT_PROFILES,
    ...Array.from(profileMap.keys()),
  ])
  const sortedNames = sortProfileNames(Array.from(allNames), profileMap)

  const opsProfiles = await Promise.all(
    sortedNames.map(async (name): Promise<AgentOpsProfile> => {
      const profile = profileMap.get(name)
      const a2aEntry = a2aMap.get(name)
      const baseUrlResult = normalizeLoopbackBaseUrl(a2aEntry?.url)
      const baseUrl = baseUrlResult.url
      const a2aProbe =
        probe && a2aEntry
          ? baseUrlResult.error
            ? {
                healthy: false,
                statusCode: null,
                latencyMs: null,
                lastCheckedAt: generatedAt,
                error: baseUrlResult.error,
              }
            : await probeA2AHealth(baseUrl, fetchImpl, timeoutMs, generatedAt)
          : {
              healthy: null,
              statusCode: null,
              latencyMs: null,
              lastCheckedAt: a2aEntry ? null : null,
              error: null,
            }
      const workspace: AgentOpsWorkspaceStatus = {
        listed: Boolean(profile),
        active: Boolean(profile?.active),
        exists: profile?.exists ?? false,
        model: profile?.model ?? null,
        provider: profile?.provider ?? null,
        skillCount: profile?.skillCount ?? 0,
        sessionCount: profile?.sessionCount ?? 0,
        updatedAt: profile?.updatedAt ?? null,
      }
      const a2a: AgentOpsA2AStatus = {
        configured: Boolean(a2aEntry),
        url: baseUrl,
        port: parsePort(baseUrl ?? undefined),
        healthy: a2aProbe.healthy,
        statusCode: a2aProbe.statusCode,
        latencyMs: a2aProbe.latencyMs,
        lastCheckedAt: a2aProbe.lastCheckedAt,
        error: a2aProbe.error,
      }
      const swarmWorker = findSwarmWorker(name, roster)
      const status = deriveProfileStatus(workspace, a2a, now)
      const lastActivityAt = readTimestamp(workspace.updatedAt)

      return {
        name,
        displayName: displayNameForProfile(name),
        role: roleForProfile(name, profile),
        core: CORE_AGENT_PROFILES.includes(name as CoreAgentProfile),
        ...status,
        lastActivityAt,
        activityLabel: formatActivityLabel(lastActivityAt, now),
        workspace,
        a2a,
        swarm: {
          present: Boolean(swarmWorker),
          workerId: swarmWorker?.id ?? null,
          workerName: swarmWorker?.name ?? null,
          role: swarmWorker?.role ?? null,
          specialty: swarmWorker?.specialty ?? null,
        },
      }
    }),
  )

  const events = opsProfiles
    .map((profile) => buildEventForProfile(profile, now))
    .sort((left, right) => {
      const priority = STATUS_PRIORITY[left.severity] - STATUS_PRIORITY[right.severity]
      if (priority !== 0) return priority
      return right.timestamp - left.timestamp
    })
    .slice(0, 12)

  return {
    generatedAt,
    profiles: opsProfiles,
    events,
    summary: {
      total: opsProfiles.length,
      totalCore: opsProfiles.filter((profile) => profile.core).length,
      configuredA2A: opsProfiles.filter((profile) => profile.a2a.configured).length,
      healthy: opsProfiles.filter((profile) => profile.a2a.healthy === true).length,
      unhealthy: opsProfiles.filter((profile) => profile.a2a.healthy === false).length,
      listed: opsProfiles.filter((profile) => profile.workspace.listed).length,
      active: opsProfiles.filter((profile) => profile.status === 'active').length,
      otherProfiles: opsProfiles.filter((profile) => !profile.core).length,
    },
  }
}
