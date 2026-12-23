import Image from "next/image";
import { retryChannelPost, type ChannelOutboxPost } from "@/store/channel-outbox-store";
import { RichText } from "./ChannelShared";

export default function PendingChannelPost({ post, channelName }: {
  post: ChannelOutboxPost;
  channelName: string;
}) {
  return (
    <article
      id={`channel-post-${post.id}`}
      data-pending-channel-post
      className="w-full max-w-[380px] overflow-hidden rounded-2xl border border-white/[0.08] shadow-sm shadow-black/20"
      style={{ background: "var(--color-msg-bg)" }}
    >
      <header className="truncate px-3.5 pb-1.5 pt-2.5 text-[13.5px] font-semibold text-[#a893ff]">
        {channelName}
      </header>
      {post.imageUrl && (
        post.file?.type.startsWith("video/") ? (
          <video src={post.imageUrl} controls preload="metadata" className="aspect-video max-h-64 w-full bg-black/20 object-contain" />
        ) : (
          <Image
            src={post.imageUrl}
            alt="Attached image"
            width={380}
            height={214}
            unoptimized
            className="aspect-video max-h-64 w-full bg-black/20 object-contain"
          />
        )
      )}
      <div className="px-3.5 pb-2.5 pt-1.5">
        {post.text && <div className="text-sm leading-relaxed"><RichText text={post.text} /></div>}
        <div className="mt-1 flex items-center justify-end gap-2 text-xs">
          <span role="status" className={post.sendFailed ? "text-red-400" : "text-zinc-500"}>
            {post.sendFailed ? "Couldn’t publish" : "Publishing…"}
          </span>
          {post.sendFailed && (
            <button type="button" onClick={() => retryChannelPost(post.id)} className="cursor-pointer rounded px-2 py-1 font-semibold text-[#a893ff] hover:bg-[#7c5cff]/15 focus-visible:outline-2 focus-visible:outline-[#a893ff]">
              Retry
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
