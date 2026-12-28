import { hasDB, sql, load, dbUnavailable } from '@/lib/db';
import { demoSessions } from '@/lib/demo';
export const dynamic = 'force-dynamic';

// SSE 실시간 세션 동기. WebSocket 대신 서버-센트 이벤트로 진행 세션 스냅샷을 주기적으로 push.
// Vercel 서버리스 수명 한계를 고려해 ~25초 후 스스로 종료 → EventSource가 자동 재연결(무한 실시간 유지).
//
// D13: DB 가 설정된 채 오류면 견본 세션 6건을 보내지 않는다.
//   - 처음 조회가 실패하면 스트림을 열지 않고 503 → 화면은 EventSource 오류로 폴링(/api/sessions)으로 넘어가 오류 띠를 띄운다.
//   - 도중에 실패하면 견본 대신 스트림을 닫는다(다시 붙을 때 503 이면 같은 길).
// 반환: 세션 배열, 또는 DB 오류면 null.
async function snapshot() {
  const r = await load(() => sql`select id,phone,scenario,step,node,elapsed,status
    from visual_sessions where status='진행' order by started_at desc limit 20`);
  if (!r.ok) return null;
  // D14: DB 가 있으면 0건은 빈 배열(견본 6건은 DB 가 없는 체험 상태만).
  return hasDB ? (r.value || []) : demoSessions(6);
}
export async function GET() {
  const first = await snapshot();
  if (!first) return dbUnavailable();
  const encoder = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event, data) =>
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      send('ready', { db: hasDB ? 'connected' : 'demo-fallback', ts: new Date().toISOString() });
      for (let tick = 0; tick < 12 && !closed; tick++) {
        try {
          const rows = tick === 0 ? first : await snapshot();
          if (!rows) break; // DB 오류: 견본으로 덮지 않고 닫는다
          send('sessions', rows);
        } catch { break; }
        await new Promise((r) => setTimeout(r, 2000));
      }
      if (!closed) { try { controller.close(); } catch {} }
    },
    cancel() { closed = true; },
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
