"use client";

import { Search, X } from "lucide-react";
import { memo, useId, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createGroup } from "@/lib/firestore/groups";
import CreateConversationDialog from "../conversation-create/CreateConversationDialog";
import styles from "../conversation-create/CreateConversationDialog.module.css";
import memberStyles from "./createGroupModal.module.css";

interface ContactOption {
  uid: string;
  username: string;
  avatarUrl?: string | null;
}

const MemberPicker = memo(function MemberPicker({
  contacts,
  selected,
  selectedContacts,
  setSelected,
  busy,
}: {
  contacts: ContactOption[];
  selected: Set<string>;
  selectedContacts: ContactOption[];
  setSelected: Dispatch<SetStateAction<Set<string>>>;
  busy: boolean;
}) {
  const titleId = useId();
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const filtered = useMemo(
    () => query ? contacts.filter((contact) => contact.username.toLowerCase().includes(query)) : contacts,
    [contacts, query]
  );
  const allFilteredSelected = filtered.length > 0 && filtered.every(({ uid }) => selected.has(uid));

  function toggleContact(uid: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  }

  function toggleResults() {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const { uid } of filtered) {
        if (allFilteredSelected) next.delete(uid);
        else next.add(uid);
      }
      return next;
    });
  }

  return (
    <section className={memberStyles.members} aria-labelledby={titleId}>
      <div className={memberStyles.memberHeading}>
        <h3 id={titleId}>Members</h3>
        <span aria-live="polite">
          {selectedContacts.length ? `${selectedContacts.length} selected` : "Select at least one"}
        </span>
      </div>
      {contacts.length > 0 && (
        <div className={`${styles.field} ${memberStyles.search}`}>
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search contacts"
            placeholder="Search contacts"
            value={search}
            readOnly={busy}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
          />
        </div>
      )}
      {selectedContacts.length > 0 && (
        <div className={memberStyles.chips} aria-label="Selected members">
          {selectedContacts.map(({ uid, username }) => (
            <button type="button" key={uid} disabled={busy} onClick={() => toggleContact(uid)} aria-label={`Remove ${username}`}>
              <span>{username}</span>
              <X size={12} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
      {filtered.length > 0 ? (
        <div className={memberStyles.results}>
          <div className={memberStyles.bulk}>
            <button type="button" disabled={busy} onClick={toggleResults}>
              {allFilteredSelected ? "Deselect" : "Select"} {query ? "results" : "all"}
            </button>
          </div>
          <ul className={memberStyles.contacts}>
            {filtered.map(({ uid, username, avatarUrl }) => (
              <li key={uid}>
                <label className={memberStyles.contact} data-selected={selected.has(uid) || undefined}>
                  <span className={memberStyles.contactAvatar} aria-hidden="true">
                    {avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- Existing remote contact avatars use browser lazy loading.
                      <img src={avatarUrl} alt="" width={28} height={28} loading="lazy" decoding="async" />
                    ) : username[0]?.toLocaleUpperCase()}
                  </span>
                  <span className={memberStyles.contactName}>{username}</span>
                  <input type="checkbox" checked={selected.has(uid)} disabled={busy} onChange={() => toggleContact(uid)} />
                </label>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className={memberStyles.empty}>{contacts.length ? "No contacts match your search." : "Start a chat to add someone to a group."}</p>
      )}
    </section>
  );
});

export default function CreateGroupModal({
  uid,
  username,
  isLight,
  contacts,
  onClose,
  onCreated,
}: {
  uid: string;
  username: string;
  isLight: boolean;
  contacts: ContactOption[];
  onClose: () => void;
  onCreated: (groupId: string) => void;
}) {
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState(() => new Set<string>());
  const selectedContacts = useMemo(() => contacts.filter(({ uid }) => selected.has(uid)), [contacts, selected]);
  const trimmedName = name.trim();

  return (
    <CreateConversationDialog
      kind="group"
      description="Choose who to start a conversation with."
      isLight={isLight}
      name={name}
      nameRef={nameRef}
      canSubmit={Boolean(trimmedName) && selectedContacts.length > 0}
      onCreate={(avatarUrl) => createGroup(uid, username, trimmedName, selectedContacts.map((contact) => contact.uid), avatarUrl)}
      onClose={onClose}
      onCreated={onCreated}
    >
      {(busy) => (
        <>
          <div className={styles.field}>
            <label htmlFor={`${id}-name`}>Group name</label>
            <input
              ref={nameRef}
              id={`${id}-name`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Weekend plans"
              maxLength={40}
              required
              readOnly={busy}
            />
          </div>
          <MemberPicker
            contacts={contacts}
            selected={selected}
            selectedContacts={selectedContacts}
            setSelected={setSelected}
            busy={busy}
          />
        </>
      )}
    </CreateConversationDialog>
  );
}
