import { create } from 'zustand'
import type { MuscleKey, PaintSample, RankedMuscle, Side, StretchId, Vec3, ViewMode } from './types'
export type CameraPreset = 'front' | 'back' | 'left' | 'right'
interface S {
  mode: ViewMode
  /** 칠할 강도 1 약함, 2 보통, 3 심함 */
  level: 1 | 2 | 3
  brush: number            // 반지름(m)
  erasing: boolean
  samples: PaintSample[]   // 한 획이 끝날 때 scene이 갱신
  ranked: RankedMuscle[]   // samples가 바뀌면 App이 analyze()로 갱신
  selected: MuscleKey | null
  stretch: StretchId | null
  stretchSide: Side        // 늘어나는 쪽
  playing: boolean
  camera: { preset: CameraPreset; nonce: number }
  clearNonce: number       // 늘어나면 scene이 칠을 모두 지움
  undoNonce: number        // 늘어나면 scene이 마지막 획을 되돌림
  /** nonce가 늘어나면 scene이 at에서 가장 가까운 피부를 한 획으로 칠함 */
  spot: { at: Vec3; radius: number; level: 1 | 2 | 3; nonce: number } | null
  undoCount: number        // 되돌릴 수 있는 획 수. scene이 갱신
  turned: boolean          // 손으로 돌려 camera.preset 방향에서 벗어났는지. scene이 갱신
  modelReady: boolean
  set: (p: Partial<Omit<S, 'set'>>) => void
}
export const useStore = create<S>((set) => ({
  mode: 'paint', level: 2, brush: 0.022, erasing: false, samples: [], ranked: [],
  selected: null, stretch: null, stretchSide: 'R', playing: false,
  camera: { preset: 'back', nonce: 0 }, clearNonce: 0, undoNonce: 0, spot: null, undoCount: 0, turned: false, modelReady: false,
  set: (p) => set(p),
}))
