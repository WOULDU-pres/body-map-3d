import type { CameraPreset } from '../store'
import type { Side, Vec3 } from '../types'

export interface Spot {
  id: string; ko: string
  /** 왼쪽 좌표. 오른쪽은 x를 뒤집는다. scripts/check/analyze.test.ts의 spots와 같다. */
  at: Vec3
  /** side면 칠한 쪽 옆에서 본다 */
  view: Extract<CameraPreset, 'front' | 'back'> | 'side'
}

export const SPOTS: Spot[] = [
  { id: 'neck_side', ko: '목 옆', at: [0.055, 0.05, 0], view: 'side' },
  { id: 'neck_back', ko: '목 뒤', at: [0.025, 0.06, -0.07], view: 'back' },
  { id: 'shoulder_top', ko: '어깨 위', at: [0.09, 0.02, -0.03], view: 'back' },
  { id: 'scapula_inner', ko: '어깨뼈 안쪽', at: [0.05, -0.09, -0.11], view: 'back' },
  { id: 'shoulder_outer', ko: '어깨 바깥', at: [0.22, -0.09, -0.01], view: 'side' },
  { id: 'chest', ko: '가슴', at: [0.09, -0.13, 0.12], view: 'front' },
]

export const spotPoint = ({ at: [x, y, z] }: Spot, side: Side): Vec3 => [side === 'L' ? x : -x, y, z]
export const spotView = ({ view }: Spot, side: Side): CameraPreset =>
  view === 'side' ? (side === 'L' ? 'left' : 'right') : view
