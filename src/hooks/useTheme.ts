"use client";

import { useEffect } from "react";
import {
  useThemeStore,
  CustomTheme,
  DEFAULT_DARK,
  DEFAULT_LIGHT,
  isThemeMode,
} from "@/store/theme-store";
import { auth, db } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { doc, onSnapshot, updateDoc, type Unsubscribe } from "firebase/firestore";

function applyTheme(theme: CustomTheme, mode: "dark" | "light" | "custom") {
  const root = document.documentElement;
  root.style.setProperty("--color-bg", theme.bg);
  root.style.setProperty("--color-text", theme.text);
  root.style.setProperty("--color-msg-bg", theme.msgBg);
  root.style.setProperty("--color-chat-bg", theme.chatBg);
  root.style.setProperty("--color-sidebar-bg", theme.sideBarBg);
  root.style.setProperty("--background", theme.bg);
  root.style.setProperty("--foreground", theme.text);
  root.dataset.theme = mode;
  root.style.colorScheme = mode === "light" ? "light" : "dark";
}

export function useTheme() {
  const { mode, customTheme, setMode, setCustomTheme } = useThemeStore();

  useEffect(() => {
    if (mode === "dark") applyTheme(DEFAULT_DARK, mode);
    else if (mode === "light") applyTheme(DEFAULT_LIGHT, mode);
    else applyTheme(customTheme, mode);
  }, [mode, customTheme]);

  useEffect(() => {
    let unsubscribeTheme: Unsubscribe | undefined;
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      unsubscribeTheme?.();
      unsubscribeTheme = undefined;
      if (!user) return;
      const ref = doc(db, "users", user.uid);
      unsubscribeTheme = onSnapshot(ref, (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        if (isThemeMode(data.themeMode)) setMode(data.themeMode);
        if (data.customTheme) setCustomTheme(data.customTheme);
      });
    });
    return () => {
      unsubscribeTheme?.();
      unsubscribeAuth();
    };
  }, [setMode, setCustomTheme]);
}

export async function saveThemeToFirestore(
  uid: string,
  mode: string,
  customTheme: CustomTheme
) {
  await updateDoc(doc(db, "users", uid), {
    themeMode: mode,
    customTheme,
  });
}
