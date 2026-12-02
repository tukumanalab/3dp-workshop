import { Box, Layers } from "lucide-react";
import type { EditorKind } from "@/lib/editors";
import { S } from "@/lib/strings";

// エディタの種類ごとの色とアイコン（文字とアイコンのみ。各エディタのロゴは使わない）
const COLOR: Record<EditorKind, string> = {
  layerling: "border-ed-layerling/40 bg-ed-layerling-soft text-ed-layerling",
  solidcraft: "border-ed-solidcraft/40 bg-ed-solidcraft-soft text-ed-solidcraft",
};

/** エディタの種類のアイコン（「〜で作る」ボタンなどでバッジとそろえる） */
export const EDITOR_ICON: Record<EditorKind, typeof Box> = { layerling: Layers, solidcraft: Box };

/** どのエディタの作品かを示すバッジ。size="sm" はカードのサムネイル上、"md" は見出しの横 */
/** narrow: スマホ幅ではアイコンだけにする（エディタのヘッダー用） */
export function EditorBadge({ kind, size = "md", className = "", narrow = false }: { kind: EditorKind; size?: "sm" | "md"; className?: string; narrow?: boolean }) {
  const Icon = EDITOR_ICON[kind];
  const sizing = size === "sm" ? "gap-1 px-2 py-0.5 text-[11px]" : "gap-1.5 px-2.5 py-1 text-xs";
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border font-bold leading-none ${sizing} ${COLOR[kind]} ${className}`}
      title={S.editors.badgeTitle(S.editors[kind])}
    >
      <Icon size={size === "sm" ? 12 : 14} aria-hidden="true" />
      <span className={narrow ? "sr-only sm:not-sr-only" : undefined}>{S.editors[kind]}</span>
    </span>
  );
}
