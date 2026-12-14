import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, ChevronDown, Download, LifeBuoy } from "lucide-react";

export const metadata: Metadata = {
  title: "Support Centre | Nexo",
  description: "Get help with Nexo, update the Windows app, and report a bug.",
};

const REPOSITORY = "https://github.com/m1tywaflow/chat";
const focusStyle = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400";
const faqs = [
  {
    question: "Why can't I log in?",
    answer: "Enter the username you registered with and check that Caps Lock is off. If the desktop app will not let you sign in, open Nexo in your browser and try the same credentials there.",
  },
  {
    question: "What if the Windows app opens to a blank screen?",
    answer: "Right-click the Nexo icon in the system tray and select Quit. Install the latest release and open it again. If the screen is still blank, try Nexo in your browser and include that result in your bug report.",
  },
  {
    question: "What if a photo or message fails to send?",
    answer: "Check your connection, then select Retry beneath the failed message in a direct chat. Keep the tab or app window open until the message sends so your attachment is still available.",
  },
  {
    question: "Where can I find shared photos, videos, and links?",
    answer: "Open Media gallery from the chat menu, or open Media from the group's or channel's info panel. Select Photos, Videos, or Links, then choose Go to message to see the original conversation.",
  },
];

export default function SupportPage() {
  return (
    <main className="min-h-dvh bg-[#09080f] text-white">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-gradient-to-b from-violet-600/10 to-transparent" />
      <div className="relative mx-auto max-w-[700px] px-5 py-7 sm:px-8 sm:py-12">
        <Link href="/" className={`inline-flex items-center gap-2 rounded-sm text-sm font-medium text-zinc-400 hover:text-white ${focusStyle}`}>
          <ArrowLeft size={16} aria-hidden="true" />
          Back to Nexo
        </Link>

        <header className="mb-7 mt-8 sm:mt-10">
          <LifeBuoy size={27} className="mb-3 text-violet-300" aria-hidden="true" />
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Support Centre</h1>
          <p className="mt-2 text-sm leading-6 text-zinc-400">
            Get help with your account, messages, and the Windows app.
          </p>
        </header>

        <section aria-label="Support links" className="grid gap-3 sm:grid-cols-2">
          <Link
            href="/download"
            prefetch={false}
            className={`group flex min-w-0 flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.035] p-4 hover:border-violet-400/40 hover:bg-violet-400/[0.07] ${focusStyle}`}
          >
            <span className="flex items-center justify-between gap-3 text-sm font-semibold">
              Windows download
              <Download size={17} className="shrink-0 text-violet-300" aria-hidden="true" />
            </span>
            <span className="text-sm leading-5 text-zinc-400">Get the latest desktop installer.</span>
          </Link>
          <a
            href={`${REPOSITORY}/issues/new`}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex min-w-0 flex-col gap-2 rounded-2xl border border-violet-400/30 bg-violet-400/[0.08] p-4 hover:border-violet-400/50 hover:bg-violet-400/[0.14] ${focusStyle}`}
          >
            <span className="flex items-center justify-between gap-3 text-sm font-semibold">
              Report a bug on GitHub
              <ArrowUpRight size={17} className="shrink-0 text-violet-300" aria-hidden="true" />
            </span>
            <span className="text-sm leading-5 text-zinc-300">Include your Nexo version and the steps to reproduce it. GitHub issues are public.</span>
          </a>
        </section>

        <section aria-labelledby="questions-heading" className="mt-9">
          <h2 id="questions-heading" className="mb-3 text-lg font-semibold">Common questions</h2>
          <div className="divide-y divide-white/[0.08] rounded-xl border border-white/10 bg-white/[0.025]">
            {faqs.map(({ question, answer }) => (
              <details key={question} className="group">
                <summary className={`flex cursor-pointer list-none items-center justify-between gap-4 rounded-lg px-4 py-4 text-sm font-medium marker:content-none [&::-webkit-details-marker]:hidden ${focusStyle}`}>
                  {question}
                  <ChevronDown size={16} className="shrink-0 text-zinc-500 transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="px-4 pb-4 text-sm leading-6 text-zinc-400">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <p className="mt-6 text-sm leading-6 text-zinc-500">
          For security reports, follow the{" "}
          <a
            href={`${REPOSITORY}/blob/main/SECURITY.md`}
            target="_blank"
            rel="noopener noreferrer"
            className={`rounded-sm text-violet-300 underline underline-offset-4 hover:text-violet-200 ${focusStyle}`}
          >
            Nexo security policy
          </a>.
        </p>
      </div>
    </main>
  );
}
