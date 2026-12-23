"use client";

import { useEffect } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useAuthStore } from "@/store/auth-store";
import { usePersonalOutbox } from "@/store/personal-outbox-store";
import { useGroupOutbox } from "@/store/group-outbox-store";
import { useChannelOutbox } from "@/store/channel-outbox-store";
import { usePresence } from "@/hooks/usePresence";
import { setLocalSearchUser } from "@/lib/localMessageSearch";
import { setConversationPreviewUser } from "@/lib/conversationPreview";

export default function AuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const setFirebaseUser = useAuthStore((state) => state.setFirebaseUser);
  const setLoading = useAuthStore((state) => state.setLoading);
  const uid = useAuthStore((state) => state.firebaseUser?.uid ?? null);

  usePresence(uid);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setLocalSearchUser(user?.uid ?? null);
      setConversationPreviewUser(user?.uid ?? null);
      void usePersonalOutbox.getState().keepForUser(user?.uid ?? null);
      void useGroupOutbox.getState().keepForUser(user?.uid ?? null);
      void useChannelOutbox.getState().keepForUser(user?.uid ?? null);
      setFirebaseUser(user);
      setLoading(false);
    });
    return unsub;
  }, [setFirebaseUser, setLoading]);

  return <>{children}</>;
}
