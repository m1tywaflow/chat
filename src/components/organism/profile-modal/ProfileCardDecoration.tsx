import { isProfileCardDecoration, PROFILE_CARD_DECORATIONS } from "@/lib/profileCardDecorations";

export default function ProfileCardDecoration({
  value,
  belowBanner = false,
}: {
  value?: string | null;
  belowBanner?: boolean;
}) {
  if (!isProfileCardDecoration(value)) return null;
  const isWildflowers = value === "wildflowers";
  const position = belowBanner ? "top-[84px]" : "top-0";
  const opacity = isWildflowers
    ? belowBanner ? "opacity-40" : "opacity-30"
    : belowBanner ? "opacity-85" : "opacity-65";

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 bottom-0 bg-no-repeat ${position} ${opacity}`}
      style={{
        backgroundImage: `url(${PROFILE_CARD_DECORATIONS[value].image})`,
        backgroundSize: "100% 100%",
        maskImage: belowBanner && isWildflowers
          ? "linear-gradient(to bottom, black 86%, transparent)"
          : undefined,
      }}
    />
  );
}
