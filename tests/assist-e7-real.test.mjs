import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../scripts/assist-e7-real.mjs', import.meta.url), 'utf8')
const digestSource = source.slice(source.indexOf('async function runDigest()'), source.indexOf('async function main()'))
async function digestProbe(brief, run = { ok: true }) {
  const steps = []
  let ticks = 0
  let reads = 0
  const dateMock = class extends Date { static now() { return ++ticks * 121000 } }
  await runInNewContext(digestSource + '\nrunDigest()', {
    Date: dateMock, sleep: async () => {},
    api: async path => {
      if (path.endsWith('/config')) return {status:200,body:{config:{timeZone:'Asia/Shanghai'}}}
      if (path === '/dsh-daily/api/today') throw new Error('Today requires date=YYYY-MM-DD')
      return path.endsWith('/run') ? { status: 200, body: run }
      : { status: 200, body: { brief: reads++ === 0 ? { digestRanAt: 'old', digest: [] } : brief } }
    },
    record: (step, result, extra) => steps.push({ step, result, ...extra }),
  })
  return steps
}

test('real acceptance reads digest/digestRanAt and requires actual basis and digestStats', async () => {
  const steps = await digestProbe({ digestRanAt:'new', digest:[{ title:'news', basis:{kind:'interest'} }], digestStats:{mail:1,web:2,topics:['AI']}, warnings:[] })
  assert.equal(steps.find(s => s.step.startsWith('3b')).ok, true)
})

test('HTTP 200 with ok:false is a failed digest run, not successful acceptance', async () => {
  const steps = await digestProbe({ digestRanAt:'old', digest:[], digestStats:{} }, {ok:false,message:'provider failed'})
  assert.equal(steps.find(s => s.step.startsWith('3a')).ok, false)
})


test('null basis or missing stats cannot pass the recommendation acceptance', async () => {
  for (const brief of [
    {digestRanAt:'new',digest:[{title:'news',basis:null}],digestStats:{mail:1,web:1,topics:[]}},
    {digestRanAt:'new',digest:[{title:'news',basis:{kind:'interest'}}]},
  ]) {
    const steps = await digestProbe(brief)
    assert.equal(steps.find(s => s.step.startsWith('3b')).ok, false)
  }
})
