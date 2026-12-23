import { useEffect, useRef } from 'react'
import { MUSCLES } from '../data/muscles'
import { STRETCHES } from '../data/stretches'
import { useStore } from '../store'
import type { MuscleId, MuscleKey, Side } from '../types'
import { goTo, prefersReducedMotion } from './actions'
import { ArrowIcon, ChevronIcon } from './icons'
import { SIDE_KO } from './labels'
import { Sources } from './Sources'

/** 최고점(1)과 가까워 상위 근육으로 함께 강조할 점수 */
const TOP_SCORE = 0.8

/** 점수는 1위를 1로 둔 상대값이라 퍼센트로 읽어 주지 않는다 */
const closeness = (score: number) =>
  score >= 1 ? '가장 가까움' : score >= TOP_SCORE ? '가까움' : score >= 0.4 ? '중간' : '조금 떨어짐'

function Row({ muscleKey, score }: { muscleKey: MuscleKey; score: number | null }) {
  const open = useStore((s) => s.selected === muscleKey)
  const set = useStore((s) => s.set)
  const ref = useRef<HTMLLIElement>(null)
  const side = muscleKey.slice(-1) as Side
  const muscle = MUSCLES[muscleKey.slice(0, -2) as MuscleId]
  const percent = Math.round((score ?? 0) * 100)

  // 3D에서 근육을 눌렀을 때도 목록에서 바로 보이게 한다.
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [open])

  return (
    <li ref={ref} className="muscle" data-open={open} data-top={(score ?? 0) >= TOP_SCORE}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={`detail-${muscleKey}`}
          onClick={() => set({ selected: open ? null : muscleKey })}>
          <span className="side">{SIDE_KO[side]}</span>
          <span className="name">{muscle.ko}</span>
          <ChevronIcon />
          {score === null
            ? <span className="outside">칠한 곳에서 떨어져 있습니다</span>
            : <span className="bar" role="img" aria-label={`목록의 다른 근육과 비교한 거리: ${closeness(score)}`}><i style={{ width: `${percent}%` }} /></span>}
        </button>
      </h3>
      <div id={`detail-${muscleKey}`} className="detail" hidden={!open}>
        <p className="latin" lang="la">{muscle.latin}</p>
        <h4>하는 일</h4>
        <p>{muscle.role}</p>
        <h4>뻐근해지기 쉬운 습관</h4>
        <p>{muscle.habit}</p>
        <h4>관련 스트레칭</h4>
        {muscle.stretches.length === 0 ? <p>이 근육에 맞는 동작은 아직 준비하지 않았습니다.</p> : (
          <ul className="links">
            {muscle.stretches.map((id) => (
              <li key={id}><button type="button" onClick={() => {
                goTo('stretch', id)
                set({ stretchSide: side })
              }}>{STRETCHES[id].ko}<ArrowIcon /></button></li>
            ))}
          </ul>
        )}
        <Sources items={muscle.sources} />
      </div>
    </li>
  )
}

export function MusclePanel() {
  const { ranked, samples, selected } = useStore()
  const outside = selected && !ranked.some((r) => r.key === selected) ? selected : null
  return (
    <div>
      {ranked.length > 0 ? (
        <div className="list-head"><h2>칠한 곳 아래에 있는 근육</h2><span>막대는 칠한 곳과 가까운 정도를 서로 비교한 값</span></div>
      ) : (
        <div className="empty">
          <h2>{samples.length ? '해당하는 근육 없음' : '아직 칠한 곳 없음'}</h2>
          <p>{samples.length
            ? '칠한 곳 아래에는 이 앱이 다루는 목·어깨 근육이 없습니다. 목이나 어깨 쪽을 칠해 보세요.'
            : '목이나 어깨에서 아픈 곳을 먼저 칠해 주세요. 그 아래에 있는 근육을 보여 드립니다.'}</p>
          <button type="button" className="primary" onClick={() => goTo('paint')}>{samples.length ? '다시 칠하기' : '칠하러 가기'}<ArrowIcon /></button>
        </div>
      )}
      <ol className="muscles">
        {outside && <Row key={outside} muscleKey={outside} score={null} />}
        {ranked.map((r) => <Row key={r.key} muscleKey={r.key} score={r.score} />)}
      </ol>
    </div>
  )
}
