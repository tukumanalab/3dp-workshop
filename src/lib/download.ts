import { NextResponse } from "next/server";
import { isProjectVisible, loadProjectContext } from "./context";
import { EDITOR_FILES, type EditorKind, editorKindOf } from "./editors";
import { notFound } from "./http";
import { readContent } from "./storage";
import { viewerFromRequest } from "./viewer";

/** 作品の最新版をダウンロードさせる。URL の拡張子（download.lyl / download.json）と作品のエディタが合わなければ 404。 */
export async function downloadHead(req: Request, id: string, expected: EditorKind) {
  const viewer = await viewerFromRequest(req);
  const ctx = await loadProjectContext(id);
  if (!ctx || !isProjectVisible(ctx, viewer) || !ctx.project.headVersionTs) return notFound();
  const kind = editorKindOf(ctx.project.editor);
  if (kind !== expected) return notFound();
  const { ext, mediaType } = EDITOR_FILES[kind];
  const bytes = await readContent(ctx.project.uid, ctx.project.headVersionTs, kind);
  if (!bytes) return notFound();
  const safe = ctx.project.title.replace(/[^\p{L}\p{N}_ -]+/gu, "_").trim() || "design";
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "content-type": mediaType,
      "content-disposition": `attachment; filename="design.${ext}"; filename*=UTF-8''${encodeURIComponent(safe)}.${ext}`,
      "cache-control": "private, no-store",
    },
  });
}
