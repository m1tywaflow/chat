"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import MainSection from "@/components/organism/main/mainSec";
import AppLoader from "@/components/UI/AppLoader";
import { MessageReminders } from "@/components/organism/message-reminders/MessageReminders";
import MessageLinkOpener from "@/components/organism/main/MessageLinkOpener";
import { isMessageLinkHash } from "@/lib/message-links";

export default function Home() {
  const router = useRouter();
  const { firebaseUser, isAuthenticated, loading } = useCurrentUser();

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      const { hash } = window.location;
      router.replace(isMessageLinkHash(hash) ? `/login${hash}` : "/login");
    }
  }, [loading, isAuthenticated, router]);

  if (loading || !firebaseUser) {
    return <AppLoader />;
  }

  return (
    <MessageReminders key={firebaseUser.uid} uid={firebaseUser.uid}>
      <MessageLinkOpener uid={firebaseUser.uid} />
      <MainSection />
    </MessageReminders>
  );
}
