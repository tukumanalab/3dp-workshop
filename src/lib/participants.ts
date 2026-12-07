import { prisma } from "./db";
import { hashSecret, newLoginId } from "./crypto";

export const PIN_RE = /^\d{4}$/;
export const DISPLAY_NAME_MAX = 40;
export const BULK_MAX = 200;

/**
 * 表示名の照合キー。参加者は表示名で本人を識別する（ワークショップ内で一意）ので、
 * 全角・半角、大文字・小文字、前後と連続の空白の違いは同じ名前とみなす。
 */
export function nameKey(name: string): string {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

/** 表示名を整える（前後の空白を除き、連続の空白を 1 つにする）。空や長すぎるときは null。 */
export function cleanDisplayName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const n = v.trim().replace(/\s+/g, " ");
  return n && n.length <= DISPLAY_NAME_MAX ? n : null;
}

/** 削除されていない参加者のうち、表示名が同じ人（通常 0 か 1 人。古いデータでは複数いることがある）。 */
export async function findParticipantsByName(workshopId: number, name: string, exceptId?: number) {
  const key = nameKey(name);
  const list = await prisma.participant.findMany({ where: { workshopId, deletedAt: null } });
  return list.filter((p) => nameKey(p.displayName) === key && p.id !== exceptId);
}

/** ワークショップ内で未使用のログイン ID（内部用。画面には出さない）を発行する。 */
export async function allocateLoginId(workshopId: number): Promise<string> {
  let loginId = newLoginId();
  for (let i = 0; i < 5 && (await prisma.participant.findUnique({ where: { workshopId_loginId: { workshopId, loginId } } })); i += 1) {
    loginId = newLoginId();
  }
  return loginId;
}

export type ParticipantInput = { displayName?: unknown; pin?: unknown };
export type BulkResult = {
  created: { displayName: string; pin: string | null }[];
  skipped: { line: number; reason: string }[];
};

/** staff による事前登録。不正・同名の行はスキップして理由を返す（line は 1 始まり）。 */
export async function registerParticipants(workshopId: number, rows: ParticipantInput[]): Promise<BulkResult> {
  const result: BulkResult = { created: [], skipped: [] };
  const existing = await prisma.participant.findMany({ where: { workshopId, deletedAt: null }, select: { displayName: true } });
  const seen = new Set(existing.map((p) => nameKey(p.displayName)));
  for (const [i, row] of rows.entries()) {
    const line = i + 1;
    const displayName = cleanDisplayName(row.displayName);
    if (!displayName) {
      result.skipped.push({ line, reason: `表示名は 1〜${DISPLAY_NAME_MAX} 文字です` });
      continue;
    }
    const pin = typeof row.pin === "string" ? row.pin.trim() : "";
    if (pin && !PIN_RE.test(pin)) {
      result.skipped.push({ line, reason: "PIN は 4 桁の数字です" });
      continue;
    }
    const key = nameKey(displayName);
    if (seen.has(key)) {
      result.skipped.push({ line, reason: `表示名「${displayName}」は使われています` });
      continue;
    }
    seen.add(key);
    const loginId = await allocateLoginId(workshopId);
    await prisma.participant.create({ data: { workshopId, loginId, displayName, pinHash: pin ? hashSecret(pin) : null } });
    result.created.push({ displayName, pin: pin || null });
  }
  return result;
}
