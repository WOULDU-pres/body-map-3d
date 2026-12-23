import { MUSCLES } from '../data/muscles'
import { STRETCHES } from '../data/stretches'
import { useStore } from '../store'
import { chooseStretch } from './actions'
import { PauseIcon, PlayIcon } from './icons'
import { matchStretches, SIDE_KO } from './labels'
import { Sources } from './Sources'

export function StretchPanel() {
  const { ranked, stretch, stretchSide, playing, set } = useStore()
  const current = stretch ? STRETCHES[stretch] : null
  const matches = matchStretches(ranked)
  const noMatch = ranked.length > 0 && matches.every((m) => m.score === 0)
  return (
    <div>
      {noMatch && <p className="no-match">칠한 곳에 맞는 동작은 아직 준비하지 않아 전체 동작을 보여 드립니다.</p>}
      <fieldset className="choices">
        <legend className="sr-only">스트레칭 고르기</legend>
        {matches.map(({ id, score }) => (
          <label key={id} className="choice">
            <input type="radio" name="stretch" checked={stretch === id} onChange={() => chooseStretch(id)} />
            <span className="name">{STRETCHES[id].ko}</span>
            {score > 0 && <span className="related">칠한 곳과 관련</span>}
          </label>
        ))}
      </fieldset>

      {current && <div className="stretch" key={current.id}>
        <div className="playback">
          <button type="button" className="primary" onClick={() => set({ playing: !playing })}>
            {playing ? <><PauseIcon />멈춤</> : <><PlayIcon />재생</>}
          </button>
          {current.sided && (
            <fieldset className="sides">
              <legend>늘어나는 쪽</legend>
              {(['L', 'R'] as const).map((side) => (
                <label key={side}>
                  <input type="radio" name="side" checked={stretchSide === side} onChange={() => set({ stretchSide: side })} />
                  <span>{SIDE_KO[side]}</span>
                </label>
              ))}
            </fieldset>
          )}
        </div>

        <p className="demo-note">시범은 짧게 줄여 보여 줍니다.</p>
        <p className="summary">{current.summary}</p>
        <dl className="dose">
          <div><dt>유지</dt><dd>{current.holdSeconds}<small>초</small></dd></div>
          <div><dt>반복</dt><dd>{current.reps}<small>회</small></dd></div>
          <div className="targets"><dt>늘어나는 근육</dt><dd>{current.targets.map((id) => MUSCLES[id].ko).join(', ')}</dd></div>
        </dl>
        <h3>따라 하기</h3>
        <ol className="steps">{current.steps.map((step) => <li key={step}>{step}</li>)}</ol>
        <h3>주의</h3>
        <p className="caution">{current.caution}</p>
        <Sources items={current.sources} />
      </div>}
    </div>
  )
}
