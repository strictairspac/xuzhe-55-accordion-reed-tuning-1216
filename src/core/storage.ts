import { meta } from './workspace'
import { initialProgress } from '../domain/legato'
import type { Direction, FitQuality, LegatoProgress, PlayedBeat, ScoreBeat, State } from './types'

const key = meta.slug + ':workspace:v1'

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isDirection = (value: unknown): value is Direction => value === '推' || value === '拉'
const isQuality = (value: unknown): value is FitQuality => value === 'exact' || value === 'tolerance'

function readLegato(raw: unknown): LegatoProgress | undefined {
  const data = raw as Partial<LegatoProgress> | undefined
  if (!data || !Array.isArray(data.score) || !Array.isArray(data.played)) return
  if (!isDirection(data.previousDirection)) return
  const travel = data.initialTravel as Partial<Record<Direction, number>> | undefined
  if (!travel || !isNumber(travel.推) || !isNumber(travel.拉)) return
  const score: ScoreBeat[] = []
  for (const beat of data.score) {
    if (!beat || typeof beat.id !== 'string' || typeof beat.label !== 'string' || typeof beat.phrase !== 'string') return
    if (!Array.isArray(beat.readings)) return
    const readings = beat.readings.filter(reading => reading && isDirection(reading.direction) && isQuality(reading.quality))
    score.push({ id: beat.id, label: beat.label, phrase: beat.phrase, readings })
  }
  const played: PlayedBeat[] = []
  for (const entry of data.played) {
    if (!entry || typeof entry.beatId !== 'string' || typeof entry.at !== 'string') return
    if (!isDirection(entry.direction) || !isQuality(entry.quality)) return
    played.push({ beatId: entry.beatId, direction: entry.direction, quality: entry.quality, at: entry.at })
  }
  const scoreIds = new Set(score.map(beat => beat.id))
  let kept = 0
  for (const entry of played) {
    if (entry.beatId !== score[kept]?.id || !scoreIds.has(entry.beatId)) break
    kept++
  }
  const attemptRaw = data.attempt
  const attempt = attemptRaw && typeof attemptRaw.beatId === 'string' && typeof attemptRaw.at === 'string' && typeof attemptRaw.error === 'string'
    ? { beatId: attemptRaw.beatId, at: attemptRaw.at, error: attemptRaw.error }
    : undefined
  const scored = played.slice(0, kept) as PlayedBeat[]
  const acceptedScore = score.slice(0, played.length + 1)
  const attemptInside = attempt && !scored.some(entry => entry.beatId === attempt.beatId) && acceptedScore.some(beat => beat.id === attempt.beatId) ? attempt : undefined
  return { score, initialTravel: { 推: travel.推, 拉: travel.拉 }, previousDirection: data.previousDirection, played: scored, attempt: attemptInside }
}

export function readState(): State | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!data || !Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return
    if (!['operator', 'reviewer', 'reader'].includes(data.role)) return
    return { ...data, legato: readLegato(data.legato) ?? initialProgress }
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，释放存储空间后重试，或先导出交接凭证。'
  }
}

export function hasStoredState() {
  try {
    return localStorage.getItem(key) !== null
  } catch {
    return false
  }
}
