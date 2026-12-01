'use client'

import { useState, useCallback, useEffect, useRef, useMemo } from 'react'
import { toast } from 'sonner'
import {
  ChevronLeft, ChevronRight, X, CheckCircle2, Volume2, VolumeX, VolumeOff, Lock,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SceneSlide }                   from './scene-slide'
import { SceneQuiz }                    from './scene-quiz'
import { SceneSimulation }              from './scene-simulation'
import { SceneWhiteboard }              from './scene-whiteboard'
import { ScenePbl }                     from './scene-pbl'
import { SceneCornell }                 from './scene-cornell'
import { SceneHintQuiz }                from './scene-hint-quiz'
import { SceneProbe }                   from './scene-probe'
import { SceneMisconceptionRedirect }   from './scene-misconception-redirect'
import { ScenePeerTeach }               from './scene-peer-teach'
import { SceneMasteryMoment }           from './scene-mastery-moment'
import { ScenePhenomenon }              from './scene-phenomenon'
import { noPasteCaptureProps }          from '@/lib/no-paste'
import { SceneRetrievalFlash }          from './scene-retrieval-flash'
import { SceneOutcomesIntro }           from './scene-outcomes-intro'
import { SceneOutcomesCheck }           from './scene-outcomes-check'
import { SceneInteractive }             from './scene-interactive'
import { SceneUnknown }                 from './scene-unknown'
import { SceneReExplain }               from './scene-re-explain'
import { AdaptiveDecisionCard }         from './adaptive-decision-card'
import { LessonSidebar }                from './lesson-sidebar'
import { formatTopicTitle }             from '@/lib/utils'
import { AskTracyChip }                 from '@/components/students/ask-tracy-chip'
import { AssistantName }                from '@/components/students/assistant-name'
import { initiateFreeStudyPlan, type LessonProgressPayload, type AdaptiveLessonState } from '@/lib/actions/study-plans'
import {
  routerMasteryCheck, routerPrereqCheck, routerReExplain,
  type Representation, type RouterDecision,
} from '@/lib/actions/adaptive-router'
import { useOpenStartedLesson }         from '@/hooks/use-open-started-lesson'
import { FoundationNote, type LessonRemediation } from '@/components/students/foundation-note'

// ── Resume-where-you-left-off ────────────────────────────────────────────────
// Progress is mirrored to localStorage per plan so an accidental exit, refresh,
// dropped connection or phone call never costs the student the whole lesson.
// Always wrapped in try/catch — storage can be blocked or full.
const PROGRESS_TTL_MS = 7 * 24 * 60 * 60 * 1000

interface SavedProgress {
  index: number
  maxReached: number
  sceneResponses: SceneResponse[]
  probeCorrectAt: number[]
  initialMisconception: string | null
  achievedRefs: string[]
  /** Base (generated) scene count — inserted adaptive scenes are not counted. */
  total: number
  ts: number
  adaptive?: AdaptiveLessonState
}

const progressKey = (planId: string) => `lesson_progress:${planId}`

function readProgress(planId: string, total: number): SavedProgress | null {
  if (!planId) return null
  try {
    const raw = localStorage.getItem(progressKey(planId))
    if (!raw) return null
    const p = JSON.parse(raw) as SavedProgress
    if (!p || p.total !== total || Date.now() - p.ts > PROGRESS_TTL_MS) return null
    const inserted = (p.adaptive?.insertions ?? []).reduce((n, x) => n + (x.scenes?.length ?? 0), 0)
    if (typeof p.index !== 'number' || p.index < 0 || p.index >= total + inserted) return null
    return p
  } catch { return null }
}

/** Call once the server has accepted completion — never before, or a failed save loses the student's place. */
export function clearProgress(planId: string) {
  if (!planId) return
  try { localStorage.removeItem(progressKey(planId)) } catch {}
}

// ── 5E Stage config ───────────────────────────────────────────────────────────

type FiveEStage = 'Engage' | 'Explore' | 'Explain' | 'Apply' | 'Elaborate' | 'Evaluate'

const STAGE_CONFIG: Record<FiveEStage, { bg: string; text: string }> = {
  Engage:    { bg: 'bg-amber-100  dark:bg-amber-900/40',  text: 'text-amber-800  dark:text-amber-300' },
  Explore:   { bg: 'bg-teal-100   dark:bg-teal-900/40',   text: 'text-teal-800   dark:text-teal-300' },
  Explain:   { bg: 'bg-blue-100   dark:bg-blue-900/40',   text: 'text-blue-800   dark:text-blue-300' },
  Apply:     { bg: 'bg-purple-100 dark:bg-purple-900/40', text: 'text-purple-800 dark:text-purple-300' },
  Elaborate: { bg: 'bg-green-100  dark:bg-green-900/40',  text: 'text-green-800  dark:text-green-300' },
  Evaluate:  { bg: 'bg-rose-100   dark:bg-rose-900/40',   text: 'text-rose-800   dark:text-rose-300' },
}

const FALLBACK_STAGES: FiveEStage[] = ['Engage', 'Explore', 'Explain', 'Apply', 'Elaborate', 'Evaluate']

function getStage(scene: any, index: number): FiveEStage {
  if (scene?.five_e_stage && STAGE_CONFIG[scene.five_e_stage as FiveEStage]) {
    return scene.five_e_stage as FiveEStage
  }
  return FALLBACK_STAGES[index % FALLBACK_STAGES.length]
}

// Gated Scene Types
// Adding 'pbl_stage' to GATED_TYPES enforces active response submission [1].
const GATED_TYPES = new Set([
  'quiz', 'hint_quiz', 'probe', 'peer_teach', 'pbl_stage',
  'whiteboard', 'cornell_notes', 'phenomenon_story', 'retrieval_flash',
  'outcomes_check', 'interactive',
])

// SPEC-05 S5-R4: every type this build can render. Anything else gets the
// "needs an app update" card instead of a blank screen, and is never gated.
const KNOWN_TYPES = new Set([
  'slide', 'quiz', 'simulation', 'whiteboard', 'pbl_stage', 'cornell_notes', 'hint_quiz', 'probe',
  'misconception_redirect', 'peer_teach', 'mastery_moment', 'phenomenon_story', 'retrieval_flash',
  'outcomes_intro', 'outcomes_check', 'interactive', 're_explain',
])

function requiresGate(scene: any): boolean {
  return GATED_TYPES.has(scene?.type)
}

// ── Adaptive router helpers ──────────────────────────────────────────────────

const EMPTY_ADAPTIVE: AdaptiveLessonState = { insertions: [], reexplains: 0, tried: [] }

/** Base scenes with runtime insertions (re-explain + re-check) spliced in after their anchor. */
function applyInsertions(base: any[], insertions: AdaptiveLessonState['insertions']): any[] {
  if (!insertions.length) return base
  const out = [...base]
  // Anchors are indices in the list as it stood when inserted, so apply in order.
  for (const ins of insertions) out.splice(ins.after + 1, 0, ...(ins.scenes ?? []))
  return out
}

/** Which representation explained the concept before the scene at `idx`. */
function representationBefore(scenes: any[], idx: number): Representation {
  for (let i = idx - 1; i >= 0; i--) {
    const s = scenes[i]
    if (s?.type === 're_explain') return (s.content?.representation as Representation) ?? 'text'
    if (s?.type === 'simulation') return 'simulation'
    if (s?.type === 'interactive') return 'interactive'
    if (s?.type === 'slide' || s?.type === 'misconception_redirect') return 'text'
  }
  return 'text'
}

/** First Apply-stage scene after `from` (project, activity), else the final check. */
function applyIndexAfter(scenes: any[], from: number): number {
  for (let i = from + 1; i < scenes.length; i++) {
    const t = scenes[i]?.type
    if (t === 'pbl_stage' || t === 'interactive' || scenes[i]?.five_e_stage === 'Apply') return i
  }
  const check = scenes.findIndex((s, i) => i > from && s?.type === 'outcomes_check')
  return check > from ? check : from + 1
}

const MASTERY_PASS_RATIO = 0.7

// Click-to-zoom lightbox for the scene preview image — mirrors the pattern
// already used in scene-slide.tsx so both image spots behave consistently.
function ZoomableImage({ src, alt }: { src: string; alt: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
        >
          <button
            className="absolute top-4 right-4 text-white/80 hover:text-white"
            onClick={() => setOpen(false)}
            aria-label="Close"
          >
            <X className="h-6 w-6" />
          </button>
          <img
            src={src}
            alt={alt}
            className="max-w-full max-h-full object-contain rounded-xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
      <button
        onClick={() => setOpen(true)}
        className="rounded-2xl overflow-hidden focus:outline-none focus:ring-2 focus:ring-gold/40 cursor-zoom-in"
        aria-label="Enlarge image"
      >
        <img
          src={src}
          alt={alt}
          className="rounded-2xl object-contain max-h-52 max-w-full"
          loading="lazy"
          onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none' }}
        />
      </button>
    </>
  )
}

export interface SceneResponse {
  type: string
  correct?: boolean
  sceneIndex?: number
  /** 0–100; for interactives the first-attempt score (SPEC-05 S5-R16) */
  score?: number
  template?: string
  misconception_hits?: string[]
}

interface LessonPlayerProps {
  scenes: any[]
  subject?: string
  topic?: string
  planId?: string
  completeLabel?: string
  onComplete?: (data: {
    sceneResponses: SceneResponse[]
    achievedRefs: string[]
  }) => void | Promise<void>
  onExit?: () => void
  sessionHint?: { index: number; of_estimate: number }
  /** Server-side snapshot (plan.progress_snapshot) — enables resuming on another device. */
  serverProgress?: any | null
  /** Debounced best-effort persist of progress to the server. Omit for practice retakes. */
  onSaveProgress?: (payload: LessonProgressPayload) => void
  /** Set when this is a foundation lesson (content.remediation) — explained on the first step. */
  remediation?: LessonRemediation | null
  /** Run the adaptive lesson router at the probe and mastery-check gates (server flag ADAPTIVE_ROUTER must also be on). */
  adaptive?: boolean
}

// Server snapshots are snake_case; normalise to the local shape.
function fromServer(sp: any, total: number): SavedProgress | null {
  if (!sp || sp.total !== total) return null
  const ts = Date.parse(sp.saved_at ?? '')
  if (!Number.isFinite(ts) || Date.now() - ts > PROGRESS_TTL_MS) return null
  const adaptive: AdaptiveLessonState | undefined =
    sp.adaptive && Array.isArray(sp.adaptive.insertions) ? sp.adaptive : undefined
  const inserted = (adaptive?.insertions ?? []).reduce((n, x) => n + (x.scenes?.length ?? 0), 0)
  if (typeof sp.index !== 'number' || sp.index < 0 || sp.index >= total + inserted) return null
  return {
    index: sp.index,
    maxReached: sp.max_reached ?? sp.index,
    sceneResponses: Array.isArray(sp.scene_responses) ? sp.scene_responses : [],
    probeCorrectAt: Array.isArray(sp.probe_correct_at) ? sp.probe_correct_at : [],
    initialMisconception: sp.initial_misconception ?? null,
    achievedRefs: Array.isArray(sp.achieved_refs) ? sp.achieved_refs : [],
    total,
    ts,
    adaptive,
  }
}

export function LessonPlayer({
  scenes: baseScenes,
  subject = '',
  topic: topicProp = '',
  planId = '',
  completeLabel = 'Complete',
  onComplete,
  onExit,
  sessionHint,
  serverProgress,
  onSaveProgress,
  remediation,
  adaptive: adaptiveEnabled = false,
}: LessonPlayerProps) {
  const topic = formatTopicTitle(topicProp)
  // Adaptive router state. Scenes it inserts (re-explain + fresh re-check)
  // are spliced into the generated list; everything else indexes `scenes`.
  const [adaptive, setAdaptive] = useState<AdaptiveLessonState>(EMPTY_ADAPTIVE)
  const scenes = useMemo(() => applyInsertions(baseScenes, adaptive.insertions), [baseScenes, adaptive.insertions])
  const routerOn = adaptiveEnabled && !!planId
  const [decision, setDecision] = useState<{ at: number; d: RouterDecision } | null>(null)
  const [routerBusy, setRouterBusy] = useState(false)
  const openStartedLesson = useOpenStartedLesson()
  const [currentIndex, setCurrentIndex] = useState(0)
  const [completing, setCompleting]     = useState(false)
  const [audioPlaying, setAudioPlaying] = useState(false)
  const [animKey, setAnimKey]           = useState(0)
  const [sceneReady, setSceneReady]     = useState(() => !requiresGate(baseScenes[0]))
  const [probeCorrectAt, setProbeCorrectAt] = useState<Set<number>>(new Set())
  const [initialMisconception, setInitialMisconception] = useState<string | null>(null)
  const [achievedRefs, setAchievedRefs] = useState<string[]>([])
  const [sceneResponses, setSceneResponses] = useState<SceneResponse[]>([])
  // Furthest scene index the student has legitimately unlocked by completing
  // every gate along the way — the progress dots must never let a jump past
  // this, or a student can click straight past a required quiz/notes scene.
  const [maxReached, setMaxReached] = useState(0)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  // Open by default on desktop, matching prior behavior — but a 256px
  // sidebar permanently pushing content on a ~375px phone leaves barely a
  // fifth of the screen for the lesson itself. One-time check on mount
  // (not a resize listener) so it doesn't fight a student's own toggle
  // choice later in the session.
  useEffect(() => {
    if (window.innerWidth < 768) setSidebarOpen(false)
  }, [])
  // Lift the Focus dock's default corner above the Back/Next bar (h-16).
  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--focus-dock-offset', '64px')
    return () => { root.style.removeProperty('--focus-dock-offset') }
  }, [])
  const audioRef = useRef<HTMLAudioElement | null>(null)

  // One-line usage hint (item 11) — shown once, only when this lesson
  // actually has an image to zoom, dismissible like the audio control above.
  const hasImages = scenes.some((s) => !!s?.image_url)
  const [showZoomHint, setShowZoomHint] = useState(false)
  useEffect(() => {
    if (!hasImages) return
    try {
      if (!localStorage.getItem('seen_zoom_hint')) setShowZoomHint(true)
    } catch {}
  }, [hasImages])
  function dismissZoomHint() {
    setShowZoomHint(false)
    try { localStorage.setItem('seen_zoom_hint', '1') } catch {}
  }

  function isSkipped(idx: number): boolean {
    if (!scenes[idx]?.skip_if_probe_correct) return false
    return probeCorrectAt.has(idx - 1)
  }

  const total   = scenes.length
  const scene   = scenes[currentIndex]
  const isLast  = currentIndex === total - 1
  const isFirst = currentIndex === 0
  const stage   = getStage(scene, currentIndex)
  const stageCfg = STAGE_CONFIG[stage]
  const progressPct = total > 0 ? ((currentIndex + 1) / total) * 100 : 100

  const [resumed, setResumed] = useState(false)
  const [progressLoaded, setProgressLoaded] = useState(false)
  const [autoplay, setAutoplay] = useState(true)

  // Restore saved progress once on mount (client-only, avoids hydration drift).
  useEffect(() => {
    // Whichever of the device-local and server snapshots is newer wins, so
    // resuming works both after a refresh here and after switching devices.
    const local  = readProgress(planId, baseScenes.length)
    const remote = fromServer(serverProgress, baseScenes.length)
    const saved  = local && remote ? (remote.ts > local.ts ? remote : local) : (local ?? remote)
    if (saved && saved.index > 0) {
      setCurrentIndex(saved.index)
      setMaxReached(Math.max(saved.maxReached, saved.index))
      // The scene we land on is re-attempted from scratch, so drop its old
      // response to avoid double-counting it when the student answers again.
      setSceneResponses(saved.sceneResponses.filter((r) => r.sceneIndex !== saved.index))
      setProbeCorrectAt(new Set(saved.probeCorrectAt))
      setInitialMisconception(saved.initialMisconception)
      setAchievedRefs(saved.achievedRefs)
      const restoredAdaptive = saved.adaptive ?? EMPTY_ADAPTIVE
      setAdaptive(restoredAdaptive)
      setSceneReady(!requiresGate(applyInsertions(baseScenes, restoredAdaptive.insertions)[saved.index]))
      setResumed(true)
    }
    try { if (localStorage.getItem('lesson_autoplay') === 'off') setAutoplay(false) } catch {}
    setProgressLoaded(true)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Persist after every meaningful change (but never before restore has run,
  // or the fresh initial state would overwrite what we're about to restore).
  useEffect(() => {
    if (!progressLoaded || !planId) return
    try {
      const snapshot: SavedProgress = {
        index: currentIndex,
        maxReached,
        sceneResponses,
        probeCorrectAt: Array.from(probeCorrectAt),
        initialMisconception,
        achievedRefs,
        total: baseScenes.length,
        ts: Date.now(),
        adaptive,
      }
      localStorage.setItem(progressKey(planId), JSON.stringify(snapshot))
    } catch {}
  }, [progressLoaded, planId, currentIndex, maxReached, sceneResponses, probeCorrectAt, initialMisconception, achievedRefs, baseScenes.length, adaptive])

  // Mirror to the server (debounced) so the position follows the student across
  // devices. Skipped until restore has run, and while still on step 0 with no
  // answers (nothing worth resuming). Failures are silent — local save still works.
  useEffect(() => {
    if (!progressLoaded || !onSaveProgress) return
    if (currentIndex === 0 && sceneResponses.length === 0) return
    const t = setTimeout(() => {
      onSaveProgress({
        index: currentIndex,
        max_reached: maxReached,
        total: baseScenes.length,
        scene_responses: sceneResponses,
        probe_correct_at: Array.from(probeCorrectAt),
        initial_misconception: initialMisconception,
        achieved_refs: achievedRefs,
        ...(adaptive.insertions.length || adaptive.reexplains ? { adaptive } : {}),
      })
    }, 1500)
    return () => clearTimeout(t)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progressLoaded, currentIndex, maxReached, sceneResponses, probeCorrectAt, initialMisconception, achievedRefs, adaptive])

  function startOver() {
    clearProgress(planId)
    setCurrentIndex(0); setMaxReached(0); setSceneResponses([])
    setProbeCorrectAt(new Set()); setInitialMisconception(null); setAchievedRefs([])
    setAdaptive(EMPTY_ADAPTIVE); setDecision(null)
    setSceneReady(!requiresGate(baseScenes[0])); setAnimKey((k) => k + 1)
    setResumed(false)
  }

  const finish = useCallback(async () => {
    setCompleting(true)
    try {
      await onComplete?.({ sceneResponses, achievedRefs })
    } finally {
      setCompleting(false)
    }
  }, [onComplete, sceneResponses, achievedRefs])

  function navigate(to: number) {
    if (to < 0 || to >= total) return
    // A jump ahead may only land on a scene already unlocked by prior progress —
    // it must never skip past a gate the student hasn't cleared yet.
    if (to > maxReached) return
    if (isSkipped(to)) {
      navigate(to + 1)
      return
    }
    setCurrentIndex(to)
    setAnimKey((k) => k + 1)
    // A scene strictly behind the furthest-reached one was already cleared, so
    // revisiting it to review must not re-lock Next behind a gate the student passed.
    setSceneReady(!requiresGate(scenes[to]) || to < maxReached)
  }

  function advance(to: number) {
    if (to < 0 || to >= total) return
    if (isSkipped(to)) {
      advance(to + 1)
      return
    }
    setCurrentIndex(to)
    setAnimKey((k) => k + 1)
    // Stepping forward through scenes already cleared on an earlier pass
    // (after going Back to review) must not re-lock them.
    setSceneReady(!requiresGate(scenes[to]) || to < maxReached)
    setMaxReached((m) => Math.max(m, to))
  }

  function handleProbeAnswer(correct: boolean, selectedText: string) {
    if (correct) {
      setProbeCorrectAt((prev) => new Set(prev).add(currentIndex))
    } else if (!initialMisconception) {
      setInitialMisconception(selectedText)
    }
    setSceneResponses((prev) => [...prev, { type: 'probe', correct, sceneIndex: currentIndex }])
    // Stage 0 — prerequisite check. Only on the lesson's first probe.
    const firstProbe = scenes.findIndex((s) => s?.type === 'probe')
    if (routerOn && currentIndex === firstProbe) {
      const at = currentIndex
      void routerPrereqCheck(planId, correct)
        .then((d) => { if (d && d.action !== 'continue') setDecision({ at, d }) })
        .catch(() => {})
    }
  }

  // Stage 5 — mastery check. Records the outcome against the representation
  // that explained the concept, then asks the router what happens next.
  function handleOutcomesAchieved(refs: string[], score?: { correct: number; total: number }) {
    const clean = refs.filter(Boolean)
    const recheck = !!scene?.adaptive_recheck
    setAchievedRefs((prev) => (recheck ? Array.from(new Set([...prev, ...clean])) : clean))
    if (!routerOn || !score || score.total === 0) return
    const passed = score.correct / score.total >= MASTERY_PASS_RATIO
    const at = currentIndex
    const representation_used = representationBefore(scenes, at)
    void routerMasteryCheck(planId, {
      passed,
      representation_used,
      tried: Array.from(new Set([...adaptive.tried, representation_used])) as Representation[],
      reexplains_so_far: adaptive.reexplains,
      tier_used: adaptive.tier_used,
    })
      .then((d) => {
        if (!d) return
        setAdaptive((a) => ({
          ...a,
          tried: Array.from(new Set([...a.tried, representation_used])),
          ...(d.action === 'escalate' ? { tier_used: d.tier } : {}),
        }))
        if (d.action !== 'continue') setDecision({ at, d })
      })
      .catch(() => {})
  }

  async function handleReExplain() {
    if (!decision || decision.d.action !== 're_explain') return
    const at = decision.at
    const items: any[] = scenes[at]?.content?.items ?? []
    setRouterBusy(true)
    try {
      const res = await routerReExplain(planId, {
        representation: decision.d.representation,
        misconception: initialMisconception,
        outcomes: items
          .filter((it) => it?.outcome)
          .slice(0, 3)
          .map((it) => ({ outcome: String(it.outcome), curriculum_ref: String(it.curriculum_ref ?? '') })),
      })
      if (!res?.scenes?.length) { toast.error("Couldn't prepare that just now — try asking for help instead."); return }
      setAdaptive((a) => ({
        ...a,
        reexplains: a.reexplains + 1,
        insertions: [...a.insertions, { after: at, scenes: res.scenes }],
      }))
      setDecision(null)
      // The inserted scenes sit right after the check; move onto the first.
      setCurrentIndex(at + 1)
      // Insertion shifts everything after the check down by the inserted count.
      setMaxReached((m) => (m > at ? m + res.scenes.length : at + 1))
      setSceneReady(!requiresGate(res.scenes[0]))
      setAnimKey((k) => k + 1)
    } catch {
      toast.error("Couldn't prepare that just now — try asking for help instead.")
    } finally {
      setRouterBusy(false)
    }
  }

  function handleSkipToApply() {
    if (!decision) return
    const to = applyIndexAfter(scenes, decision.at)
    setDecision(null)
    setMaxReached((m) => Math.max(m, to))
    setCurrentIndex(to)
    setSceneReady(!requiresGate(scenes[to]))
    setAnimKey((k) => k + 1)
  }

  async function handleFoundation(foundationTopic: string) {
    setRouterBusy(true)
    try {
      const { data, error } = await initiateFreeStudyPlan(subject, foundationTopic)
      if (error) { toast.error(error.message); return }
      // This lesson's place is saved, so the learner can come straight back.
      openStartedLesson(data as any, { readyMessage: 'Foundation lesson ready' })
    } finally {
      setRouterBusy(false)
    }
  }

  // Generic capture path for every other scored/engagement scene — without this,
  // a scene's response is shown to the student then thrown away and never
  // reaches the mastery/prediction pipeline server-side. sceneIndex is stamped
  // here (not by each scene component) so a later read-only review can zip a
  // response back to its exact scene in plan.content.scenes.
  function handleSceneResponse(response: SceneResponse) {
    setSceneResponses((prev) => [...prev, { ...response, sceneIndex: currentIndex }])
  }

  function stopAudio() {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current = null
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel()
    }
    setAudioPlaying(false)
  }

  function playWebSpeech(text: string): boolean {
    if (typeof window === 'undefined' || !window.speechSynthesis || !text.trim()) {
      return false
    }
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.onend = () => setAudioPlaying(false)
    utterance.onerror = () => setAudioPlaying(false)
    window.speechSynthesis.speak(utterance)
    setAudioPlaying(true)
    return true
  }

// ── Locate this function inside lesson-player.tsx ──────────────────────────
  function playScene(s: any) {
    stopAudio()

    // Heuristic: Check if the student has enabled Data Saver Mode [1]
    const isDataSaver = typeof window !== 'undefined' && localStorage.getItem('data_saver_mode') === 'true'

    // If data saver is active, skip streaming heavy server audio files and jump to local fallback [1]
    if (s?.audio_url && !isDataSaver) {
      const audio = new Audio(s.audio_url)
      audioRef.current = audio
      setAudioPlaying(true)
      audio.onended = () => setAudioPlaying(false)
      audio.onerror = () => { 
        audioRef.current = null; 
        if (!playWebSpeech(s?.tts_script ?? '')) setAudioPlaying(false) 
      }
      audio.play().catch(() => { 
        audioRef.current = null; 
        if (!playWebSpeech(s?.tts_script ?? '')) setAudioPlaying(false) 
      } )
      return
    }

    // Default or Data-Saver: Run local, zero-byte Web Speech narration fallback [1]
    playWebSpeech(s?.tts_script ?? '')
  }

  function hasNarration(s: any): boolean {
    return Boolean(s?.audio_url || s?.tts_script)
  }

  function toggleAudio() {
    if (audioPlaying) { stopAudio(); return }
    if (scene && hasNarration(scene)) playScene(scene)
  }

  useEffect(() => {
    const autoPlayStages: FiveEStage[] = ['Engage', 'Explain']
    let autoplayOff = false
    try { autoplayOff = localStorage.getItem('lesson_autoplay') === 'off' } catch {}
    if (!autoplayOff && scene && hasNarration(scene) && autoPlayStages.includes(getStage(scene, currentIndex))) {
      const t = setTimeout(() => playScene(scene), 400)
      return () => clearTimeout(t)
    }
    return () => stopAudio()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex])

  function toggleAutoplay() {
    const next = !autoplay
    setAutoplay(next)
    try { localStorage.setItem('lesson_autoplay', next ? 'on' : 'off') } catch {}
    if (!next) stopAudio()
  }

  // Arrow-key navigation — ignored while typing in a field.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowRight' && sceneReady && currentIndex < total - 1) advance(currentIndex + 1)
      if (e.key === 'ArrowLeft' && currentIndex > 0) navigate(currentIndex - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex, sceneReady, total, maxReached])

  // "Stuck" signal: the student got something on THIS scene wrong. Only then
  // does the in-lesson help affordance appear, so it never distracts a student
  // who is flowing.
  const wrongHere = sceneResponses.some((r) => r.sceneIndex === currentIndex && r.correct === false)
  const askTracyPrompt =
    `I'm working on "${topic || subject}"${subject ? ` (${subject})` : ''}, in the step "${scene?.title ?? ''}". ` +
    `I got a question wrong${initialMisconception ? ` — I picked "${initialMisconception}" earlier` : ''}. ` +
    `Can you explain it a different way, without just giving me the answer?`

  if (scenes.length === 0) return null

  return (
    <div className="flex h-full bg-background overflow-hidden relative">
      {/* Backdrop — sidebar becomes a slide-over drawer below md (see
          lesson-sidebar.tsx's fixed/md:relative split) instead of a second
          permanent column competing with the lesson for a phone's width. */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <LessonSidebar
        scenes={scenes}
        currentIndex={currentIndex}
        maxReached={maxReached}
        onNavigate={navigate}
        subject={subject}
        topic={topic}
        open={sidebarOpen}
        onToggle={() => setSidebarOpen((v) => !v)}
      />
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
      {/* ── Thin progress bar ───────────────────────────────────────────── */}
      <div className="h-0.5 bg-border shrink-0">
        <div
          className="h-full bg-gold transition-all duration-500 ease-out"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* ── Top bar ─────────────────────────────────────────────────────── */}
      <div className="flex items-center h-11 px-4 gap-3 border-b shrink-0">
        {onExit ? (
          <button
            onClick={onExit}
            aria-label="Exit lesson — your place is saved"
            title="Exit — your place is saved"
            className="flex items-center justify-center h-7 w-7 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <span className="h-7 w-7" />
        )}

        <div className="flex-1 flex items-center justify-center gap-2 min-w-0">
          <span className={`shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full ${stageCfg.bg} ${stageCfg.text}`}>
            {stage}
          </span>
          {/* Title takes whatever room is left and truncates — on a phone the
              bar also holds the badge, counter and audio controls. */}
          <span className="min-w-0 text-xs text-muted-foreground truncate sm:max-w-[200px]">{scene?.title ?? topic}</span>
          {sessionHint && sessionHint.of_estimate > 1 && (
            <span className="hidden sm:inline text-xs text-muted-foreground/70 shrink-0 whitespace-nowrap">
              Session {sessionHint.index} of ~{sessionHint.of_estimate}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="text-xs text-muted-foreground tabular-nums">{currentIndex + 1}/{total}</span>
          {scene && hasNarration(scene) && (
            <button
              onClick={toggleAutoplay}
              aria-pressed={autoplay}
              title={autoplay ? 'Narration plays automatically — tap to turn off' : 'Narration is manual — tap to play automatically'}
              className={`text-xs px-1.5 h-6 rounded-md border transition-colors ${autoplay ? 'text-gold border-gold/30' : 'text-muted-foreground border-border'}`}
            >
              Auto
            </button>
          )}
          {scene && hasNarration(scene) ? (
            <button
              onClick={toggleAudio}
              title={scene?.audio_url ? 'Play narration' : 'Play narration (browser voice)'}
              className="flex items-center justify-center h-7 w-7 rounded-lg hover:bg-muted transition-colors"
            >
              {audioPlaying
                ? <VolumeX className="h-4 w-4 text-gold" />
                : <Volume2 className="h-4 w-4 text-muted-foreground" />}
            </button>
          ) : (
            <span title="Audio unavailable" className="flex items-center justify-center h-7 w-7 opacity-30 cursor-default">
              <VolumeOff className="h-4 w-4 text-muted-foreground" />
            </span>
          )}
        </div>
      </div>

      {/* ── Scene content ────────────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div
          key={animKey}
          className="animate-in fade-in slide-in-from-right-4 duration-300 h-full motion-reduce:animate-none"
        >
          {resumed && (
            <div className="mx-auto max-w-2xl px-4 pt-3">
              <div className="flex items-center justify-between gap-2 rounded-lg bg-gold/10 border border-gold/20 px-3 py-2 text-xs">
                <span>Welcome back — you&apos;re picking up where you left off.</span>
                <span className="flex items-center gap-3 shrink-0">
                  <button onClick={startOver} className="underline text-muted-foreground hover:text-foreground">Start over</button>
                  <button onClick={() => setResumed(false)} aria-label="Dismiss" className="text-muted-foreground hover:text-foreground"><X className="h-3 w-3" /></button>
                </span>
              </div>
            </div>
          )}
          {/* Every answer box in a scene is the student's own typing — no pasting.
              overflow-wrap:anywhere is inherited by every scene below, so long
              AI-generated tokens (chemical names, formulas, URLs) wrap on a
              phone instead of pushing text off-screen. `anywhere` (unlike
              `break-word`) also lowers min-content width, so flex rows of
              text + badge can actually shrink. */}
          <div className="mx-auto w-full min-w-0 max-w-2xl px-4 py-6 [overflow-wrap:anywhere]" {...noPasteCaptureProps('lesson')}>
            {currentIndex === 0 && <FoundationNote remediation={remediation ?? null} variant="banner" className="mb-5" />}
            {scene?.image_url && scene.type !== 'slide' && (
              <div className="flex justify-center mb-5">
                <ZoomableImage src={scene.image_url} alt={scene.title ?? 'Scene image'} />
              </div>
            )}

            {scene && (
              <>
                {scene.type === 'slide'                   && <SceneSlide                 scene={scene} imageUrl={scene.image_url} />}
                {scene.type === 'quiz'                    && <SceneQuiz                  scene={scene} onReady={() => setSceneReady(true)} onResponse={handleSceneResponse} />}
                {scene.type === 'simulation'              && <SceneSimulation            scene={scene} />}
                {scene.type === 'whiteboard'              && <SceneWhiteboard            scene={scene} planId={planId} subject={subject} topic={topic} onReady={() => setSceneReady(true)} />}
                {scene.type === 'pbl_stage'               && <ScenePbl                   scene={scene} onReady={() => setSceneReady(true)} onResponse={handleSceneResponse} />}
                {scene.type === 'cornell_notes'           && <SceneCornell               scene={scene} planId={planId} subject={subject} topic={topic} onReady={() => setSceneReady(true)} />}
                {scene.type === 'hint_quiz'               && <SceneHintQuiz              scene={scene} onReady={() => setSceneReady(true)} onResponse={handleSceneResponse} />}
                {scene.type === 'probe'                   && <SceneProbe                 scene={scene} onAnswer={handleProbeAnswer} onReady={() => setSceneReady(true)} />}
                {scene.type === 'misconception_redirect'  && <SceneMisconceptionRedirect scene={scene} subject={subject} topic={topic} />}
                {scene.type === 'peer_teach'              && <ScenePeerTeach             scene={scene} onReady={() => setSceneReady(true)} onResponse={handleSceneResponse} />}
                {scene.type === 'mastery_moment'          && <SceneMasteryMoment         scene={scene} initialMisconception={initialMisconception ?? undefined} />}
                {scene.type === 'phenomenon_story'        && <ScenePhenomenon            scene={scene} onReady={() => setSceneReady(true)} onResponse={handleSceneResponse} />}
                {scene.type === 'retrieval_flash'         && <SceneRetrievalFlash        scene={scene} onReady={() => setSceneReady(true)} onResponse={handleSceneResponse} />}
                {scene.type === 'outcomes_intro'          && <SceneOutcomesIntro         scene={scene} />}
                {scene.type === 'outcomes_check'          && <SceneOutcomesCheck         scene={scene} onReady={() => setSceneReady(true)} onOutcomesAchieved={handleOutcomesAchieved} />}
                {scene.type === 're_explain'              && <SceneReExplain             scene={scene} />}
                {scene.type === 'interactive'             && <SceneInteractive           scene={scene} onReady={() => setSceneReady(true)} onResponse={handleSceneResponse} />}
                {!KNOWN_TYPES.has(scene.type)             && <SceneUnknown               scene={scene} onReady={() => setSceneReady(true)} />}
              </>
            )}

            {/* Adaptive router decision for this gate (offer, never a forced jump). */}
            {decision && decision.at === currentIndex && (
              <AdaptiveDecisionCard
                decision={decision.d}
                busy={routerBusy}
                topic={topicProp}
                askTracyPrompt={askTracyPrompt}
                onSkipToApply={handleSkipToApply}
                onFoundation={handleFoundation}
                onReExplain={handleReExplain}
                onDismiss={() => setDecision(null)}
              />
            )}

            {/* In-lesson help — appears only after a wrong answer on this step.
                Opens in a new tab so the lesson (and its saved place) stays put. */}
            {wrongHere && (
              <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-gold/20 bg-gold/5 px-4 py-3">
                <p className="min-w-0 text-sm text-muted-foreground">Not quite clicking? <AssistantName /> can explain it another way.</p>
                <AskTracyChip prompt={askTracyPrompt} label="Ask Tracy" className="shrink-0" />
              </div>
            )}

            {/* Auto-play indicator */}
            {audioPlaying && (
              <div className="mt-4 flex items-center gap-1.5 text-xs text-gold">
                <span className="h-1.5 w-1.5 rounded-full bg-gold animate-pulse" />
                Playing audio…
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Usage hint (one line, dismissible) ──────────────────────────── */}
      {showZoomHint && (
        <div className="flex items-center justify-between gap-2 px-4 py-1.5 text-xs text-muted-foreground bg-muted/30 border-t shrink-0">
          <span>💡 Tap any photo to zoom in for a closer look.</span>
          <button onClick={dismissZoomHint} aria-label="Dismiss tip" className="shrink-0 hover:text-foreground">
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* ── Bottom nav ───────────────────────────────────────────────────── */}
      <div className="flex items-center h-16 px-4 border-t gap-4 shrink-0">
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate(currentIndex - 1)}
          disabled={isFirst}
          className="gap-1"
        >
          <ChevronLeft className="h-4 w-4" /> Back
        </Button>

        <div className="flex-1 flex justify-center items-center overflow-hidden">
          {scenes.map((_, i) => (
            <button
              key={i}
              onClick={() => navigate(i)}
              disabled={i > maxReached}
              aria-label={`Go to step ${i + 1} of ${total}${scenes[i]?.title ? `: ${scenes[i].title}` : ''}`}
              aria-current={i === currentIndex ? 'step' : undefined}
              // Padding makes the tap target ~20px wide while the dot stays small.
              className={`group px-[3px] py-3 ${i > maxReached ? 'cursor-not-allowed' : ''}`}
            >
              <span
                className={`block rounded-full transition-all duration-200 ${
                  i === currentIndex
                    ? 'h-2 w-4 bg-gold'
                    : i < currentIndex
                    ? 'h-2 w-2 bg-gold/40'
                    : 'h-2 w-2 bg-muted-foreground/25'
                }`}
              />
            </button>
          ))}
        </div>

        {isLast ? (
          <Button
            size="sm"
            className="gap-1 bg-gold hover:bg-gold/90 text-gold-foreground"
            onClick={finish}
            disabled={completing || !sceneReady}
            title={!sceneReady ? 'Complete this activity first' : undefined}
          >
            <CheckCircle2 className="h-4 w-4" />
            {completing ? 'Saving…' : completeLabel}
          </Button>
        ) : (
          <Button
            size="sm"
            className="gap-1"
            onClick={() => advance(currentIndex + 1)}
            disabled={!sceneReady}
            title={!sceneReady ? 'Complete this activity first' : undefined}
          >
            {!sceneReady
              ? <><Lock className="h-3.5 w-3.5" /> Next</>
              : <>Next <ChevronRight className="h-4 w-4" /></>
            }
          </Button>
        )}
      </div>
      </div>
    </div>
  )
}