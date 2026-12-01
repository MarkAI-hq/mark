'use client'

import { useEffect, useState, useTransition } from 'react'
import { CheckCircle2, XCircle, Info, RefreshCw, Rocket } from 'lucide-react'
import { toast } from 'sonner'
import {
  getCurriculumPublishCheck,
  publishCurriculum,
  type CatalogPlacement,
  type PublishCheckResult,
  type PublishResult,
} from '@/lib/actions/root'

type Choice = 'none' | CatalogPlacement['placement']

const muted = 'rgba(255,255,255,0.4)'
const card = { border: '1px solid rgba(255,255,255,0.07)', background: 'rgba(255,255,255,0.02)' }

/**
 * "Add curriculum", last step. A curriculum stays a draft (hidden from schemes,
 * the teacher picker and the student catalog) until it passes the gate checks
 * here and is published with a catalog placement. Publishing can also create
 * the current term's scheme for the schools ticked below.
 */
export function PublishPanel({ schemaId }: { schemaId: string }) {
  const [check, setCheck]       = useState<PublishCheckResult | null>(null)
  const [error, setError]       = useState<string | null>(null)
  const [choices, setChoices]   = useState<Record<string, Choice>>({})
  const [orgIds, setOrgIds]     = useState<Set<string>>(new Set())
  const [result, setResult]     = useState<PublishResult | null>(null)
  const [loading, startLoad]    = useTransition()
  const [publishing, startPub]  = useTransition()

  const load = () =>
    startLoad(async () => {
      const { data, error } = await getCurriculumPublishCheck(schemaId)
      if (error || !data) {
        setError(error?.message ?? 'Could not run the checks')
        return
      }
      setError(null)
      setCheck(data)
      setChoices(prev => {
        const next: Record<string, Choice> = {}
        for (const b of data.bands) {
          const saved = data.placements.find(p => p.band === b.band)
          next[b.band] = prev[b.band] ?? saved?.placement ?? 'none'
        }
        return next
      })
    })

  // Load once when the tab first mounts.
  useEffect(load, [schemaId])

  const placements: CatalogPlacement[] = Object.entries(choices)
    .filter(([, c]) => c !== 'none')
    .map(([band, c]) => ({ band, placement: c as CatalogPlacement['placement'] }))

  const blocking = check?.checks.filter(c => c.blocking) ?? []
  const canPublish = !!check?.can_publish && placements.length > 0

  const toggleOrg = (id: string) =>
    setOrgIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const publish = () =>
    startPub(async () => {
      const { data, error } = await publishCurriculum(schemaId, {
        placements,
        org_ids: [...orgIds],
      })
      if (error || !data) {
        toast.error('Not published', { description: error?.message })
        load()
        return
      }
      setResult(data)
      toast.success('Curriculum published')
      load()
    })

  if (error) {
    return (
      <div className="rounded-xl p-6 max-w-2xl" style={{ border: '1px solid rgba(239,68,68,0.2)', background: 'rgba(239,68,68,0.05)' }}>
        <p className="text-sm" style={{ color: '#f87171' }}>{error}</p>
        <button onClick={load} className="mt-3 text-xs underline" style={{ color: muted }}>Try again</button>
      </div>
    )
  }

  if (!check) {
    return <p className="text-sm" style={{ color: muted }}>Running checks…</p>
  }

  const published = check.status !== 'draft'

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Publish</h2>
          <p className="text-xs mt-1" style={{ color: muted }}>
            Students and schools only see {check.subject} after it is published. Save your edits in the Edit tab first; the checks read the saved version.
          </p>
        </div>
        <span
          className="rounded-full px-2.5 py-0.5 text-xs font-medium"
          style={published
            ? { background: 'rgba(52,211,153,0.12)', color: '#34d399' }
            : { background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.6)' }}
        >
          {published ? 'Published' : 'Draft'}
        </span>
      </div>

      {/* 1. Checks */}
      <section className="rounded-xl p-4 space-y-3" style={card}>
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'rgba(255,255,255,0.55)' }}>1. Checks</h3>
          <button onClick={load} disabled={loading} className="flex items-center gap-1 text-xs" style={{ color: muted }}>
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Re-run
          </button>
        </div>
        <ul className="space-y-2">
          {check.checks.map(c => (
            <li key={c.id} className="flex gap-2">
              {c.status === 'pass' && <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" style={{ color: '#34d399' }} />}
              {c.status === 'fail' && <XCircle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: c.blocking ? '#f87171' : '#fbbf24' }} />}
              {c.status === 'info' && <Info className="h-4 w-4 shrink-0 mt-0.5" style={{ color: muted }} />}
              <div className="min-w-0">
                <p className="text-sm text-white">
                  {c.label}
                  {c.blocking && (
                    <span className="ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold align-middle" style={{ background: 'rgba(239,68,68,0.15)', color: '#f87171' }}>
                      Blocks publishing
                    </span>
                  )}
                </p>
                {c.detail && <p className="text-xs mt-0.5 break-words" style={{ color: muted }}>{c.detail}</p>}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* 2. Catalog */}
      <section className="rounded-xl p-4 space-y-3" style={card}>
        <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'rgba(255,255,255,0.55)' }}>2. Student subject catalog</h3>
        {check.bands.length === 0 ? (
          <p className="text-xs" style={{ color: '#fbbf24' }}>
            No subject catalog exists for this curriculum&apos;s country yet, so it can&apos;t be offered to students.
          </p>
        ) : (
          <div className="space-y-2">
            {check.bands.map(b => (
              <div key={b.band} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-white">{b.levels.join(' – ')}</span>
                <div className="flex gap-1">
                  {(['none', 'compulsory', 'elective'] as Choice[]).map(opt => {
                    const active = choices[b.band] === opt
                    return (
                      <button
                        key={opt}
                        onClick={() => setChoices(prev => ({ ...prev, [b.band]: opt }))}
                        className="rounded-lg px-2.5 py-1 text-xs font-medium"
                        style={active
                          ? { background: 'rgba(201,168,76,0.15)', color: '#c9a84c', border: '1px solid rgba(201,168,76,0.3)' }
                          : { color: muted, border: '1px solid rgba(255,255,255,0.08)' }}
                      >
                        {opt === 'none' ? 'Not offered' : opt === 'compulsory' ? 'Compulsory' : 'Elective'}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Schools */}
      <section className="rounded-xl p-4 space-y-3" style={card}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'rgba(255,255,255,0.55)' }}>3. Default schemes</h3>
          {check.schools.length > 0 && (
            <button
              className="text-xs"
              style={{ color: muted }}
              onClick={() =>
                setOrgIds(orgIds.size === check.schools.length ? new Set() : new Set(check.schools.map(s => s.organization_id)))
              }
            >
              {orgIds.size === check.schools.length ? 'Clear' : 'Select all'}
            </button>
          )}
        </div>
        <p className="text-xs" style={{ color: muted }}>
          Ticked schools get an active scheme for their current term, built from this curriculum. Others can add it later.
        </p>
        {check.schools.length === 0 ? (
          <p className="text-xs" style={{ color: muted }}>No active schools in this country.</p>
        ) : (
          <ul className="max-h-60 overflow-y-auto space-y-1 pr-1">
            {check.schools.map(s => (
              <li key={s.organization_id}>
                <label className="flex items-center gap-2 text-sm text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={orgIds.has(s.organization_id)}
                    onChange={() => toggleOrg(s.organization_id)}
                    className="accent-[#c9a84c]"
                  />
                  <span className="truncate">{s.name}</span>
                  {s.school_code && <span className="text-xs font-mono" style={{ color: muted }}>{s.school_code}</span>}
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="space-y-2">
        <button
          onClick={publish}
          disabled={!canPublish || publishing}
          className="flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
          style={{ background: '#c9a84c', color: '#08080f' }}
        >
          <Rocket className="h-4 w-4" />
          {publishing ? 'Publishing…' : published ? 'Update publication' : 'Publish'}
        </button>
        {!canPublish && (
          <p className="text-xs" style={{ color: muted }}>
            {blocking.length
              ? `Fix first: ${blocking.map(c => c.label).join('; ')}.`
              : 'Choose at least one band for the catalog.'}
          </p>
        )}
      </div>

      {result && (
        <section className="rounded-xl p-4 space-y-2" style={{ border: '1px solid rgba(52,211,153,0.2)', background: 'rgba(52,211,153,0.05)' }}>
          <p className="text-sm font-medium" style={{ color: '#34d399' }}>
            Published: {result.placements.map(p => `${p.band} ${p.placement}`).join(', ')}
          </p>
          {result.schemes.length > 0 && (
            <ul className="space-y-1">
              {result.schemes.map(s => (
                <li key={s.organization_id} className="text-xs" style={{ color: s.error ? '#f87171' : 'rgba(255,255,255,0.7)' }}>
                  {s.name}: {s.error ?? (s.created ? 'scheme created' : 'scheme already existed, now active')}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
