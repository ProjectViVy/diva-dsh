/* 动作账本的尾部读写（`plugins/dsh-heartflow/src/world/ledger.mjs`）。
 *
 * 这一层最容易出的错不是崩溃，而是**悄悄读错范围**：以为去重了，其实只看了最后 200 行；
 * 以为读到全部，其实首行被截成了半条。所以每个用例都盯一件具体的事：
 * 半行能不能跳过、大文件能不能只读尾部、同 id 第二次写会不会真被拦住。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  DEFAULT_TAIL_BYTES,
  DEFAULT_TAIL_LINES,
  createLedger,
  parseTailLines,
  readTailLines,
} from '../plugins/dsh-heartflow/src/world/ledger.mjs'

/** 建一个临时根目录，测试结束删掉。 */
function scratch(t) {
  const base = mkdtempSync(join(process.cwd(), '.artifacts', 'heartflow-ledger-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  return base
}

const record = (id, extra = {}) => ({ id, at: 1765000000000, kind: 'act', result: 'ok', ...extra })

test('文件不存在时是空账本，不创建任何东西', (t) => {
  const base = scratch(t)
  const file = join(base, 'nested', 'acts.jsonl')
  const ledger = createLedger({ file })
  assert.equal(ledger.has('act:1:0001'), false)
  assert.deepEqual(ledger.readTail(), [])
  /* 只读不写：目录不该被顺手建出来。 */
  assert.throws(() => readFileSync(file, 'utf8'))
})

test('追加一条之后 has 能查到，且文件里是完整的一行', (t) => {
  const base = scratch(t)
  const file = join(base, 'acts.jsonl')
  const ledger = createLedger({ file })
  assert.deepEqual(ledger.append(record('act:1:0001')), { appended: true })
  assert.equal(ledger.has('act:1:0001'), true)
  const lines = readFileSync(file, 'utf8').trimEnd().split('\n')
  assert.equal(lines.length, 1)
  assert.deepEqual(JSON.parse(lines[0]).id, 'act:1:0001')
})

test('同 id 第二次追加不写，返回 appended:false', (t) => {
  const base = scratch(t)
  const file = join(base, 'acts.jsonl')
  const ledger = createLedger({ file })
  ledger.append(record('act:1:0001'))
  assert.deepEqual(ledger.append(record('act:1:0001')), { appended: false })
  /* 但换了 id 才是另一件事。 */
  assert.deepEqual(ledger.append(record('act:1:0002')), { appended: true })
  assert.equal(readFileSync(file, 'utf8').trimEnd().split('\n').length, 2)
})

test('缺 id 的记录直接抛错，不写空壳', (t) => {
  const base = scratch(t)
  const file = join(base, 'acts.jsonl')
  const ledger = createLedger({ file })
  assert.throws(() => ledger.append({ at: 1 }), /非空 id/)
  assert.throws(() => ledger.append({ id: '   ' }), /非空 id/)
})

test('尾部半行 JSON（进程被 kill）跳过不抛', (t) => {
  const base = scratch(t)
  const file = join(base, 'acts.jsonl')
  /* 模拟崩溃：一行完整 + 一行只写了一半。 */
  writeFileSync(file, `${JSON.stringify(record('act:1:0001'))}\n{"id":"act:1:000`)
  const ledger = createLedger({ file })
  const records = ledger.readTail()
  assert.equal(records.length, 1)
  assert.equal(records[0].id, 'act:1:0001')
  /* 半行之后的写入仍然正常，不需要先修好文件。 */
  assert.deepEqual(ledger.append(record('act:1:0002')), { appended: true })
})

test('中间坏行也跳过：账本 append-only，坏一行不影响后面的行', (t) => {
  const base = scratch(t)
  const file = join(base, 'acts.jsonl')
  writeFileSync(file, [
    JSON.stringify(record('act:1:0001')),
    'not json at all',
    '',
    JSON.stringify(record('act:1:0002')),
  ].join('\n') + '\n')
  const ledger = createLedger({ file })
  assert.deepEqual(ledger.readTail().map(r => r.id), ['act:1:0001', 'act:1:0002'])
})

test('非对象的 JSON 行不算记录（数组、标量都跳过）', () => {
  assert.deepEqual(parseTailLines(['[1,2]', '"text"', '42', 'null', '{"id":"a"}']).map(r => r.id), ['a'])
})

test('大文件只读尾部：老 id 查不到，最近的查得到', (t) => {
  const base = scratch(t)
  const file = join(base, 'acts.jsonl')
  mkdirSync(base, { recursive: true })
  const oldest = record('act:oldest', { at: 1 })
  appendFileSync(file, `${JSON.stringify(oldest)}\n`)
  /* 5000 行填充，每行约 60 字节，远超 64KB 的尾部窗口。 */
  const chunk = `${JSON.stringify(record('act:filler'))}\n`.repeat(1000)
  appendFileSync(file, chunk.repeat(5))
  appendFileSync(file, `${JSON.stringify(record('act:newest'))}\n`)

  const ledger = createLedger({ file, tail: { bytes: 4096, lines: DEFAULT_TAIL_LINES } })
  assert.equal(ledger.has('act:newest'), true)
  /* 这是设计上主动接受的代价：只查尾部，古老 id 的重复写拦不住。 */
  assert.equal(ledger.has('act:oldest'), false)
})

test('readTailLines 的首行可能是被截断的残行，解析层负责跳过它', (t) => {
  const base = scratch(t)
  const file = join(base, 'acts.jsonl')
  writeFileSync(file, Array.from({ length: 50 }, (_, i) => JSON.stringify(record(`act:${i}`))).join('\n') + '\n')
  const lines = readTailLines(file, { bytes: 200 })
  assert.ok(lines.length > 1)
  /* 首行确实是被切开的，不是完整 JSON。 */
  assert.throws(() => JSON.parse(lines[0]))
  /* 但整条链路不会因为它少读后面的行。 */
  const ledger = createLedger({ file, tail: { bytes: 200 } })
  assert.equal(ledger.readTail().at(-1).id, 'act:49')
})

test('readTail(n) 只返回最后 n 条', (t) => {
  const base = scratch(t)
  const file = join(base, 'acts.jsonl')
  const ledger = createLedger({ file })
  for (let i = 0; i < 10; i += 1) ledger.append(record(`act:${i}`))
  assert.deepEqual(ledger.readTail(3).map(r => r.id), ['act:7', 'act:8', 'act:9'])
  assert.equal(ledger.readTail().length, 10)
})

test('方法可以解构出来单独调用（不依赖 this）', (t) => {
  const base = scratch(t)
  const file = join(base, 'acts.jsonl')
  const { append, has } = createLedger({ file })
  append(record('act:1:0001'))
  assert.equal(has('act:1:0001'), true)
})

test('默认窗口是显式常量，不是散落的字面量', () => {
  assert.equal(DEFAULT_TAIL_BYTES, 64 * 1024)
  assert.equal(DEFAULT_TAIL_LINES, 200)
})

test('createLedger 缺 file 直接抛错', () => {
  assert.throws(() => createLedger({}), /file/)
  assert.throws(() => createLedger({ file: '' }), /file/)
})
