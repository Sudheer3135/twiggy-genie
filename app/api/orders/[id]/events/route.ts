import { requireUser } from "@/src/backend/auth/requireUser.ts";
import { msToNextStage, trackOrder } from "@/src/backend/commerce/orders.ts";
import { errorResponse } from "@/src/backend/http.ts";
import { limitUser } from "@/src/backend/rateLimit.ts";

export const dynamic = "force-dynamic";

// Live tracking as server-sent events. Each reply holds the current status, says when to come back ("retry") and closes.
// The browser's EventSource reconnects by itself and sends the last status it saw. A stream kept open for the whole
// delivery would do the same job, but it would use up the free compute hours and break at Amplify's 60 second limit.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const user = await requireUser(request);
    await limitUser(user.id);
    const order = await trackOrder(user.id, (await params).id);
    const seen = request.headers.get("last-event-id") === order.status;
    const wait = msToNextStage(order.timeline[0]!.at, order.status, Date.now());
    if (seen && wait === null) return new Response(null, { status: 204 }); // tells EventSource to stop
    const event = seen ? "" : `id: ${order.status}\ndata: ${JSON.stringify(order)}\n`;
    return new Response(`retry: ${wait ?? 1000}\n${event}\n`, { headers: {
      "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no",
    } });
  } catch (error) {
    return errorResponse(error);
  }
}
