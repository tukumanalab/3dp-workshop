"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { forgetLogin, loadSavedLogins, rememberLogin, type SavedLogin } from "@/lib/savedLogins";
import { S } from "@/lib/strings";
import { ui } from "@/lib/ui";

type Joined = { loginId: string; displayName: string; hasPin: boolean };

/**
 * 表示名で参加・再ログインするフォーム。同じ名前は同じ人として扱う（サーバ側で判定）。
 * PIN を設定している名前なら、サーバが needPin を返すので PIN 欄を出す。
 */
export function JoinForm({
  slug,
  requireCode,
  initialCode,
  initialName = "",
}: {
  slug: string;
  requireCode: boolean;
  initialCode: string;
  initialName?: string;
}) {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState(initialCode);
  const [displayName, setDisplayName] = useState(initialName);
  const [pin, setPin] = useState("");
  const [needPin, setNeedPin] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<SavedLogin[]>([]);
  const pinRef = useRef<HTMLInputElement>(null);

  // localStorage はマウント後に読む（SSR との差異を避ける）
  useEffect(() => setSaved(loadSavedLogins(slug)), [slug]);
  useEffect(() => {
    if (needPin) pinRef.current?.focus();
  }, [needPin]);

  async function submit(name: string, code: string, pinValue: string) {
    setBusy(true);
    setError("");
    const res = await fetch(`/3dp/api/workshops/${slug}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ displayName: name, joinCode: code || undefined, pin: pinValue || undefined }),
    });
    const j = (await res.json().catch(() => ({}))) as { error?: string; needPin?: boolean; participant?: Joined };
    if (!res.ok || !j.participant) {
      setBusy(false);
      if (j.needPin) setNeedPin(true);
      setError(j.error || S.common.failed);
      return;
    }
    const p = j.participant;
    rememberLogin(slug, { loginId: p.loginId, displayName: p.displayName, hasPin: !!p.hasPin, joinCode: code || undefined });
    router.push(`/${slug}`);
    router.refresh();
  }

  return (
    <div className={ui.stack}>
      {saved.length ? (
        <div className={`${ui.card} ${ui.stack}`}>
          <h2>{S.join.savedLogins}</h2>
          <ul className="grid gap-2">
            {saved.map((l) => (
              <li key={l.loginId} className="flex flex-wrap items-center gap-2">
                <button
                  className={`${ui.secondary} min-w-0 flex-1 justify-start`}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setDisplayName(l.displayName);
                    if (l.joinCode && !joinCode) setJoinCode(l.joinCode);
                    setPin("");
                    if (l.hasPin) {
                      setNeedPin(true);
                      setError(S.join.pinRequired);
                      pinRef.current?.focus();
                    } else {
                      setNeedPin(false);
                      void submit(l.displayName, joinCode || l.joinCode || "", "");
                    }
                  }}
                >
                  <span className="truncate">{l.displayName}</span>
                </button>
                <button
                  className={`${ui.muted} cursor-pointer underline-offset-2 hover:text-ink hover:underline`}
                  type="button"
                  onClick={() => setSaved(forgetLogin(slug, l.loginId))}
                >
                  {S.join.forget}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <form
        className={`${ui.card} ${ui.stack}`}
        onSubmit={(e) => {
          e.preventDefault();
          void submit(displayName, requireCode ? joinCode : "", needPin ? pin : "");
        }}
      >
        {requireCode ? (
          <label className={ui.field}>
            {S.join.joinCode}
            <input value={joinCode} onChange={(e) => setJoinCode(e.target.value)} autoCapitalize="characters" autoComplete="off" />
          </label>
        ) : null}
        <label className={ui.field}>
          {S.join.displayName}
          <input
            value={displayName}
            onChange={(e) => {
              setDisplayName(e.target.value);
              if (needPin) {
                setNeedPin(false);
                setPin("");
                setError("");
              }
            }}
            required
            maxLength={40}
            autoComplete="off"
          />
          <small>{S.join.displayNameHelp}</small>
        </label>
        {needPin ? (
          <label className={ui.field}>
            {S.join.pin}
            <input
              ref={pinRef}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              autoComplete="off"
              required
            />
          </label>
        ) : null}
        {error ? <p className={ui.error}>{error}</p> : null}
        <button className={ui.primary} type="submit" disabled={busy}>
          {S.join.submit}
        </button>
      </form>
      <Link href={`/${slug}`} className={ui.muted}>
        {S.common.back}
      </Link>
    </div>
  );
}
