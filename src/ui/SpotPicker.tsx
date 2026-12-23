import { useState } from 'react'
import { SPOTS, spotPoint, spotView, type Spot } from '../data/spots'
import { useStore } from '../store'
import type { Side } from '../types'
import { ChevronIcon } from './icons'
import { SIDE_KO } from './labels'

/** 부드러운 가장자리를 빼고 지름 4cm쯤 칠해지는 크기 */
const SPOT_RADIUS = 0.028
const SIDES: Side[] = ['L', 'R']

export function SpotPicker() {
  const modelReady = useStore((s) => s.modelReady)
  const [done, setDone] = useState('')

  const pick = (spot: Spot, side: Side) => {
    const { spot: last, camera, level, set } = useStore.getState()
    set({
      erasing: false,
      spot: { at: spotPoint(spot, side), radius: SPOT_RADIUS, level, nonce: (last?.nonce ?? 0) + 1 },
      camera: { preset: spotView(spot, side), nonce: camera.nonce + 1 },
    })
    setDone(`${spot.ko} ${SIDE_KO[side]}을 칠했습니다`)
  }

  return (
    <details className="spots">
      <summary>부위로 고르기<ChevronIcon /></summary>
      <p id="spots-note">누르면 고른 아픈 정도로 칠합니다. 왼쪽과 오른쪽은 내 몸을 기준으로 합니다.</p>
      <ul aria-describedby="spots-note">
        {SPOTS.map((spot) => (
          <li key={spot.id}>
            <span>{spot.ko}</span>
            {SIDES.map((side) => (
              <button key={side} type="button" disabled={!modelReady} aria-label={`${spot.ko} ${SIDE_KO[side]} 칠하기`}
                onClick={() => pick(spot, side)}>{SIDE_KO[side]}</button>
            ))}
          </li>
        ))}
      </ul>
      <p className="sr-only" role="status">{done}</p>
    </details>
  )
}
