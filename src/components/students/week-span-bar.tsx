// Where a topic sits in the term: a "Wk 3–5" label over a thin term-long track
// with the topic's weeks filled in and the current week marked. Used wherever
// a scheme-of-work topic spans several weeks, so one row can show the whole
// stretch instead of repeating the topic once per week.

import { formatWeekSpan } from '@/lib/topic-groups'

export function WeekSpanBar({
  weeks,
  totalWeeks,
  currentWeek,
}: {
  weeks: number[]
  totalWeeks: number
  currentWeek?: number | null
}) {
  const total = Math.max(totalWeeks, weeks[weeks.length - 1] ?? 0, 1)
  const set = new Set(weeks)
  return (
    <div className="min-w-[88px] space-y-1" title={`${formatWeekSpan(weeks, 'Week')} of ${total}`}>
      <span className="block whitespace-nowrap text-xs tabular-nums text-muted-foreground">
        {formatWeekSpan(weeks)}
        {weeks.length > 1 && <span className="text-muted-foreground/60"> · {weeks.length} wks</span>}
      </span>
      <div className="flex h-1.5 gap-px overflow-hidden rounded-full" aria-hidden>
        {Array.from({ length: total }, (_, i) => {
          const w = i + 1
          const on = set.has(w)
          const now = currentWeek === w
          return (
            <span
              key={w}
              className={`flex-1 ${on ? 'bg-gold' : 'bg-muted'} ${now ? 'ring-1 ring-inset ring-foreground/60' : ''}`}
            />
          )
        })}
      </div>
    </div>
  )
}
