// lib/NodeIcon.jsx — 시나리오 노드 종류별 선 아이콘(이모지 대체, currentColor, 장식용이라 aria-hidden)
const PATHS = {
  VISUAL_LAUNCH: <><rect x="7" y="2.5" width="10" height="19" rx="2" /><path d="M11 18.5h2" /></>,
  SHOW_MENU: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  SHOW_CARD: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18" /></>,
  REQUEST_DOC: <><path d="M6 3h8l4 4v14H6z" /><path d="M9 12h6M9 16h6" /></>,
  RAG_ANSWER: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" /><path d="M8 8h8" /></>,
  CHANNEL_SWITCH: <><path d="M4 8h14l-3-3M20 16H6l3 3" /></>,
  HOURS_BRANCH: <><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></>,
  END: <><circle cx="12" cy="12" r="8" /><rect x="9" y="9" width="6" height="6" rx="1" /></>,
};
const FALLBACK = <circle cx="12" cy="12" r="3" />;

export default function NodeIcon({ type, size = 16 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: '0 0 auto', verticalAlign: 'middle' }}>
      {PATHS[type] || FALLBACK}
    </svg>
  );
}
