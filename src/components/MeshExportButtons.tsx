"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { S } from "@/lib/strings";
import { ui } from "@/lib/ui";

const BASE = "/3dp";
/** wasm の初回読み込みを待つ上限（SolidCraftFrame と同じ） */
const LOAD_TIMEOUT_MS = 5 * 60_000;
/** 書き出したファイルを SolidCraft がダウンロードに渡し終えるまで待つ時間 */
const HANDOFF_MS = 1_500;
/** 書き出し後に裏の SolidCraft を片付けるまでの時間（ダウンロードが始まってから消す） */
const DISPOSE_MS = 5_000;

export const MESH_FORMATS = ["stl", "3mf"] as const;
export type MeshFormat = (typeof MESH_FORMATS)[number];
const COMMAND: Record<MeshFormat, string> = { stl: "file.export_stl", "3mf": "file.export_3mf" };

type ScApi = {
  request(method: string, params?: Record<string, unknown>): Promise<unknown>;
  execute(command: string, params?: Record<string, unknown>): Promise<unknown>;
};

/** ダウンロードのファイル名にできない文字を置き換える */
export function meshFileName(name: string, format: MeshFormat): string {
  const base = name.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, "_").replace(/^[\s.]+|[\s.]+$/g, "").slice(0, 100);
  return `${base || "design"}.${format}`;
}

/**
 * SolidCraft の設計を STL / 3MF で書き出してダウンロードする。
 * 埋め込み編集モード（?embed=editor）の SolidCraft はファイルを利用者に渡さない（書き出しても何も起きない）ため、
 * 通常モードの SolidCraft を見えない iframe で開き、設計を読み込ませて書き出す。
 * 通常モードでは /downloads/ に書いたファイルが、SolidCraft 自身の処理でダウンロードになる（SolidCraft は改変しない）。
 */
export function MeshExportButtons(props: {
  /** 例: /3dp/solidcraft/ */
  editorBase: string;
  /** ファイル名にする作品名 */
  name: string;
  /** 保存済みの作品から書き出す */
  projectId?: string;
  /** エディタで開いている設計（未保存の変更を含む）から書き出す */
  getDesign?: () => Promise<string>;
  /** エディタのヘッダー用の小さいボタン */
  compact?: boolean;
}) {
  const [busy, setBusy] = useState<MeshFormat | null>(null);
  const [error, setError] = useState("");

  async function designText(): Promise<string> {
    if (props.getDesign) return props.getDesign();
    if (!props.projectId) throw new Error("no design");
    const res = await fetch(`${BASE}/api/projects/${encodeURIComponent(props.projectId)}/download.json`, { cache: "no-store" });
    if (!res.ok) throw new Error(`GET ${res.status}`);
    return res.text();
  }

  async function run(format: MeshFormat) {
    if (busy) return;
    setBusy(format);
    setError("");
    const frame = document.createElement("iframe");
    // 描画が止まると SolidCraft の処理も進まないので、display:none にせず透明にして画面の隅に置く
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:480px;height:360px;opacity:0;pointer-events:none;border:0;z-index:-1";
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.src = new URL(props.editorBase, window.location.origin).toString();
    try {
      const text = await designText();
      document.body.appendChild(frame);
      const started = Date.now();
      let api: ScApi | undefined;
      while (!(api = (frame.contentWindow as (Window & { solidcraft?: ScApi }) | null)?.solidcraft)) {
        if (Date.now() - started > LOAD_TIMEOUT_MS) throw new Error("timeout");
        await new Promise((r) => setTimeout(r, 300));
      }
      const imported = (await api.request("document.import", { text, name: props.name })) as { revision?: number };
      await api.execute(COMMAND[format], { path: `/downloads/${meshFileName(props.name, format)}` });
      // 読み込んだ設計を保存済みにしておく（ページを離れるときの確認やブラウザ内への控えを出さない）
      if (typeof imported?.revision === "number") await api.request("document.saved", { revision: imported.revision }).catch(() => undefined);
      await new Promise((r) => setTimeout(r, HANDOFF_MS));
    } catch (e) {
      console.error(e);
      setError(S.mesh.failed);
    } finally {
      setBusy(null);
      setTimeout(() => frame.remove(), DISPOSE_MS);
    }
  }

  // エディタのヘッダーでは、スマホ幅だと作品名が入らなくなるので隠す（スマホでは作品ページのボタンから書き出す）
  const cls = props.compact
    ? "hidden min-h-8 shrink-0 sm:inline-flex cursor-pointer items-center gap-1 rounded-full border border-line bg-surface px-2.5 text-xs font-bold text-ink hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-50"
    : ui.secondary;
  return (
    <>
      {MESH_FORMATS.map((f) => (
        <button key={f} type="button" className={cls} onClick={() => void run(f)} disabled={busy !== null} title={S.mesh.hint}>
          <Download size={props.compact ? 14 : 16} aria-hidden="true" />
          <span>{busy === f ? S.mesh.busy : props.compact ? S.mesh.short[f] : S.mesh.label[f]}</span>
        </button>
      ))}
      {error ? <span className={ui.error}>{error}</span> : null}
    </>
  );
}
