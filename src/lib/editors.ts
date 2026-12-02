import { LYL_MEDIA_TYPE } from "./lyl";

/** 作品を編集するエディタの種類。DB の Project.editor に文字列で入る（enum は使わない）。 */
export const EDITOR_KINDS = ["layerling", "solidcraft"] as const;
export type EditorKind = (typeof EDITOR_KINDS)[number];

export const isEditorKind = (v: unknown): v is EditorKind => typeof v === "string" && (EDITOR_KINDS as readonly string[]).includes(v);

/** DB の値を EditorKind にする。未知の値は既存の既定である layerling とみなす。 */
export const editorKindOf = (v: string | null | undefined): EditorKind => (isEditorKind(v) ? v : "layerling");

/** 保存ファイルの拡張子と MIME。拡張子はストレージのファイル名とダウンロード名に使う。 */
export const EDITOR_FILES: Record<EditorKind, { ext: string; mediaType: string }> = {
  layerling: { ext: "lyl", mediaType: LYL_MEDIA_TYPE },
  solidcraft: { ext: "json", mediaType: "application/json; charset=utf-8" },
};
