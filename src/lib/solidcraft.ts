/**
 * SolidCraft（tangency-labs/solidcraft）の設計ファイルの検証。
 * エディタ（?embed=editor）の document.export が返す text をそのまま保存する。中身は
 * { "format": "solidcraft/<版>", "name": ..., "features": [...], ... } の JSON。
 * 形状の中身には立ち入らず、JSON であることと format・name だけを確かめる。
 */

/** document.import の text の上限（SolidCraft 側の制限: 16 MiB の JSON）。 */
export const SC_MAX_DESIGN_BYTES = 16 * 1024 * 1024;

export class ScDesignError extends Error {}

export type ScDesignSummary = { projectName: string; format: string };

export function validateScDesign(bytes: Uint8Array): ScDesignSummary {
  if (bytes.length === 0) throw new ScDesignError("設計ファイルが空です");
  if (bytes.length > SC_MAX_DESIGN_BYTES) throw new ScDesignError("設計ファイルが大きすぎます");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ScDesignError("設計ファイルが UTF-8 ではありません");
  }
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new ScDesignError("設計ファイルの JSON が不正です");
  }
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw new ScDesignError("設計ファイルが不正です");
  const d = doc as Record<string, unknown>;
  if (typeof d.format !== "string" || !/^solidcraft\/\d+$/.test(d.format)) throw new ScDesignError("SolidCraft の設計ではありません");
  const name = typeof d.name === "string" ? d.name.trim() : "";
  return { projectName: name || "SolidCraft design", format: d.format };
}
