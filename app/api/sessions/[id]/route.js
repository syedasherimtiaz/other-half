import { NextResponse } from "next/server";
import { publishSessionEvent } from "@/lib/realtime";
import {
  buildSessionView,
  extractAuthToken,
  getStore,
  resolveSessionRole,
} from "@/lib/store";

export async function GET(request, context) {
  const { id } = await context.params;
  const url = new URL(request.url);
  const queryToken = url.searchParams.get("p") || url.searchParams.get("c");
  const token = extractAuthToken(request, id, queryToken);

  const store = getStore();
  const rawSession = await store.getSession(id);
  if (!rawSession) {
    return NextResponse.json({ error: "Photo booth not found or expired." }, { status: 404 });
  }

  const role = resolveSessionRole(rawSession, token);
  if (!role) {
    return NextResponse.json(
      { error: "Private photo booth. A valid invite token is required." },
      { status: 403 }
    );
  }

  const session = await buildSessionView(id, role);
  const response = NextResponse.json({ session });

  if (queryToken && token) {
    const cookieName = role === "creator" ? `oh_creator_${id}` : `oh_partner_${id}`;
    response.cookies.set(cookieName, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });
  }

  return response;
}

export async function PATCH(request, context) {
  const { id } = await context.params;
  const token = extractAuthToken(request, id);

  const store = getStore();
  const rawSession = await store.getSession(id);
  if (!rawSession) {
    return NextResponse.json({ error: "Photo booth not found." }, { status: 404 });
  }

  const role = resolveSessionRole(rawSession, token);
  if (role !== "creator") {
    return NextResponse.json(
      { error: "Only the creator can update booth settings." },
      { status: 403 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const patch = {};
  if (body.stripFilter && ["bw", "warm", "original"].includes(body.stripFilter)) {
    patch.strip_filter = body.stripFilter;
  }
  if (body.status === "waiting_for_partner") {
    patch.status = "waiting_for_partner";
  }

  await store.updateSession(id, patch);
  const session = await buildSessionView(id, role);
  publishSessionEvent(id, "session_updated", { by: role });

  return NextResponse.json({ session });
}

export async function DELETE(request, context) {
  const { id } = await context.params;
  const token = extractAuthToken(request, id);

  const store = getStore();
  const rawSession = await store.getSession(id);
  if (!rawSession) {
    return NextResponse.json({ error: "Photo booth not found." }, { status: 404 });
  }

  const role = resolveSessionRole(rawSession, token);
  if (role !== "creator") {
    return NextResponse.json(
      { error: "Only the creator can delete this photo booth." },
      { status: 403 }
    );
  }

  await store.deleteSession(id);
  publishSessionEvent(id, "session_deleted", { id });

  const response = NextResponse.json({ deleted: true });
  response.cookies.delete(`oh_creator_${id}`);
  response.cookies.delete(`oh_partner_${id}`);
  return response;
}
