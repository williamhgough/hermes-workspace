import { createFileRoute } from '@tanstack/react-router'
import { json } from '@tanstack/react-start'
import { isAuthenticated } from '../../server/auth-middleware'
import { buildAgentOpsSnapshot } from '../../server/agent-ops'

export const Route = createFileRoute('/api/agent-ops')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!isAuthenticated(request)) {
          return json({ ok: false, error: 'Unauthorized' }, { status: 401 })
        }

        try {
          const url = new URL(request.url)
          const probe = url.searchParams.get('probe') !== 'false'
          const snapshot = await buildAgentOpsSnapshot({ probe })
          return json({ ok: true, data: snapshot })
        } catch (error) {
          return json(
            {
              ok: false,
              error:
                error instanceof Error
                  ? error.message
                  : 'Failed to build agent ops snapshot',
            },
            { status: 500 },
          )
        }
      },
    },
  },
})
