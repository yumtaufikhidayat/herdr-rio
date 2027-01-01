import type { Register } from 'claude-code'

/** Row ids of one message share their first 24 characters, one per text block. */
const keyOf = (id: string) => id.slice(0, 24)

// Reads each message's time from the session's own transcript file.
const READ_TIMES = `
import json, sys
for line in open(sys.argv[1], encoding="utf-8", errors="ignore"):
    try:
        row = json.loads(line)
    except ValueError:
        continue
    if row.get("type") in ("user", "assistant") and row.get("uuid") and row.get("timestamp"):
        print(row["uuid"][:24], row["timestamp"])
`

/** Width of a bubble that hugs its text, capped at a share of the terminal. */
const fit = (text: string, columns: number, share: number) => {
  const longest = Math.max(...text.split('\n').map(line => line.length))

  return Math.max(12, Math.min(longest + 4, Math.floor(columns * share)))
}

const times = new Map<string, number>()
let offsetMs = 0
let loading: Promise<void> | undefined

const local = (at: number) => new Date(at + offsetMs)
const clockOf = (at: number) => local(at).toISOString().slice(11, 16)

async function load($: any) {
  const zone = await $.process.run(['date', '+%z'])
  const [, sign, hh, mm] = /([+-])(\d\d)(\d\d)/.exec(zone.stdout) ?? []
  offsetMs = sign ? (sign === '-' ? -1 : 1) * (Number(hh) * 60 + Number(mm)) * 60000 : 0

  const { transcriptPath } = await $.session.info()
  if (!transcriptPath) return

  const out = await $.process.run(['python3', '-I', '-c', READ_TIMES, transcriptPath])
  for (const line of out.stdout.split('\n')) {
    const [key, stamp] = line.split(' ')
    if (stamp) times.set(key, Date.parse(stamp))
  }
}

function loadOnce($: any) {
  return (loading ??= load($).catch(() => {}))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    loading = undefined
    await loadOnce($)

    return next(e)
  })

  on('session.append', async ($, e, next) => {
    times.set(keyOf(e.uuid), await $.clock.now())

    return next(e)
  })

  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    const { origin, text } = e.props
    // Worker reports are typed into Rio's terminal by hc, so they look composed.
    const isMine = (origin.kind === 'composer' || origin.kind === 'bridge') && !text.startsWith('<hc ')

    // Notifications and other agents' messages keep their usual row.
    if (e.surface !== 'terminal' || !isMine) {
      return next(e)
    }

    await loadOnce($)
    const at = times.get(keyOf(e.requestId))
    const { Box, Text } = $.ui.resolve(e)
    const columns = e.viewport?.columns ?? 80

    return (
      <Box width="100%" justifyContent="flex-end" marginTop={1}>
        <Box
          width={fit(text, columns, 0.7)}
          borderStyle="round"
          borderColor="suggestion"
          paddingX={1}
          flexDirection="column"
        >
          <Text>{text.slice(0, 10000)}</Text>
          {at === undefined ? null : (
            <Box justifyContent="flex-end">
              <Text dimColor>{clockOf(at)}</Text>
            </Box>
          )}
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }

    await loadOnce($)
    const at = times.get(keyOf(e.requestId))
    const { Box, Text, Markdown } = $.ui.resolve(e)
    const columns = e.viewport?.columns ?? 80

    return (
      <Box width="100%" justifyContent="flex-start" marginTop={1}>
        <Box
          width={fit(e.props.text, columns, 0.8)}
          borderStyle="round"
          borderDimColor
          paddingX={1}
          flexDirection="column"
        >
          <Markdown text={e.props.text} />
          {at === undefined ? null : (
            <Box justifyContent="flex-start">
              <Text dimColor>{clockOf(at)}</Text>
            </Box>
          )}
        </Box>
      </Box>
    )
  })
}
