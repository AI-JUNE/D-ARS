import { hasDB, sql, attempt, dbUnavailable } from '@/lib/db';
import { demoScenarios } from '@/lib/demo';
import { guardWrite } from '@/lib/auth';
import { notFound, fail } from '@/lib/apiError';
import { consume, ipKey } from '@/lib/apiLimits';
import { readJson, badRequest, clampStr, clampNodes } from '@/lib/validate';
import { scenarioSaveIssues, saveBlockMessage, readBaseVersion, CONFLICT_MESSAGE } from '@/lib/scenarioSave';
export const dynamic = 'force-dynamic';

export async function GET(_req, props) {
  const params = await props.params;
  if (!hasDB) return Response.json(demoScenarios.find(s=>s.id===params.id) || {});
  // D13: DB 오류를 견본 시나리오로 덮지 않는다 → 503. 없는 번호는 종전처럼 빈 객체.
  const r = await attempt(async () => (await sql`select * from scenarios where id=${params.id}`)[0]);
  if (!r.ok) return dbUnavailable();
  return Response.json(r.value || {});
}
export async function PUT(req, props) {
  const over = consume('write', ipKey(req));
  if (over) return over;
  const params = await props.params;
  const denied = await guardWrite(req, 'operator');
  if (denied) return denied;
  // 입력검증(상용 하드닝): 깨진 본문은 500 이 아니라 400 으로 정규화하고, 값은 POST 와 같은 규칙으로 클램핑.
  // 지정하지 않은 필드는 null → coalesce 로 기존 값 유지(부분 수정 하위호환).
  const b = await readJson(req);
  if (!b) return badRequest('invalid json');
  // D28: 정리 단계가 값을 다른 시각으로 바꿔 저장할 입력(빈 종료 시각, 점심 한 칸만 등)은 400.
  const blocked = saveBlockMessage(scenarioSaveIssues(b.nodes));
  if (blocked) return badRequest(blocked);
  // D35: 화면이 연 판 번호. 그 사이 다른 사람이 저장했으면 409(덮어쓰지 않음). 보내지 않으면 종전처럼 저장.
  const bv = readBaseVersion(b.base_version);
  if (!bv.ok) return badRequest('base_version 은 0 이상의 정수여야 합니다.');
  const base = bv.value;
  const name = b.name == null ? null : clampStr(b.name, 120);
  const type = b.type == null ? null : clampStr(b.type, 40);
  const status = b.status == null ? null : clampStr(b.status, 20);
  const nodes = b.nodes == null ? null : clampNodes(b.nodes);   // 배열이 아니면 null → 기존 노드 유지
  const updatedBy = clampStr(b.updated_by, 60) || '운영 관리자';
  if (!hasDB) {
    // 체험 상태: 저장하지 않는다. 화면이 이 창에서만 겹쳐 보이도록 DB 가 있을 때와 같은 칸을 채워 준다(lib/demoKeep).
    const old = demoScenarios.find((s) => s.id === params.id) || {};
    return Response.json({
      id: params.id, name: name ?? old.name, type: type ?? old.type, status: status ?? old.status, nodes: nodes ?? old.nodes ?? [],
      version: (base ?? old.version ?? 0) + 1, updated_by: updatedBy, updated_at: new Date().toISOString(), updated: true, demo: true,
    });
  }
  // D9: DB 오류를 { updated:true } 로 덮지 않는다 → 503(화면은 오류를 알리고 편집 내용을 남긴다), 없는 번호는 404.
  const r = await attempt(async () => (await sql`update scenarios set
    name=coalesce(${name}, name), type=coalesce(${type}, type), status=coalesce(${status}, status),
    nodes=coalesce(${nodes ? JSON.stringify(nodes) : null}, nodes),
    version=version+1, updated_by=${updatedBy}, updated_at=now()
    where id=${params.id} and (${base}::int is null or version = ${base}::int) returning *`)[0]);
  if (!r.ok) return dbUnavailable();
  if (!r.value) {
    if (base === null) return notFound('scenario not found');
    // 저장은 이미 막혔다. 없는 번호인지, 판이 바뀐 것인지만 가른다(이 조회는 저장과 무관).
    const ex = await attempt(async () => (await sql`select version from scenarios where id=${params.id}`)[0]);
    if (!ex.ok) return dbUnavailable();
    if (!ex.value) return notFound('scenario not found');
    return fail(CONFLICT_MESSAGE, 409, { code: 'VERSION_CONFLICT', current_version: ex.value.version ?? null, base_version: base });
  }
  return Response.json(r.value);
}
export async function DELETE(req, props) {
  const over = consume('write', ipKey(req));
  if (over) return over;
  const params = await props.params;
  const denied = await guardWrite(req, 'admin');   // 삭제는 admin 이상
  if (denied) return denied;
  if (!hasDB) return Response.json({ ok: true });
  // 다시 봄(D9): 삭제도 DB 오류를 ok:true 로 덮지 않는다(새로 고침하면 되살아나는 시나리오 방지) → 503.
  // 이미 없는 번호는 지우려던 결과와 같으므로 종전처럼 ok:true(두 번 눌러도 오류가 아님).
  const r = await attempt(() => sql`delete from scenarios where id=${params.id}`);
  if (!r.ok) return dbUnavailable();
  return Response.json({ ok: true });
}
