import { useRef, type CSSProperties } from 'react'
import { useStore } from '../store'
import { goTo } from './actions'
import { SpotPicker } from './SpotPicker'
import { ArrowIcon, ClearIcon, EraserIcon, PencilMark, UndoIcon } from './icons'

const LEVELS = [[1, '약함'], [2, '보통'], [3, '심함']] as const
export const BRUSH_MIN = 0.01
export const BRUSH_MAX = 0.04

export function PaintPanel() {
  const { level, brush, erasing, samples, undoNonce, undoCount, clearNonce, set } = useStore()
  const eraser = useRef<HTMLButtonElement>(null)
  const painted = samples.length > 0
  const ratio = (brush - BRUSH_MIN) / (BRUSH_MAX - BRUSH_MIN)
  return (
    <div className="paint">
      <fieldset className="levels">
        <legend>아픈 정도</legend>
        {LEVELS.map(([value, name]) => (
          <label key={value} className="level">
            <input type="radio" name="level" checked={!erasing && level === value}
              onChange={() => set({ level: value, erasing: false })} />
            <PencilMark level={value} />
            <span>{name}</span>
          </label>
        ))}
      </fieldset>

      <div className="brush">
        <label htmlFor="brush">브러시 크기</label>
        <input id="brush" type="range" min={BRUSH_MIN} max={BRUSH_MAX} step={0.002} value={brush}
          aria-valuetext={`반지름 ${(brush * 100).toFixed(1)}cm`} style={{ '--ratio': ratio } as CSSProperties}
          onChange={(e) => set({ brush: Number(e.target.value) })} />
        <span className={`brush-dot mark-${level}`} aria-hidden="true"><i style={{ width: 8 + ratio * 24, height: 8 + ratio * 24 }} /></span>
      </div>

      <div className="tools">
        <button ref={eraser} type="button" className="tool" aria-pressed={erasing} onClick={() => set({ erasing: !erasing })}><EraserIcon />지우개</button>
        <button type="button" className="tool" disabled={!undoCount} onClick={() => {
          if (undoCount === 1) eraser.current?.focus() // 곧 비활성이 되어 포커스를 잃는다
          set({ undoNonce: undoNonce + 1 })
        }}><UndoIcon />되돌리기</button>
        <button type="button" className="tool" disabled={!painted} onClick={() => {
          eraser.current?.focus()
          set({ clearNonce: clearNonce + 1, erasing: false })
        }}><ClearIcon />모두 지우기</button>
      </div>

      <SpotPicker />

      <button type="button" className="primary" disabled={!painted} onClick={() => goTo('muscle')}>
        {painted ? <>칠한 곳 아래 근육 보기<ArrowIcon /></> : '칠하면 근육을 볼 수 있습니다'}
      </button>
    </div>
  )
}
