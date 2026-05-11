'use client'

import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  AiBrain03Icon,
  Alert02Icon,
  CheckmarkCircle02Icon,
  Copy01Icon,
  MessageMultiple01Icon,
  RefreshIcon,
  UserMultipleIcon,
} from '@hugeicons/core-free-icons'
import { cn } from '@/lib/utils'
import { formatRelativeTime } from '@/screens/dashboard/lib/formatters'

type AgentOpsA2AStatus = {
  configured: boolean
  url: string | null
  port: number | null
  healthy: boolean | null
  statusCode: number | null
  latencyMs: number | null
  lastCheckedAt: string | null
  error: string | null
}

type AgentOpsWorkspaceStatus = {
  listed: boolean
  active: boolean
  exists: boolean
  model: string | null
  provider: string | null
  skillCount: number
  sessionCount: number
  updatedAt: string | null
}

type AgentOpsSwarmStatus = {
  present: boolean
  workerId: string | null
  workerName: string | null
  role: string | null
  specialty: string | null
}

type AgentOpsStatus =
  | 'active'
  | 'idle'
  | 'waiting'
  | 'blocked'
  | 'offline'
  | 'error'

type AgentOpsProfile = {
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

type AgentOpsEvent = {
  id: string
  profileName: string
  profileDisplayName: string
  severity: 'info' | 'success' | 'warning' | 'error'
  title: string
  detail: string
  timestamp: number
}

type AgentOpsSnapshot = {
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

type AgentOpsResponse = {
  ok?: boolean
  data?: AgentOpsSnapshot
  error?: string
}

const ROOM_ACCENTS: Record<string, string> = {
  mimir: 'oklch(72% 0.12 260)',
  vector: 'oklch(74% 0.12 220)',
  harbor: 'oklch(72% 0.13 72)',
  quill: 'oklch(75% 0.11 312)',
  forge: 'oklch(76% 0.14 150)',
  ledger: 'oklch(75% 0.1 95)',
  'prompt-engineer': 'oklch(74% 0.12 285)',
}

const STATUS_CLASSES: Record<AgentOpsStatus, string> = {
  active: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200',
  idle: 'border-primary-500/25 bg-primary-500/10 text-primary-300',
  waiting: 'border-amber-500/35 bg-amber-500/12 text-amber-200',
  blocked: 'border-amber-500/35 bg-amber-500/12 text-amber-200',
  offline: 'border-primary-700 bg-primary-900/50 text-primary-400',
  error: 'border-red-500/35 bg-red-500/12 text-red-200',
}

const EVENT_CLASSES: Record<AgentOpsEvent['severity'], string> = {
  success: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-100',
  info: 'border-primary-400/20 bg-primary-500/10 text-primary-100',
  warning: 'border-amber-500/25 bg-amber-500/10 text-amber-100',
  error: 'border-red-500/30 bg-red-500/12 text-red-100',
}

async function fetchAgentOps(): Promise<AgentOpsSnapshot> {
  const response = await fetch('/api/agent-ops')
  const payload = (await response.json().catch(() => ({}))) as AgentOpsResponse
  if (!response.ok || payload.ok === false || !payload.data) {
    throw new Error(payload.error || `HTTP ${response.status}`)
  }
  return payload.data
}

function formatTimestamp(value: number | null): string {
  if (!value) return 'No activity'
  return formatRelativeTime(value)
}

function copyAskSnippet(profile: AgentOpsProfile): void {
  const snippet = `Ask ${profile.name} over private A2A: summarize your current state and any blockers.`
  void navigator.clipboard?.writeText(snippet)
}

function StatusDot({ status }: { status: AgentOpsStatus }) {
  const dotClass =
    status === 'active'
      ? 'bg-emerald-400 shadow-[0_0_0_4px_rgba(52,211,153,0.16)]'
      : status === 'error'
        ? 'bg-red-400 shadow-[0_0_0_4px_rgba(248,113,113,0.16)]'
        : status === 'waiting' || status === 'blocked'
          ? 'bg-amber-300 shadow-[0_0_0_4px_rgba(252,211,77,0.16)]'
          : 'bg-primary-500'
  return <span className={cn('size-2.5 rounded-full', dotClass)} />
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-primary-700/60 bg-primary-900/55 px-4 py-3">
      <p className="text-[11px] uppercase tracking-[0.14em] text-primary-400">{label}</p>
      <p className="mt-1 text-xl font-semibold text-primary-100">{value}</p>
    </div>
  )
}

function EventFeed({
  events,
  selectedProfileName,
  onSelectProfile,
}: {
  events: Array<AgentOpsEvent>
  selectedProfileName: string | null
  onSelectProfile: (name: string) => void
}) {
  return (
    <section className="rounded-3xl border border-primary-700/60 bg-primary-950/70 p-4 shadow-[0_24px_90px_rgba(8,13,26,0.28)]">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-primary-100">Live feed</h2>
          <p className="mt-1 text-xs text-primary-400">Latest profile and A2A signals</p>
        </div>
        <HugeiconsIcon icon={MessageMultiple01Icon} size={18} strokeWidth={1.7} className="text-primary-400" />
      </div>
      <div className="mt-4 space-y-3">
        {events.length > 0 ? (
          events.map((event) => (
            <button
              key={event.id}
              type="button"
              aria-pressed={selectedProfileName === event.profileName}
              onClick={() => onSelectProfile(event.profileName)}
              className={cn(
                'w-full rounded-2xl border px-3 py-3 text-left transition-colors duration-150 hover:border-accent-500/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/70',
                EVENT_CLASSES[event.severity],
                selectedProfileName === event.profileName && 'border-accent-500/70',
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium leading-snug">{event.title}</p>
                <span className="shrink-0 text-[11px] text-primary-400">
                  {formatRelativeTime(event.timestamp)}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-primary-300">{event.detail}</p>
            </button>
          ))
        ) : (
          <div className="rounded-2xl border border-dashed border-primary-700/70 px-3 py-8 text-sm text-primary-400">
            No events yet. Refresh to probe profile health.
          </div>
        )}
      </div>
    </section>
  )
}

function ProfileRoomCard({
  profile,
  selected,
  onSelect,
}: {
  profile: AgentOpsProfile
  selected: boolean
  onSelect: (name: string) => void
}) {
  const accent = ROOM_ACCENTS[profile.name] ?? 'var(--color-accent-500)'
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onSelect(profile.name)}
      className={cn(
        'min-h-[11.5rem] rounded-3xl border bg-primary-950/75 p-4 text-left shadow-[0_18px_70px_rgba(8,13,26,0.22)] transition-colors duration-150 hover:border-accent-500/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/70',
        selected ? 'border-accent-500/65' : 'border-primary-700/65',
      )}
      style={{ '--room-accent': accent } as CSSProperties}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl border border-primary-700/70 bg-primary-900/80 text-[var(--room-accent)]">
            <HugeiconsIcon icon={AiBrain03Icon} size={22} strokeWidth={1.7} />
          </div>
          <div>
            <h3 className="text-base font-semibold text-primary-100">{profile.displayName}</h3>
            <p className="mt-0.5 text-xs text-primary-400">{profile.role}</p>
          </div>
        </div>
        <StatusDot status={profile.status} />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <span className={cn('rounded-full border px-2.5 py-1 text-xs font-medium', STATUS_CLASSES[profile.status])}>
          {profile.statusLabel}
        </span>
        {profile.a2a.configured ? (
          <span className="rounded-full border border-primary-700 bg-primary-900/70 px-2.5 py-1 text-xs text-primary-300">
            :{profile.a2a.port ?? 'local'}
          </span>
        ) : (
          <span className="rounded-full border border-primary-700 bg-primary-900/70 px-2.5 py-1 text-xs text-primary-400">
            no A2A
          </span>
        )}
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-2xl border border-primary-800/80 bg-primary-900/55 px-3 py-2">
          <p className="text-primary-500">Sessions</p>
          <p className="mt-1 font-semibold text-primary-100">{profile.workspace.sessionCount}</p>
        </div>
        <div className="rounded-2xl border border-primary-800/80 bg-primary-900/55 px-3 py-2">
          <p className="text-primary-500">Skills</p>
          <p className="mt-1 font-semibold text-primary-100">{profile.workspace.skillCount}</p>
        </div>
      </div>

      <p className="mt-3 text-xs text-primary-400">{profile.activityLabel}</p>
    </button>
  )
}

function DetailDrawer({ profile }: { profile: AgentOpsProfile | null }) {
  if (!profile) {
    return (
      <aside className="rounded-3xl border border-primary-700/60 bg-primary-950/70 p-4 text-sm text-primary-400">
        Select a room to inspect profile state.
      </aside>
    )
  }

  return (
    <aside className="rounded-3xl border border-primary-700/60 bg-primary-950/70 p-4 shadow-[0_24px_90px_rgba(8,13,26,0.28)] lg:sticky lg:top-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-primary-500">Selected room</p>
          <h2 className="mt-1 text-xl font-semibold text-primary-100">{profile.displayName}</h2>
          <p className="mt-1 text-sm text-primary-400">{profile.role}</p>
        </div>
        <span className={cn('rounded-full border px-2.5 py-1 text-xs font-medium', STATUS_CLASSES[profile.status])}>
          {profile.statusLabel}
        </span>
      </div>

      <div className="mt-5 space-y-3">
        <DetailFact label="A2A endpoint" value={profile.a2a.configured ? profile.a2a.url ?? 'Configured' : 'Not configured'} />
        <DetailFact
          label="A2A health"
          value={
            profile.a2a.healthy === true
              ? `Healthy${profile.a2a.latencyMs === null ? '' : `, ${profile.a2a.latencyMs}ms`}`
              : profile.a2a.healthy === false
                ? profile.a2a.error ?? 'Failed health check'
                : 'Not probed'
          }
        />
        <DetailFact label="Workspace" value={profile.workspace.listed ? `${profile.workspace.sessionCount} sessions, ${profile.workspace.skillCount} skills` : 'Not listed in profile registry'} />
        <DetailFact label="Last profile activity" value={formatTimestamp(profile.lastActivityAt)} />
        <DetailFact label="Swarm annotation" value={profile.swarm.present ? `${profile.swarm.workerName ?? profile.swarm.workerId} (${profile.swarm.role ?? 'worker'})` : 'Not a swarm worker'} />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <button
          type="button"
          onClick={() => copyAskSnippet(profile)}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-primary-700 bg-primary-900/70 px-3 py-2 text-sm text-primary-100 transition-colors duration-150 hover:border-accent-500/60 hover:bg-primary-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/70"
        >
          <HugeiconsIcon icon={Copy01Icon} size={16} strokeWidth={1.7} />
          Copy ask snippet
        </button>
        <Link
          to="/chat/$sessionKey"
          params={{ sessionKey: profile.name }}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-primary-700 bg-primary-900/70 px-3 py-2 text-sm text-primary-100 transition-colors duration-150 hover:border-accent-500/60 hover:bg-primary-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/70"
        >
          <HugeiconsIcon icon={MessageMultiple01Icon} size={16} strokeWidth={1.7} />
          Open chat
        </Link>
      </div>
    </aside>
  )
}

function DetailFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-primary-800/80 bg-primary-900/55 px-3 py-3">
      <p className="text-[11px] uppercase tracking-[0.12em] text-primary-500">{label}</p>
      <p className="mt-1 break-words text-sm leading-relaxed text-primary-100">{value}</p>
    </div>
  )
}

export function AgentOpsScreen() {
  const [selectedProfileName, setSelectedProfileName] = useState<string | null>(null)
  const query = useQuery({
    queryKey: ['agent-ops'],
    queryFn: fetchAgentOps,
    refetchInterval: 15_000,
    retry: 1,
  })

  const snapshot = query.data
  const coreProfiles = useMemo(
    () => snapshot?.profiles.filter((profile) => profile.core) ?? [],
    [snapshot],
  )
  const otherProfiles = useMemo(
    () => snapshot?.profiles.filter((profile) => !profile.core) ?? [],
    [snapshot],
  )

  useEffect(() => {
    if (selectedProfileName || coreProfiles.length === 0) return
    setSelectedProfileName(coreProfiles[0].name)
  }, [coreProfiles, selectedProfileName])

  const selectedProfile =
    snapshot?.profiles.find((profile) => profile.name === selectedProfileName) ??
    coreProfiles[0] ??
    null

  return (
    <main className="min-h-full bg-primary-950 px-3 pb-24 pt-5 text-primary-100 md:px-5 md:pt-8">
      <section className="mx-auto w-full max-w-[1480px] space-y-4">
        <header className="rounded-3xl border border-primary-700/60 bg-primary-950/75 p-5 shadow-[0_24px_90px_rgba(8,13,26,0.28)]">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-primary-700 bg-primary-900 text-accent-400">
                <HugeiconsIcon icon={UserMultipleIcon} size={24} strokeWidth={1.7} />
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.16em] text-accent-300">Agent Ops</p>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight text-primary-50 md:text-3xl">
                  Profile-aware live operations
                </h1>
                <p className="mt-2 max-w-3xl text-sm leading-relaxed text-primary-400">
                  Real Hermes profiles, private A2A health, and swarm membership in one embedded workspace view.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void query.refetch()}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-primary-700 bg-primary-900/70 px-3 py-2 text-sm text-primary-100 transition-colors duration-150 hover:border-accent-500/60 hover:bg-primary-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/70"
              >
                <HugeiconsIcon
                  icon={RefreshIcon}
                  size={16}
                  strokeWidth={1.7}
                  className={query.isFetching ? 'animate-spin' : undefined}
                />
                Refresh
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            <StatCard label="Core rooms" value={snapshot?.summary.totalCore ?? '...'} />
            <StatCard label="A2A healthy" value={snapshot?.summary.healthy ?? '...'} />
            <StatCard label="A2A errors" value={snapshot?.summary.unhealthy ?? '...'} />
            <StatCard label="Active" value={snapshot?.summary.active ?? '...'} />
            <StatCard label="Listed" value={snapshot?.summary.listed ?? '...'} />
            <StatCard label="Other" value={snapshot?.summary.otherProfiles ?? '...'} />
          </div>
        </header>

        {query.isPending ? (
          <section className="rounded-3xl border border-primary-700/60 bg-primary-950/70 px-6 py-14 text-center text-sm text-primary-400">
            Probing profile rooms...
          </section>
        ) : query.isError ? (
          <section className="rounded-3xl border border-red-500/35 bg-red-500/10 px-6 py-14 text-center text-sm text-red-100">
            <HugeiconsIcon icon={Alert02Icon} size={22} strokeWidth={1.8} className="mx-auto mb-3" />
            {query.error instanceof Error ? query.error.message : 'Failed to load Agent Ops'}
          </section>
        ) : snapshot ? (
          <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)_360px]">
            <EventFeed
              events={snapshot.events}
              selectedProfileName={selectedProfile?.name ?? null}
              onSelectProfile={setSelectedProfileName}
            />

            <section className="space-y-4">
              <div className="rounded-3xl border border-primary-700/60 bg-primary-950/70 p-4 shadow-[0_24px_90px_rgba(8,13,26,0.28)]">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-primary-100">Profile rooms</h2>
                    <p className="mt-1 text-xs text-primary-400">The core A2A team, shown by real profile identity</p>
                  </div>
                  <div className="inline-flex items-center gap-2 rounded-full border border-primary-700 bg-primary-900/70 px-3 py-1.5 text-xs text-primary-300">
                    <HugeiconsIcon icon={CheckmarkCircle02Icon} size={14} strokeWidth={1.8} />
                    loopback only
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
                  {coreProfiles.map((profile) => (
                    <ProfileRoomCard
                      key={profile.name}
                      profile={profile}
                      selected={selectedProfile?.name === profile.name}
                      onSelect={setSelectedProfileName}
                    />
                  ))}
                </div>
              </div>

              {otherProfiles.length > 0 ? (
                <div className="rounded-3xl border border-primary-700/60 bg-primary-950/70 p-4">
                  <h2 className="text-sm font-semibold text-primary-100">Other profiles</h2>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {otherProfiles.map((profile) => (
                      <button
                        key={profile.name}
                        type="button"
                        aria-pressed={selectedProfile?.name === profile.name}
                        onClick={() => setSelectedProfileName(profile.name)}
                        className={cn(
                          'min-h-11 rounded-full border px-3 py-2 text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/70',
                          selectedProfile?.name === profile.name
                            ? 'border-accent-500/60 bg-accent-500/10 text-accent-200'
                            : 'border-primary-700 bg-primary-900/60 text-primary-300 hover:border-primary-500',
                        )}
                      >
                        {profile.displayName}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>

            <DetailDrawer profile={selectedProfile} />
          </div>
        ) : null}
      </section>
    </main>
  )
}
