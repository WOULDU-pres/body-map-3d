import type { RankedMuscle, Side, StretchId } from '../types'
import { STRETCHES } from '../data/stretches'

export const SIDE_KO: Record<Side, string> = { L: '왼쪽', R: '오른쪽' }
const ALL = Object.keys(STRETCHES) as StretchId[]

/** 칠한 곳 아래 근육과 많이 겹치는 동작부터 늘어놓는다. */
export function matchStretches(ranked: RankedMuscle[]) {
  return ALL
    .map((id) => {
      const hits = ranked.filter((r) => STRETCHES[id].targets.includes(r.id))
      return { id, score: hits.reduce((sum, r) => sum + r.score, 0), side: hits[0]?.side ?? null }
    })
    .sort((a, b) => b.score - a.score)
}
