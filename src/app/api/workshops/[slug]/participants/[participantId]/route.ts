import { NextResponse } from "next/server";
import { canViewWorkshop, isWorkshopStaff } from "@/lib/access";
import { loadWorkshopBySlug } from "@/lib/context";
import { prisma } from "@/lib/db";
import { hashSecret, newPin } from "@/lib/crypto";
import { forbidden, jsonError, notFound, readJson } from "@/lib/http";
import { cleanDisplayName, DISPLAY_NAME_MAX, findParticipantsByName, PIN_RE } from "@/lib/participants";
import { viewerFromRequest } from "@/lib/viewer";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ slug: string; participantId: string }> };

async function load(req: Request, ctx: Ctx) {
  const { slug, participantId } = await ctx.params;
  const viewer = await viewerFromRequest(req);
  const w = await loadWorkshopBySlug(slug);
  if (!w || !canViewWorkshop(w, viewer)) return { error: notFound() } as const;
  if (!isWorkshopStaff(w, viewer)) return { error: forbidden() } as const;
  const p = await prisma.participant.findFirst({ where: { id: Number(participantId) || -1, workshopId: w.id, deletedAt: null } });
  if (!p) return { error: notFound() } as const;
  return { p } as const;
}

/** PATCH { resetPin: true } → 新しい PIN を発行して一度だけ返す。{ pin: "1234" } で指定、{ clearPin: true } で解除、{ displayName } で改名。 */
export async function PATCH(req: Request, ctx: Ctx) {
  const r = await load(req, ctx);
  if (r.error) return r.error;
  const body = await readJson<{ resetPin?: boolean; displayName?: string; clearPin?: boolean; pin?: unknown }>(req);
  if (!body) return jsonError("リクエストが不正です", 400);
  const data: { pinHash?: string | null; displayName?: string } = {};
  let pin: string | undefined;
  if (body.pin !== undefined) {
    if (typeof body.pin !== "string" || !PIN_RE.test(body.pin)) return jsonError("PIN は 4 桁の数字です", 400);
    data.pinHash = hashSecret(body.pin);
  } else if (body.resetPin) {
    pin = newPin();
    data.pinHash = hashSecret(pin);
  } else if (body.clearPin) {
    data.pinHash = null;
  }
  if (typeof body.displayName === "string") {
    const n = cleanDisplayName(body.displayName);
    if (!n) return jsonError(`表示名は 1〜${DISPLAY_NAME_MAX} 文字です`, 400);
    // 表示名は本人の識別に使うので、ワークショップ内で一意にする
    if ((await findParticipantsByName(r.p.workshopId, n, r.p.id)).length) return jsonError(`表示名「${n}」は使われています`, 409);
    data.displayName = n;
  }
  await prisma.participant.update({ where: { id: r.p.id }, data });
  return NextResponse.json({ ok: true, pin });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const r = await load(req, ctx);
  if (r.error) return r.error;
  await prisma.participant.update({ where: { id: r.p.id }, data: { deletedAt: new Date() } });
  return NextResponse.json({ ok: true });
}
