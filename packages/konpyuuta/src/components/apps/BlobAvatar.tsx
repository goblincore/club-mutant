// A small pastel blob with a face, drawn from a seed so a person always gets the same one.
const COLORS = ['#ffc4dc', '#b8f0cf', '#d6ccff', '#ffeaa0', '#ffcfb0', '#bfe3ff', '#e0f5a8', '#ffb8b8']
const DEEP = ['#f08cb4', '#6fcf9a', '#a594f0', '#f0c860', '#f0a070', '#7ab8f0', '#b4dc68', '#f08c8c']
const BODIES = [
  'M24 5C36 4 44 13 43 25c-1 12-9 19-20 19S5 37 5 25C5 13 13 6 24 5Z',
  'M24 6C34 4 45 14 43 26c-2 11-10 17-20 17C12 43 4 35 5 24 6 13 14 7 24 6Z',
  'M25 5C37 6 43 15 43 26c0 11-8 17-19 17S5 36 5 25C5 14 14 4 25 5Z',
  'M24 4C34 4 42 11 43 23c1 12-7 21-19 21S4 36 5 24C6 12 14 4 24 4Z',
]

export function BlobAvatar({ seed = 'blob', className = '' }: { seed?: string; className?: string }) {
  const h = [...seed].reduce((sum, char) => (Math.imul(sum, 31) + char.codePointAt(0)!) >>> 0, 7)
  const color = h % COLORS.length, body = (h >>> 3) % BODIES.length, ears = (h >>> 5) % 4
  const eyes = (h >>> 7) % 3, mouth = (h >>> 9) % 3
  const fill = COLORS[color], deep = DEEP[color], ink = '#4a3560'
  return <svg className={`blob-avatar ${className}`} viewBox="0 0 48 48" aria-hidden="true">
    {ears === 0 && <><path d="M11 12 8 2l9 5Z" fill={fill} stroke={deep} strokeWidth="1.2" strokeLinejoin="round" /><path d="M37 12 40 2l-9 5Z" fill={fill} stroke={deep} strokeWidth="1.2" strokeLinejoin="round" /></>}
    {ears === 1 && <><circle cx="11" cy="9" r="5" fill={fill} stroke={deep} strokeWidth="1.2" /><circle cx="37" cy="9" r="5" fill={fill} stroke={deep} strokeWidth="1.2" /></>}
    {ears === 2 && <path d="M24 6c-1-5 3-6 7-4-1 3-3 5-7 4Z" fill="#8fdc9a" stroke="#4fae6a" strokeWidth="1.2" strokeLinejoin="round" />}
    <path d={BODIES[body]} fill={fill} stroke={deep} strokeWidth="1.4" strokeLinejoin="round" />
    <ellipse cx="15" cy="14" rx="6" ry="3" fill="#fff" opacity=".5" transform="rotate(-28 15 14)" />
    <ellipse cx="12.5" cy="29" rx="4" ry="2.6" fill="#ff8fb0" opacity=".55" />
    <ellipse cx="35.5" cy="29" rx="4" ry="2.6" fill="#ff8fb0" opacity=".55" />
    {eyes === 0 && <><circle cx="17" cy="24" r="2.6" fill={ink} /><circle cx="31" cy="24" r="2.6" fill={ink} /><circle cx="17.9" cy="23" r=".9" fill="#fff" /><circle cx="31.9" cy="23" r=".9" fill="#fff" /></>}
    {eyes === 1 && <><path d="M14 25c1-4 5-4 6 0M28 25c1-4 5-4 6 0" fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round" /></>}
    {eyes === 2 && <><ellipse cx="17" cy="24" rx="2.4" ry="3.2" fill={ink} /><ellipse cx="31" cy="24" rx="2.4" ry="3.2" fill={ink} /><circle cx="17.8" cy="22.6" r="1" fill="#fff" /><circle cx="31.8" cy="22.6" r="1" fill="#fff" /></>}
    {mouth === 0 && <path d="M20 31c2 3 6 3 8 0" fill="none" stroke={ink} strokeWidth="1.8" strokeLinecap="round" />}
    {mouth === 1 && <path d="M19 30c2 3 4 1 5 0 1 1 3 3 5 0" fill="none" stroke={ink} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
    {mouth === 2 && <ellipse cx="24" cy="32" rx="2.4" ry="2.8" fill="#e0607f" stroke={ink} strokeWidth="1.4" />}
  </svg>
}
