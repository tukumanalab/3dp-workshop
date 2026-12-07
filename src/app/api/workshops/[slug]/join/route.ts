import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { verifySecret } from "@/lib/crypto";
import { loadWorkshopBySlug } from "@/lib/context";
import { jsonError, notFound, readJson } from "@/lib/http";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { allocateLoginId, cleanDisplayName, DISPLAY_NAME_MAX, findParticipantsByName } from "@/lib/participants";
import { makeParticipantCookie } from "@/lib/session";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ slug: string }> };

/**
 * 参加・再ログイン: { displayName, joinCode?, pin? }
 * 表示名はワークショップ内で一意で、同じ名前なら同じ人としてログインする。
 *   - 新しい名前: 参加コード（ワークショップに設定があれば）と受付中であることが必要。参加者を作る。
 *   - 既存の名前・PIN あり: PIN が合えばログイン（参加コードは不要）。無ければ 401 { needPin: true }。
 *   - 既存の名前・PIN なし: 参加コードが必要（受付終了後も入れる）。
 * PIN はログイン後に本人が設定する（PATCH /me）。ここで受け取った PIN は照合にだけ使う。
 */
export async function POST(req: Request, { params }: Ctx) {
  const { slug } = await params;
  if (!rateLimit(`join:${clientIp(req)}`, 20, 60_000)) return jsonError("試行回数が多すぎます。しばらく待ってください", 429);
  const w = await loadWorkshopBySlug(slug);
  if (!w) return notFound();
  const body = await readJson<{ joinCode?: unknown; displayName?: unknown; pin?: unknown }>(req);
  if (!body) return jsonError("リクエストが不正です", 400);
  const displayName = cleanDisplayName(body.displayName);
  if (!displayName) return jsonError(`表示名を 1〜${DISPLAY_NAME_MAX} 文字で入力してください`, 400);
  const code = typeof body.joinCode === "string" ? body.joinCode.trim().toUpperCase() : "";
  const codeOk = !w.joinCode || code === w.joinCode;
  const pin = typeof body.pin === "string" ? body.pin.trim() : "";

  const matches = await findParticipantsByName(w.id, displayName);
  if (matches.length > 1) return jsonError("同じ名前の参加者が複数います。運営者に連絡してください", 409);
  const existing = matches[0];

  let participant;
  if (existing) {
    if (existing.pinHash) {
      if (!pin) return jsonError("この名前には PIN が設定されています。本人なら PIN を入力してください（別の人なら名前を変えてください）", 401, { needPin: true });
      if (!verifySecret(pin, existing.pinHash)) return jsonError("PIN が違います", 401, { needPin: true });
    } else if (!codeOk) {
      return jsonError("参加コードが違います", 403);
    }
    participant = await prisma.participant.update({ where: { id: existing.id }, data: { lastAccessAt: new Date() } });
  } else {
    if (!codeOk) return jsonError("参加コードが違います", 403);
    if (!w.isOpen) return jsonError("このワークショップは受付を終了しています", 403);
    const loginId = await allocateLoginId(w.id);
    participant = await prisma.participant.create({
      data: { workshopId: w.id, loginId, displayName, lastAccessAt: new Date() },
    });
  }

  // loginId は端末の記録（localStorage）のキーとしてだけ使う。画面には出さない。
  const res = NextResponse.json({
    participant: { loginId: participant.loginId, displayName: participant.displayName, hasPin: !!participant.pinHash },
    created: !existing,
  });
  const c = await makeParticipantCookie({ participantId: participant.id, workshopId: w.id });
  res.cookies.set(c.name, c.value, c.options);
  return res;
}
