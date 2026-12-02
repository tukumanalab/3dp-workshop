import Link from "next/link";
import { EditorBadge } from "./EditorBadge";
import { projectHref, type ProjectCard as Card } from "@/lib/gallery";
import { S } from "@/lib/strings";
import { ui } from "@/lib/ui";

export function ProjectCardView({
  slug,
  p,
  showSession = false,
  hideAuthor = false,
  back = null,
}: {
  slug: string;
  p: Card;
  /** セッションを横断して並べるとき、どのセッションの作品かを出す */
  showSession?: boolean;
  /** 作者ごとの見出しの下に並べるとき、作者名を省く */
  hideAuthor?: boolean;
  /** 作品ページの「戻る」で戻る一覧の条件（galleryBackParam の値） */
  back?: string | null;
}) {
  const meta = [
    hideAuthor ? null : p.authorName,
    showSession ? p.sessionName : null,
    p.mine && !p.isShared ? S.workshop.private : null,
    p.isRemixOfUid ? S.workshop.remix : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <article className={ui.cardItem}>
      <Link className={ui.cardLink} href={projectHref(slug, p.id, back)}>
        <span className={ui.stage} aria-hidden="true">
          {p.thumbnailUrl ? (
            <img className={ui.thumb} src={p.thumbnailUrl} alt="" loading="lazy" />
          ) : (
            <>
              <span className={ui.emptyMark}>{S.workshop.noSnapshot}</span>
            </>
          )}
          <EditorBadge kind={p.editor} size="sm" className="absolute left-2 top-2 shadow-sm" />
        </span>
        <span className={ui.cardTitle}>{p.title}</span>
        <span className={ui.cardMeta}>
          {meta}
        </span>
        {p.statuses.length > 0 ? (
          <span className={ui.statusBadges}>
            {p.statuses.map((st) => (
              <span key={st.labelId} className={ui.statusBadge} title={`${st.labelName}: ${st.optionName}`}>
                {st.optionName}
              </span>
            ))}
          </span>
        ) : null}
      </Link>
    </article>
  );
}
