import { createFileRoute } from '@tanstack/react-router'
import { json } from '@tanstack/react-start'
import { z } from 'zod'
import {
  createKanbanCard,
  getKanbanBackendMeta,
  listKanbanBoards,
  listKanbanCards,
  updateKanbanCard,
} from '../../server/kanban-backend'

const CriteriaSchema = z
  .union([z.array(z.string()), z.string()])
  .optional()
  .transform((value) => {
    if (Array.isArray(value))
      return value.map((item) => item.trim()).filter(Boolean)
    if (typeof value === 'string')
      return value
        .split('\n')
        .map((item) => item.trim())
        .filter(Boolean)
    return []
  })

const CreateCardSchema = z.object({
  title: z.string().trim().min(1).max(200),
  spec: z.string().trim().max(5000).optional().default(''),
  acceptanceCriteria: CriteriaSchema,
  assignedWorker: z.string().trim().max(120).optional().nullable(),
  reviewer: z.string().trim().max(120).optional().nullable(),
  status: z
    .enum(['backlog', 'ready', 'running', 'review', 'blocked', 'done'])
    .optional()
    .default('backlog'),
  missionId: z.string().trim().max(200).optional().nullable(),
  reportPath: z.string().trim().max(500).optional().nullable(),
  createdBy: z.string().trim().max(120).optional().default('aurora'),
})

const UpdateCardSchema = CreateCardSchema.partial().extend({
  id: z.string().trim().min(1),
})

const BoardSlugSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9][a-z0-9_-]*$/i)

function parseBoardSlug(request: Request): string | null {
  const raw = new URL(request.url).searchParams.get('board')
  if (!raw) return null
  const parsed = BoardSlugSchema.safeParse(raw)
  if (!parsed.success) throw new Error('Invalid board slug')
  return parsed.data
}

export const Route = createFileRoute('/api/swarm-kanban')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        let boardSlug: string | null = null
        try {
          boardSlug = parseBoardSlug(request)
        } catch {
          return json(
            { ok: false, error: 'Invalid board slug' },
            { status: 400 },
          )
        }
        const boards = await listKanbanBoards()
        const knownBoardSlugs = new Set(
          boards.boards.map((board) => board.slug),
        )
        const currentBoard =
          boardSlug && knownBoardSlugs.has(boardSlug)
            ? boardSlug
            : boards.current
        return json({
          ok: true,
          cards: await listKanbanCards(currentBoard),
          backend: getKanbanBackendMeta(),
          boards: boards.boards,
          currentBoard,
        })
      },
      POST: async ({ request }) => {
        let boardSlug: string | null = null
        try {
          boardSlug = parseBoardSlug(request)
        } catch {
          return json(
            { ok: false, error: 'Invalid board slug' },
            { status: 400 },
          )
        }
        let body: unknown
        try {
          body = await request.json()
        } catch {
          return json({ ok: false, error: 'Invalid JSON' }, { status: 400 })
        }
        const parsed = CreateCardSchema.safeParse(body)
        if (!parsed.success) {
          return json(
            {
              ok: false,
              error: parsed.error.issues
                .map((issue) => issue.message)
                .join('; '),
            },
            { status: 400 },
          )
        }
        const card = await createKanbanCard(
          {
            title: parsed.data.title ?? '',
            spec: parsed.data.spec ?? '',
            acceptanceCriteria: parsed.data.acceptanceCriteria ?? [],
            assignedWorker: parsed.data.assignedWorker ?? null,
            reviewer: parsed.data.reviewer ?? null,
            status: parsed.data.status ?? 'backlog',
            missionId: parsed.data.missionId ?? null,
            reportPath: parsed.data.reportPath ?? null,
            createdBy: parsed.data.createdBy ?? 'aurora',
          },
          boardSlug,
        )
        return json({ ok: true, card, backend: getKanbanBackendMeta() })
      },
      PATCH: async ({ request }) => {
        let boardSlug: string | null = null
        try {
          boardSlug = parseBoardSlug(request)
        } catch {
          return json(
            { ok: false, error: 'Invalid board slug' },
            { status: 400 },
          )
        }
        let body: unknown
        try {
          body = await request.json()
        } catch {
          return json({ ok: false, error: 'Invalid JSON' }, { status: 400 })
        }
        const parsed = UpdateCardSchema.safeParse(body)
        if (!parsed.success) {
          return json(
            {
              ok: false,
              error: parsed.error.issues
                .map((issue) => issue.message)
                .join('; '),
            },
            { status: 400 },
          )
        }
        const { id, ...updates } = parsed.data
        const card = await updateKanbanCard(id, updates, boardSlug)
        if (!card)
          return json({ ok: false, error: 'Card not found' }, { status: 404 })
        return json({ ok: true, card, backend: getKanbanBackendMeta() })
      },
    },
  },
})
