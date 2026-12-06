import type { Direction, FitQuality, LegatoPlan, LegatoProgress, PlannedBeat, PlayedBeat, ScoreBeat, StuckPoint } from '../core/types'

export const directions: Direction[] = ['推', '拉']
export const priorityLabel = '同句先取拍速贴准的方向；行程不够才退到允差内的方向，并优先沿用上一句方向。'

export const initialProgress: LegatoProgress = {
  score: [
    {
      id: 'JIA-1', label: '甲', phrase: '新句一', readings: [
        { direction: '推', quality: 'exact' },
        { direction: '拉', quality: 'tolerance' },
      ],
    },
    {
      id: 'YI-1', label: '乙', phrase: '新句二', readings: [
        { direction: '拉', quality: 'tolerance' },
      ],
    },
  ],
  initialTravel: { 推: 1, 拉: 2 },
  previousDirection: '推',
  played: [],
}

const cloneTravel = (travel: Record<Direction, number>): Record<Direction, number> => ({ 推: travel.推, 拉: travel.拉 })
const phraseLength = (score: ScoreBeat[], start: number) => {
  let end = start + 1
  while (end < score.length && score[end].phrase === score[start].phrase) end++
  return end - start
}
const supported = (beat: ScoreBeat) => new Set(beat.readings.map(reading => reading.direction))
const qualityFor = (beat: ScoreBeat, direction: Direction) => beat.readings.find(reading => reading.direction === direction)?.quality

function rankDirections(beats: ScoreBeat[], travel: Record<Direction, number>, previous: Direction) {
  return [...directions].sort((a, b) => {
    const exactCount = (direction: Direction) => beats.filter(beat => qualityFor(beat, direction) === 'exact').length
    const wholePhrase = (direction: Direction) => beats.every(beat => supported(beat).has(direction)) ? 1 : 0
    const affordable = (direction: Direction) => travel[direction] + 1e-9 >= beats.length ? 1 : 0
    if (wholePhrase(b) - wholePhrase(a)) return wholePhrase(b) - wholePhrase(a)
    if (affordable(b) - affordable(a)) return affordable(b) - affordable(a)
    if (exactCount(b) - exactCount(a)) return exactCount(b) - exactCount(a)
    if (a === previous) return -1
    if (b === previous) return 1
    return directions.indexOf(a) - directions.indexOf(b)
  })
}

export function planLegato(progress: LegatoProgress): LegatoPlan {
  const travel = cloneTravel(progress.initialTravel)
  const beats: PlannedBeat[] = []
  let previous: Direction = progress.previousDirection

  progress.played.forEach((entry, index) => {
    const beat = progress.score.find(row => row.id === entry.beatId)
    const before = cloneTravel(travel)
    if (beat) travel[entry.direction] = Math.max(0, travel[entry.direction] - 1)
    beats.push({
      beatId: entry.beatId, label: beat?.label ?? entry.beatId, phrase: beat?.phrase ?? '',
      index, direction: entry.direction, quality: entry.quality,
      status: 'played', travelBefore: before, travelAfter: cloneTravel(travel),
    })
    previous = entry.direction
  })
  const resumeIndex = beats.length
  const playedTravelRemaining = cloneTravel(travel)
  let locked: { phrase: string; direction: Direction } | undefined
  if (resumeIndex > 0 && resumeIndex < progress.score.length) {
    const last = progress.score[resumeIndex - 1]
    if (progress.score[resumeIndex].phrase === last.phrase) {
      locked = { phrase: last.phrase, direction: progress.played[resumeIndex - 1].direction }
    }
  }

  let stuck: StuckPoint | undefined
  let index = resumeIndex
  let phraseDirection: Direction | undefined
  let phraseName = ''
  while (index < progress.score.length) {
    const beat = progress.score[index]
    if (locked && beat.phrase !== locked.phrase) locked = undefined
    if (stuck) {
      beats.push({ beatId: beat.id, label: beat.label, phrase: beat.phrase, index, status: 'blocked', travelBefore: cloneTravel(travel), travelAfter: cloneTravel(travel) })
      index++
      continue
    }
    if (beat.phrase !== phraseName) {
      phraseName = beat.phrase
      phraseDirection = undefined
      if (locked) phraseDirection = locked.direction
    }
    if (!phraseDirection) {
      const phraseBeats = progress.score.slice(index, index + phraseLength(progress.score, index))
      phraseDirection = rankDirections(phraseBeats, travel, previous)[0]
    }
    const direction = phraseDirection
    const before = cloneTravel(travel)
    if (!supported(beat).has(direction)) {
      stuck = {
        index, beatId: beat.id, label: beat.label, phrase: beat.phrase,
        reason: `本句按「${direction}」起头，这一拍新实测没有可达标的${direction}指法；句中不能换向。`,
        travel: cloneTravel(travel),
      }
      beats.push({ beatId: beat.id, label: beat.label, phrase: beat.phrase, index, status: 'stuck', travelBefore: before, travelAfter: before })
      index++
      continue
    }
    if (travel[direction] + 1e-9 < 1) {
      stuck = {
        index, beatId: beat.id, label: beat.label, phrase: beat.phrase,
        reason: `走到这一拍${direction}向行程已用完（余 ${showTravel(travel[direction])} 拍）；同句不能换向，句间换向才赶得上。`,
        travel: cloneTravel(travel),
      }
      beats.push({ beatId: beat.id, label: beat.label, phrase: beat.phrase, index, status: 'stuck', travelBefore: before, travelAfter: before })
      index++
      continue
    }
    travel[direction] = Math.max(0, travel[direction] - 1)
    beats.push({
      beatId: beat.id, label: beat.label, phrase: beat.phrase, index, direction,
      quality: qualityFor(beat, direction), status: 'planned', travelBefore: before, travelAfter: cloneTravel(travel),
    })
    previous = direction
    index++
  }
  return {
    beats, travel: cloneTravel(travel), playedTravel: cloneTravel(playedTravelRemaining), resumeIndex, stuck,
  }
}

const showTravel = (value: number) => Number(value.toFixed(2))

export function recordBeat(progress: LegatoProgress, plan: LegatoPlan, beatId: string): { progress?: LegatoProgress; error?: string } {
  if (progress.played.some(entry => entry.beatId === beatId)) {
    return progress.attempt ? { progress: { ...progress, attempt: undefined } } : { progress }
  }
  const target = plan.beats.find(beat => beat.beatId === beatId)
  if (!target) return { error: '谱中没有这一拍。' }
  if (target.status === 'played') return { progress }
  if (target.status === 'blocked') {
    return { error: plan.stuck ? `卡在第 ${plan.stuck.index + 1} 拍「${plan.stuck.label}」，先调整实测或行程。` : '这一拍已被卡点阻断。' }
  }
  if (target.status === 'stuck') {
    return { error: plan.stuck ? `卡在第 ${plan.stuck.index + 1} 拍「${plan.stuck.label}」${plan.stuck.reason.replace(/。$/, '')}` : '这一拍走不通，无法记拍。' }
  }
  if (target.index !== progress.played.length) return { error: '请按谱序先记前面的拍。' }
  if (!target.direction || !target.quality) return { error: '这一拍没有可用指法。' }
  const entry: PlayedBeat = { beatId, direction: target.direction, quality: target.quality, at: new Date().toISOString() }
  return { progress: { ...progress, played: [...progress.played, entry], attempt: undefined } }
}

export function updateReading(progress: LegatoProgress, beatId: string, direction: Direction, quality: FitQuality) {
  return {
    ...progress,
    attempt: undefined,
    score: progress.score.map(beat => {
      if (beat.id !== beatId) return beat
      const readings = beat.readings.filter(reading => reading.direction !== direction)
      return { ...beat, readings: [...readings, { direction, quality }] }
    }),
  }
}

export function dropReading(progress: LegatoProgress, beatId: string, direction: Direction) {
  return {
    ...progress,
    attempt: undefined,
    score: progress.score.map(beat => beat.id === beatId ? { ...beat, readings: beat.readings.filter(reading => reading.direction !== direction) } : beat),
  }
}

export function setTravel(progress: LegatoProgress, direction: Direction, value: number): LegatoProgress {
  const next = Math.max(0, Number.isFinite(value) ? value : 0)
  return { ...progress, initialTravel: { ...progress.initialTravel, [direction]: next }, attempt: undefined }
}

export function setPhraseName(progress: LegatoProgress, beatId: string, phrase: string): LegatoProgress {
  const name = phrase.trim()
  if (!name) return progress
  return { ...progress, attempt: undefined, score: progress.score.map(beat => beat.id === beatId ? { ...beat, phrase: name } : beat) }
}

export function qualityLabel(quality: FitQuality) {
  return quality === 'exact' ? '贴准' : '允差内'
}

export function statusLabel(status: PlannedBeat['status']) {
  return ({ played: '已奏', planned: '待奏', stuck: '卡住', blocked: '未排' })[status]
}
