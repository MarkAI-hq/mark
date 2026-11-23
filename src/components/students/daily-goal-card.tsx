'use client'

// "Today's goal" (#3). A specific, time-bound goal beats "do your best"
// (goal-setting research), and seeing progress toward it sustains effort.
// Built on the existing rolling daily plan (WS5): target minutes come from the
// student's own weekly target, minutes are logged by Focus sessions and by
// lesson completion, and today's planned lessons name the concrete work.
// With no weekly target set, the goal falls back to today's lesson queue.

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Target, Check, ArrowRight, Loader2 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { formatTopicTitle } from '@/lib/utils'
import { getRollingSchedule, type RollingWindow } from '@/lib/actions/study-plans'
import { useOptionalFocus } from '@/components/focus/focus-provider'
import { selfInitiateStudyPlan, initiateFreeStudyPlan } from '@/lib/actions/student-dashboard'
import { useOpenStartedLesson } from '@/hooks/use-open-started-lesson'

interface PlanLike {
  id?: string
  status: string
  topic: string
  subject: string
  completed_at?: string | null
  content?: { estimated_minutes?: number; scenes?: { type?: string }[] } | null
}

const SCORED = new Set(['probe', 'quiz', 'hint_quiz', 'retrieval_flash', 'phenomenon_story', 'peer_teach', 'interactive', 'outcomes_check'])

function questionsIn(plan: PlanLike): number {
  return (plan.content?.scenes ?? []).filter((s) => s?.type && SCORED.has(s.type)).length
}

function isToday(iso?: string | null): boolean {
  if (!iso) return false
  const d = new Date(iso)
  const t = new Date()
  return d.getFullYear() === t.getFullYear() && d.getMonth() === t.getMonth() && d.getDate() === t.getDate()
}

export function DailyGoalCard({ plans }: { plans: PlanLike[] }) {
  const focus = useOptionalFocus()
  const phase = focus?.view.phase
  const [win, setWin] = useState<RollingWindow | null>(null)
  const router = useRouter()
  const openStartedLesson = useOpenStartedLesson()
  const [opening, setOpening] = useState<string | null>(null)
  const [, startOpen] = useTransition()

  useEffect(() => {
    // Refresh after a focus session ends — it just logged minutes.
    if (phase && phase !== 'idle') return
    let alive = true
    getRollingSchedule()
      .then(({ data }) => alive && setWin(data ?? null))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [phase])

  const doneToday = plans.filter((p) => p.status === 'completed' && isToday(p.completed_at))
  const queue = plans.filter((p) => p.status === 'pending' || p.status === 'sent')

  const today = win?.today ?? null
  const hasTarget = !!win?.has_weekly_target && !!today && today.target_minutes > 0
  const targetMin = hasTarget
    ? today!.target_minutes + (today!.carried_in_minutes ?? 0)
    : Math.min(60, queue.slice(0, 2).reduce((s, p) => s + (p.content?.estimated_minutes ?? 20), 0) +
        doneToday.reduce((s, p) => s + (p.content?.estimated_minutes ?? 20), 0))
  const loggedMin = hasTarget
    ? today!.logged_minutes
    : doneToday.reduce((s, p) => s + (p.content?.estimated_minutes ?? 20), 0)

  // Concrete work for the rest of today: the plan's lessons if it has them,
  // otherwise the next one or two in the queue.
  // Each item carries what's needed to open that exact lesson: an existing
  // lesson in the queue (same subject + topic) opens directly; otherwise the
  // planned scheme entry (or subject + topic) starts one.
  const norm = (v: string) => v.trim().toLowerCase()
  const findQueued = (subject: string, topic: string) =>
    queue.find((p) => norm(p.topic) === norm(topic) && norm(p.subject) === norm(subject))
  const nextWork = (today?.planned_lessons?.length
    ? today.planned_lessons.map((l) => {
        const queued = findQueued(l.subject, l.topic)
        return {
          key: `${l.subject}|${l.topic}`,
          subject: l.subject,
          topic: l.topic,
          minutes: l.estimated_minutes,
          questions: queued ? questionsIn(queued) : (null as number | null),
          planId: queued?.id ?? null,
          sowEntryId: l.sow_entry_id,
        }
      })
    : queue.slice(0, 2).map((p) => ({
        key: p.id ?? `${p.subject}|${p.topic}`,
        subject: p.subject,
        topic: p.topic,
        minutes: p.content?.estimated_minutes ?? 20,
        questions: questionsIn(p),
        planId: p.id ?? null,
        sowEntryId: null as string | null,
      }))
  ).slice(0, 2)

  function openWork(w: (typeof nextWork)[number]) {
    if (opening) return
    if (w.planId) {
      router.push(`/student/study-plans/${w.planId}/studio`)
      return
    }
    setOpening(w.key)
    startOpen(async () => {
      const { data, error } = w.sowEntryId
        ? await selfInitiateStudyPlan(w.sowEntryId)
        : await initiateFreeStudyPlan(w.subject, w.topic)
      setOpening(null)
      if (error) {
        toast.error(error.message)
        return
      }
      openStartedLesson(data)
    })
  }

  if (!targetMin && !nextWork.length && !doneToday.length) return null

  const pct = targetMin ? Math.min(100, Math.round((loggedMin / targetMin) * 100)) : 0
  const met = targetMin > 0 && loggedMin >= targetMin
  const remaining = Math.max(0, targetMin - loggedMin)
  const questionsDone = doneToday.reduce((s, p) => s + questionsIn(p), 0)
  const questionsNext = nextWork.reduce((s, w) => s + (w.questions ?? 0), 0)

  const sentence = met
    ? 'Goal met for today — anything more is a bonus.'
    : nextWork.length
      ? `Finish ${remaining || nextWork[0].minutes} min on ${nextWork.map((w) => formatTopicTitle(w.topic)).join(' and ')}${
          questionsNext ? ` and answer ${questionsNext} questions` : ''
        }.`
      : `${remaining} more minutes of study to hit today's goal.`

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Target className="h-4 w-4 text-gold" />
          Today&apos;s goal
        </CardTitle>
        <CardDescription className="[overflow-wrap:anywhere]">{sentence}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!met && nextWork.length > 0 && (
          <ul className="space-y-1.5">
            {nextWork.map((w) => (
              <li key={w.key}>
                <button
                  type="button"
                  onClick={() => openWork(w)}
                  disabled={!!opening}
                  className="group flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors hover:border-gold/50 hover:bg-gold/5 disabled:opacity-60"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{formatTopicTitle(w.topic)}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {w.subject} · {w.minutes} min
                    </p>
                  </div>
                  {opening === w.key ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-gold" />
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-gold">
                      {w.planId ? 'Open' : 'Start'}
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
        {targetMin > 0 && (
          <div>
            <div className="mb-1 flex items-baseline justify-between text-xs">
              <span className="font-medium tabular-nums">
                {loggedMin} / {targetMin} min
              </span>
              {met ? (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
                  <Check className="h-3 w-3" /> Done
                </span>
              ) : (
                <span className="text-muted-foreground tabular-nums">{pct}%</span>
              )}
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={targetMin}
              aria-valuenow={Math.min(loggedMin, targetMin)}
              aria-label="Minutes studied today"
            >
              <div className={`h-full rounded-full transition-all ${met ? 'bg-emerald-500' : 'bg-gold'}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          {doneToday.length} lesson{doneToday.length === 1 ? '' : 's'} done today
          {questionsDone ? ` · ${questionsDone} questions answered` : ''}
          {!hasTarget && (
            <>
              {' · '}
              <Link href="/student/schedule" className="underline-offset-2 hover:text-gold hover:underline">
                set a weekly goal
              </Link>
            </>
          )}
        </p>
      </CardContent>
    </Card>
  )
}
