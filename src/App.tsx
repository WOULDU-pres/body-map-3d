import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { analyze } from './lib/analyze'
import { useStore } from './store'
import type { ModelMeta, ViewMode } from './types'
import { goTo } from './ui/actions'
import { APP_NAME } from './ui/brand'
import { MusclePanel } from './ui/MusclePanel'
import { BRUSH_MAX, BRUSH_MIN, PaintPanel } from './ui/PaintPanel'
import { Stage } from './ui/Stage'
import { StretchPanel } from './ui/StretchPanel'

const MODES: [ViewMode, string][] = [['paint', '칠하기'], ['muscle', '근육 보기'], ['stretch', '스트레칭']]

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const { mode, undoNonce, erasing, brush, set } = useStore.getState()
      if (mode !== 'paint' || e.altKey || e.shiftKey) return
      if (e.ctrlKey || e.metaKey) {
        if (e.code === 'KeyZ') { e.preventDefault(); set({ undoNonce: undoNonce + 1 }) }
        return
      }
      // 한글 입력 상태에서도 되도록 글자 대신 자판 위치로 본다.
      const digit = /^(?:Digit|Numpad)([123])$/.exec(e.code)
      if (digit) set({ level: Number(digit[1]) as 1 | 2 | 3, erasing: false })
      else if (e.code === 'KeyE') set({ erasing: !erasing })
      else if (e.code === 'BracketLeft') set({ brush: Math.max(BRUSH_MIN, brush - 0.004) })
      else if (e.code === 'BracketRight') set({ brush: Math.min(BRUSH_MAX, brush + 0.004) })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

export function App() {
  const mode = useStore((s) => s.mode)
  const samples = useStore((s) => s.samples)
  const [meta, setMeta] = useState<ModelMeta | null>(null)
  const [metaFailed, setMetaFailed] = useState(false)
  const [touched, setTouched] = useState(false)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => { document.title = APP_NAME }, [])
  useEffect(() => {
    const abort = new AbortController()
    fetch(`${import.meta.env.BASE_URL}models/meta.json`, { signal: abort.signal })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then((m: ModelMeta) => setMeta(m))
      .catch(() => { if (!abort.signal.aborted) setMetaFailed(true) })
    return () => abort.abort()
  }, [])
  useEffect(() => {
    if (samples.length) setTouched(true)
    if (meta) useStore.getState().set({ ranked: analyze(samples, meta) })
  }, [samples, meta])
  useEffect(() => {
    panel.current?.scrollTo(0, 0)
    // 패널 안 버튼으로 넘어오면 누른 버튼이 사라지므로 새 탭으로 포커스를 옮긴다.
    if (useStore.getState().modelReady && document.activeElement === document.body) {
      document.getElementById(`tab-${mode}`)?.focus({ preventScroll: true })
    }
  }, [mode])
  useShortcuts()

  const onTabKey = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const next = MODES[(MODES.findIndex(([m]) => m === mode) + step + MODES.length) % MODES.length][0]
    goTo(next)
    document.getElementById(`tab-${next}`)?.focus()
  }

  return (
    <div className="app">
      <Stage metaFailed={metaFailed} hint={!touched} />
      <main className="panel">
        <div className="tabs" role="tablist" aria-label="단계" onKeyDown={onTabKey}>
          {MODES.map(([id, name]) => (
            <button key={id} id={`tab-${id}`} type="button" role="tab" aria-selected={mode === id}
              aria-controls="panel" tabIndex={mode === id ? 0 : -1} onClick={() => goTo(id)}>{name}</button>
          ))}
        </div>
        <div className="panel-scroll" ref={panel}>
          <div className="panel-body" id="panel" role="tabpanel" aria-labelledby={`tab-${mode}`} key={mode}>
            {mode === 'paint' && <PaintPanel />}
            {mode === 'muscle' && <MusclePanel />}
            {mode === 'stretch' && <StretchPanel />}
          </div>
          <footer className="foot">
            <p>기록은 이 브라우저 안에서만 쓰이고 저장하거나 보내지 않습니다.</p>
            <p>운동과 교육용 안내이며 의료 조언을 대신하지 않습니다.</p>
            <p><span lang="en"><a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html" target="_blank" rel="noreferrer">BodyParts3D</a>, © The Database Center for Life Science licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC Attribution 4.0 International</a></span></p>
            <p>변경 사항: 부위 추출, 자르기, 단순화</p>
          </footer>
        </div>
      </main>
    </div>
  )
}
