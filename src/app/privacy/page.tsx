import type { Metadata } from "next";
import LegalDocument, { LegalContact } from "@/components/organism/legal/LegalDocument";

const title = "Privacy Policy";
const description = "How Nexo handles information in its web and Windows apps.";

export const metadata: Metadata = { title: `${title} | Nexo`, description };

export default function PrivacyPage() {
  return (
    <LegalDocument title={title} description={description} related={{ href: "/content-rules", label: "Content Rules" }}>
      <section>
        <h2>Information we handle</h2>
        <ul>
          <li><strong>Account and profile.</strong> When you register, we use your username and password to create a Firebase Authentication account. Nexo generates an internal sign-in address from your username. Your profile can include your username, avatar, bio, online status, and last-seen time.</li>
          <li><strong>Conversations.</strong> Nexo stores the messages, channel posts, comments, reactions, and attachments you send, together with information such as participants, timestamps, and read status. Nexo uses this information to deliver and sync your conversations.</li>
          <li><strong>Calls.</strong> Nexo keeps call history that can show who called, when, the call status, and its duration. During a call, LiveKit sends the microphone, camera, or screen feed you enable to the other participants.</li>
          <li><strong>Device and connection.</strong> Nexo uses cookies and browser or Windows app storage to maintain sign-in, authorize media requests, remember preferences, and keep local copies of some conversation data, search indexes, and pending sends. Hosting and service providers can process connection and request information such as IP addresses and browser details.</li>
          <li><strong>Content reports.</strong> When you report content, Nexo saves your account ID, the reason, the reported item’s identifiers, and a short text excerpt when available. Reports are restricted to authorized moderators. When a moderator hides content, Nexo retains a restricted copy for moderation records.</li>
        </ul>
      </section>
      <section>
        <h2>Who can see your information</h2>
        <p>Public profile details, channel posts, and channel comments can be viewed without a Nexo account. Direct and group conversations are available to their participants. Recipients can save or forward what you share. Forwarding to a new conversation gives its recipients access to that copy.</p>
        <p>Nexo checks conversation access when serving protected attachments. Some files shared through older public links or posted to channels may still open to anyone with the link.</p>
      </section>
      <section>
        <h2>Services that process information</h2>
        <p>Google Firebase handles sign-in and stores synced application data. Cloudinary stores and delivers media. LiveKit carries calls and screen sharing. Vercel hosts the web app and its server endpoints. The Nexo support inbox uses Gmail.</p>
        <p>The automatic avatar service, DiceBear, receives the username used to generate that avatar. When Nexo generates a link preview, it requests information from the site hosting the link. Sites you open from Nexo handle your visit under their own privacy policies.</p>
      </section>
      <section>
        <h2>Storage and security</h2>
        <p>Nexo uses encrypted connections, authentication, and access controls. Account and conversation data is stored by Nexo’s service providers and some data may be cached on your device. Nexo messages are stored on servers and are not end-to-end encrypted.</p>
        <p>Nexo keeps profile information while the account exists. Messages and attachments remain part of the conversation history until removed. An attachment can remain in media storage after its message is removed, and recipients can keep or forward their own copies. If you request deletion, some records may need to be kept for security, abuse prevention, or legal obligations. Service logs and backups may be retained separately.</p>
        <p>Nexo keeps support emails and reports as needed to investigate, respond, and handle any follow-up, or for longer when there is a safety or legal reason to keep them.</p>
      </section>
      <section>
        <h2>Your choices and requests</h2>
        <p>You can edit your profile in Settings, mute your microphone, turn off your camera, and stop screen sharing from the call controls. To control who can message or call you, block or unblock an account from the direct chat menu. Nexo stores those choices in a private block list. In the web app, you can also manage site permissions and clear Nexo’s site data in your browser.</p>
        <p>For privacy questions or to request access to, correction of, or deletion of your information, email <LegalContact />. Include your Nexo username and a brief description of the request. Never send your password.</p>
      </section>
    </LegalDocument>
  );
}
