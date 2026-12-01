'use client'

import { useEffect, useRef } from 'react'
import { ArrowRight, Loader2, RefreshCw, Route, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AskTracyChip } from '@/components/students/ask-tracy-chip'
import { AssistantName } from '@/components/students/assistant-name'
import { formatTopicTitle } from '@/lib/utils'
import type { RouterDecision } from '@/lib/actions/adaptive-router'

interface Props {
  decision: RouterDecision
  busy?: boolean
  topic: string
  askTracyPrompt: string
  onSkipToApply?: () => void
  onFoundation?: (topic: string) => void
  onReExplain?: () => void
  onDismiss: () => void
}

/**
 * Shows what the adaptive router decided at a gate. Every option is an
 * offer, never a forced jump: the learner can always carry on with the lesson.
 */
export function AdaptiveDecisionCard({
  decision, busy, topic, askTracyPrompt, onSkipToApply, onFoundation, onReExplain, onDismiss,
}: Props) {
  // The card lands under a long check (answers + explanations), often below
  // the fold — bring it into view so the learner sees what's offered.
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [decision])

  if (decision.action === 'continue') return null

  const wrap = (icon: React.ReactNode, body: React.ReactNode, actions: React.ReactNode) => (
    <div ref={ref} className="mt-5 rounded-xl border border-gold/25 bg-gold/5 px-4 py-3 space-y-3">
      <div className="flex gap-3">
        <span className="mt-0.5 shrink-0 text-gold">{icon}</span>
        <div className="min-w-0 text-sm leading-relaxed">{body}</div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {actions}
        <button onClick={onDismiss} className="text-xs text-muted-foreground underline hover:text-foreground">
          Carry on with the lesson
        </button>
      </div>
    </div>
  )

  switch (decision.action) {
    case 'skip_to_apply':
      return wrap(
        <Sparkles className="h-4 w-4" />,
        <>You already know {formatTopicTitle(topic)}. Want to jump ahead and use it?</>,
        <Button size="sm" className="gap-1" onClick={onSkipToApply}>
          Jump ahead <ArrowRight className="h-3.5 w-3.5" />
        </Button>,
      )
    case 'route_prerequisite':
      return wrap(
        <Route className="h-4 w-4" />,
        <>
          This builds on <strong>{formatTopicTitle(decision.topic)}</strong>, which has been tricky for you.
          A short lesson on it first will make this one easier.
        </>,
        <Button size="sm" className="gap-1" disabled={busy} onClick={() => onFoundation?.(decision.topic)}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Route className="h-3.5 w-3.5" />}
          Do the foundation first
        </Button>,
      )
    case 're_explain':
      return wrap(
        <RefreshCw className="h-4 w-4" />,
        <>Not yet — that&apos;s fine. Let&apos;s look at it another way, then try some fresh questions.</>,
        <Button size="sm" className="gap-1" disabled={busy} onClick={onReExplain}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {busy ? 'Preparing…' : 'Show me another way'}
        </Button>,
      )
    case 'escalate':
      return wrap(
        <Sparkles className="h-4 w-4" />,
        <>
          This one is stubborn. <AssistantName /> can work through it with you step by step.
          {decision.tier !== 'tracy' && ' Help from a classmate or a guide is coming soon.'}
        </>,
        <AskTracyChip prompt={askTracyPrompt} label="Work through it together" />,
      )
  }
}
