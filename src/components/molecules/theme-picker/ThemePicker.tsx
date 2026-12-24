"use client";

import { Check } from "lucide-react";
import { saveThemeToFirestore } from "@/hooks/useTheme";
import { auth } from "@/lib/firebase";
import { resolveTheme, useThemeStore, type CustomTheme, type ThemeMode } from "@/store/theme-store";

const MODES: { id: ThemeMode; label: string }[] = [
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
  { id: "custom", label: "Custom" },
];

const COLOR_FIELDS: { key: keyof CustomTheme; label: string }[] = [
  { key: "chatBg", label: "Chat background" },
  { key: "msgBg", label: "Message background" },
  { key: "text", label: "Text color" },
  { key: "sideBarBg", label: "Sidebar background" },
];

export default function ThemePicker() {
  const { mode, customTheme, setMode, setCustomTheme } = useThemeStore();

  async function handleMode(m: ThemeMode) {
    setMode(m);
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    await saveThemeToFirestore(uid, m, customTheme);
  }

  async function handleColor(key: keyof CustomTheme, value: string) {
    const updated = { ...customTheme, [key]: value };
    setCustomTheme({ [key]: value });
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    await saveThemeToFirestore(uid, mode, updated);
  }

  return (
    <div>
      <div role="group" aria-label="Theme" className="grid grid-cols-3 gap-2 sm:gap-4 xl:gap-6">
        {MODES.map(({ id, label }) => {
          const selected = mode === id;
          const preview = resolveTheme(id, customTheme);

          return (
            <button
              key={id}
              type="button"
              onClick={() => handleMode(id)}
              aria-pressed={selected}
              className={`min-w-0 cursor-pointer rounded-[0.875rem] border bg-white/[0.025] p-1.5 text-left text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a996ff] sm:p-3 lg:p-3.5 ${
                selected ? "border-[#a996ff] ring-1 ring-[#a996ff]/50" : "border-white/[0.1] hover:border-white/35"
              }`}
            >
              <ThemePreview theme={preview} />
              <span className="flex min-h-9 items-center gap-1 px-0.5 pt-1.5 text-xs font-semibold sm:min-h-10 sm:gap-2 sm:px-1 sm:text-sm">
                {selected && (
                  <span className="flex size-3.5 shrink-0 items-center justify-center rounded-full bg-[#a996ff] text-[#0b0812] sm:size-[1.125rem]">
                    <Check size={12} strokeWidth={3} aria-hidden="true" />
                  </span>
                )}
                {label}
                {id === "custom" && (
                  <span aria-hidden="true" className="ml-auto hidden gap-1 sm:flex">
                    {(["sideBarBg", "chatBg", "msgBg"] as const).map((field) => (
                      <span key={field} className="size-3 rounded-sm border border-white/15 lg:size-4" style={{ backgroundColor: preview[field] }} />
                    ))}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {mode === "custom" && (
        <div className="mt-4 grid gap-2 rounded-xl border border-white/[0.1] bg-[#171224] p-3 sm:grid-cols-2 sm:p-4">
          {COLOR_FIELDS.map(({ key, label }) => (
            <label key={key} className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-2 text-sm text-white/80 hover:bg-white/[0.05] focus-within:ring-1 focus-within:ring-[#a996ff]">
              <span>{label}</span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-xs tabular-nums text-white/65" aria-hidden="true">
                  {customTheme[key]}
                </span>
                <span className="relative size-7 overflow-hidden rounded-lg border border-white/20" style={{ backgroundColor: customTheme[key] }}>
                  <input
                    type="color"
                    aria-label={label}
                    value={customTheme[key]}
                    onChange={(e) => handleColor(key, e.target.value)}
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                  />
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function ThemePreview({ theme }: { theme: CustomTheme }) {
  return (
    <span
      aria-hidden="true"
      className="grid h-[4.25rem] grid-cols-[36%_1fr] overflow-hidden rounded-lg border border-white/10 sm:h-[6.5rem] xl:h-[7.5rem]"
      style={{ backgroundColor: theme.chatBg, color: theme.text }}
    >
      <span className="flex flex-col justify-center gap-1.5 border-r border-current/10 p-1.5 sm:gap-2.5 sm:p-2.5" style={{ backgroundColor: theme.sideBarBg }}>
        {[0, 1, 2].map((row) => (
          <span key={row} className="flex items-center gap-1 sm:gap-1.5">
            <span className="size-1.5 shrink-0 rounded-full bg-current/25 sm:size-2.5" />
            <span className="h-0.5 w-3/4 rounded-full bg-current/30 sm:h-1" />
          </span>
        ))}
      </span>
      <span className="flex min-w-0 flex-col justify-center gap-1 p-1.5 sm:gap-1.5 sm:p-2.5">
        <span className="flex h-[24%] w-[76%] items-center rounded-[0.45rem] rounded-bl-[0.18rem] px-1 sm:px-2" style={{ backgroundColor: theme.msgBg }}>
          <span className="h-0.5 w-4/5 rounded-full bg-current/35 sm:h-1" />
        </span>
        <span className="flex h-[24%] w-[59%] items-center rounded-[0.45rem] rounded-bl-[0.18rem] px-1 sm:px-2" style={{ backgroundColor: theme.msgBg }}>
          <span className="h-0.5 w-3/4 rounded-full bg-current/35 sm:h-1" />
        </span>
        <span className="flex h-[24%] w-[70%] items-center self-end rounded-[0.45rem] rounded-br-[0.18rem] bg-linear-to-r from-[#5b3df0] to-[#4028b0] px-1 text-white sm:px-2">
          <span className="h-0.5 w-4/5 rounded-full bg-current/65 sm:h-1" />
        </span>
      </span>
    </span>
  );
}
