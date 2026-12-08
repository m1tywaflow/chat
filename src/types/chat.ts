import { User } from "./user";

export interface Chat {
  id: string;
  participant: User;
  lastMessage: string;
  lastMessageTime: string;
  unreadCount: number;
  unreadMentionCount?: number;
  isSaved?: boolean;
  deleted?: {
    [uid: string]: boolean;
  };
}
