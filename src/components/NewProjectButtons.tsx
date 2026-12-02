import Link from "next/link";
import { EDITOR_KINDS } from "@/lib/editors";
import { S } from "@/lib/strings";
import { ui } from "@/lib/ui";
import { EDITOR_ICON } from "./EditorBadge";

/** 「新しく作る」。作品ごとにエディタ（Layerling / SolidCraft）を選んで作る。アイコンは作品のバッジとそろえる。 */
export function NewProjectButtons({ slug, sessionId }: { slug: string; sessionId: number }) {
  return (
    <>
      {EDITOR_KINDS.map((kind) => {
        const Icon = EDITOR_ICON[kind];
        return (
          <Link
            key={kind}
            className={ui.primary}
            href={`/${slug}/projects/new?sessionId=${sessionId}${kind === "layerling" ? "" : `&editor=${kind}`}`}
            title={S.workshop.newProject}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{S.editors.createWith(S.editors[kind])}</span>
          </Link>
        );
      })}
    </>
  );
}
