import { NextResponse, type NextRequest } from "next/server";
import { requireStaff } from "@/lib/admin";
import { fetchWaMedia } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

/** A photo, voice note or file from a WhatsApp chat, for owners/admins/coaches only. */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { db } = await requireStaff(["owner", "admin", "coach"]);
  const { id } = await params;
  const media = await fetchWaMedia(db, id);
  if (!media) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(media.bytes, {
    headers: { "content-type": media.type, "cache-control": "private, max-age=3600" },
  });
}
