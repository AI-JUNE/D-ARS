// 콘솔 상단바 이동 경로(DS 2단계). 사이드바 묶음 이름을 그대로 쓰고, 구분은 화면 쪽 CSS 가 그린다.
const GROUP_BY_PATH = {
  '/dashboard': '운영',
  '/sessions': '운영',
  '/history': '운영',
  '/stats': '운영',
  '/report': '운영',
  '/notifications': '운영',
  '/scenarios': '콘텐츠',
  '/templates': '콘텐츠',
  '/launcher': '콘텐츠',
  '/docs': '콘텐츠',
  '/ums': '발송',
  '/admin/audit': '관리',
  '/help': '지원',
};

// 이동 경로 항목 배열을 돌려준다. 첫 항목은 서비스 이름, 마지막은 현재 화면이다.
export function breadcrumbItems(path, title) {
  const items = ['D-ARS'];
  const group = GROUP_BY_PATH[path];
  if (group) items.push(group);
  if (title) items.push(title);
  return items;
}
