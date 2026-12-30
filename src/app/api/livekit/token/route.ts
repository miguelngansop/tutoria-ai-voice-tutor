import { NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { createClient } from "@/lib/supabase/server";
import { resolveTitleAccess } from "@/lib/titles/access";
import { recordUsage } from "@/lib/titles/usage";

/**
 * Mint a LiveKit access token so the browser can join the tutor room and publish
 * its mic + screen-share tracks. The Python agent (in /agent) joins the same room.
 *
 * POST { sessionId: string } -> { token, url }
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { sessionId } = await req.json();
  // Unique room per session. LiveKit auto-dispatches the agent on room *creation*
  // and keeps an emptied room alive for empty_timeout (5 min default). A deterministic
  // name (`tutor-<setId>`) means a second "Start" within that window rejoins the same
  // agent-less room and never re-dispatches — the tutor silently never joins. A fresh
  // name each time guarantees a new dispatch.
  const base = sessionId || user.id;
  const room = `tutor-${base}-${crypto.randomUUID().slice(0, 8)}`;

  // Load the active title so the agent scopes retrieval to it AND adopts its
  // tutor persona (name, language, tone, voice). Resolved through title access,
  // so a reader who activated a copy of a publisher's title gets that title's
  // persona too — not just the owner. Passed via participant metadata.
  const access = sessionId ? await resolveTitleAccess(user.id, sessionId) : null;
  if (sessionId && !access)
    return NextResponse.json({ error: "not found" }, { status: 404 });
  const set = access?.set ?? null;
  // A voice session starts on this title. The `sessions` table was never
  // written to by anything; this ledger is where usage actually lands.
  if (sessionId && access)
    recordUsage({ kind: "session", studySetId: sessionId, ownerId: access.ownerId, userId: user.id, meta: { source: "voice" } });

  const metadata = JSON.stringify({
    studySetId: sessionId || null,
    setName: set?.name ?? null,
    tutor: {
      name: set?.tutor_name ?? null,
      locale: set?.tutor_locale ?? "en-US",
      tone: set?.tutor_tone ?? "socratic",
      voiceId: set?.tutor_voice_id ?? null,
    },
  });

  const at = new AccessToken(
    process.env.LIVEKIT_API_KEY!,
    process.env.LIVEKIT_API_SECRET!,
    { identity: user.id, name: user.email ?? "student", ttl: "2h", metadata }
  );
  at.addGrant({
    room,
    roomJoin: true,
    canPublish: true, // mic + screen-share video
    canSubscribe: true,
    canPublishData: true,
  });

  return NextResponse.json({
    token: await at.toJwt(),
    url: process.env.NEXT_PUBLIC_LIVEKIT_URL,
    room,
  });
}
