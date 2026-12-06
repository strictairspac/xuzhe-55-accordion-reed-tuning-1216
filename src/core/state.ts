import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { initialProgress, planLegato, recordBeat, updateReading, dropReading, setTravel, setPhraseName } from '../domain/legato'
import { readState, writeState } from './storage'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import type { Direction, FitQuality, Item, Parameters, Role, Snapshot, State } from './types'

export function createWorkspace() {
  let current: State = readState() ?? { items: structuredClone(seedRecords), runs: [], handoffs: [], role: 'operator', legato: structuredClone(initialProgress) }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run: Snapshot = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario,
          parameters: { ...parameters },
          inputs: items.map(item => item.name + ' · ' + item.id),
          result: evaluate(items, parameters),
        }
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
    legato: {
      plan() {
        return planLegato(current.legato)
      },
      playNext(): string {
        if (current.role === 'reader') return '访客仅可查看已有结论。'
        const plan = planLegato(current.legato)
        const index = current.legato.played.length
        const target = plan.beats.find(row => row.index === index && row.status !== 'played')
        if (!target) {
          return plan.stuck ? `卡在第 ${plan.stuck.index + 1} 拍「${plan.stuck.label}」，先调整实测或行程。` : '谱中已无待奏拍。'
        }
        if (target.status !== 'planned') {
          const at = new Date().toISOString()
          const message = plan.stuck && plan.stuck.index === index
            ? `第 ${index + 1} 拍「${target.label}」走不通，${plan.stuck.reason}`
            : `第 ${index + 1} 拍「${target.label}」尚未排入可用指法。`
          commit({ ...current, legato: { ...current.legato, attempt: { beatId: target.beatId, at, error: message } } })
          return message
        }
        const outcome = recordBeat(current.legato, plan, target.beatId)
        if (outcome.error) {
          const at = new Date().toISOString()
          commit({ ...current, legato: { ...current.legato, attempt: { beatId: target.beatId, at, error: outcome.error } } })
          return outcome.error
        }
        const error = commit({ ...current, legato: outcome.progress ?? { ...current.legato, attempt: undefined } })
        return error || ''
      },
      replay(beatId: string): string {
        if (current.role === 'reader') return '访客仅可查看已有结论。'
        const plan = planLegato(current.legato)
        const outcome = recordBeat(current.legato, plan, beatId)
        if (outcome.error) {
          const at = new Date().toISOString()
          commit({ ...current, legato: { ...current.legato, attempt: { beatId, at, error: outcome.error } } })
          return outcome.error
        }
        if (!outcome.progress) return ''
        const cleared = outcome.progress.attempt ? { ...outcome.progress, attempt: undefined } : outcome.progress
        if (cleared === current.legato) return ''
        return commit({ ...current, legato: cleared })
      },
      setReading(beatId: string, direction: Direction, quality: FitQuality) {
        if (current.role === 'reader') return '访客仅可查看已有结论。'
        return commit({ ...current, legato: updateReading(current.legato, beatId, direction, quality) })
      },
      clearReading(beatId: string, direction: Direction) {
        if (current.role === 'reader') return '访客仅可查看已有结论。'
        return commit({ ...current, legato: dropReading(current.legato, beatId, direction) })
      },
      setTravel(direction: Direction, value: number) {
        if (current.role === 'reader') return '访客仅可查看已有结论。'
        return commit({ ...current, legato: setTravel(current.legato, direction, value) })
      },
      setPhraseName(beatId: string, phrase: string) {
        if (current.role === 'reader') return '访客仅可查看已有结论。'
        return commit({ ...current, legato: setPhraseName(current.legato, beatId, phrase) })
      },
      resetPlayed() {
        if (current.role === 'reader') return '访客仅可查看已有结论。'
        if (!current.legato.played.length) return '当前没有已奏拍可退。'
        return commit({ ...current, legato: { ...current.legato, played: [], attempt: undefined } })
      },
    },
  }
}

export const workspace = createWorkspace()
