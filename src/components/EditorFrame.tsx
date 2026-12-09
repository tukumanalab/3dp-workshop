"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AUTOSAVE_MS, EditorShell, type SaveOutcome, replaceEditorUrl } from "./EditorShell";

const BASE = "/3dp";
const MSG = {
  idUpdated: "3dp-workshop:project-id-updated",
  saveRequest: "3dp-workshop:save-request",
  saveAck: "3dp-workshop:save-ack",
  saveResult: "3dp-workshop:save-result",
  renamed: "3dp-workshop:project-renamed",
} as const;

/** Layerling エディタ（workshop-mode）の iframe。保存はエディタが行い、親とは postMessage で連携する（README「エディタ連携」）。 */
export function EditorFrame(props: {
  slug: string;
  projectId?: string;
  sessionId?: number;
  mode?: "remix";
  readonly?: boolean;
  title: string;
  editorBase: string;
  /** 作品ページへ戻るときに引き継ぐ、元の一覧の条件 */
  back?: string | null;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const projectIdRef = useRef<string | undefined>(props.projectId);
  const savingRef = useRef<Promise<SaveOutcome> | null>(null);
  const [currentId, setCurrentId] = useState<string | undefined>(props.projectId);
  const [title, setTitle] = useState(props.title);

  // iframe の src は初回のみ決める（以後 project-id-updated で変わっても再読込しない）
  const src = useMemo(() => {
    if (typeof window === "undefined") return "";
    const origin = window.location.origin;
    const u = new URL(props.editorBase, origin);
    u.searchParams.set("workshop", "1");
    u.searchParams.set("api", origin + BASE);
    u.searchParams.set("slug", props.slug);
    if (props.projectId) {
      u.searchParams.set("project_id", props.projectId);
      // サイトで付けたタイトルをエディタの作品名にする（.lyl 内の名前より優先）
      u.searchParams.set("title", props.title);
    }
    if (props.sessionId) u.searchParams.set("session_id", String(props.sessionId));
    if (props.mode === "remix") u.searchParams.set("mode", "remix");
    if (props.readonly) u.searchParams.set("readonly", "1");
    return u.toString();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** エディタに保存を依頼する。ack 5 秒 / result 30 秒。ack が無ければ保存対象なしとみなす。 */
  const requestSave = useCallback((): Promise<SaveOutcome> => {
    if (props.readonly) return Promise.resolve({ ok: true, saved: false });
    if (savingRef.current) return savingRef.current;
    const target = iframeRef.current?.contentWindow;
    if (!target) return Promise.resolve({ ok: true, saved: false });
    const requestId = crypto.randomUUID();
    const p = new Promise<SaveOutcome>((resolve) => {
      const timers: { ack?: ReturnType<typeof setTimeout>; result?: ReturnType<typeof setTimeout> } = {};
      const finish = (r: SaveOutcome) => {
        window.removeEventListener("message", onMessage);
        clearTimeout(timers.ack);
        clearTimeout(timers.result);
        resolve(r);
      };
      const onMessage = (ev: MessageEvent) => {
        if (ev.origin !== window.location.origin || ev.source !== target) return;
        const d = ev.data as { type?: string; requestId?: string; ok?: boolean; saved?: boolean } | null;
        if (!d || d.requestId !== requestId) return;
        if (d.type === MSG.saveAck) {
          clearTimeout(timers.ack);
          timers.result = setTimeout(() => finish({ ok: false, saved: false }), 30_000);
        } else if (d.type === MSG.saveResult) {
          finish({ ok: !!d.ok, saved: !!d.saved });
        }
      };
      window.addEventListener("message", onMessage);
      timers.ack = setTimeout(() => finish({ ok: true, saved: false }), 5_000);
      target.postMessage({ type: MSG.saveRequest, requestId }, window.location.origin);
    }).finally(() => {
      savingRef.current = null;
    });
    savingRef.current = p;
    return p;
  }, [props.readonly]);

  // 自動保存（エディタは前回の保存から変更があるときだけ保存する。開いた直後の状態は保存済みとみなす）
  useEffect(() => {
    if (props.readonly) return;
    const t = setInterval(() => void requestSave(), AUTOSAVE_MS);
    return () => clearInterval(t);
  }, [props.readonly, requestSave]);

  // editor -> parent: 新規保存で作品 ID が決まったら URL を差し替える（iframe は再読込しない）
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin || ev.source !== iframeRef.current?.contentWindow) return;
      const d = ev.data as { type?: string; projectId?: string; title?: string } | null;
      if (d?.type === MSG.renamed && typeof d.title === "string" && d.title.trim()) {
        setTitle(d.title.trim().slice(0, 200));
        return;
      }
      if (!d || d.type !== MSG.idUpdated || typeof d.projectId !== "string" || !/^[A-Za-z0-9_-]+$/.test(d.projectId)) return;
      projectIdRef.current = d.projectId;
      setCurrentId(d.projectId);
      replaceEditorUrl(props.slug, d.projectId);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [props.slug]);

  return (
    <EditorShell
      slug={props.slug}
      kind="layerling"
      projectIdRef={projectIdRef}
      readonly={props.readonly}
      title={title}
      back={props.back}
      requestSave={requestSave}
    >
      <iframe
        ref={iframeRef}
        className="min-h-0 w-full flex-1 border-0 bg-white"
        src={src}
        title={currentId ? `editor ${currentId}` : "editor"}
        allow="clipboard-read; clipboard-write; fullscreen"
      />
    </EditorShell>
  );
}
