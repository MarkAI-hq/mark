'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from '@/hooks/use-toast'
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Loader2,
  Plus,
  ArrowRight,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  logStudyMinutes,
  getRollingSchedule,
  updateStudentPaceSettings,
  type RollingWindow as RollingWindowData,
  type DailyPlan,
  type PaceSettings,
} from '@/lib/actions/study-plans'
import { formatTopicTitle } from '@/lib/utils'

const QUICK_LOG = [15, 30, 45]
const HOUR_PRESETS = [3, 5, 8, 12]
// 0 = Sunday … 6 = Saturday (matches study_days on the API).
const DAYS = [
  { n: 1, l: 'Mon' }, { n: 2, l: 'Tue' }, { n: 3, l: 'Wed' }, { n: 4, l: 'Thu' },
  { n: 5, l: 'Fri' }, { n: 6, l: 'Sat' }, { n: 0, l: 'Sun' },
]

/**
 * Set the weekly target in place — no trip to Settings. Saves hours + study
 * days to pace settings, then reloads the rolling plan so it appears at once.
 */
function WeeklyTargetDialog({
  open,
  onOpenChange,
  studentId,
  paceSettings,
  initialDays,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  studentId: string
  paceSettings: PaceSettings
  initialDays: number[]
  onSaved: (data: RollingWindowData) => void
}) {
  const [hours, setHours] = useState<string>(
    paceSettings.weekly_target_hours != null ? String(paceSettings.weekly_target_hours) : '5',
  )
  const [days, setDays] = useState<number[]>(initialDays.length ? initialDays : [1, 2, 3, 4, 5])
  const [saving, setSaving] = useState(false)
  const parsed = parseInt(hours, 10)
  const valid = !Number.isNaN(parsed) && parsed >= 1 && parsed <= 168 && days.length > 0
  const perDay = valid ? Math.round((parsed * 60) / days.length) : 0

  async function save() {
    if (!valid || saving) return
    setSaving(true)
    try {
      const { error } = await updateStudentPaceSettings(studentId, {
        lessons_per_day: paceSettings.lessons_per_day,
        preferred_reminder_time: paceSettings.preferred_reminder_time,
        reminder_enabled: paceSettings.reminder_enabled,
        weekly_target_hours: parsed,
        study_days: days,
      })
      if (error) {
        toast({ title: 'Could not save your target', description: error.message, variant: 'destructive' })
        return
      }
      const { data } = await getRollingSchedule()
      if (data) onSaved(data)
      toast({ title: `Weekly target set: ${parsed}h`, description: `About ${fmt(perDay)} on each study day.` })
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Set your weekly target</DialogTitle>
          <DialogDescription>
            How many hours a week do you want to study, and on which days?
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-sm font-medium">Hours per week</p>
            <div className="flex flex-wrap items-center gap-2">
              {HOUR_PRESETS.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHours(String(h))}
                  aria-pressed={parsed === h}
                  className={`rounded-full border px-3 py-1 text-sm font-medium transition-colors ${
                    parsed === h ? 'border-gold bg-gold/15 text-gold' : 'hover:border-gold/50'
                  }`}
                >
                  {h}h
                </button>
              ))}
              <input
                type="number"
                min={1}
                max={168}
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                aria-label="Custom hours per week"
                className="w-20 rounded-md border bg-background px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-gold/30"
              />
            </div>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Study days</p>
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map((d) => {
                const on = days.includes(d.n)
                return (
                  <button
                    key={d.n}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setDays((prev) => (on ? prev.filter((x) => x !== d.n) : [...prev, d.n]))
                    }
                    className={`w-12 rounded-md border py-1 text-xs font-medium transition-colors ${
                      on ? 'border-gold bg-gold/15 text-gold' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {d.l}
                  </button>
                )
              })}
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            {valid
              ? `That's about ${fmt(perDay)} on each of your ${days.length} study day${days.length === 1 ? '' : 's'}. Missed time rolls into the next day.`
              : 'Pick at least one day and 1–168 hours.'}
          </p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!valid || saving} className="font-semibold">
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save target
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function fmt(min: number): string {
  if (min <= 0) return '0m'
  const h = Math.floor(min / 60)
  const m = min % 60
  return h > 0 ? `${h}h${m > 0 ? ` ${m}m` : ''}` : `${m}m`
}

function DayCard({
  label,
  plan,
  tone,
  onLog,
  busy,
}: {
  label: string
  plan: DailyPlan | null
  tone: 'past' | 'today' | 'future'
  onLog?: (minutes: number) => void
  busy?: boolean
}) {
  const target = (plan?.target_minutes ?? 0) + (plan?.carried_in_minutes ?? 0)
  const logged = plan?.logged_minutes ?? 0
  const pct = target > 0 ? Math.min(100, Math.round((logged / target) * 100)) : 0
  const done = plan?.status === 'complete'

  return (
    <Card
      className={
        tone === 'today'
          ? 'border-gold/60 ring-1 ring-gold/30'
          : tone === 'past'
            ? 'opacity-90'
            : ''
      }
    >
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {label}
          </span>
          {done ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600">
              <CheckCircle2 className="h-3.5 w-3.5" /> Done
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">
              {fmt(logged)} / {fmt(target)}
            </span>
          )}
        </div>

        <div className="h-2 rounded-full bg-surface-raised overflow-hidden">
          <div
            className={`h-full ${done ? 'bg-emerald-500' : 'bg-gold'}`}
            style={{ width: `${pct}%` }}
          />
        </div>

        {plan && plan.carried_in_minutes > 0 && (
          <p className="text-xs text-amber-600">
            +{fmt(plan.carried_in_minutes)} rolled over from a missed day
          </p>
        )}

        {plan && plan.planned_lessons.length > 0 ? (
          <ul className="space-y-1.5">
            {plan.planned_lessons.slice(0, 4).map((l, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" />
                <span>
                  <span className="font-medium">{l.subject}</span>
                  <span className="text-muted-foreground"> — {formatTopicTitle(l.topic)}</span>
                </span>
              </li>
            ))}
            {plan.planned_lessons.length > 4 && (
              <li className="text-xs text-muted-foreground">
                +{plan.planned_lessons.length - 4} more
              </li>
            )}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            {tone === 'past' ? 'Rest day.' : 'Nothing scheduled.'}
          </p>
        )}

        {tone === 'today' && onLog && (
          <div className="flex flex-wrap gap-2 pt-1">
            {QUICK_LOG.map((m) => (
              <Button
                key={m}
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => onLog(m)}
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                {m}m
              </Button>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function RollingWindow({
  initial,
  studentId,
  paceSettings,
}: {
  initial: RollingWindowData
  studentId: string
  paceSettings: PaceSettings
}) {
  const router = useRouter()
  const [data, setData] = useState<RollingWindowData>(initial)
  const [busy, setBusy] = useState(false)
  const [targetOpen, setTargetOpen] = useState(false)

  async function handleLog(minutes: number) {
    setBusy(true)
    try {
      const { data: updated, error } = await logStudyMinutes(minutes)
      if (error || !updated) {
        toast({ title: 'Could not log time', variant: 'destructive' })
        return
      }
      setData((prev) => ({ ...prev, today: updated }))
      toast({ title: `Logged ${minutes} minutes`, description: 'Keep it up!' })
      router.refresh()
    } finally {
      setBusy(false)
    }
  }

  if (!data.has_weekly_target) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-2 p-5">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-gold" />
            <span className="font-semibold">Set a weekly study target</span>
          </div>
          <p className="text-sm text-muted-foreground">
            Choose how many hours a week you want to study and we&apos;ll build a
            rolling Yesterday · Today · Tomorrow plan that adapts when you miss a day.
          </p>
          <Button
            size="sm"
            className="mt-1 font-semibold"
            onClick={() => setTargetOpen(true)}
          >
            Set my weekly target
          </Button>
        </CardContent>
        <WeeklyTargetDialog
          open={targetOpen}
          onOpenChange={setTargetOpen}
          studentId={studentId}
          paceSettings={paceSettings}
          initialDays={data.study_days}
          onSaved={(next) => {
            setData(next)
            router.refresh()
          }}
        />
      </Card>
    )
  }

  const totalLoggedThisWeek = data.week.reduce(
    (n, d) => n + (d.logged_minutes ?? 0),
    0,
  )

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-gold" />
          <h2 className="font-semibold">Your rolling plan</h2>
        </div>
        <span className="text-sm text-muted-foreground">
          {fmt(totalLoggedThisWeek)} logged this week
          {data.weekly_target_hours
            ? ` · ${data.weekly_target_hours}h target`
            : ''}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <DayCard label="Yesterday" plan={data.yesterday} tone="past" />
        <DayCard
          label="Today"
          plan={data.today}
          tone="today"
          onLog={handleLog}
          busy={busy}
        />
        <DayCard label="Tomorrow" plan={data.tomorrow} tone="future" />
      </div>
    </div>
  )
}
