import type { Timestamp } from "firebase/firestore";
import type { Poll, PollVotes } from "@/lib/polls";

export type GroupRole = "owner" | "admin" | "member";

export type LastMessageType = "text" | "image" | "voice" | "poll";

export interface Group {
  id: string;
  name: string;
  avatarUrl?: string;
  ownerId: string;
  admins: string[];
  members: string[];
  memberCount: number;
  createdAt: Timestamp;
  ownerName: string;
  lastMessage?: {
    messageId: string;
    text: string;
    type?: LastMessageType;
    imageUrl?: string | null;
    voiceUrl?: string | null;
    senderId: string;
    senderName: string;
    createdAt: Timestamp;
  };
  order?: Record<string, number>;
  unreadCounts?: Record<string, number>;
  unreadMentionCounts?: Record<string, number>;
}

export interface GroupMessage {
  id: string;
  type?: "poll";
  text: string;
  imageUrl?: string | null;
  voiceUrl?: string | null;
  duration?: number;
  waveform?: number[];
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string | null;
  replyTo?: {
    id: string;
    text: string;
    imageUrl?: string;
  } | null;
  createdAt: any;
  readBy: string[];
  reactions: Record<string, string[]>;
  lastReadBy?: string;
  reactionChange?: {
    token: string;
    uid: string;
    added: boolean;
  };
  forwardedFrom?: import("@/types/forward").ForwardedFrom | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
  poll?: Poll;
  pollVotes?: PollVotes;
}
