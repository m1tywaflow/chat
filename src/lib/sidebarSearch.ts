import { getUsernameFromProfileLink } from "./profile-links";

export const SIDEBAR_SEARCH_TABS = ["chats", "channels", "people"] as const;
export type SidebarSearchTab = typeof SIDEBAR_SEARCH_TABS[number];

export function getSidebarSearchIntent(tab: SidebarSearchTab, value: string) {
  const query = value.trim();
  const profile = getUsernameFromProfileLink(query);
  const username = /^@?[a-z0-9_]{1,20}$/i.test(query) ? query.replace(/^@/, "") : "";
  return {
    profile,
    people: tab === "people" ? profile ?? query.replace(/^@/, "") : tab === "chats" ? profile ?? username : "",
    channels: tab === "channels" ? query : "",
    messages: tab !== "people" && !profile && !query.startsWith("@") ? query : "",
  };
}
