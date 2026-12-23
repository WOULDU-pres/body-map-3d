export type Side = 'L' | 'R'
export type Vec3 = [number, number, number]
/** GLB 노드 이름은 `${MuscleId}_${Side}` */
export type MuscleId =
  | 'trapezius' | 'levator_scapulae' | 'sternocleidomastoid' | 'splenius_capitis'
  | 'semispinalis_capitis' | 'scalenes' | 'rhomboids' | 'supraspinatus'
  | 'infraspinatus' | 'deltoid' | 'pectoralis_major'
export type MuscleKey = `${MuscleId}_${Side}`
export type StretchId = 'side_bend' | 'diagonal_nod' | 'chin_tuck'
export type ViewMode = 'paint' | 'muscle' | 'stretch'
export interface Muscle {
  id: MuscleId; ko: string; latin: string
  /** 한두 문장, 일반인용 */
  role: string
  /** 이 부위가 뻐근해지기 쉬운 생활 습관 */
  habit: string
  stretches: StretchId[]
  sources: { title: string; url: string }[]
}
export interface Stretch {
  id: StretchId; ko: string; summary: string
  steps: string[]; caution: string
  holdSeconds: number; reps: number
  /** 좌우가 있는 동작인지 */
  sided: boolean
  targets: MuscleId[]
  sources: { title: string; url: string }[]
}
/** 칠해진 피부 표면의 표본. w는 강도 0~1 */
export interface PaintSample { p: Vec3; w: number }
export interface RankedMuscle { key: MuscleKey; id: MuscleId; side: Side; score: number }
/** public/models/meta.json */
export interface ModelMeta {
  pivotLow: Vec3   // C7 중심. 원점이므로 [0,0,0]
  pivotHigh: Vec3  // 머리뼈와 C1 사이 중심
  bounds: { min: Vec3; max: Vec3 }
  /** 근육별 표면 표본 약 200개씩 */
  samples: Record<string, Vec3[]>
}
