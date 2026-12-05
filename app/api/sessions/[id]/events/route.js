import { NextResponse } from "next/server";
import { publishSessionEvent, subscribeSessionEvents } from "@/lib/realtime";
import {
  extractAuthToken,
  getStore,
  resolveSessionRole,
} from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request, context) {
  const { id } = await context.params;
  const url = new URL(request.url);
  const queryToken = url.searchParams.get("p") || url.searchParams.get("c");
  const token = extractAuthToken(request, id, queryToken);

  const store = getStore();
  const rawSession = await store.getSession(id);
  if (!rawSession) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const role = resolveSessionRole(rawSession, token);
  if (!role) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const encoder = new TextEncoder();
  let cleanup = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event, data) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // stream already closed
        }
      };

      send("connected", { sessionId: id, role });

      const unsubscribe = subscribeSessionEvents(id, (evt) => {
        send(evt.type, evt.payload);
      });

      const keepalive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping ${Date.now()}\n\n`));
        } catch {
          clearInterval(keepalive);
        }
      }, 20_000);

      cleanup = () => {
        clearInterval(keepalive);
        unsubscribe();
      };

      request.signal.addEventListener("abort", () => {
        if (cleanup) cleanup();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      if (cleanup) cleanup();
    },
  });

  return new NextResponse(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

export async function POST(request, context) {
  const { id } = await context.params;
  const token = extractAuthToken(request, id);

  const store = getStore();
  const rawSession = await store.getSession(id);
  if (!rawSession) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const role = resolveSessionRole(rawSession, token);
  if (!role) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const action = ["play", "pause", "seek"].includes(body.action) ? body.action : null;
  if (!action) {
    return NextResponse.json({ error: "Invalid playback action" }, { status: 400 });
  }

  const currentTime = Math.max(0, Number(body.currentTime) || 0);
  publishSessionEvent(id, "playback_sync", {
    by: role,
    action,
    currentTime,
    sentAt: Date.now(),
  });

  return NextResponse.json({ ok: true });
}
