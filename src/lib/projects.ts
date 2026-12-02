import { prisma } from "./db";
import { config } from "./env";
import { newUid, sha256Hex } from "./crypto";
import type { EditorKind } from "./editors";
import { isPng, validateLyl, LylError } from "./lyl";
import { ScDesignError, validateScDesign } from "./solidcraft";
import { readContent, removeProjectDir, removeVersionFiles, writeContent, writeThumb } from "./storage";

export class StoreError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export type ParsedUpload = { kind: EditorKind; content: Uint8Array; thumbnail: Uint8Array | null; projectName: string };

/** 作品ファイルを検証して作品名を返す。形式はエディタの種類で決まる。 */
function projectNameOf(kind: EditorKind, bytes: Uint8Array): string {
  try {
    return kind === "solidcraft" ? validateScDesign(bytes).projectName : validateLyl(bytes).projectName;
  } catch (e) {
    if (e instanceof LylError || e instanceof ScDesignError) throw new StoreError(e.message, 400);
    throw new StoreError(kind === "solidcraft" ? "不正な設計ファイルです" : "不正な .lyl ファイルです", 400);
  }
}

/** multipart から project / thumbnail を取り出して検証する。 */
export async function parseUpload(req: Request, kind: EditorKind = "layerling"): Promise<ParsedUpload> {
  const max = config.maxProjectBytes;
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > max + config.maxThumbnailBytes + 1024 * 1024) throw new StoreError("ファイルが大きすぎます", 413);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new StoreError("multipart/form-data が不正です", 400);
  }
  const project = form.get("project");
  if (!(project instanceof File)) throw new StoreError("project フィールドがありません", 400);
  if (project.size > max) throw new StoreError("ファイルが大きすぎます", 413);
  const content = new Uint8Array(await project.arrayBuffer());
  const projectName = projectNameOf(kind, content);
  let thumbnail: Uint8Array | null = null;
  const t = form.get("thumbnail");
  if (t instanceof File && t.size > 0) {
    if (t.size > config.maxThumbnailBytes) throw new StoreError("サムネイルが大きすぎます", 413);
    thumbnail = new Uint8Array(await t.arrayBuffer());
    if (!isPng(thumbnail)) throw new StoreError("サムネイルは PNG である必要があります", 400);
  }
  return { kind, content, thumbnail, projectName };
}

async function uniqueTimestamp(projectId: number): Promise<string> {
  let ts = Date.now();
  for (;;) {
    const exists = await prisma.projectVersion.findUnique({
      where: { projectId_timestamp: { projectId, timestamp: String(ts) } },
      select: { id: true },
    });
    if (!exists) return String(ts);
    ts += 1;
  }
}

/** 版を追加して head を更新し、古い版を刈り込む。 */
export async function addVersion(
  project: { id: number; uid: string },
  upload: ParsedUpload,
): Promise<{ versionTimestamp: string }> {
  const ts = await uniqueTimestamp(project.id);
  const sha = sha256Hex(upload.content);
  await writeContent(project.uid, ts, upload.kind, upload.content);
  if (upload.thumbnail) await writeThumb(project.uid, ts, upload.thumbnail);
  await prisma.$transaction([
    prisma.projectVersion.create({
      data: { projectId: project.id, timestamp: ts, sizeBytes: upload.content.length, sha256: sha, hasThumbnail: !!upload.thumbnail },
    }),
    prisma.project.update({
      where: { id: project.id },
      data: {
        headVersionTs: ts,
        headSha256: sha,
        sizeBytes: upload.content.length,
        ...(upload.thumbnail ? { hasThumbnail: true } : {}),
      },
    }),
  ]);
  await pruneVersions(project);
  return { versionTimestamp: ts };
}

export async function pruneVersions(project: { id: number; uid: string }) {
  const versions = await prisma.projectVersion.findMany({
    where: { projectId: project.id },
    orderBy: { id: "desc" },
    select: { id: true, timestamp: true },
  });
  const old = versions.slice(config.keepVersions);
  for (const v of old) {
    await removeVersionFiles(project.uid, v.timestamp);
    await prisma.projectVersion.delete({ where: { id: v.id } });
  }
}

export async function createProject(args: {
  workshopId: number;
  sessionId: number;
  participantId: number | null;
  userId: number | null;
  title: string;
  isShared: boolean;
  isRemixOfUid: string | null;
  upload: ParsedUpload;
}): Promise<{ id: string; versionTimestamp: string }> {
  const uid = newUid();
  const project = await prisma.project.create({
    data: {
      uid,
      workshopId: args.workshopId,
      sessionId: args.sessionId,
      participantId: args.participantId,
      userId: args.userId,
      title: args.title.slice(0, 200) || "無題",
      isShared: args.isShared,
      isRemixOfUid: args.isRemixOfUid,
      editor: args.upload.kind,
    },
  });
  try {
    const { versionTimestamp } = await addVersion(project, args.upload);
    return { id: uid, versionTimestamp };
  } catch (e) {
    await prisma.project.delete({ where: { id: project.id } }).catch(() => undefined);
    await removeProjectDir(uid);
    throw e;
  }
}

/** head の版の projectName。読めなければ null。 */
async function headProjectName(project: { uid: string; headVersionTs: string | null }, kind: EditorKind): Promise<string | null> {
  if (!project.headVersionTs) return null;
  const bytes = await readContent(project.uid, project.headVersionTs, kind);
  if (!bytes) return null;
  try {
    return projectNameOf(kind, new Uint8Array(bytes));
  } catch {
    return null;
  }
}

/**
 * PUT: 内容が head と同一なら版を作らず既存のタイムスタンプを返す。
 * エディタで名前が変わったとき（head の projectName と異なるとき）だけタイトルを追従させる。
 * 名前が同じならサイト側で付けたタイトルを上書きしない。
 */
export async function saveProjectContent(
  project: { id: number; uid: string; headSha256: string | null; headVersionTs: string | null },
  upload: ParsedUpload,
): Promise<{ id: string; versionTimestamp: string }> {
  if (project.headVersionTs && project.headSha256 === sha256Hex(upload.content)) {
    return { id: project.uid, versionTimestamp: project.headVersionTs };
  }
  const previousName = await headProjectName(project, upload.kind);
  const { versionTimestamp } = await addVersion(project, upload);
  if (previousName !== upload.projectName) {
    await prisma.project.update({ where: { id: project.id }, data: { title: upload.projectName.slice(0, 200) || "無題" } });
  }
  return { id: project.uid, versionTimestamp };
}

export async function deleteProject(project: { id: number; uid: string }) {
  await prisma.project.delete({ where: { id: project.id } });
  await removeProjectDir(project.uid);
}
