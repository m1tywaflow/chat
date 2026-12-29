<div align="center">

<img src="public/logo.png" width="88" alt="Nexo" />

# Nexo

Real-time messaging for the web and Windows. Chat one-to-one, plan together in groups, publish to channels, and start voice or video calls from a conversation.

[![GitHub stars](https://img.shields.io/github/stars/m1tywaflow/chat?style=flat&logo=github)](https://github.com/m1tywaflow/chat/stargazers)
[![GitHub forks](https://img.shields.io/github/forks/m1tywaflow/chat?style=flat&logo=github)](https://github.com/m1tywaflow/chat/network/members)

[Open Nexo on the web](https://chat-vert-nu-34.vercel.app/) · [Download for Windows](https://github.com/m1tywaflow/chat/releases/latest)

</div>

---

## Nexo in action

<div align="center">

<img src="public/screenshots/nexo-group-chat.webp" width="1040" alt="Weekend Trails group chat in Nexo with an attached campsite photo and emoji reactions in dark mode" />

<sub>Group chat with an attached photo, reactions, and read receipts.</sub>

<br /><br />

<img src="public/screenshots/nexo-light-channel.webp" width="1040" alt="The Field Notes channel in light mode with a pinned post, a sunrise photo, and the post composer" />

<sub>A channel in light mode with a pinned post, a comment count, and the post composer.</sub>

<br /><br />

<img src="public/screenshots/nexo-profile.webp" width="1040" alt="A fictional Nexo profile alongside its customization panel showing banner, avatar, and card styling options" />

<sub>Profiles with custom banners, avatar decorations, and card colors.</sub>

</div>

## Features

- **Messaging** — Direct and group chats with real-time sync, replies, forwarding, pins, read receipts, voice messages, photos, and video. Share a link to a specific message or save it for later.
- **Search and organization** — Search message history on the web and Windows, browse a conversation’s media gallery, archive chats, and set reminders or notification preferences per conversation.
- **Channels** — Publish text and media posts, pin updates, manage subscribers, and follow discussions in post comments. Posts show reactions and view counts.
- **Voice and video** — Start LiveKit calls from a conversation.
- **Stickers and profiles** — Use shared cloud sticker packs or personalize your profile with an avatar, banner, decorations, and collectible gifts. Choose a dark, light, or custom theme.
- **Windows desktop** — Install the Electron app with desktop notifications, GitHub Release updates, and local video preparation before upload.

## Recent improvements

- The light theme now covers message, post, and comment composers and the conversation list’s selected and hover states.
- The redesigned settings screen brings profile options, theme previews, and the Windows download link into one place.
- The local message index restores after restart. Chat history loads incrementally, and new channel posts appear while publication continues in the background.
- Photos are prepared before upload. The browser prepares videos in the background, and the Windows app can use its Rust helper for video preparation.
- New private chat attachments use authenticated media access.

## Tech Stack

| Category         | Technology                    |
| ---------------- | ----------------------------- |
| Framework        | Next.js (App Router)          |
| Language         | TypeScript                    |
| Styling          | Tailwind CSS v4               |
| State management | Zustand                       |
| Database         | Cloud Firestore               |
| Authentication   | Firebase Auth                 |
| Voice and video  | LiveKit                       |
| Media            | Cloudinary, Rust, WebAssembly  |
| Desktop          | Electron                      |
| Packaging        | electron-builder, NSIS        |
| Deployment       | Vercel                        |

## Architecture

Firebase Auth signs users in, and Cloud Firestore syncs conversations and profiles. LiveKit handles calls. Cloudinary stores and delivers media. The Windows app runs the web client in Electron, with a Rust helper for local video preparation.

```mermaid
flowchart TD
    Desktop["Nexo for Windows (Electron)"] --> Client["Nexo web client (Next.js)"]
    Client --> Firebase["Firebase (Auth, Firestore)"]
    Client --> LiveKit["LiveKit (voice, video)"]
    Client --> Cloudinary["Cloudinary (media)"]
    Desktop --> Video["Local video preparation (Rust)"]
```

## Project Structure

```text
src/
├── app/
├── components/
├── hooks/
├── lib/
├── store/
└── types/

electron/
└── main.js

public/
├── screenshots/
└── wasm/

rust/
└── chat-video/
```

| Path                | Purpose                                      |
| ------------------- | -------------------------------------------- |
| `src/app`           | Next.js routes and pages                     |
| `src/components`    | UI components                                |
| `src/hooks`         | React hooks                                  |
| `src/lib`           | Firebase, LiveKit and utility logic          |
| `src/store`         | Zustand stores                               |
| `src/types`         | TypeScript types                             |
| `electron/main.js`  | Electron main process                        |
| `rust/chat-video`   | Windows video preparation helper             |

## Getting Started

### Prerequisites

- Node.js 24.12 or later within the 24.x line, and npm
- A Firebase project (Auth and Firestore)
- A LiveKit project
- A Cloudinary account

### Installation

```bash
git clone https://github.com/m1tywaflow/chat.git
cd chat
npm ci
```

### Configuration

Create a `.env.local` file in the project root and add your Firebase, LiveKit and Cloudinary credentials.

### Development

```bash
npm run dev
```

The app will be available at `http://localhost:3000`.

### Content moderation

Set the server-only `NEXO_MODERATOR_UIDS` environment variable to a comma-separated
list of Firebase Authentication user IDs. Only those accounts can open
**Settings → Content reports**, hide reported content, and dismiss reports. With an empty list,
the queue is closed to every account. Keep this variable off the public client.

## Build

Production web build:

```bash
npm run build
```

The Windows desktop installer builds the Rust video helper with the MSVC Rust
toolchain and the Windows SDK. To build the helper for local Electron development,
run `npm run build:chat-video` before `npm run electron:dev`.

```bash
npm run dist
```

### Microsoft Store package

On Windows, run `npm run dist:store -- --qa` to build an x64 AppX with a local test identity. The package is written to `dist/store-qa`.

For a Store build, reserve the app name in Partner Center and set the following environment variables from the app's product identity. Then run `npm run dist:store` to create the package in `dist/store`.

- `NEXO_STORE_IDENTITY_NAME` for Package/Identity/Name
- `NEXO_STORE_PUBLISHER` for Package/Identity/Publisher
- `NEXO_STORE_PUBLISHER_DISPLAY_NAME` for the publisher display name

Before submitting, run the [Windows App Certification Kit](https://learn.microsoft.com/en-us/windows/uwp/debug-test-perf/windows-app-certification-kit). The Store listing also needs a public privacy policy, and Nexo needs published content guidelines and an in-app way to report harmful user content. See the [Microsoft Store policies](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies#105-personal-information).

## License

Released under the MIT License.
2026
