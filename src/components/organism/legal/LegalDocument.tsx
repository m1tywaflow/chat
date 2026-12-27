import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

type Props = {
  title: string;
  description: string;
  related: { href: string; label: string };
  children: ReactNode;
};

const linkStyle = "rounded-sm text-violet-300 underline underline-offset-4 hover:text-violet-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-400";
const contactEmail = "nexo1.support@gmail.com";

export default function LegalDocument({ title, description, related, children }: Props) {
  return (
    <main className="min-h-dvh bg-[#09080f] text-white">
      <article className="mx-auto max-w-[46rem] px-5 py-7 sm:px-8 sm:py-12">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-sm text-sm font-medium text-zinc-400 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-400"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Back to Nexo
        </Link>
        <header className="mb-8 mt-8 border-b border-white/10 pb-6">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-3 text-base leading-7 text-zinc-300">{description}</p>
        </header>
        <div className="space-y-7 text-sm leading-7 text-zinc-300 sm:text-base [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-white [&_li+li]:mt-1 [&_p+p]:mt-3 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
          {children}
        </div>
        <footer className="mt-9 border-t border-white/10 pt-5 text-sm">
          <Link href={related.href} className={linkStyle}>{related.label}</Link>
        </footer>
      </article>
    </main>
  );
}

export function LegalContact() {
  return <a href={`mailto:${contactEmail}`} className={`${linkStyle} break-all`}>{contactEmail}</a>;
}
