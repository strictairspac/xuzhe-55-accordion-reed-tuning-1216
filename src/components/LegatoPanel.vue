<script setup lang="ts">
import { computed, ref } from 'vue'
import { directions, planLegato, priorityLabel, qualityLabel, statusLabel } from '../domain/legato'
import type { Direction, FitQuality, PlannedBeat, ScoreBeat } from '../core/types'
import { numberLabel } from '../core/workspace'
import { useWorkspace, workspace } from '../store'

const app = useWorkspace()
const error = ref('')
const progress = computed(() => app.state.legato)
const plan = computed(() => planLegato(progress.value))
const resumeIndex = computed(() => progress.value.played.length)
const next = computed(() => plan.value.beats.find(beat => beat.index === resumeIndex.value && beat.status !== 'played'))
const isStuckHere = computed(() => next.value?.status === 'stuck' || next.value?.status === 'blocked')
const attempt = computed(() => progress.value.attempt)
const attemptBeat = computed(() => plan.value.beats.find(beat => beat.beatId === attempt.value?.beatId))
const remaining = computed(() => plan.value.playedTravel)
const editable = computed(() => app.state.role !== 'reader')

function readingQuality(beat: ScoreBeat, direction: Direction): FitQuality | 'none' {
  return beat.readings.find(reading => reading.direction === direction)?.quality ?? 'none'
}
function changeReading(beatId: string, direction: Direction, value: string) {
  error.value = ''
  if (value === 'none') workspace.legato.clearReading(beatId, direction)
  else workspace.legato.setReading(beatId, direction, value as FitQuality)
}
function changeTravel(direction: Direction, raw: string) {
  error.value = ''
  const value = raw.trim() === '' ? 0 : Number(raw)
  if (!Number.isFinite(value) || value < 0) {
    error.value = '剩余行程须为不小于 0 的拍数。'
    return
  }
  workspace.legato.setTravel(direction, value)
}
function play() {
  error.value = workspace.legato.playNext()
}
function retry() {
  error.value = workspace.legato.playNext()
}
function reset() {
  error.value = ''
  workspace.legato.resetPlayed()
}

function beatTestId(beat: PlannedBeat) {
  return 'legato-beat-' + beat.index
}
</script>

<template>
  <section class="panel legato-panel" data-testid="legato-panel">
    <div class="legato-head">
      <div>
        <h2>连奏谱推拉</h2>
        <p>按谱序逐拍核对剩余行程；句内不换向，句间可换向。记拍失败不扣行程，重开从停拍处接着试。{{ priorityLabel }}</p>
      </div>
      <StatusPill :tone="plan.stuck ? 'warn' : resumeIndex < progress.score.length ? 'neutral' : 'good'">
        {{ plan.stuck ? '有卡点' : resumeIndex >= progress.score.length ? '全谱已奏' : '待奏 ' + (progress.score.length - resumeIndex) + ' 拍' }}
      </StatusPill>
    </div>

    <div class="legato-controls">
      <label class="field"><span>上一句收在</span>
        <span class="direction-static">{{ progress.previousDirection }} · 句间可换向</span>
      </label>
      <label v-for="direction in directions" :key="'travel-' + direction" class="field">
        <span>还能{{ direction }}的行程<small>拍</small></span>
        <input type="number" min="0" step="0.5" :value="progress.initialTravel[direction]"
          :disabled="!editable" :data-testid="'legato-travel-' + direction"
          @change="changeTravel(direction, ($event.target as HTMLInputElement).value)" />
      </label>
    </div>

    <div class="legato-score">
      <h3>可达标实测</h3>
      <table aria-label="连奏谱实测与标注">
        <thead><tr><th scope="col">谱序</th><th scope="col">乐句</th><th scope="col">音</th>
          <th v-for="direction in directions" :key="'head-' + direction" scope="col">{{ direction }}向实测</th>
          <th scope="col">标注</th><th scope="col">拍速</th><th scope="col">记拍前行程</th><th scope="col">记拍后行程</th><th scope="col">状态</th></tr>
        </thead>
        <tbody>
          <tr v-for="beat in plan.beats" :key="beat.beatId" :data-testid="beatTestId(beat)" :data-status="beat.status"
            :class="{ 'legato-stuck-row': beat.status === 'stuck' || beat.status === 'blocked' }">
            <th scope="row">{{ beat.index + 1 }}</th>
            <td>
              <input v-if="editable" class="phrase-input" :value="beat.phrase" aria-label="乐句名称"
                @change="workspace.legato.setPhraseName(beat.beatId, ($event.target as HTMLInputElement).value)" />
              <span v-else>{{ beat.phrase }}</span>
            </td>
            <td>{{ beat.label }}</td>
            <td v-for="direction in directions" :key="beat.beatId + direction">
              <select :value="readingQuality(progress.score[beat.index], direction)"
                :disabled="!editable" :aria-label="beat.label + ' ' + direction + '向实测'"
                @change="changeReading(beat.beatId, direction, ($event.target as HTMLSelectElement).value)">
                <option value="none">不可用</option>
                <option value="exact">贴准</option>
                <option value="tolerance">允差内</option>
              </select>
            </td>
            <td><span v-if="beat.direction" class="direction-tag" :data-direction="beat.direction">{{ beat.direction }}</span><span v-else>—</span></td>
            <td>{{ beat.status === 'played' ? qualityLabel(beat.quality!) : beat.direction && beat.quality ? qualityLabel(beat.quality) : '—' }}</td>
            <td class="travel-cell">{{ numberLabel(beat.travelBefore.推) }} / {{ numberLabel(beat.travelBefore.拉) }}</td>
            <td class="travel-cell">{{ numberLabel(beat.travelAfter.推) }} / {{ numberLabel(beat.travelAfter.拉) }}</td>
            <td><StatusPill :tone="beat.status === 'played' ? 'good' : beat.status === 'planned' ? 'neutral' : 'warn'">{{ statusLabel(beat.status) }}</StatusPill></td>
          </tr>
        </tbody>
      </table>
    </div>

    <p v-if="plan.stuck" class="legato-stuck" data-testid="legato-stuck">
      卡在第 {{ plan.stuck.index + 1 }} 拍「{{ plan.stuck.label }}」（{{ plan.stuck.phrase }}）：{{ plan.stuck.reason }}
      当时余量 {{ directions.map(direction => direction + ' ' + numberLabel(plan.stuck!.travel[direction]) + ' 拍').join('、') }}。
    </p>

    <div class="legato-summary">
      <span>{{ resumeIndex >= progress.score.length ? '续奏起点：全谱已奏完' : '续奏起点：第 ' + (resumeIndex + 1) + ' 拍' + (next ? '（' + next.label + '）' : '') }}</span>
      <span>剩余行程：推 {{ numberLabel(remaining.推) }} 拍 · 拉 {{ numberLabel(remaining.拉) }} 拍</span>
    </div>

    <div class="actions action-row">
      <AppButton primary :disabled="!editable || !next" data-testid="legato-play" @click="play">{{ next?.status === 'stuck' ? '试记卡住的拍' : '记下一拍' }}</AppButton>
      <AppButton v-if="attempt || isStuckHere" :disabled="!editable" data-testid="legato-retry" @click="retry">
        重试第 {{ (attemptBeat?.index ?? resumeIndex) + 1 }} 拍
      </AppButton>
      <AppButton :disabled="!editable || !progress.played.length" data-testid="legato-reset" @click="reset">退回已奏</AppButton>
    </div>

    <p v-if="attempt" class="feedback legato-retry-note" data-testid="legato-attempt" role="alert">
      第 {{ (attemptBeat?.index ?? resumeIndex) + 1 }} 拍记拍失败：{{ attempt.error.replace(/。$/, '') }}，行程未扣，仍在停拍处；
      刷新或重开也会从这一拍接着试。
    </p>
    <p v-if="error && !attempt" class="feedback" role="alert">{{ error }}</p>
    <p v-if="!next && !plan.stuck && resumeIndex >= progress.score.length" class="legato-done">全谱 {{ progress.score.length }} 拍均已记拍，原指法保留在已奏列。</p>
  </section>
</template>
