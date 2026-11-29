import test from 'node:test'
import assert from 'node:assert/strict'
import { previousDevProcesses } from '../scripts/lib/dev-processes.mjs'
test('selects verified project runtime and its dev parent, preserves unrelated processes and current launcher', () => {
  const rows = [
    { ProcessId: 10, CommandLine: 'node scripts/dev.mjs --skip-build' },
    { ProcessId: 11, ParentProcessId: 10, CommandLine: 'node C:\\diva\\deepseek-harness/apps/cli/src/bin.ts --profile superagent-local' },
    { ProcessId: 12, CommandLine: 'node C:/other/deepseek-harness/apps/cli/src/bin.ts --profile superagent-local' },
    { ProcessId: 13, CommandLine: 'node C:/diva/deepseek-harness/apps/cli/src/bin.ts --profile other' },
    { ProcessId: 14, CommandLine: 'node C:/diva/deepseek-harness/apps/cli/src/bin.ts --profile superagent-local' },
  ]
  assert.deepEqual(previousDevProcesses(rows, 'C:/diva', 'superagent-local', 99), [10, 14])
  assert.deepEqual(previousDevProcesses(rows, 'C:/diva', 'superagent-local', 14), [10])
  assert.deepEqual(previousDevProcesses([], 'C:/diva', 'superagent-local', 99), [])
})