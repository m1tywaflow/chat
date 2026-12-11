import { ChevronRight } from "lucide-react";

export default function ArchiveRow({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="sb-action flex h-11 w-full cursor-pointer items-center justify-between px-[18px] text-left text-[14.5px] font-semibold"
    >
      Archived chats
      <ChevronRight aria-hidden="true" size={16} className="text-[var(--sb-muted)]" />
    </button>
  );
}
