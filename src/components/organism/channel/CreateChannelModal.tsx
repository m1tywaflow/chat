"use client";

import { useId, useRef, useState } from "react";
import { createChannel } from "@/lib/firestore/channels";
import CreateConversationDialog from "../conversation-create/CreateConversationDialog";
import styles from "../conversation-create/CreateConversationDialog.module.css";

export default function CreateChannelModal({
  uid,
  username,
  isLight,
  onClose,
  onCreated,
}: {
  uid: string;
  username: string;
  isLight: boolean;
  onClose: () => void;
  onCreated: (channelId: string) => void;
}) {
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const trimmedName = name.trim();

  return (
    <CreateConversationDialog
      kind="channel"
      description="Create a public space for your posts."
      isLight={isLight}
      name={name}
      nameRef={nameRef}
      canSubmit={Boolean(trimmedName)}
      onCreate={(avatarUrl) => createChannel(uid, username, trimmedName, description.trim(), avatarUrl)}
      onClose={onClose}
      onCreated={onCreated}
    >
      {(busy) => (
        <>
          <div className={styles.field}>
            <label htmlFor={`${id}-name`}>Channel name</label>
            <input
              ref={nameRef}
              id={`${id}-name`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Studio updates"
              maxLength={40}
              required
              readOnly={busy}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor={`${id}-description`}>
              Description <span>Optional</span>
            </label>
            <textarea
              id={`${id}-description`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What will you post about?"
              rows={2}
              maxLength={160}
              readOnly={busy}
            />
          </div>
        </>
      )}
    </CreateConversationDialog>
  );
}
