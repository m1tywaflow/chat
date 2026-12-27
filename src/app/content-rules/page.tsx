import type { Metadata } from "next";
import LegalDocument, { LegalContact } from "@/components/organism/legal/LegalDocument";

const title = "Content Rules";
const description = "These rules apply to profiles, private and group conversations, channels, comments, and anything you share through Nexo.";

export const metadata: Metadata = { title: `${title} | Nexo`, description };

export default function ContentRulesPage() {
  return (
    <LegalDocument title={title} description={description} related={{ href: "/privacy", label: "Privacy Policy" }}>
      <section>
        <h2>Content and conduct we prohibit</h2>
        <ul>
          <li>Harassment, bullying, stalking, credible threats, and encouraging violence or self-harm.</li>
          <li>Hateful conduct or attacks based on characteristics such as race, ethnicity, religion, disability, sexual orientation, or gender identity.</li>
          <li>Sexual exploitation or grooming of minors, sexually explicit content, and intimate imagery shared without consent. Do not copy or forward abusive material to report it.</li>
          <li>Sharing someone’s private information without permission, such as a home address, private messages, or login details.</li>
          <li>Spam, scams, impersonation, phishing, and distributing harmful software or links.</li>
          <li>Content that violates the law or rights of others, including copyright and privacy rights.</li>
        </ul>
      </section>
      <section>
        <h2>Reporting a violation</h2>
        <p>Open the menu on a direct message, group message, or channel post, choose <strong>Report</strong>, and select a reason. Moderators can see the reason and a short excerpt of the reported content.</p>
        <p>For issues you can’t report from a menu, email <LegalContact /> with the username or channel name, an approximate time, and a short explanation. For a private conversation, share only the details needed to identify the issue.</p>
      </section>
      <section>
        <h2>How reports are handled</h2>
        <p>Nexo reviews reports against these rules. Depending on the severity and context, Nexo may remove or restrict content, limit an account’s access, or suspend an account. If you believe a decision was made in error, you can contact Nexo to request a review.</p>
      </section>
    </LegalDocument>
  );
}
