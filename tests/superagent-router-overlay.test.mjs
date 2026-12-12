// Guards the Superagent main-Session delegation overlay: its shape, its drift against the upstream
// router preset, and the launcher wiring that passes it to `dsh --patch`.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import test from 'node:test'

import { SUPERAGENT_ROUTER_OVERLAY } from '../scripts/lib/source.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const OVERLAY = join(ROOT, SUPERAGENT_ROUTER_OVERLAY)
const UPSTREAM = join(ROOT, 'superagent', 'cordis.patch.yml')
const LAUNCHER = join(ROOT, 'scripts', 'vivy-dsh.mjs')
const GIT_PATCH_MANIFEST = join(ROOT, 'patches', 'superagent-patches.json')

const PRESET_ID = 'dsh-superagent-router-preset'
const DELEGATION = 'delegation'

function lines(text) {
  return text.split(/\r?\n/)
}

/** The lines of one `- id: <id>` entry, up to the next sibling at the same indent. */
function entryBlock(text, id, indent) {
  const all = lines(text)
  const start = all.findIndex(line => new RegExp(`^ {${indent}}- id: ${id}$`).test(line))
  if (start === -1) return []
  const sibling = new RegExp(`^ {${indent}}- id: `)
  const end = all.findIndex((line, index) => index > start && sibling.test(line))
  return all.slice(start, end === -1 ? undefined : end)
}

/** A literal YAML scalar with an optional matching quote pair removed. */
function scalar(value) {
  const trimmed = value.trim()
  const quoted = /^(['"])(.*)\1$/.exec(trimmed)
  return quoted ? quoted[2] : trimmed
}

/** Top-level rows of one entry list as `{ id, name }`, in order. */
function entryRows(text, indent) {
  const all = lines(text)
  const idLine = new RegExp(`^ {${indent}}- id: (.+)$`)
  const nameLine = new RegExp(`^ {${indent + 2}}name: (.+)$`)
  const rows = []
  for (let index = 0; index < all.length; index += 1) {
    const id = idLine.exec(all[index])
    if (!id) continue
    const name = all.slice(index + 1, index + 3).map(line => nameLine.exec(line)).find(Boolean)
    rows.push({ id: scalar(id[1]), name: name ? scalar(name[1]) : undefined })
  }
  return rows
}

/** One literal scalar of a preset's `config:` block (e.g. `order: 91`). */
function configScalar(text, key, indent) {
  const found = new RegExp(`^ {${indent}}${key}: (.+)$`, 'm').exec(text)
  return found ? scalar(found[1]) : undefined
}

test('the overlay is one patch-list entry that targets the Superagent router preset', () => {
  assert.ok(existsSync(OVERLAY), `${SUPERAGENT_ROUTER_OVERLAY} is missing`)
  const text = readFileSync(OVERLAY, 'utf8')
  const topLevel = lines(text).filter(line => /^- (id|insert):/.test(line))
  assert.deepEqual(topLevel, [`- id: ${PRESET_ID}`], 'the overlay must hold exactly one id-targeted entry')
  assert.match(text, /^ {2}name: '@deepseek-ai\/dsh-agent-preset'$/m, 'the entry needs its name guard')
  assert.match(text, /do not add it to patches\/superagent-patches\.json/i, 'the header must say it is not a git patch')
})

test('the overlay restates the upstream preset identity unchanged', () => {
  const overlay = entryBlock(readFileSync(OVERLAY, 'utf8'), PRESET_ID, 0).join('\n')
  const upstream = entryBlock(readFileSync(UPSTREAM, 'utf8'), PRESET_ID, 4).join('\n')
  assert.ok(overlay.length > 0, 'the overlay preset entry was not found')
  assert.ok(upstream.length > 0, 'the upstream router preset entry was not found')
  assert.equal(configScalar(overlay, 'id', 4), 'dsh-superagent-router')
  for (const key of ['name', 'description', 'order']) {
    assert.equal(configScalar(overlay, key, 4), configScalar(upstream, key, 8), `config.${key} must match upstream`)
  }
})

test('the copied plugin rows match the upstream router preset, with delegation appended last', () => {
  const overlay = entryBlock(readFileSync(OVERLAY, 'utf8'), PRESET_ID, 0).join('\n')
  const upstream = entryBlock(readFileSync(UPSTREAM, 'utf8'), PRESET_ID, 4).join('\n')
  const overlayRows = entryRows(overlay, 6)
  const upstreamRows = entryRows(upstream, 10)
  assert.ok(upstreamRows.length >= 8, `expected the upstream router preset rows, got ${upstreamRows.length}`)
  assert.equal(overlayRows.length, upstreamRows.length + 1, 'the overlay must copy every upstream row and add exactly one')
  assert.deepEqual(overlayRows.slice(0, -1), upstreamRows, 'upstream router preset changed; re-sync the overlay rows')
  assert.deepEqual(overlayRows.at(-1), { id: DELEGATION, name: 'cordis:group' }, 'the delegation group must stay last')
  assert.deepEqual(overlayRows.filter(row => row.name === undefined), [], 'every plugin row needs a name')
})

test('the delegation group mounts standard subagent tools with the standard child preset', () => {
  const preset = entryBlock(readFileSync(OVERLAY, 'utf8'), PRESET_ID, 0).join('\n')
  const group = entryBlock(preset, DELEGATION, 6).join('\n')
  assert.ok(group.length > 0, 'the delegation group was not found')
  assert.match(group, /^ {8}group: true$/m)
  const rows = entryRows(group, 10)
  assert.deepEqual(rows.map(row => row.id), ['tool-subagent-control', 'tool-subagent'])
  assert.equal(rows[1].name, '@deepseek-ai/dsh-tool-subagent')
  assert.match(group, /^ {14}agentPreset: standard$/m, 'children must run under the standard preset')
})

test('the overlay is not listed as a git patch', () => {
  const manifest = JSON.parse(readFileSync(GIT_PATCH_MANIFEST, 'utf8'))
  assert.deepEqual(manifest.patches.filter(name => name.includes('router-delegation')), [])
})

test('the launcher passes the overlay before the app-owned flags', () => {
  const text = readFileSync(LAUNCHER, 'utf8')
  assert.match(text, /SUPERAGENT_ROUTER_OVERLAY/, 'the launcher must use the exported overlay path')
  const invocation = text.slice(text.indexOf('sourceRuntimeInvocation(ROOT'))
  const patchAt = invocation.indexOf("'--patch'")
  const noOpenAt = invocation.indexOf("'--no-open'")
  assert.ok(patchAt !== -1, 'the launcher does not pass --patch')
  assert.ok(noOpenAt !== -1, 'the launcher no longer passes --no-open')
  assert.ok(patchAt < noOpenAt, '--patch must come before --no-open; the launcher stops reading its own flags at the first unknown token')
  assert.match(invocation.slice(patchAt, noOpenAt), /join\(ROOT, SUPERAGENT_ROUTER_OVERLAY\)/, '--patch must name the overlay file')
})

test('a build patch keeps the preset delegation tools past the main Session mask', () => {
  // The overlay alone is not enough: dsh-superagent masks the main Session down to an allow-list, which dropped
  // every tool the preset gained. The build patch makes that mask name the delegation tools, but only the ones
  // the profile actually supplies, because `tools.restrict` throws on an unknown name (a profile without the
  // overlay has none of them).
  const manifest = JSON.parse(readFileSync(GIT_PATCH_MANIFEST, 'utf8'))
  const name = 'superagent-master-delegation.patch'
  assert.ok(manifest.patches.includes(name), `${name} must be a registered build patch`)
  const patch = readFileSync(join(ROOT, 'patches', name), 'utf8')
  assert.match(patch, /^\+\+\+ b\/src\/app\/sessions\.ts$/m)
  const added = lines(patch).filter(line => line.startsWith('+')).map(line => line.slice(1)).join('\n')
  const allow = /const MAIN_TOOLS = \[([\s\S]*?)\]/.exec(added)
  assert.ok(allow, 'the patch must declare the retained tool names')
  for (const tool of ['subagent', 'list_agents', 'send_message', 'wait_agent', 'interrupt_agent', 'list_subagent_models']) {
    assert.match(allow[1], new RegExp(`['"]${tool}['"]`), `the main Session must keep ${tool}`)
  }
  assert.match(added, /MAIN_TOOLS\.filter\(name => agent\.ctx\.tools\.get\(name, parent\)\)/,
    'the mask must list only tools this Session inherits, or a profile without the overlay throws')
})

