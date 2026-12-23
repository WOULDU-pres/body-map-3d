import type { ReactNode } from 'react'

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
  )
}
export const EraserIcon = () => <Icon><path d="M9 19 4 14l9.500-9.500 6 6L11 19H9ZM8.500 9.500l6 6M13 19h7" /></Icon>
export const UndoIcon = () => <Icon><path d="M8 5 4 9l4 4M4.500 9H14a5 5 0 0 1 0 10H9" /></Icon>
export const ClearIcon = () => <Icon><path d="M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7M10.500 11v5M13.500 11v5" /></Icon>
export const ArrowIcon = () => <Icon><path d="M4 12h15M13.500 6.500 19 12l-5.500 5.500" /></Icon>
export const ChevronIcon = () => <Icon><path d="m7 10 5 5 5-5" /></Icon>
export const PlayIcon = () => <Icon><path d="M8 5.500v13l10.500-6.500Z" fill="currentColor" /></Icon>
export const PauseIcon = () => <Icon><path d="M9 6v12M15 6v12" strokeWidth="3" /></Icon>

/** 색연필로 그은 자국. 강도가 셀수록 촘촘하고 굵다. */
export function PencilMark({ level }: { level: 1 | 2 | 3 }) {
  const d = {
    1: 'M8 21 20 9M20 23 34 9M34 23 46 11',
    2: 'M7 20 18 8 15 24 30 8 27 24 42 8 38 23 48 12',
    3: 'M6 19 14 8 11 24 21 7 18 25 28 7 25 25 35 7 32 25 42 8 39 24 48 11M9 13l36-1M9 20l37-1',
  }[level]
  return (
    <svg className={`mark mark-${level}`} viewBox="0 0 54 32" fill="none" stroke="currentColor"
      strokeWidth={[2, 3, 4][level - 1]} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
  )
}

export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4v7c0 4-8 4.500-9 13M20 4v7c0 4 8 4.500 9 13" stroke="currentColor" strokeWidth="2.600" />
      <path d="m14 26 5-9M20 27l4-7" stroke="var(--accent)" strokeWidth="3.4" />
    </svg>
  )
}
