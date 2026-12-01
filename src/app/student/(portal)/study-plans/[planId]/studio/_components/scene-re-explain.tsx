'use client'

import { RefreshCw } from 'lucide-react'
import { LessonProse } from '@/components/lesson/lesson-prose'

interface Props {
  scene: any
}

/** Adaptive router: the concept explained again, in a different representation. */
export function SceneReExplain({ scene }: Props) {
  const { title, content } = scene
  const { representation, intro, steps, key_point } = content ?? {}
  const isWorked = representation === 'worked_example'

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 text-xs font-medium text-gold">
        <RefreshCw className="h-3.5 w-3.5" />
        {isWorked ? 'A worked example' : 'Another way to see it'}
      </div>
      <h2 className="text-xl font-semibold leading-snug">{title}</h2>
      {intro && (
        <p className="text-sm leading-relaxed text-foreground/90">
          <LessonProse text={intro} math />
        </p>
      )}
      {Array.isArray(steps) && steps.length > 0 && (
        <ol className="space-y-3">
          {steps.map((s: { step: string; why?: string }, i: number) => (
            <li key={i} className="flex gap-3 rounded-xl border bg-muted/30 p-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold/15 text-xs font-semibold text-gold">
                {i + 1}
              </span>
              <div className="min-w-0 space-y-1 text-sm">
                <p className="leading-relaxed"><LessonProse text={s.step} math /></p>
                {s.why && (
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    <span className="font-medium">Why: </span>
                    <LessonProse text={s.why} math />
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      {key_point && (
        <div className="rounded-xl border border-gold/25 bg-gold/5 px-4 py-3 text-sm">
          <span className="font-semibold">Key point: </span>
          <LessonProse text={key_point} math />
        </div>
      )}
    </div>
  )
}
