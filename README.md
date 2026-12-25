<div align="center">

<img src="public/logo.png" width="88" alt="Nexo" />

# Nexo

A real-time messaging app featuring individual and group chats, channels, voice and video calls, as well as a native application for Windows.

[![GitHub stars](https://img.shields.io/github/stars/m1tywaflow/chat?style=flat&logo=github)](https://github.com/m1tywaflow/chat/stargazers)
[![GitHub forks](https://img.shields.io/github/forks/m1tywaflow/chat?style=flat&logo=github)](https://github.com/m1tywaflow/chat/network/members)
[![GitHub license](https://img.shields.io/github/license/m1tywaflow/chat?style=flat)](https://github.com/m1tywaflow/chat/blob/main/LICENSE)

[Live Demo](https://chat-vert-nu-34.vercel.app/)

</div>

---

## Overview

Nexo is a full-stack communication platform: private and group chats, public channels, voice and video calls, profile customization and a Windows desktop app. Conversations and user state sync in real time, and optimistic updates keep the interface fast and responsive.

<div align="center">

<img src="public/screenshots/interface.png" width="800" alt="Nexo chat interface" />

<br /><br />

<img src="public/screenshots/customise.png" width="800" alt="Nexo profile customization" />

</div>

## Features

### Messaging

- Private and group conversations with real-time sync
- Editing, deleting and forwarding messages
- Replies and pinned messages
- Emoji reactions
- Read receipts and unread indicators
- Voice messages
- Image and media sharing

### Channels

- Public channels with posts and discussions
- Subscriber management
- Reactions and view counters
- Pinned posts
- Forwarding and media sharing

### Voice and Video

- Voice and video calls powered by LiveKit
- In-call controls
- Calls started directly from a conversation

### Profiles and Themes

- Custom avatars, banners, decorations and colors
- Collectible gifts
- Dark, light and custom themes

### Desktop Client

- Native Windows app built with Electron
- Desktop notifications
- Automatic updates via GitHub Releases
- NSIS installer
- Secure IPC communication

## Tech Stack

| Category         | Technology                |
| ---------------- | ------------------------- |
| Framework        | Next.js (App Router)      |
| Language         | TypeScript                |
| Styling          | Tailwind CSS v4           |
| State management | Zustand                   |
| Database         | Cloud Firestore           |
| Authentication   | Firebase Auth             |
| Voice and video  | LiveKit                   |
| Media            | Cloudinary                |
| Desktop          | Electron                  |
| Packaging        | electron-builder, NSIS    |
| Deployment       | Vercel                    |

## Architecture

- **Firebase** handles authentication and real-time sync of conversations and user state through Firestore.
- **LiveKit** powers voice and video calls.
- **Cloudinary** stores, processes and delivers media.
- **Electron** wraps the web client into a Windows desktop app.

```mermaid
flowchart TD
    Client["Nexo client (Next.js, TypeScript)"]
    Client --> Firebase["Firebase (Auth, Firestore)"]
    Client --> LiveKit["LiveKit (voice, video)"]
    Client --> Cloudinary["Cloudinary (media)"]
    Client --> Electron["Electron (Windows app)"]
```

## Project Structure

```text
src/
├── app/
├── components/
├── hooks/
├── lib/
├── stores/
└── types/

electron/
└── main.js

public/
└── logo.png
```

| Path                | Purpose                                      |
| ------------------- | -------------------------------------------- |
| `src/app`           | Next.js routes and pages                     |
| `src/components`    | UI components                                |
| `src/hooks`         | React hooks                                  |
| `src/lib`           | Firebase, LiveKit and utility logic          |
| `src/stores`        | Zustand stores                               |
| `src/types`         | TypeScript types                             |
| `electron/main.js`  | Electron main process                        |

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
npm install
```

### Configuration

Create a `.env.local` file in the project root and add your Firebase, LiveKit and Cloudinary credentials.

### Development

```bash
npm run dev
```

The app will be available at `http://localhost:3000`.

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

Released under the [MIT License](LICENSE).
