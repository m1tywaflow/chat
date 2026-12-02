"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { auth } from "@/lib/firebase";
import { findUserByUsername } from "@/lib/firestore/users";
import { createOrGetChat } from "@/lib/firestore/chats";
import { useChatStore } from "@/store/chat-store";
import UserProfileModal from "@/components/organism/profile-modal/UserProfileModal";
import type { User } from "@/types/user";

export default function SharedProfilePage() {
  const { username } = useParams<{ username: string }>();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    findUserByUsername(username)
      .catch(() => null)
      .then((result) => {
        if (!cancelled) {
          setUser(result);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [username]);

  const close = useCallback(() => router.replace("/"), [router]);
  const openChat = useCallback(async () => {
    const currentUser = auth.currentUser;
    if (!currentUser || !user || currentUser.uid === user.id) {
      close();
      return;
    }
    const chatId = await createOrGetChat(currentUser.uid, user.id);
    useChatStore.getState().setActiveChat(chatId);
    router.replace("/");
  }, [close, router, user]);

  if (loading) return <div className="min-h-screen bg-[#0d0b17]" />;
  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0d0b17] px-6 text-center text-sm text-zinc-400">
        This profile is unavailable.
      </main>
    );
  }

  return <UserProfileModal user={user} onClose={close} onWrite={openChat} />;
}
