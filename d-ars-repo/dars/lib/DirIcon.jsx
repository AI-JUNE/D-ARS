// lib/DirIcon.jsx — 증감, 정렬 방향 표시용 선 아이콘(▲, ▼ 문자 대체). 장식이므로 aria-hidden.
export default function DirIcon({ dir = 'up', size = 10 }) {
  const d = dir === 'down' ? 'M2 4l3 3 3-3' : 'M2 6l3-3 3 3';
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ flex: '0 0 auto', verticalAlign: 'middle' }}>
      <path d={d} />
    </svg>
  );
}
