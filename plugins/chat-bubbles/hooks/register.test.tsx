import { expect, test } from 'claude-code/testing'

test('my message and the reply draw as bubbles', async $ => {
  const mine = await $.ui.mount({
    plugin: 'chat-bubbles',
    surface: 'terminal',
    component: 'UserMessage',
    props: { text: 'halo bro', origin: { kind: 'composer' }, isExpanded: false },
  })
  expect((await mine.find({ type: 'Text', text: /halo bro/ }))?.text).toBe('halo bro')
  await mine.unmount()

  const reply = await $.ui.mount({
    plugin: 'chat-bubbles',
    surface: 'terminal',
    component: 'AssistantMessage',
    props: { text: '**siap**', isFirstOfReply: true },
  })
  expect(await reply.find({ type: 'Markdown' })).toBeDefined()
  await reply.unmount()
})

test('a message shows its local time', async ($, on) => {
  on('process.run', (_, e) => ({
    value: { exitCode: 0, stderr: '', isStdoutTruncated: false, isStderrTruncated: false, stdout: e.argv[0] === 'date' ? '+0700\n' : 'aaaaaaaaaaaaaaaaaaaaaaaa 2027-01-01T04:14:00Z\n' },
  }))
  on('session.info', () => ({ value: { transcriptPath: '/t.jsonl' } }))

  const reply = await $.ui.mount({
    plugin: 'chat-bubbles',
    surface: 'terminal',
    component: 'AssistantMessage',
    requestId: 'aaaaaaaaaaaaaaaaaaaaaaaa000000000000',
    props: { text: 'panjang', isFirstOfReply: true },
  })
  expect(await reply.find({ type: 'Text', text: /^11:14$/ })).toBeDefined()
  await reply.unmount()
})
