export const PROFILE_CARD_DECORATIONS = {
  wildflowers: {
    label: "Wildflowers",
    image: "/profile-decorations/wildflowers.webp",
  },
  "violet-crosses": {
    label: "Violet Crosses",
    image: "/profile-decorations/violet-crosses.webp",
  },
  "pink-bows": {
    label: "Pink Bows",
    image: "/profile-decorations/pink-bows.webp",
  },
} as const;

export type ProfileCardDecorationId = keyof typeof PROFILE_CARD_DECORATIONS;

export function isProfileCardDecoration(value: unknown): value is ProfileCardDecorationId {
  return typeof value === "string" && Object.hasOwn(PROFILE_CARD_DECORATIONS, value);
}
