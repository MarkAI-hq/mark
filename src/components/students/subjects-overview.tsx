'use client'

// The student's subjects, one row each: mastery, predicted grade, this week's
// class topic, and the next action (open waiting plans, or start a lesson).
// Lives on the dashboard — it replaced the standalone /student/subjects page,
// which now redirects to /student/dashboard#subjects.

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { BookOpen, ChevronRight, Play, Sparkles, Target } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge }  from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useOpenStartedLesson } from '@/hooks/use-open-started-lesson'
import { initiateFreeStudyPlan } from '@/lib/actions/student-dashboard'
import type { SubjectProgress, StudyPlan, StudentPrediction } from '@/lib/actions/student-dashboard'
import type { SchemeOfWork, SchemeOfWorkEntry } from '@/lib/actions/scheme-of-work'
import { formatTopicTitle } from '@/lib/utils'
import { AskTracyChip } from '@/components/students/ask-tracy-chip'

interface Props {
  subjectProgress:    SubjectProgress[]
  studyPlans:         StudyPlan[]
  predictions:        StudentPrediction[]
  sow?:               SchemeOfWork | null
  currentWeekEntries?: SchemeOfWorkEntry[]
}

const masteryText: Record<string, string> = {
  strong:     'text-emerald-600',
  developing: 'text-amber-600',
  at_risk:    'text-orange-600',
  critical:   'text-rose-600',
}
const masteryBar: Record<string, string> = {
  strong:     'bg-emerald-500',
  developing: 'bg-amber-400',
  at_risk:    'bg-orange-500',
  critical:   'bg-rose-600',
}

export function SubjectsOverview({ subjectProgress, studyPlans, predictions, sow = null, currentWeekEntries = [] }: Props) {
  const openStartedLesson = useOpenStartedLesson()
  const [initiating, startInitiate] = useTransition()
  const [initiatingSubject, setInitiatingSubject] = useState<string | null>(null)

  const pendingBySubject = studyPlans
    .filter((p) => p.status === 'pending' || p.status === 'sent')
    .reduce<Record<string, number>>((acc, p) => {
      const key = p.subject ?? 'General'
      acc[key] = (acc[key] ?? 0) + 1
      return acc
    }, {})

  const predictionBySubject = Object.fromEntries(predictions.map((p) => [p.subject, p]))

  // A scheme's entries carry no per-entry subject — they all belong to sow.subject.
  const weekEntriesBySubject: Record<string, SchemeOfWorkEntry[]> =
    sow?.subject ? { [sow.subject]: currentWeekEntries } : {}

  const allSubjects = Array.from(new Set([
    ...(sow?.subject ? [sow.subject] : []),
    ...subjectProgress.map((s) => s.subject),
    ...Object.keys(pendingBySubject),
  ])).sort()

  if (allSubjects.length === 0) return null

  function handleStudyNow(subject: string) {
    const firstEntry = sow?.subject === subject
      ? [...(sow.entries ?? [])].sort((a, b) => a.week_number - b.week_number)[0]
      : undefined
    const topic = firstEntry?.topic ?? `Introduction to ${subject}`
    setInitiatingSubject(subject)
    startInitiate(async () => {
      const { data, error } = await initiateFreeStudyPlan(subject, topic)
      setInitiatingSubject(null)
      if (error) { toast.error(error.message); return }
      openStartedLesson(data, { readyMessage: 'Lesson ready!' })
    })
  }

  return (
    <Card id="subjects" data-tour="subjects" className="scroll-mt-20">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-gold" />
          My Subjects
        </CardTitle>
        <CardDescription>Average score per subject, and where to pick up next</CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        {allSubjects.map((subject) => {
          const progress   = subjectProgress.find((s) => s.subject === subject)
          const pending    = pendingBySubject[subject] ?? 0
          const prediction = predictionBySubject[subject]
          const weekTopic  = weekEntriesBySubject[subject]?.[0]
          const mastery    = progress?.mastery_label ?? null
          const avg        = progress?.avg_percentage ?? null
          const isStarting = initiating && initiatingSubject === subject

          return (
            <div key={subject} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                  <Link
                    href={`/student/subjects/${encodeURIComponent(subject)}`}
                    className="font-medium text-sm text-foreground hover:text-gold transition-colors inline-flex items-center gap-0.5"
                  >
                    {subject}
                    <ChevronRight className="h-3.5 w-3.5 opacity-50" />
                  </Link>
                  {prediction && (
                    <Badge variant="outline" className="text-[11px] px-1.5 py-0 border-gold/40 text-gold">
                      {prediction.predicted_grade} predicted
                    </Badge>
                  )}
                </div>
                {avg !== null ? (
                  <span className={`text-xs font-semibold shrink-0 ${masteryText[mastery!] ?? ''}`}>{avg}%</span>
                ) : (
                  <span className="text-[11px] text-muted-foreground shrink-0">No assessments yet</span>
                )}
              </div>

              {avg !== null && (
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${masteryBar[mastery!] ?? 'bg-muted-foreground'}`}
                    style={{ width: `${avg}%` }}
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                {progress && (
                  <span>{progress.assessment_count} assessment{progress.assessment_count !== 1 ? 's' : ''}</span>
                )}
                {weekTopic && (
                  <span>This week: {formatTopicTitle(weekTopic.topic)}</span>
                )}
                {prediction && prediction.gap_to_next_grade > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <Target className="h-3 w-3 text-gold" />
                    +{prediction.gap_to_next_grade}% to {prediction.next_grade}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap pt-0.5">
                {pending > 0 ? (
                  <Button asChild size="sm" className="h-7 text-xs gap-1.5 bg-gold hover:bg-gold/90 text-gold-foreground">
                    <Link href={`/student/study-plans?subject=${encodeURIComponent(subject)}`}>
                      <Sparkles className="h-3 w-3" />
                      {pending} plan{pending > 1 ? 's' : ''} waiting
                    </Link>
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs gap-1.5 border-gold/30 text-gold hover:bg-gold/5"
                    onClick={() => handleStudyNow(subject)}
                    disabled={isStarting}
                  >
                    <Play className="h-3 w-3" />
                    {isStarting ? 'Starting…' : 'Study now'}
                  </Button>
                )}
                {(mastery === 'at_risk' || mastery === 'critical') && (
                  <AskTracyChip
                    label="Struggling? Ask Tracy"
                    prompt={`I'm finding ${subject} difficult right now — my mastery is ${mastery === 'critical' ? 'critical' : 'at risk'}. Can you help me understand where I'm going wrong and what to focus on?`}
                  />
                )}
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
