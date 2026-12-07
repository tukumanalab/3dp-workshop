import { NextResponse } from "next/server";
import { participantIdFor } from "@/lib/access";
import { loadWorkshopBySlug } from "@/lib/context";
import { hashSecret, verifySecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { jsonError, notFound, readJson, unauthorized } from "@/lib/http";
import { PIN_RE } from "@/lib/participants";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { viewerFromRequest } from "@/lib/viewer";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ slug: string }> };

/**
 * 参加者本人の PIN の設定・変更・解除。
 *   PATCH { pin, currentPin? } → 設定・変更。すでに PIN があるときは currentPin が必要。
 *   PATCH { clearPin: true, currentPin } → 解除。
 * 応答 { ok: true, hasPin }
 */
export async function PATCH(req: Request, { params }: Ctx) {
  const { slug } = await params;
  if (!rateLimit(`me-pin:${clientIp(req)}`, 20, 60_000)) return jsonError("試行回数が多すぎます。しばらく待ってください", 429);
  const w = await loadWorkshopBySlug(slug);
  if (!w) return notFound();
  const viewer = await viewerFromRequest(req);
  const pid = participantIdFor(w, viewer);
  if (pid === null) return unauthorized();
  const me = await prisma.participant.findUnique({ where: { id: pid } });
  if (!me || me.deletedAt) return unauthorized();
  const body = await readJson<{ pin?: unknown; clearPin?: unknown; currentPin?: unknown }>(req);
  if (!body) return jsonError("リクエストが不正です", 400);

  if (me.pinHash) {
    const current = typeof body.currentPin === "string" ? body.currentPin.trim() : "";
    if (!current || !verifySecret(current, me.pinHash)) return jsonError("今の PIN が違います", 401);
  }
  let pinHash: string | null;
  if (body.clearPin === true) {
    pinHash = null;
  } else if (typeof body.pin === "string" && PIN_RE.test(body.pin.trim())) {
    pinHash = hashSecret(body.pin.trim());
  } else {
    return jsonError("PIN は 4 桁の数字です", 400);
  }
  await prisma.participant.update({ where: { id: me.id }, data: { pinHash } });
  return NextResponse.json({ ok: true, hasPin: pinHash !== null });
}
