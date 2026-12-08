"use client";

import { Redo2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { S } from "@/lib/strings";
import { ui } from "@/lib/ui";
import { EditorShell, type SaveOutcome, replaceEditorUrl } from "./EditorShell";
import { MeshExportButtons } from "./MeshExportButtons";

const BASE = "/3dp";
/** wasm（約 190 MB、圧縮後でも数十 MB）の初回読み込みを待つ上限 */
const LOAD_TIMEOUT_MS = 5 * 60_000;
const AUTOSAVE_MS = 60_000;
/** サムネイルの幅（px） */
const THUMB_WIDTH = 480;
/** サムネイルで避ける SolidCraft の UI（CSS px）: 上のリボン、下のタイムライン、左右のパネル */
const THUMB_MARGIN = { top: 100, bottom: 40, side: 240 };
/** ヘッダーの元に戻す / やり直すボタン（アイコンだけ） */
const HISTORY_BUTTON =
  "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line bg-surface text-ink hover:bg-sunken";

/**
 * SolidCraft の browser command API（同一オリジンの iframe の window.solidcraft）。
 * 使うのは document.export / document.import / document.saved の 3 つ（SolidCraft docs/browser-api.md）。
 */
type ScApi = {
  request(method: string, params?: Record<string, unknown>): Promise<unknown>;
  execute(command: string, params?: Record<string, unknown>): Promise<unknown>;
};
type ScExport = { name: string; revision: number; dirty: boolean; format: string; text: string };

/**
 * SolidCraft の web 版（公式リリースをそのまま /3dp/solidcraft/ で配信）を ?embed=editor で開く iframe。
 * Layerling と違い、エディタは保存 API を知らない。親（このコンポーネント）が設計を取り出して保存 API に送る。
 */
export function SolidCraftFrame(props: {
  slug: string;
  /** 開く作品。リミックスのときは元の作品 */
  projectId?: string;
  sessionId?: number;
  mode?: "remix";
  readonly?: boolean;
  title: string;
  /** 例: /3dp/solidcraft/ */
  editorBase: string;
  back?: string | null;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const apiRef = useRef<ScApi | null>(null);
  // 戻る先・URL に使う作品 ID（リミックスは保存するまで元の作品）
  const projectIdRef = useRef<string | undefined>(props.projectId);
  // PUT で上書きする作品 ID。新規とリミックスは最初の保存（POST）で決まる
  const targetIdRef = useRef<string | undefined>(props.mode === "remix" ? undefined : props.projectId);
  const savingRef = useRef<Promise<SaveOutcome> | null>(null);
  const titleRef = useRef(props.title);
  const [loaded, setLoaded] = useState(false);
  const [title, setTitle] = useState(props.title);
  const [error, setError] = useState("");

  const src = useMemo(() => {
    if (typeof window === "undefined") return "";
    const u = new URL(props.editorBase, window.location.origin);
    u.searchParams.set("embed", "editor");
    return u.toString();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 起動: window.solidcraft が現れるのを待ち、作品を読み込む
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const started = Date.now();
      let api: ScApi | undefined;
      while (!cancelled && !api) {
        api = (iframeRef.current?.contentWindow as (Window & { solidcraft?: ScApi }) | null)?.solidcraft;
        if (api) break;
        if (Date.now() - started > LOAD_TIMEOUT_MS) {
          setError(S.editor.solidcraftTimeout);
          return;
        }
        await new Promise((r) => setTimeout(r, 300));
      }
      if (cancelled || !api) return;
      try {
        if (props.projectId) {
          const res = await fetch(`${BASE}/api/store/projects/${encodeURIComponent(props.projectId)}`, { cache: "no-store" });
          if (!res.ok) throw new Error(`GET ${res.status}`);
          const text = await res.text();
          // サイトで付けたタイトルを作品名にする（設計ファイル内の名前より優先）
          await api.request("document.import", { text, name: props.title });
        } else {
          // 新しい作品: 空の設計に名前を付ける
          const blank = (await api.request("document.export")) as ScExport;
          await api.request("document.import", { text: blank.text, name: props.title });
        }
      } catch (e) {
        console.error(e);
        // 読み込めなかった設計を空の設計で上書きしないよう、保存しない（loaded にしない）
        if (!cancelled) setError(S.editor.loadFailed);
        return;
      }
      if (cancelled) return;
      apiRef.current = api;
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** iframe のキャンバスからモデル付近を切り出して PNG にする。取れなければ null（サムネイルなしで保存）。 */
  const captureThumbnail = useCallback(async (): Promise<Blob | null> => {
    try {
      const win = iframeRef.current?.contentWindow;
      const canvas = win?.document.getElementById("solidcraft_canvas") as HTMLCanvasElement | null;
      if (!win || !canvas || !canvas.width || !canvas.height) return null;
      // 描画済みのフレームを読むため、エディタ側で 2 フレーム待つ
      await new Promise<void>((r) => win.requestAnimationFrame(() => win.requestAnimationFrame(() => r())));
      // キャンバスには上のリボン・左のブラウザ・下のタイムラインも描かれる（大きさは CSS px で固定）。
      // それらを避けて、モデルが描かれる中央を 4:3 で切り出す
      const dpr = canvas.width / Math.max(1, canvas.clientWidth || canvas.width);
      const top = THUMB_MARGIN.top * dpr;
      const bottom = canvas.height - THUMB_MARGIN.bottom * dpr;
      let sw = Math.min(canvas.width - 2 * THUMB_MARGIN.side * dpr, ((bottom - top) * 4) / 3);
      if (sw < canvas.width * 0.3) sw = Math.min(canvas.width, ((bottom - top) * 4) / 3); // 狭い画面では余白を諦める
      const sh = Math.min(bottom - top, (sw * 3) / 4);
      const sx = Math.round((canvas.width - sw) / 2);
      const sy = Math.round(top + (bottom - top - sh) / 2);
      const out = document.createElement("canvas");
      out.width = THUMB_WIDTH;
      out.height = Math.round((THUMB_WIDTH * sh) / sw);
      const g = out.getContext("2d");
      if (!g || sw <= 0 || sh <= 0) return null;
      g.drawImage(canvas, sx, sy, Math.round(sw), Math.round(sh), 0, 0, out.width, out.height);
      return await new Promise<Blob | null>((r) => out.toBlob((b) => r(b), "image/png"));
    } catch {
      return null;
    }
  }, []);

  const doSave = useCallback(async (): Promise<SaveOutcome> => {
    const api = apiRef.current;
    if (props.readonly || !api) return { ok: true, saved: false };
    let exp: ScExport;
    try {
      exp = (await api.request("document.export")) as ScExport;
    } catch (e) {
      console.error(e);
      return { ok: false, saved: false };
    }
    if (!exp.dirty) return { ok: true, saved: false };

    const form = new FormData();
    form.set("project", new File([exp.text], "design.json", { type: "application/json" }));
    const thumb = await captureThumbnail();
    if (thumb) form.set("thumbnail", new File([thumb], "thumbnail.png", { type: "image/png" }));

    let url: string;
    let method: "POST" | "PUT";
    if (targetIdRef.current) {
      url = `${BASE}/api/store/projects/${encodeURIComponent(targetIdRef.current)}`;
      method = "PUT";
    } else {
      const q = new URLSearchParams({ editor: "solidcraft" });
      if (props.mode === "remix" && props.projectId) q.set("originalId", props.projectId);
      else if (props.sessionId) q.set("sessionId", String(props.sessionId));
      url = `${BASE}/api/store/workshops/${encodeURIComponent(props.slug)}/projects?${q}`;
      method = "POST";
    }
    let id: string;
    try {
      const res = await fetch(url, { method, body: form });
      if (!res.ok) throw new Error(`${method} ${res.status}`);
      ({ id } = (await res.json()) as { id: string });
    } catch (e) {
      console.error(e);
      return { ok: false, saved: false };
    }
    // 保存した版を SolidCraft に伝える（その後に変更があれば断られるが、次の保存で拾える）
    await api.request("document.saved", { revision: exp.revision }).catch(() => undefined);
    if (!targetIdRef.current && /^[A-Za-z0-9_-]+$/.test(id)) {
      targetIdRef.current = id;
      projectIdRef.current = id;
      replaceEditorUrl(props.slug, id);
    }
    // エディタで名前を変えたら、サーバ側と同じくヘッダーのタイトルも追従させる
    const name = exp.name.trim().slice(0, 200);
    if (name && name !== titleRef.current) {
      titleRef.current = name;
      setTitle(name);
    }
    return { ok: true, saved: true };
  }, [captureThumbnail, props.mode, props.projectId, props.readonly, props.sessionId, props.slug]);

  /** 保存は同時に 1 つだけ。実行中なら同じ結果を待つ */
  const requestSave = useCallback((): Promise<SaveOutcome> => {
    if (savingRef.current) return savingRef.current;
    const p = doSave().finally(() => {
      savingRef.current = null;
    });
    savingRef.current = p;
    return p;
  }, [doSave]);

  /** 書き出し用: エディタで開いている設計（未保存の変更を含む） */
  const getDesign = useCallback(async () => {
    const api = apiRef.current;
    if (!api) throw new Error("SolidCraft is not ready");
    return ((await api.request("document.export")) as ScExport).text;
  }, []);

  /**
   * 元に戻す / やり直す。埋め込み編集モードの SolidCraft には、このボタンが無い（キーボードの Ctrl+Z だけ）。
   * 取り消すものが無いときは SolidCraft がエラーを返すが、何もしないのと同じなので無視する。
   */
  const runHistory = useCallback(async (command: "edit.undo" | "edit.redo") => {
    await apiRef.current?.execute(command, {}).catch(() => undefined);
    // 続けてキーボードで操作できるよう、フォーカスを SolidCraft に戻す
    iframeRef.current?.focus();
  }, []);

  // 自動保存（変更があるときだけ保存される）
  useEffect(() => {
    if (props.readonly || !loaded) return;
    const t = setInterval(() => void requestSave(), AUTOSAVE_MS);
    return () => clearInterval(t);
  }, [loaded, props.readonly, requestSave]);

  return (
    <EditorShell
      slug={props.slug}
      kind="solidcraft"
      projectIdRef={projectIdRef}
      readonly={props.readonly}
      title={title}
      note={props.readonly ? S.editor.readonlyNote : undefined}
      error={error}
      back={props.back}
      requestSave={requestSave}
      actions={
        loaded ? (
          <>
            <button type="button" className={HISTORY_BUTTON} onClick={() => void runHistory("edit.undo")} title={S.editor.undo} aria-label={S.editor.undo}>
              <Undo2 size={16} aria-hidden="true" />
            </button>
            <button type="button" className={HISTORY_BUTTON} onClick={() => void runHistory("edit.redo")} title={S.editor.redo} aria-label={S.editor.redo}>
              <Redo2 size={16} aria-hidden="true" />
            </button>
            <MeshExportButtons editorBase={props.editorBase} name={title} getDesign={getDesign} compact />
          </>
        ) : null
      }
    >
      <div className="relative min-h-0 flex-1">
        <iframe
          ref={iframeRef}
          className="absolute inset-0 h-full w-full border-0 bg-white"
          src={src}
          title={props.projectId ? `SolidCraft ${props.projectId}` : "SolidCraft"}
          allow="clipboard-read; clipboard-write; fullscreen"
        />
        {!loaded && !error ? (
          <p className={`${ui.muted} pointer-events-none absolute inset-x-0 top-0 bg-surface/90 p-3 text-center`}>
            {S.editor.solidcraftLoading}
          </p>
        ) : null}
      </div>
    </EditorShell>
  );
}
