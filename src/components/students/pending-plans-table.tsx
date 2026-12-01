'use client'

// src/components/students/pending-plans-table.tsx
//
// Shared searchable table for a student's pending (not-yet-completed) study
// plans — used on the Study Plans page (per subject) and a single subject's
// detail page, so this list only needs to be built once. Link-based action
// (not a callback prop) so a Server Component page can render it too.

import Link from 'next/link'
import type { ColumnDef } from '@tanstack/react-table'
import { Clapperboard, Clock } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DataTable, RowExpandToggle } from '@/components/ui/data-table'
import { groupByTopic, type TopicGroup } from '@/lib/topic-groups'
import { formatTopicTitle } from '@/lib/utils'
import { FoundationNote, remediationOf, type LessonRemediation } from '@/components/students/foundation-note'

interface PendingPlanLike {
  id: string
  topic: string
  subject: string
  lesson_type: string
  content?: { estimated_minutes?: number; remediation?: LessonRemediation } | null
}

const LESSON_TYPE_CONFIG: Record<string, { label: string; color: string; icon: string }> = {
  catch_up:      { label: 'Catch-Up',      color: 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300',       icon: '📚' },
  gap_closure:   { label: 'Gap Closure',   color: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',   icon: '🔍' },
  reteach:       { label: 'Reteach',       color: 'bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300', icon: '🔄' },
  pre_class:     { label: 'Pre-Class',     color: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/40 dark:text-cyan-300',       icon: '⏰' },
  pre_teach:     { label: 'Pre-Teach',     color: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300', icon: '⚡' },
  consolidation: { label: 'Consolidation', color: 'bg-green-100 text-green-800 dark:bg-green-950/40 dark:text-green-300',   icon: '✅' },
  exam_prep:     { label: 'Exam Prep',     color: 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300',           icon: '🎯' },
}

function lessonCfg(type: string) {
  return LESSON_TYPE_CONFIG[type] ?? { label: type, color: 'bg-muted text-muted-foreground', icon: '📖' }
}

export function PendingPlansTable<T extends PendingPlanLike>({
  plans,
  showSubject = true,
}: {
  plans: T[]
  showSubject?: boolean
}) {
  // Several lessons on the same subject + topic + type read as one line of
  // work: show it once with a count, expand for the individual lessons.
  const groups = groupByTopic(plans, {
    subject: (p) => p.subject,
    topic: (p) => p.topic,
    extra: (p) => p.lesson_type,
  })

  const columns: ColumnDef<TopicGroup<T>>[] = [
    {
      id: 'topic',
      header: 'Topic',
      accessorFn: (g) => `${g.topic} ${g.subject}`,
      cell: ({ row }) => {
        const g = row.original
        return (
          <div className="flex min-w-0 items-start gap-1.5">
            <RowExpandToggle row={row} />
            <div className="flex min-w-0 flex-col">
              <span className="flex items-center gap-1.5">
                <span className="text-sm font-medium line-clamp-1">{formatTopicTitle(g.topic)}</span>
                {g.items.length > 1 && (
                  <Badge variant="secondary" className="shrink-0 px-1.5 py-0 text-[11px]">
                    {g.items.length} lessons
                  </Badge>
                )}
              </span>
              <FoundationNote remediation={remediationOf(g.items[0])} />
            </div>
          </div>
        )
      },
    },
    ...(showSubject ? [{
      id: 'subject',
      header: 'Subject',
      accessorFn: (g: TopicGroup<T>) => g.subject,
      cell: ({ row }: { row: { original: TopicGroup<T> } }) => <span className="text-xs text-muted-foreground">{row.original.subject}</span>,
    } as ColumnDef<TopicGroup<T>>] : []),
    {
      id: 'type',
      header: 'Type',
      cell: ({ row }) => {
        const cfg = lessonCfg(row.original.items[0].lesson_type)
        return <Badge className={`text-[11px] px-1.5 py-0 ${cfg.color}`}>{cfg.icon} {cfg.label}</Badge>
      },
    },
    {
      id: 'duration',
      header: 'Duration',
      accessorFn: (g) => g.items[0].content?.estimated_minutes ?? 20,
      cell: ({ getValue }) => (
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <Clock className="h-3 w-3" />{getValue<number>()} min
        </span>
      ),
    },
    {
      id: 'actions',
      header: '',
      cell: ({ row }) => (
        <Button asChild size="sm" variant="ghost" className="h-7 gap-1 text-xs text-muted-foreground hover:text-gold">
          <Link href={`/student/study-plans/${row.original.items[0].id}/studio`}>
            <Clapperboard className="h-3 w-3" /> {row.original.items.length > 1 ? 'Next' : 'Studio'}
          </Link>
        </Button>
      ),
    },
  ]

  return (
    <DataTable
      columns={columns}
      data={groups}
      filter={{ prompt: 'Search pending lessons...', column: 'topic' }}
      renderExpanded={(g) =>
        g.items.length > 1 ? (
          <ul className="divide-y divide-border/50">
            {g.items.map((p, i) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-12 py-2">
                <span className="text-xs text-muted-foreground">
                  Lesson {i + 1} · {p.content?.estimated_minutes ?? 20} min
                </span>
                <Link
                  href={`/student/study-plans/${p.id}/studio`}
                  className="text-xs font-medium text-gold hover:underline"
                >
                  Open
                </Link>
              </li>
            ))}
          </ul>
        ) : null
      }
    />
  )
}
