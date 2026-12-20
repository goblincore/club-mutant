import { useId } from 'react'

// Lowercase letters drawn as inflated glass tubes: a dark rim, a bright body, and a glint.
// The second "o" holds a play button; the letters bounce slightly off the baseline.
const LETTERS = [
  { turn: -7, lift: 0, shapes: <><path d="M12 3v19q0 5 5 5h2" /><path d="M4 11h14" /></> },
  { turn: 0, lift: 2, shapes: <circle cx="35" cy="19" r="9.5" /> },
  { turn: 6, lift: -1, shapes: <circle cx="61" cy="19" r="9.5" /> },
  { turn: -4, lift: 1, shapes: <><path d="M80 2v26" /><circle cx="91" cy="19" r="9.5" /></> },
  { turn: 7, lift: 0, shapes: <path d="M121 11c-2-5-8-7-12-4s-3 8 2 9 9 3 7 8-9 5-14 0" /> },
]

export function ToobsWordmark() {
  const id = useId()
  const stroke = (props: object) => ({ fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, ...props })
  return <strong className="app-wordmark tt-wordmark">
    <span className="tt-wordmark-text">Toobs</span>
    <svg viewBox="0 0 132 44" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-body`} gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="32">
          <stop offset="0" stopColor="#efffc9" /><stop offset=".4" stopColor="#b6ff62" /><stop offset=".7" stopColor="#5fbf2c" /><stop offset="1" stopColor="#8fe04e" />
        </linearGradient>
      </defs>
      {LETTERS.map(({ turn, lift, shapes }, index) => (
        <g key={index} transform={`translate(0 ${lift + 3}) rotate(${turn} ${[10, 35, 61, 85, 112][index]} 18)`}>
          <g {...stroke({ stroke: '#16380d', strokeWidth: 10.5 })}>{shapes}</g>
          <g {...stroke({ stroke: `url(#${id}-body)`, strokeWidth: 7 })}>{shapes}</g>
          <g {...stroke({ stroke: '#ffffff', strokeWidth: 1.5, opacity: .85, pathLength: 100, strokeDasharray: '22 78', strokeDashoffset: -52 })} transform="translate(-1.4 -1.6)">{shapes}</g>
        </g>
      ))}
      <path d="M57 14.5 66 19l-9 4.5Z" fill="#f2ffd9" stroke="#16380d" strokeWidth="1.2" strokeLinejoin="round" transform="translate(0 4) rotate(6 61 19)" />
    </svg>
  </strong>
}
