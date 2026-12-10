/**
 * dsh-daydream-badge — one line in the chat turn tail.
 *
 * Beside the usage row (same slot, same order 15) this entry answers one of
 * three questions, in this order, and renders nothing when the answer is
 * "nothing to say":
 *
 *   1. are skill candidates waiting for approval?          `N 候选待批`
 *   2. did this conversation get refined in the last 10m?  `已精炼 · 3 分钟前`
 *   3. did the gate speak about anything in the last 10m?  `白日梦：已产出 / 无事可记`
 *
 * v1 judges by time window only. It does not map a verdict onto "which turn":
 * the harness journals a verdict and a commit with their own timestamps, and a
 * badge that claims a turn was reviewed would be guessing. Both reads are
 * read-only over the same-origin Evolution API, so a missing or starting
 * console simply means no badge.
 */

window.__ModuleLoader__.load({
  id: 'dsh-daydream-badge',
  factory: (require) => {
    const React = require('react')
    const { createElement: h, useEffect, useState } = React

    const API = '/dsh-evolution/api'
    /** One shared read for every mounted turn tail; turn tails mount in bulk. */
    const CACHE_TTL_MS = 3_000
    /** How far back a refinement or verdict still speaks for "right now". */
    const WINDOW_MS = 10 * 60_000

    const CSS = `
      .ddb-chip{display:inline-flex;align-items:center;gap:6px;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(24px + var(--dsh-content-font-delta,0px));color:var(--dsw-alias-label-tertiary,rgba(0,0,0,.45));white-space:nowrap;user-select:none}
      .ddb-chip[data-daydream-badge='candidates']{color:var(--dsw-alias-brand-primary,#2f6fed)}
    `

    async function readJson(path) {
      const response = await fetch(`${API}${path}`, { credentials: 'same-origin' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return response.json()
    }

    /**
     * Path-keyed read cache. Turn tails mount together and read the same two
     * paths, so the fan-out collapses into one request per path per TTL; a
     * concurrent caller joins the request already in flight instead of
     * starting a second one. A failure is never cached — the next mount retries.
     */
    const cache = new Map()

    function cached(path) {
      const now = Date.now()
      const hit = cache.get(path)
      if (hit !== undefined && now - hit.at < CACHE_TTL_MS) return Promise.resolve(hit.value)
      if (hit !== undefined && hit.pending !== undefined) return hit.pending
      const entry = { at: 0, value: undefined, pending: undefined }
      entry.pending = readJson(path)
        .then((value) => {
          entry.at = Date.now()
          entry.value = value
          return value
        })
        .finally(() => { entry.pending = undefined })
      cache.set(path, entry)
      return entry.pending
    }

    /** Milliseconds since an ISO stamp, when it parses and lands inside the window. */
    function recent(stamp, now) {
      if (typeof stamp !== 'string' || stamp === '') return null
      const at = Date.parse(stamp)
      if (!Number.isFinite(at)) return null
      const age = now - at
      return age >= 0 && age < WINDOW_MS ? age : null
    }

    function elapsed(age) {
      const minutes = Math.floor(age / 60_000)
      return minutes < 1 ? '刚刚' : `${minutes} 分钟前`
    }

    /** `+2 / -1`, keeping only the sides that happened. */
    function edits(applied, rejected) {
      const parts = []
      if (Number.isFinite(applied) && applied > 0) parts.push(`+${applied}`)
      if (Number.isFinite(rejected) && rejected > 0) parts.push(`-${rejected}`)
      return parts.length ? ` ${parts.join(' / ')}` : ''
    }

    /**
     * The one line to show, or null. Approval pressure outranks recent history:
     * a candidate waits until a person decides, while the other two states are
     * ten-minute echoes that clear themselves.
     *
     * @param daydream `GET /daydream` body: gate, refinements, live, archive.
     * @param approvals `GET /approvals?scope=global` body: items across owners.
     * @param sessionId the conversation this turn tail belongs to.
     * @param now current time in milliseconds.
     * @returns {{kind: string, text: string, title: string} | null}
     */
    function badgeOf(daydream, approvals, sessionId, now) {
      const items = Array.isArray(approvals?.items) ? approvals.items : []
      const candidates = items.filter((item) => item?.kind === 'skill').length
      if (candidates > 0) {
        return {
          kind: 'candidates',
          text: `${candidates} 候选待批`,
          title: '进化 → 审批里还有技能候选等待你决定',
        }
      }

      const refinements = Array.isArray(daydream?.refinements) ? daydream.refinements : []
      let latest = null
      for (const row of refinements) {
        if (latest === null || String(row?.committedAt ?? '') > String(latest?.committedAt ?? '')) latest = row
      }
      if (latest !== null && latest.sessionKey === sessionId) {
        const age = recent(latest.committedAt, now)
        if (age !== null) {
          return {
            kind: 'refined',
            text: `已精炼 · ${elapsed(age)}${edits(latest.applied, latest.rejected)}`,
            title: latest.summary ? `本会话精炼：${latest.summary}` : '本会话刚刚提交过一次精炼',
          }
        }
      }

      const age = recent(daydream?.gate?.lastAt, now)
      const verdict = daydream?.gate?.lastVerdict
      if (age !== null && (verdict === 'approved' || verdict === 'rejected')) {
        const reflected = verdict === 'approved'
        return {
          kind: 'gate',
          text: reflected ? '白日梦：已产出' : '白日梦：无事可记',
          title: daydream?.gate?.lastReason || (reflected ? '最近一次判定：有产出' : '最近一次判定：无事可记'),
        }
      }

      return null
    }

    function DaydreamBadge(props) {
      const sessionId = typeof props?.sessionId === 'string' ? props.sessionId : ''
      const [badge, setBadge] = useState(null)

      useEffect(() => {
        if (sessionId === '') return undefined
        let stopped = false
        const read = async () => {
          try {
            const [daydream, approvals] = await Promise.all([
              cached('/daydream'),
              cached('/approvals'),
            ])
            if (!stopped) setBadge(badgeOf(daydream, approvals, sessionId, Date.now()))
          } catch {
            // A footer line never breaks the page: a missing console, a
            // restarting host or a rejected read all mean "say nothing".
          }
        }
        void read()
        return () => { stopped = true }
      }, [sessionId])

      if (badge === null) return null
      return h('span', {
        className: 'ddb-chip',
        title: badge.title,
        'data-daydream-badge': badge.kind,
      }, badge.text)
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        if (typeof document !== 'undefined') {
          // One sheet for the whole page: the chip mounts once per finished
          // turn, and a sheet per mount would duplicate the same rules.
          const sheet = document.createElement('style')
          sheet.id = 'dsh-daydream-badge-css'
          sheet.textContent = CSS
          document.head.appendChild(sheet)
          ctx.effect(() => () => { sheet.remove() }, 'dsh-daydream-badge: turn-tail sheet')
        }
        ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
          name: 'conversation.chat.turnTail',
          id: 'daydream-badge',
          order: 15,
        }, DaydreamBadge))
      },
    }
  },
})
