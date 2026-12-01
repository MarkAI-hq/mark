// Collapse rows that repeat the same topic into one group.
//
// Two shapes of repetition show up across the student tables:
//   • a scheme-of-work topic that spans several weeks (one row per week —
//     "PROSE" ran W3–W13 as 9 identical-looking rows), and
//   • several lessons on the same subject + topic + type waiting at once.
// Each table groups by the key that matters to it and renders one row per
// group with a week span / count, expanding to show the individual rows.

export interface TopicGroup<T> {
  key: string
  subject: string
  topic: string
  items: T[]
  /** Sorted, de-duplicated week numbers (empty when the rows carry none). */
  weeks: number[]
}

const norm = (v: string | null | undefined) => (v ?? '').trim().toLowerCase()

export function groupByTopic<T>(
  rows: T[],
  get: {
    subject: (row: T) => string | null | undefined
    topic: (row: T) => string
    week?: (row: T) => number | null | undefined
    /** Extra key part, e.g. lesson type, when it should split groups. */
    extra?: (row: T) => string | null | undefined
  },
): TopicGroup<T>[] {
  const groups = new Map<string, TopicGroup<T>>()
  for (const row of rows) {
    const subject = get.subject(row) ?? ''
    const topic = get.topic(row)
    const key = [norm(subject), norm(topic), norm(get.extra?.(row))].join('::')
    let g = groups.get(key)
    if (!g) {
      g = { key, subject, topic, items: [], weeks: [] }
      groups.set(key, g)
    }
    g.items.push(row)
    const w = get.week?.(row)
    if (typeof w === 'number' && !g.weeks.includes(w)) g.weeks.push(w)
  }
  const out = [...groups.values()]
  for (const g of out) g.weeks.sort((a, b) => a - b)
  // Keep curriculum order when weeks exist; otherwise first-seen order.
  return out.sort((a, b) => (a.weeks[0] ?? 0) - (b.weeks[0] ?? 0))
}

/** "Wk 3", "Wk 3–5", "Wk 3–5, 8, 10–11". */
export function formatWeekSpan(weeks: number[], prefix = 'Wk'): string {
  if (!weeks.length) return ''
  const runs: string[] = []
  let start = weeks[0]
  let prev = weeks[0]
  for (let i = 1; i <= weeks.length; i++) {
    const w = weeks[i]
    if (w === prev + 1) {
      prev = w
      continue
    }
    runs.push(start === prev ? `${start}` : `${start}–${prev}`)
    start = w
    prev = w
  }
  return `${prefix} ${runs.join(', ')}`
}

/** Unique subtopics across a group, first-seen order. */
export function mergedSubtopics<T>(items: T[], get: (row: T) => string[] | null | undefined): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const it of items) {
    for (const s of get(it) ?? []) {
      const k = norm(s)
      if (k && !seen.has(k)) {
        seen.add(k)
        out.push(s)
      }
    }
  }
  return out
}
