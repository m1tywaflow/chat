"use client";

import { useEffect, useState } from "react";
import { auth, db } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { logoutUser } from "@/lib/auth";
import { doc, getDoc } from "firebase/firestore";
import { updateUser } from "@/lib/firestore/users";
import { useRouter } from "next/navigation";
import { ArrowLeft, Ban, Check, Download, FileText, Flag, LifeBuoy, Loader2, LogOut, Monitor, Shield, UserRound } from "lucide-react";
import { requestContentReports } from "@/lib/contentReportsClient";
import ThemePicker from "@/components/molecules/theme-picker/ThemePicker";
import { DEFAULT_DARK } from "@/store/theme-store";
import Link from "next/link";
import BlockedUsers from "./BlockedUsers";

const BIO_MAX = 160;
const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
const SETTINGS_SECTIONS = [
  { id: "profile", label: "Profile", Icon: UserRound },
  { id: "appearance", label: "Appearance", Icon: Monitor },
  { id: "blocked-users", label: "Blocked users", Icon: Ban },
] as const;
const railAction = "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a996ff]";
const railLink = `${railAction} text-white/75 hover:bg-[#2b2041] hover:text-white`;

export default function SettingsPage() {
  const [uid, setUid] = useState<string | null>(null);
  const [moderatorUid, setModeratorUid] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState("");
  const [initialValues, setInitialValues] = useState({ username: "", bio: "" });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [section, setSection] = useState("profile");

  const router = useRouter();

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (!u) {
        setUid(null);
        router.replace("/login");
        return;
      }

      setUid(u.uid);

      const snap = await getDoc(doc(db, "users", u.uid));

      if (snap.exists()) {
        const data = snap.data();

        setUsername(data.username || "");
        setBio(data.bio || "");
        setAvatar(data.avatar || "");
        setInitialValues({ username: data.username || "", bio: data.bio || "" });
      }
    });

    return () => unsub();
  }, [router]);

  useEffect(() => {
    if (!uid) return;
    const controller = new AbortController();
    void requestContentReports({ signal: controller.signal }, "?access=1").then((response) => {
      if (!controller.signal.aborted) setModeratorUid(response.ok ? uid : null);
    }).catch(() => {
      if (!controller.signal.aborted) setModeratorUid(null);
    });
    return () => controller.abort();
  }, [uid]);

  useEffect(() => {
    function syncSection() {
      const current = SETTINGS_SECTIONS.find(({ id }) => window.location.hash === `#${id}`);
      setSection(current?.id ?? "profile");
    }

    syncSection();
    window.addEventListener("hashchange", syncSection);
    return () => window.removeEventListener("hashchange", syncSection);
  }, []);

  const cleanUsername = username.trim().toLowerCase();
  const usernameChanged = cleanUsername !== initialValues.username;
  const usernameValid = USERNAME_RE.test(cleanUsername);
  // Only block on username format when the user actually changed it
  const usernameInvalid = usernameChanged && !usernameValid;

  const isDirty = usernameChanged || bio.trim() !== initialValues.bio;
  const canSave = isDirty && !usernameInvalid && !saving;

  async function save() {
    if (!uid || !canSave) return;

    try {
      setSaving(true);
      setError("");

      const data: { username?: string; bio?: string } = {};

      if (cleanUsername) {
        data.username = cleanUsername;
      }

      data.bio = bio.trim();

      await updateUser(uid, data);

      setUsername(cleanUsername);
      setInitialValues({ username: cleanUsername, bio: bio.trim() });
      setSaved(true);

      setTimeout(() => setSaved(false), 2500);
    } catch {
      setError("Couldn't save changes. Try again.");
    } finally {
      setSaving(false);
    }
  }

  function discard() {
    setUsername(initialValues.username);
    setBio(initialValues.bio);
    setError("");
  }

  async function logout() {
    try {
      await logoutUser();
      router.replace("/login");
    } catch {
      setError("Couldn't sign out. Try again.");
    }
  }

  const initial = cleanUsername ? cleanUsername[0].toUpperCase() : "?";

  let status: { text: string; tone: "muted" | "error" | "ok" } = {
    text: "",
    tone: "muted",
  };

  if (error) status = { text: error, tone: "error" };
  else if (usernameInvalid) status = { text: "Fix the username to save", tone: "error" };
  else if (isDirty) status = { text: "Unsaved changes", tone: "muted" };
  else if (saved) status = { text: "Changes saved", tone: "ok" };

  return (
    <main
      className="h-dvh min-w-0 overflow-y-auto"
      style={{ backgroundColor: DEFAULT_DARK.bg, color: DEFAULT_DARK.text }}
    >
      <div className="grid min-h-full content-start lg:grid-cols-[15rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] xl:grid-cols-[17rem_minmax(0,1fr)]">
        <div
          aria-hidden="true"
          className="pointer-events-none hidden lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:block lg:border-r lg:border-white/[0.08]"
          style={{ backgroundColor: DEFAULT_DARK.sideBarBg }}
        />
        <nav
          aria-label="Settings sections"
          className="border-b border-white/[0.08] px-4 pb-3 pt-3 sm:px-8 lg:sticky lg:top-0 lg:col-start-1 lg:row-start-1 lg:self-start lg:border-0 lg:px-4 lg:pb-3 lg:pt-7"
        >
          <Link href="/" className={railLink}>
            <ArrowLeft size={18} aria-hidden="true" />
            Back to chats
          </Link>
          <div className="mt-2 grid grid-cols-2 gap-1 lg:mt-6 lg:grid-cols-1">
            {SETTINGS_SECTIONS.map(({ id, label, Icon }) => (
              <a
                key={id}
                href={`#${id}`}
                aria-current={section === id ? "location" : undefined}
                className={`${railLink} aria-[current=location]:bg-[#211832] aria-[current=location]:text-white aria-[current=location]:hover:bg-[#2b2041]`}
              >
                <Icon size={18} aria-hidden="true" />
                {label}
              </a>
            ))}
          </div>
        </nav>

        <div className="mx-auto w-full min-w-0 max-w-[64rem] px-4 pb-8 pt-6 sm:px-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mx-0 lg:px-10 lg:pb-12 lg:pt-12 xl:px-12">
          <h1 className="text-[2.125rem] font-semibold leading-tight tracking-[-0.04em] sm:text-[2.5rem] lg:text-[2.75rem]">
            Settings
          </h1>

          <section id="profile" aria-labelledby="profile-title" tabIndex={-1} className="mt-6 scroll-mt-5 lg:mt-7">
            <h2 id="profile-title" className="text-xl font-semibold tracking-[-0.025em] sm:text-2xl">
              Profile
            </h2>

            <div className="mt-4 grid min-w-0 gap-4 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-5 lg:gap-6">
              <div className="flex min-w-0 items-center gap-3 sm:flex-col sm:border-r sm:border-white/[0.08] sm:pr-4 sm:pt-2">
                <div
                  className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl text-lg font-semibold sm:size-16 sm:rounded-2xl sm:text-2xl lg:size-[4.5rem]"
                  style={{ backgroundColor: DEFAULT_DARK.msgBg }}
                >
                  {avatar ? <img src={avatar} alt="" className="size-full object-cover" /> : <span aria-hidden="true">{initial}</span>}
                </div>
                <p className="min-w-0 truncate text-sm font-medium text-white/85 sm:w-full sm:text-center">
                  {cleanUsername ? `@${cleanUsername}` : "Unnamed user"}
                </p>
              </div>

              <form
                className="min-w-0 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void save();
                }}
              >
                <Field
                  id="settings-username"
                  label="Username"
                  hint="3–20 characters. Use a–z, 0–9 or _"
                  invalid={usernameInvalid}
                >
                  <input
                    id="settings-username"
                    aria-describedby="settings-username-hint"
                    aria-invalid={usernameInvalid}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="your_username"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={30}
                    className="block min-h-11 w-full rounded-xl bg-transparent px-3 text-base text-white outline-none placeholder:text-white/40 sm:min-h-10 sm:text-sm"
                  />
                </Field>

                <Field id="settings-bio" label="Bio" hint={`${bio.length} / ${BIO_MAX}`} trailingHint>
                  <textarea
                    id="settings-bio"
                    aria-describedby="settings-bio-hint"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Tell something about yourself"
                    maxLength={BIO_MAX}
                    rows={2}
                    className="block min-h-16 w-full resize-y rounded-xl bg-transparent px-3 py-2 text-base leading-relaxed text-white outline-none placeholder:text-white/40 sm:min-h-[3.75rem] sm:text-sm"
                  />
                </Field>

                <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 sm:pt-1">
                  <p
                    role="status"
                    className={`mr-auto flex min-w-0 items-center gap-2 text-sm ${status.tone === "error"
                      ? "text-rose-300"
                      : status.tone === "ok"
                        ? "text-[#b9a8ff]"
                        : "text-white/70"
                      }`}
                  >
                    {status.tone === "ok" && <Check size={15} aria-hidden="true" className="shrink-0" />}
                    {status.text === "Unsaved changes" && <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-amber-400" />}
                    {status.text}
                  </p>
                  <div className="ml-auto flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={discard}
                      disabled={!isDirty || saving}
                      className="min-h-11 cursor-pointer rounded-lg px-3 text-sm font-medium text-white/75 hover:bg-white/[0.05] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a996ff] disabled:invisible"
                    >
                      Discard
                    </button>
                    <button
                      type="submit"
                      disabled={!canSave}
                      className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#4028b0] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#5235ca] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a996ff] disabled:cursor-not-allowed disabled:bg-white/[0.06] disabled:text-white/45"
                    >
                      {saving ? (
                        <>
                          <Loader2 size={15} aria-hidden="true" className="motion-safe:animate-spin" />
                          Saving
                        </>
                      ) : "Save changes"}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </section>

          <section
            id="appearance"
            aria-labelledby="appearance-title"
            tabIndex={-1}
            className="mt-6 scroll-mt-5 border-t border-white/[0.08] pt-5 lg:mt-7"
          >
            <h2 id="appearance-title" className="mb-3 text-xl font-semibold tracking-[-0.025em] sm:text-2xl">
              Appearance
            </h2>
            <ThemePicker />
          </section>

          <section
            id="blocked-users"
            aria-labelledby="blocked-users-title"
            tabIndex={-1}
            className="mt-6 scroll-mt-5 border-t border-white/[0.08] pt-5 lg:mt-7"
          >
            <h2 id="blocked-users-title" className="mb-3 text-xl font-semibold tracking-[-0.025em] sm:text-2xl">
              Blocked users
            </h2>
            {uid && <BlockedUsers key={uid} uid={uid} />}
          </section>
        </div>

        <div className="mt-2 border-t border-white/[0.08] px-4 py-4 sm:px-8 lg:sticky lg:bottom-0 lg:col-start-1 lg:row-start-2 lg:mx-4 lg:mt-0 lg:self-end lg:px-0 lg:pb-7 lg:pt-3">
          <Link href="/download" prefetch={false} className={railLink}>
            <Download size={18} aria-hidden="true" />
            Desktop app
          </Link>
          <Link href="/support" className={railLink}>
            <LifeBuoy size={18} aria-hidden="true" />
            Support Centre
          </Link>
          <Link href="/privacy" className={railLink}>
            <Shield size={18} aria-hidden="true" />
            Privacy Policy
          </Link>
          <Link href="/content-rules" className={railLink}>
            <FileText size={18} aria-hidden="true" />
            Content Rules
          </Link>
          {uid && moderatorUid === uid && (
            <Link href="/moderation" prefetch={false} className={railLink}>
              <Flag size={18} aria-hidden="true" />
              Content reports
            </Link>
          )}
          <button
            type="button"
            onClick={logout}
            disabled={!uid}
            className={`${railAction} w-full cursor-pointer text-rose-300 hover:bg-rose-500/[0.08] hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-50`}
          >
            <LogOut size={18} aria-hidden="true" />
            Log out
          </button>
        </div>
      </div>
    </main>
  );
}

function Field({
  id,
  label,
  hint,
  trailingHint = false,
  invalid,
  children,
}: {
  id: string;
  label: string;
  hint: string;
  trailingHint?: boolean;
  invalid?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {label}
      </label>
      <div
        className={`rounded-xl border bg-[#171224] transition-colors focus-within:ring-1 ${invalid
          ? "border-rose-400/65 focus-within:ring-rose-400/65"
          : "border-white/[0.12] focus-within:border-[#a996ff] focus-within:ring-[#a996ff]/35"
          }`}
      >
        {children}
      </div>
      <p
        id={`${id}-hint`}
        className={`mt-1.5 text-xs ${trailingHint ? "text-right tabular-nums" : ""} ${invalid ? "text-rose-300" : "text-white/60"}`}
      >
        {hint}
      </p>
    </div>
  );
}
