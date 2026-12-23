import type { StretchId, ViewMode } from '../types'
import { useStore } from '../store'
import { matchStretches } from './labels'

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function chooseStretch(id: StretchId) {
  const { ranked, stretchSide, camera, set } = useStore.getState()
  const side = matchStretches(ranked).find((m) => m.id === id)?.side ?? ranked[0]?.side ?? stretchSide
  // 턱 당기기는 앞뒤 움직임이라 옆에서, 나머지는 뒤에서 보여 준다.
  const preset = id === 'chin_tuck' ? 'right' : 'back'
  set({
    stretch: id, stretchSide: side, playing: !prefersReducedMotion(),
    camera: { preset, nonce: camera.nonce + 1 },
  })
}

export function goTo(mode: ViewMode, stretch?: StretchId) {
  const { ranked, selected, set } = useStore.getState()
  if (mode === 'stretch') {
    set({ mode })
    chooseStretch(stretch ?? matchStretches(ranked)[0].id)
    return
  }
  const keep = ranked.some((r) => r.key === selected)
  set({
    mode, stretch: null, playing: false,
    // 점수가 비슷한 근육이 많아 하나만 골라 두지 않고 상위 근육을 함께 보여 준다.
    ...(keep ? {} : { selected: null }),
  })
}
