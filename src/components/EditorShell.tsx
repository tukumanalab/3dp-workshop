"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { type MutableRefObject, type ReactNode, useEffect, useRef, useState } from "react";
import type { EditorKind } from "@/lib/editors";
import { S } from "@/lib/strings";
import { ui } from "@/lib/ui";
import { EditorBadge } from "./EditorBadge";

const BASE = "/3dp";

export type SaveOutcome = { ok: boolean; saved: boolean };

/** 自動保存の間隔（Layerling / SolidCraft 共通）。保存されるのは変更があるときだけ */
export const AUTOSAVE_MS = 60_000;
/** ブラウザの戻るを受け止めるために積む履歴エントリの印 */
const TRAP_KEY = "__3dpEditorTrap";

export const editorPath = (slug: string, projectId: string) => `${BASE}/${slug}/projects/${projectId}/editor`;

/** 新規保存で作品 ID が決まったとき、URL を作品のエディタに差し替える（ページは再読込しない）。 */
export function replaceEditorUrl(slug: string, projectId: string) {
  window.history.replaceState(window.history.state, "", editorPath(slug, projectId));
}

/**
 * エディタ画面の外枠（エディタの種類に依らない部分）。
 * ヘッダー（戻る・タイトル）、タブ非表示時の保存、ブラウザの戻るの受け止め、戻る前の保存を受け持つ。
 * 保存のしかたはエディタごとに違うので requestSave で受け取る。作品 ID は projectIdRef（新規保存で決まる）。
 */
export function EditorShell(props: {
  slug: string;
  /** ヘッダーに出す、どのエディタで開いているか */
  kind: EditorKind;
  projectIdRef: MutableRefObject<string | undefined>;
  readonly?: boolean;
  title: string;
  /** ヘッダーに出す補足（閲覧専用の注意など） */
  note?: string;
  /** エディタ側のエラー（読み込み失敗など） */
  error?: string;
  /** 作品ページへ戻るときに引き継ぐ、元の一覧の条件 */
  back?: string | null;
  requestSave: () => Promise<SaveOutcome>;
  /** ヘッダーの右側に置く操作（書き出しボタンなど） */
  actions?: ReactNode;
  /** iframe。マウント後（ブラウザ上）でだけ描画する */
  children: ReactNode;
}) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saveRef = useRef(props.requestSave);
  saveRef.current = props.requestSave;
  const { projectIdRef } = props;

  useEffect(() => {
    // 新規作品を保存したあと「進む」で戻ると、URL は作品のエディタなのに新規作成のページが復元される。その作品のエディタを開き直す
    const stale = projectIdRef.current ? null : window.location.pathname.match(/\/projects\/([A-Za-z0-9_-]+)\/editor$/);
    if (stale) {
      router.replace(`/${props.slug}/projects/${stale[1]}/editor`);
      return;
    }
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // タブが非表示になるとき保存を依頼
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void saveRef.current();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // ブラウザの戻る: エディタの上に同じ URL の番兵エントリを積んでおき、戻るで番兵から外れたら保存してからもう一度戻る。
  // 番兵の state は今の state（Next の __NA と tree 付き）の複製なので、Next は同じページへの restore として扱い、エディタは消えない。
  useEffect(() => {
    if (props.readonly || !ready) return;
    const editorUrl = () => (projectIdRef.current ? editorPath(props.slug, projectIdRef.current) : undefined);
    const pushTrap = (url?: string) => window.history.pushState({ ...window.history.state, [TRAP_KEY]: true }, "", url);
    if (!window.history.state?.[TRAP_KEY]) pushTrap();
    let leaving = false;
    let disposed = false;
    const onPopState = () => {
      if (leaving || window.history.state?.[TRAP_KEY]) return;
      leaving = true;
      setBusy(true);
      setError("");
      void saveRef.current().then((r) => {
        if (disposed) return;
        setBusy(false);
        if (!r.ok) {
          // 番兵を積み直してエディタにとどまる
          leaving = false;
          pushTrap(editorUrl());
          setError(S.editor.saveFailed);
          return;
        }
        // 新規保存で作品 ID が決まっていれば、「進む」でその作品のエディタに来られるようにする
        const url = editorUrl();
        if (url) window.history.replaceState(window.history.state, "", url);
        // 保存したなら、戻った先（Next のキャッシュから復元される）を最新にする。Next の popstate 処理のあとに呼ばれる
        if (r.saved) window.addEventListener("popstate", () => router.refresh(), { once: true });
        window.history.back();
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      disposed = true;
      window.removeEventListener("popstate", onPopState);
    };
  }, [ready, props.readonly, props.slug, projectIdRef, router]);

  async function goBack() {
    setBusy(true);
    setError("");
    const r = await saveRef.current();
    setBusy(false);
    if (!r.ok) {
      setError(S.editor.saveFailed);
      return;
    }
    const id = projectIdRef.current;
    // 戻るを受け止める番兵エントリ（readonly 以外）は置き換えて履歴に残さない
    const go = props.readonly ? router.push : router.replace;
    go(id ? `/${props.slug}/projects/${id}${props.back ? `?back=${encodeURIComponent(props.back)}` : ""}` : `/${props.slug}`);
    router.refresh();
  }

  const shownError = error || props.error;
  return (
    <div className="flex h-dvh flex-col bg-canvas">
      <div className="flex min-h-12 items-center gap-3 border-b border-line bg-surface px-3">
        <button type="button" className={ui.secondary} onClick={goBack} disabled={busy}>
          <ArrowLeft size={16} />
          <span>{busy ? S.editor.saving : S.editor.back}</span>
        </button>
        <EditorBadge kind={props.kind} narrow />
        <span className="min-w-0 flex-1 truncate font-bold">{props.title}</span>
        {props.actions}
        {props.note ? <span className={`${ui.muted} hidden sm:inline`}>{props.note}</span> : null}
        {shownError ? <span className={ui.error}>{shownError}</span> : null}
      </div>
      {ready ? props.children : <p className={`${ui.muted} p-5`}>{S.editor.loading}</p>}
    </div>
  );
}
