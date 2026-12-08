"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { setSavedLoginHasPin } from "@/lib/savedLogins";
import { S } from "@/lib/strings";
import { ui } from "@/lib/ui";

const T = S.pinSettings;

/** マイページ: 参加者本人が PIN を設定・変更・解除する。 */
export function PinSettings({ slug, loginId, hasPin }: { slug: string; loginId: string; hasPin: boolean }) {
  const router = useRouter();
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function send(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setError("");
    setNotice("");
    const res = await fetch(`/3dp/api/workshops/${slug}/me`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    const j = (await res.json().catch(() => ({}))) as { error?: string; hasPin?: boolean };
    if (!res.ok) {
      setError(j.error || S.common.failed);
      return;
    }
    setSavedLoginHasPin(slug, loginId, !!j.hasPin);
    setCurrentPin("");
    setNewPin("");
    setNotice(done);
    router.refresh();
  }

  const pinInput = (value: string, set: (v: string) => void, required: boolean) => (
    <input
      value={value}
      onChange={(e) => set(e.target.value)}
      inputMode="numeric"
      pattern="\d{4}"
      maxLength={4}
      autoComplete="off"
      required={required}
    />
  );

  return (
    <section className={`${ui.card} max-w-md`}>
      <h2>{T.title}</h2>
      <p className={ui.muted}>{hasPin ? T.on : T.off}</p>
      <form
        className={ui.stack}
        onSubmit={(e) => {
          e.preventDefault();
          void send({ pin: newPin, currentPin: hasPin ? currentPin : undefined }, T.saved);
        }}
      >
        {hasPin ? (
          <label className={ui.field}>
            {T.currentPin}
            {pinInput(currentPin, setCurrentPin, true)}
          </label>
        ) : null}
        <label className={ui.field}>
          {T.newPin}
          {pinInput(newPin, setNewPin, true)}
          {hasPin ? null : <small>{T.help}</small>}
        </label>
        {error ? <p className={ui.error}>{error}</p> : null}
        {notice ? <p className={ui.ok}>{notice}</p> : null}
        <div className={ui.row}>
          <button className={ui.primary} type="submit" disabled={busy}>
            {hasPin ? T.change : T.set}
          </button>
          {hasPin ? (
            <button
              className={ui.secondary}
              type="button"
              disabled={busy}
              onClick={() => {
                if (!currentPin) {
                  setError(`${T.currentPin}を入力してください`);
                  return;
                }
                if (window.confirm(T.clearConfirm)) void send({ clearPin: true, currentPin }, T.cleared);
              }}
            >
              {T.clear}
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
