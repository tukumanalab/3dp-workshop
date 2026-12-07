/**
 * この端末で参加した人をこのブラウザ（localStorage）に記録し、名前のワンタップで入り直せるようにする。
 * PIN は保存しない。参加コードは掲示されるものなので、PIN の無い人の入り直し用に一緒に持つ。
 * loginId は内部用のキー（画面には出さない）。教室の共用端末を想定し、ワークショップごとに新しい順で数件まで持つ。
 */
export type SavedLogin = { loginId: string; displayName: string; hasPin: boolean; joinCode?: string; savedAt: number };

const KEY = "3dp-workshop.logins";
const MAX_PER_WORKSHOP = 5;

function readAll(): Record<string, SavedLogin[]> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, SavedLogin[]>) : {};
  } catch {
    return {};
  }
}

function writeAll(all: Record<string, SavedLogin[]>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable */
  }
}

function isSavedLogin(v: unknown): v is SavedLogin {
  const o = v as SavedLogin | null;
  return !!o && typeof o.loginId === "string" && o.loginId !== "" && typeof o.displayName === "string";
}

export function loadSavedLogins(slug: string): SavedLogin[] {
  const list = readAll()[slug];
  if (!Array.isArray(list)) return [];
  return list
    .filter(isSavedLogin)
    .map((l) => ({
      ...l,
      hasPin: !!l.hasPin,
      joinCode: typeof l.joinCode === "string" && l.joinCode ? l.joinCode : undefined,
      savedAt: Number(l.savedAt) || 0,
    }))
    .sort((a, b) => b.savedAt - a.savedAt);
}

export function rememberLogin(slug: string, entry: Omit<SavedLogin, "savedAt">): SavedLogin[] {
  const all = readAll();
  const rest = loadSavedLogins(slug).filter((l) => l.loginId !== entry.loginId);
  const list = [{ ...entry, savedAt: Date.now() }, ...rest].slice(0, MAX_PER_WORKSHOP);
  writeAll({ ...all, [slug]: list });
  return list;
}

export function forgetLogin(slug: string, loginId: string): SavedLogin[] {
  const all = readAll();
  const list = loadSavedLogins(slug).filter((l) => l.loginId !== loginId);
  if (list.length) all[slug] = list;
  else delete all[slug];
  writeAll(all);
  return list;
}

/** マイページで PIN を設定・解除したときに、この端末の記録を合わせる。 */
export function setSavedLoginHasPin(slug: string, loginId: string, hasPin: boolean) {
  const all = readAll();
  const list = loadSavedLogins(slug);
  if (!list.some((l) => l.loginId === loginId)) return;
  writeAll({ ...all, [slug]: list.map((l) => (l.loginId === loginId ? { ...l, hasPin } : l)) });
}
