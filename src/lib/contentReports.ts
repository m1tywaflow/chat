export const reportReasons = {
  harassment: "Harassment or threats",
  hate: "Hateful conduct",
  sexual: "Sexual content or exploitation",
  privacy: "Private information",
  spam: "Spam, scam, or impersonation",
  other: "Other rule violation",
} as const;

export type ReportReason = keyof typeof reportReasons;
export type ReportAction = "hide" | "dismiss";
export type ReportOutcome = "hidden" | "dismissed" | "unavailable";
export type ReportTarget = {
  kind: "chat" | "group" | "channel";
  conversationId: string;
  contentId: string;
};

export type ReportRow = {
  id: string;
  target: ReportTarget;
  reason: ReportReason;
  excerpt: string;
  imageOrVideo: boolean;
  voice: boolean;
  createdAt: string;
  reviewed: boolean;
  outcome: ReportOutcome | null;
};
