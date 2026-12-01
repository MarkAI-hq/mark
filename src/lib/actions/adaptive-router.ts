'use server'

import { fetcher } from '@/lib/fetch'

// Adaptive Lesson Router. Off unless ADAPTIVE_ROUTER=on, so the lesson player
// behaves exactly as before when the flag is off: every call returns null.

export type Representation =
  | 'diagram' | 'worked_example' | 'simulation' | 'interactive_plot'
  | 'video' | 'interactive' | 'text' | 'audio'
export type SupportTier = 'tracy' | 'peer' | 'guide'

export type RouterDecision =
  | { action: 'continue'; reason: string }
  | { action: 'skip_to_apply'; reason: string }
  | { action: 'route_prerequisite'; topic: string; ratio: number | null; reason: string }
  | { action: 're_explain'; representation: Representation; wanted?: Representation; attempt: number; reason: string }
  | { action: 'escalate'; tier: SupportTier; reason: string }

function enabled(): boolean {
  return process.env.ADAPTIVE_ROUTER === 'on'
}

export async function isAdaptiveRouterOn(): Promise<boolean> {
  return enabled()
}

export async function routerPrereqCheck(planId: string, probeCorrect: boolean): Promise<RouterDecision | null> {
  if (!enabled()) return null
  const { data } = await fetcher<RouterDecision>('/adaptive-router/prereq-check', {
    method: 'POST',
    body: JSON.stringify({ plan_id: planId, probe_correct: probeCorrect }),
  })
  return data ?? null
}

export async function routerMasteryCheck(
  planId: string,
  input: {
    passed: boolean
    representation_used: Representation
    tried: Representation[]
    reexplains_so_far: number
    tier_used?: SupportTier
  },
): Promise<RouterDecision | null> {
  if (!enabled()) return null
  const { data } = await fetcher<RouterDecision>('/adaptive-router/mastery-check', {
    method: 'POST',
    body: JSON.stringify({ plan_id: planId, ...input }),
  })
  return data ?? null
}

export async function routerReExplain(
  planId: string,
  input: {
    representation: Representation
    misconception?: string | null
    outcomes?: { outcome: string; curriculum_ref: string }[]
  },
): Promise<{ scenes: any[] } | null> {
  if (!enabled()) return null
  const { data } = await fetcher<{ scenes: any[] }>('/adaptive-router/re-explain', {
    method: 'POST',
    body: JSON.stringify({
      plan_id: planId,
      representation: input.representation,
      misconception: input.misconception ?? undefined,
      outcomes: input.outcomes,
    }),
  })
  return data ?? null
}
