export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue> }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type PlotBlock = { x: number; y: number; width: number; height: number; label?: string; tone?: Tone }
export type PlotPath = { points: [number, number][]; tone?: Tone }
export type PlotLayout = { width: number; height: number; blocks?: PlotBlock[]; paths?: PlotPath[] }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack'; layout?: PlotLayout }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result }
export type Handoff = { runId: string; at: string; note: string }

export type Direction = '推' | '拉'
export type FitQuality = 'exact' | 'tolerance'
export type BeatReading = { direction: Direction; quality: FitQuality }
export type ScoreBeat = { id: string; label: string; phrase: string; readings: BeatReading[] }
export type PlayedBeat = { beatId: string; direction: Direction; quality: FitQuality; at: string }
export type LegatoProgress = {
  score: ScoreBeat[]
  initialTravel: Record<Direction, number>
  previousDirection: Direction
  played: PlayedBeat[]
  attempt?: { beatId: string; at: string; error: string }
}

export type PlannedBeat = {
  beatId: string
  label: string
  phrase: string
  index: number
  direction?: Direction
  quality?: FitQuality
  status: 'played' | 'planned' | 'stuck' | 'blocked'
  travelBefore: Record<Direction, number>
  travelAfter: Record<Direction, number>
  reason?: string
}
export type StuckPoint = { index: number; beatId: string; label: string; phrase: string; reason: string; travel: Record<Direction, number> }
export type LegatoPlan = {
  beats: PlannedBeat[]
  travel: Record<Direction, number>
  playedTravel: Record<Direction, number>
  resumeIndex: number
  stuck?: StuckPoint
}

export type State = { items: Item[]; runs: Snapshot[]; handoffs: Handoff[]; role: Role; legato: LegatoProgress }
