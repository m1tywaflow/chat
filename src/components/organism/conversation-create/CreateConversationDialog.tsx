"use client";

import { Camera, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode, type RefObject } from "react";
import styles from "./CreateConversationDialog.module.css";

type Kind = "channel" | "group";
type Avatar = { file: File; preview: string };
type Phase = "uploading" | "creating";

async function uploadAvatar(file: File, kind: Kind): Promise<string> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("upload_preset", "jhravxtb");
  formData.append("folder", `${kind}_avatars`);

  const response = await fetch(
    "https://api.cloudinary.com/v1_1/dgylh67ms/image/upload",
    { method: "POST", body: formData }
  );
  if (!response.ok) throw new Error("Avatar upload failed");
  const { secure_url: url } = await response.json();
  if (typeof url !== "string" || !url) throw new Error("Missing avatar URL");
  return url;
}

export default function CreateConversationDialog({
  kind,
  description,
  isLight,
  name,
  nameRef,
  canSubmit,
  onCreate,
  onClose,
  onCreated,
  children,
}: {
  kind: Kind;
  description: string;
  isLight: boolean;
  name: string;
  nameRef: RefObject<HTMLInputElement | null>;
  canSubmit: boolean;
  onCreate: (avatarUrl: string | null) => Promise<string>;
  onClose: () => void;
  onCreated: (id: string) => void;
  children: (busy: boolean) => ReactNode;
}) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoButtonRef = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const uploadedAvatar = useRef<{ file: File; url: string } | null>(null);
  const [avatar, setAvatar] = useState<Avatar | null>(null);
  const [phase, setPhase] = useState<Phase | null>(null);
  const [draggingPhoto, setDraggingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [submitError, setSubmitError] = useState("");

  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase();
  const busy = phase !== null;
  const photoLabel = kind === "channel" ? "Channel photo" : "Group photo";
  const canDropPhoto = kind === "group" && !busy;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    nameRef.current?.focus({ preventScroll: true });
    return () => dialog.close();
  }, [nameRef]);

  useEffect(() => {
    if (avatar) return () => URL.revokeObjectURL(avatar.preview);
  }, [avatar]);

  function requestClose() {
    if (!submitting.current) onClose();
  }

  function openAvatarPicker() {
    fileRef.current?.click();
  }

  function setPhoto(file: File) {
    if (!file.size || (file.type && !file.type.startsWith("image/"))) {
      setPhotoError("Choose a valid image file.");
      return;
    }
    uploadedAvatar.current = null;
    setPhotoError("");
    setSubmitError("");
    setAvatar({ file, preview: URL.createObjectURL(file) });
  }

  function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) setPhoto(file);
  }

  function removeAvatar() {
    uploadedAvatar.current = null;
    setPhotoError("");
    setSubmitError("");
    setAvatar(null);
    photoButtonRef.current?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || submitting.current) return;
    submitting.current = true;
    setSubmitError("");

    let failureMessage = "Couldn’t upload the photo. Try again or remove it.";
    let conversationId: string;
    try {
      let avatarUrl: string | null = null;
      if (avatar) {
        const cached = uploadedAvatar.current;
        if (cached?.file === avatar.file) {
          avatarUrl = cached.url;
        } else {
          setPhase("uploading");
          avatarUrl = await uploadAvatar(avatar.file, kind);
          uploadedAvatar.current = { file: avatar.file, url: avatarUrl };
        }
      }

      failureMessage = `Couldn’t create the ${kind}. Please try again.`;
      setPhase("creating");
      conversationId = await onCreate(avatarUrl);
    } catch (error) {
      console.error(`Create ${kind} failed:`, error);
      setSubmitError(failureMessage);
      return;
    } finally {
      submitting.current = false;
      setPhase(null);
    }

    if (dialogRef.current?.open) {
      onCreated(conversationId);
      onClose();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      data-theme={isLight ? "light" : "dark"}
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <form className={styles.form} onSubmit={handleSubmit}>
        <header className={styles.header}>
          <div>
            <h2 id={`${id}-title`}>New {kind}</h2>
            <p>{description}</p>
          </div>
          <button type="button" className={styles.close} aria-label="Close" disabled={busy} onClick={requestClose}>
            <X size={19} aria-hidden="true" />
          </button>
        </header>

        <div className={styles.fields}>
          <div className={styles.photoRow}>
            <button
              type="button"
              className={styles.avatar}
              data-dragging={draggingPhoto || undefined}
              aria-label={`${avatar ? "Change" : "Upload"} ${kind} photo`}
              disabled={busy}
              onClick={openAvatarPicker}
              onDragOver={canDropPhoto ? (event) => {
                if (!event.dataTransfer.types.includes("Files")) return;
                event.preventDefault();
                setDraggingPhoto(true);
              } : undefined}
              onDragLeave={canDropPhoto ? () => setDraggingPhoto(false) : undefined}
              onDrop={canDropPhoto ? (event) => {
                event.preventDefault();
                setDraggingPhoto(false);
                const file = event.dataTransfer.files[0];
                if (file) setPhoto(file);
              } : undefined}
            >
              {avatar ? (
                // eslint-disable-next-line @next/next/no-img-element -- Local blob URL for the selected file.
                <img src={avatar.preview} alt="" />
              ) : initial || <Camera size={19} aria-hidden="true" />}
              {(avatar || initial) && (
                <span className={styles.avatarOverlay} aria-hidden="true">
                  <Camera size={19} />
                </span>
              )}
            </button>
            <div className={styles.photoDetails}>
              <p>{photoLabel} <span>Optional</span></p>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={handleAvatarChange} />
              <div className={styles.photoActions}>
                <button ref={photoButtonRef} type="button" disabled={busy} onClick={openAvatarPicker}>
                  {avatar ? "Change photo" : "Upload photo"}
                </button>
                {avatar && (
                  <button type="button" disabled={busy} onClick={removeAvatar}>Remove</button>
                )}
              </div>
              {photoError && <p className={styles.error} role="alert">{photoError}</p>}
            </div>
          </div>

          {children(busy)}
        </div>

        <footer className={styles.footer}>
          {submitError && <p className={styles.error} role="alert">{submitError}</p>}
          <div className={styles.footerActions}>
            <button type="button" className={styles.cancel} disabled={busy} onClick={requestClose}>Cancel</button>
            <button type="submit" className={styles.submit} disabled={busy || !canSubmit}>
              {busy && <span className={styles.spinner} aria-hidden="true" />}
              {phase === "uploading" ? "Uploading photo…" : phase === "creating" ? "Creating…" : `Create ${kind}`}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
