import { Component, lazy, Suspense, type ReactNode } from 'react'
import { useStore, type CameraPreset } from '../store'
import { APP_NAME, APP_TAGLINE } from './brand'
import { BrandMark } from './icons'

const Scene = lazy(() => import('../scene/Scene').then((m) => ({ default: m.Scene })))
const VIEWS: [CameraPreset, string][] = [['front', '앞'], ['back', '뒤'], ['left', '왼쪽'], ['right', '오른쪽']]

const webgl = (() => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return Boolean(gl)
  } catch { return false }
})()

function Failure({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="stage-message" role="alert">
      <h2>{title}</h2>
      <p>{children}</p>
      <button type="button" className="secondary" onClick={() => location.reload()}>다시 불러오기</button>
    </div>
  )
}
const loadFailure = <Failure title="인체 모델 불러오기 실패">인터넷 연결을 확인하고 다시 불러와 주세요. 스트레칭 설명은 그대로 볼 수 있습니다.</Failure>

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? loadFailure : this.props.children }
}

export function Stage({ metaFailed, hint }: { metaFailed: boolean; hint: boolean }) {
  const { modelReady, camera, turned, mode, set } = useStore()
  const broken = !webgl || metaFailed
  return (
    <section className="stage" aria-label="3D 인체">
      <header className="brand">
        <BrandMark />
        <div><h1>{APP_NAME}</h1><p data-show={mode === 'paint' || broken}>{APP_TAGLINE[0]}<br />{APP_TAGLINE[1]}</p></div>
      </header>

      {!webgl && <Failure title="3D 화면을 열 수 없음">이 브라우저에서 WebGL이 꺼져 있습니다. 하드웨어 가속을 켜거나 다른 브라우저로 열어 주세요. 스트레칭 설명은 그대로 볼 수 있습니다.</Failure>}
      {webgl && metaFailed && loadFailure}
      {!broken && (
        <SceneBoundary>
          <div className="scene" data-ready={modelReady}><Suspense fallback={null}><Scene /></Suspense></div>
          <div className="loading" role="status" data-done={modelReady}>
            {!modelReady && <><svg viewBox="0 0 120 90" fill="none" aria-hidden="true"><path pathLength="1" d="M4 86c3-26 40-20 40-42 0-6-8-12-8-24C36 8 46 3 60 3s24 5 24 17c0 12-8 18-8 24 0 22 37 16 40 42" /></svg><span>인체 모델을 불러오고 있습니다</span></>}
          </div>
          {modelReady && <>
            <p className="hint" data-show={hint && mode === 'paint'}>아픈 곳은 문질러 칠하고, 빈 곳은 끌어서 돌려 보세요</p>
            <div className="views" role="group" aria-label="보는 방향">
              {VIEWS.map(([preset, name]) => (
                <button key={preset} type="button" aria-pressed={!turned && camera.preset === preset}
                  onClick={() => set({ camera: { preset, nonce: camera.nonce + 1 } })}>{name}</button>
              ))}
            </div>
          </>}
        </SceneBoundary>
      )}
    </section>
  )
}
