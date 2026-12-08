export default function UnreadMentionBadge({ count = 0 }: { count?: number }) {
  if (count <= 0) return null;

  const label = `${count} unread ${count === 1 ? "mention" : "mentions"}`;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="flex h-[18px] shrink-0 items-center rounded-full bg-indigo-600 px-1.5 text-[10px] font-bold tabular-nums text-white"
    >
      @{count > 99 ? "99+" : count}
    </span>
  );
}
