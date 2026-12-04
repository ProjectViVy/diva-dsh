import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { installDreamSkill } from '../scripts/lib/dream-skill.mjs'
import { installProjectSkill, PROJECT_SKILLS } from '../scripts/lib/skills.mjs'

test('Dream workflow installation is idempotent and preserves user-owned skills', t => {
  const home = mkdtempSync(join(tmpdir(), 'diva-dream-skill-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const root = resolve('.')
  const file = installDreamSkill(root, home)
  const expected = readFileSync(file, 'utf8')
  assert.match(expected, /approves or rejects them in|human approves or rejects/)
  assert.equal(installDreamSkill(root, home), file)
  assert.equal(readFileSync(file, 'utf8'), expected)
  writeFileSync(file, expected.replace(/\r?\n/g, '\r\n'))
  assert.equal(installDreamSkill(root, home), file)
  writeFileSync(file, '# My own skill\n')
  assert.throws(() => installDreamSkill(root, home), /user-owned/)
  assert.equal(readFileSync(file, 'utf8'), '# My own skill\n')
})

test('project skills install idempotently and preserve user-owned copies', t => {
  const home = mkdtempSync(join(tmpdir(), 'diva-project-skills-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const root = resolve('.')
  const file = installProjectSkill(root, home, 'more-faster-better-economical')
  const expected = readFileSync(file, 'utf8')
  assert.match(expected, /author: diva-dsh/)
  assert.equal(installProjectSkill(root, home, 'more-faster-better-economical'), file)
  assert.equal(readFileSync(file, 'utf8'), expected)
  assert.ok(installProjectSkill(root, home, 'diva-dream').endsWith(join('diva-dream', 'SKILL.md')))
  assert.throws(() => installProjectSkill(root, home, '../escape'), /Invalid skill name/)
  writeFileSync(file, '# Mine\n')
  assert.throws(() => installProjectSkill(root, home, 'more-faster-better-economical'), /user-owned/)
  assert.equal(readFileSync(file, 'utf8'), '# Mine\n')
})

/* A skill that is listed but missing on disk fails only at setup time, in the
   middle of a full install. The list is the contract; check it against the
   repository every run, and check the one field the catalog reads (`name`)
   matches the directory the installer writes into. */
test('every listed project skill exists and names itself', () => {
  const root = resolve('.')
  for (const name of PROJECT_SKILLS) {
    const source = readFileSync(join(root, 'skills', name, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n')
    const front = /^---\n([\s\S]*?)\n---/.exec(source)
    assert.notEqual(front, null, `${name} has no frontmatter`)
    assert.match(front[1], new RegExp(`^name: ${name}$`, 'm'), `${name} does not declare its own name`)
    assert.match(front[1], /^description: \S/m, `${name} has no catalog description`)
    assert.match(front[1], /^ {2}author: diva-dsh$/m, `${name} lacks the owner marker the installer preserves`)
  }
})
