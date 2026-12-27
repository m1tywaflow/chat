import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { deleteApp, initializeApp } from "firebase/app";
import { deleteApp as deleteAdminApp, initializeApp as initializeAdminApp } from "firebase-admin/app";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";
import {
  arrayRemove,
  arrayUnion,
  collection,
  connectFirestoreEmulator,
  deleteField,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  getFirestore,
  increment,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { conversationPinsRef, migrateConversationPins, saveConversationPins } from "../src/lib/firestore/conversationPins.ts";
import { hideReportedContent } from "../src/lib/moderationContentServer.ts";

const endpoint = process.env.FIRESTORE_EMULATOR_HOST;
if (endpoint && !/^127\.0\.0\.1:\d+$/.test(endpoint)) {
  throw new Error("Set FIRESTORE_EMULATOR_HOST to a local Firestore emulator loaded with firestore.rules.");
}
const projectId = process.env.GCLOUD_PROJECT || "demo-chatik";
if (endpoint && !projectId.startsWith("demo-")) throw new Error("Use a demo project ID.");

const apps = [];
const runId = randomUUID().slice(0, 8);
const ownerId = `owner-${runId}`;
const memberId = `member-${runId}`;
const outsiderId = `outsider-${runId}`;

function client(uid) {
  if (!endpoint) return;
  const [host, port] = endpoint.split(":");
  const app = initializeApp({ projectId }, uid || "guest");
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, Number(port), uid ? { mockUserToken: { sub: uid } } : {});
  return db;
}

const owner = client(ownerId);
const member = client(memberId);
const outsider = client(outsiderId);
const guest = client();
const denied = (operation) => assert.rejects(operation, { code: "permission-denied" });
after(() => Promise.all(apps.map(deleteApp)));
const rulesTest = (name, body) => test(name, { skip: !endpoint }, body);

function startTestCall(db, callerId, calleeId, chatId, id, type = "audio") {
  const batch = writeBatch(db);
  batch.set(doc(db, "calls", id), {
    id, callerId, calleeId, chatId, roomName: "test-room", type, status: "ringing",
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, "users", callerId, "callLimits", calleeId), { callId: id, startedAt: serverTimestamp() });
  return batch.commit();
}

function introduce(db, chatId, uid, messageId, patch = {}) {
  const chat = doc(db, "chats", chatId);
  const batch = writeBatch(db);
  batch.set(doc(chat, "messages", messageId), { senderId: uid, text: "First message", createdAt: serverTimestamp() });
  batch.update(chat, { ...patch, contactMessageId: messageId });
  batch.set(doc(db, "users", uid, "contactLimits", "firstMessage"), { chatId, messageId, sentAt: serverTimestamp() });
  return batch.commit();
}

rulesTest("content reports and usage counters are only accessible through the server", async () => {
  const adminApp = initializeAdminApp({ projectId }, `content-reports-${runId}`);
  const admin = getAdminFirestore(adminApp);
  const reportPath = `contentReports/${runId}`;
  const limitPath = `contentReportLimits/${ownerId}`;
  const archivePath = `moderationHiddenContent/${runId}`;
  try {
    await admin.doc(reportPath).set({ reporterId: ownerId, excerpt: "private fixture" });
    await admin.doc(limitPath).set({ count: 1 });
    await admin.doc(archivePath).set({ text: "hidden fixture" });
    await Promise.all([owner, member, outsider, guest].flatMap((actor) => [
      denied(getDocFromServer(doc(actor, reportPath))),
      denied(getDocsFromServer(collection(actor, "contentReports"))),
      denied(setDoc(doc(actor, reportPath), { reviewed: true })),
      denied(getDocFromServer(doc(actor, limitPath))),
      denied(setDoc(doc(actor, limitPath), { count: 0 })),
      denied(getDocFromServer(doc(actor, archivePath))),
      denied(getDocsFromServer(collection(actor, "moderationHiddenContent"))),
      denied(setDoc(doc(actor, archivePath), { text: "overwrite" })),
    ]));
  } finally {
    await admin.doc(reportPath).delete();
    await admin.doc(limitPath).delete();
    await admin.doc(archivePath).delete();
    await admin.terminate();
    await deleteAdminApp(adminApp);
  }
});

rulesTest("hiding checks Firestore creation time rather than the content timestamp", async () => {
  const adminApp = initializeAdminApp({ projectId }, `moderation-timing-${runId}`);
  const db = getAdminFirestore(adminApp);
  const conversationId = `moderation-timing-${runId}`;
  const channel = db.collection("channels").doc(conversationId);
  const posts = channel.collection("posts");
  const old = posts.doc("older");
  const replaced = posts.doc("replaced");
  const report = db.collection("contentReports").doc(`timing-${runId}`);
  const data = { authorId: ownerId, createdAt: new Date(Date.now() + 60_000), text: "Content" };
  try {
    await channel.set({ ownerId });
    await old.create(data);
    await replaced.create(data);
    await report.create({});
    const reportTime = (await report.get()).createTime;
    await replaced.delete();
    await replaced.create(data);
    const hide = (contentId) => db.runTransaction((tx) =>
      hideReportedContent(db, tx, { kind: "channel", conversationId, contentId }, {
        authorId: ownerId, createdAt: reportTime,
      }),
    );
    assert.equal(await hide(old.id), "hidden");
    assert.equal(await hide(replaced.id), "unavailable");
    assert.equal((await replaced.get()).exists, true);
  } finally {
    await db.recursiveDelete(channel);
    await report.delete();
    await db.terminate();
    await deleteAdminApp(adminApp);
  }
});

rulesTest("profile links stay public while drafts belong to one user", async () => {
  await setDoc(doc(owner, "users", ownerId), { username: "test_user" });
  assert.equal((await getDocFromServer(doc(guest, "users", ownerId))).exists(), true);
  await setDoc(doc(owner, "users", ownerId, "drafts", "chat"), { text: "draft" });
  await denied(getDocFromServer(doc(member, "users", ownerId, "drafts", "chat")));
  await denied(updateDoc(doc(member, "users", ownerId), { online: false }));
});

rulesTest("conversation pins and sort order migrate from public profiles to owner-only settings", async () => {
  const uid = `pins-${runId}`;
  const ownerClient = client(uid);
  const profile = doc(ownerClient, "users", uid);
  const pins = conversationPinsRef(ownerClient, uid);
  const legacy = {
    pinnedChats: { first: true, second: true },
    pinnedGroups: { group: true },
    pinnedChannels: { channel: true },
    order: { first: 0, group: 1, channel: 2 },
  };
  await denied(setDoc(profile, { username: "test_pins", ...legacy }));
  const adminApp = initializeAdminApp({ projectId }, `legacy-pins-${runId}`);
  try {
    await getAdminFirestore(adminApp).doc(profile.path).set({ username: "test_pins", ...legacy });
    await updateDoc(profile, { bio: "A profile edit with legacy settings still present." });
    await denied(updateDoc(profile, { "order.first": 3 }));
    await denied(updateDoc(profile, { pinnedChats: {} }));
    await saveConversationPins(ownerClient, uid, { pinnedChats: { second: false } }, false);
    await Promise.all([
      migrateConversationPins(ownerClient, uid),
      saveConversationPins(ownerClient, uid, { pinnedGroups: { extra: true } }, true),
    ]);
    assert.deepEqual((await getDocFromServer(pins)).data(), {
      ...legacy,
      pinnedChats: { first: true, second: false },
      pinnedGroups: { group: true, extra: true },
    });
    await saveConversationPins(ownerClient, uid, { order: { channel: 0, first: 2 } }, false);
    assert.deepEqual((await getDocFromServer(pins)).data().order, { group: 1, channel: 0, first: 2 });
    for (const other of [member, guest]) {
      const publicProfile = await getDocFromServer(doc(other, profile.path));
      assert.deepEqual(publicProfile.data(), { username: "test_pins", bio: "A profile edit with legacy settings still present." });
      await denied(getDocFromServer(conversationPinsRef(other, uid)));
      await denied(setDoc(conversationPinsRef(other, uid), { order: {} }, { merge: true }));
      await denied(deleteDoc(conversationPinsRef(other, uid)));
    }
    await denied(updateDoc(profile, { pinnedChannels: { channel: true } }));
    await updateDoc(profile, { order: deleteField() });
  } finally {
    await deleteAdminApp(adminApp);
  }
});

rulesTest("archive membership stays private and changes independently for each conversation", async () => {
  const archive = (db) => doc(db, "users", ownerId, "settings", "archive");
  const keys = ["chat:shared", "group:shared", "channel:shared"];
  for (const key of keys) {
    await setDoc(archive(owner), { keys: arrayUnion(key) }, { merge: true });
  }
  await setDoc(archive(owner), { keys: arrayUnion(keys[0]) }, { merge: true });
  assert.deepEqual((await getDocFromServer(archive(owner))).data().keys, keys);
  for (const other of [member, guest]) {
    await denied(getDocFromServer(archive(other)));
    await denied(setDoc(archive(other), { keys: [] }));
    await denied(deleteDoc(archive(other)));
  }
  await setDoc(archive(owner), { keys: arrayRemove(keys[1]) }, { merge: true });
  assert.deepEqual((await getDocFromServer(archive(owner))).data().keys, [keys[0], keys[2]]);
});

rulesTest("conversation notification modes are private and independent", async () => {
  const settings = (db) => doc(db, "users", ownerId, "settings", "notifications");
  await setDoc(settings(owner), { group: { same: "muted", second: "all" } }, { merge: true });
  await setDoc(settings(owner), { channel: { same: "mentions" } }, { merge: true });
  await setDoc(settings(owner), { chat: { same: "muted" } }, { merge: true });
  await setDoc(settings(owner), { group: { second: "mentions" } }, { merge: true });
  assert.deepEqual((await getDocFromServer(settings(owner))).data(), {
    group: { same: "muted", second: "mentions" },
    channel: { same: "mentions" },
    chat: { same: "muted" },
  });
  for (const other of [member, guest]) {
    await denied(getDocFromServer(settings(other)));
    await denied(setDoc(settings(other), { group: {} }));
    await denied(deleteDoc(settings(other)));
  }
});

rulesTest("presence writes belong to the profile owner and use a server timestamp", async () => {
  const uid = `presence-${runId}`;
  const ownerClient = client(uid);
  const profile = doc(ownerClient, "users", uid);
  await denied(setDoc(profile, { online: true }));
  await setDoc(profile, { username: "test_presence" });
  await denied(updateDoc(profile, { online: "true", lastSeen: serverTimestamp() }));
  await denied(updateDoc(profile, { online: true, lastSeen: new Date() }));
  await denied(updateDoc(doc(member, "users", uid), { online: true, lastSeen: serverTimestamp() }));
  await updateDoc(profile, { online: true, lastSeen: serverTimestamp() });
  await updateDoc(profile, { bio: "Presence stays intact during profile edits." });
  const snapshot = await getDocFromServer(doc(guest, "users", uid));
  assert.equal(snapshot.data().online, true);
  assert.ok(snapshot.data().lastSeen.toMillis() > 0);
});

rulesTest("personal chat members can read and react, while edits stay with the author", async () => {
  const chatId = [ownerId, memberId].sort().join("_");
  const ownerChat = doc(owner, "chats", chatId);
  const memberChat = doc(member, "chats", chatId);
  const message = doc(ownerChat, "messages", "message");
  const memberMessage = doc(memberChat, "messages", "message");
  await setDoc(ownerChat, { id: chatId, participantIds: [ownerId, memberId], typing: {} });
  await introduce(owner, chatId, ownerId, message.id, {
    lastMessage: "@test_user",
    [`unreadCount.${memberId}`]: increment(1),
    [`unreadMentionCounts.${memberId}`]: increment(1),
  });
  await denied(getDocFromServer(doc(outsider, "chats", chatId)));
  await denied(updateDoc(memberChat, { participantIds: [memberId, outsiderId] }));
  await denied(updateDoc(memberMessage, { text: "changed", edited: true }));
  await updateDoc(memberMessage, { readBy: arrayUnion(memberId) });
  await updateDoc(memberMessage, { "reactions.heart": arrayUnion(memberId) });
  await updateDoc(memberChat, {
    [`unreadCount.${memberId}`]: 0,
    [`unreadMentionCounts.${memberId}`]: 0,
  });
  await updateDoc(message, { text: "edited", edited: true });

  const call = doc(owner, "calls", `call-${runId}`);
  await startTestCall(owner, ownerId, memberId, chatId, call.id);
  const incoming = query(collection(member, "calls"),
    where("calleeId", "==", memberId), where("status", "==", "ringing"));
  assert.equal((await getDocsFromServer(incoming)).size, 1);
  await denied(updateDoc(call, { status: "accepted", updatedAt: serverTimestamp() }));
  await updateDoc(doc(member, "calls", call.id), { status: "accepted", updatedAt: serverTimestamp() });
  await updateDoc(call, { status: "ended", updatedAt: serverTimestamp() });
});

rulesTest("blocking stops direct delivery and calls while both users keep chat history", async () => {
  const ownerId = `block-owner-${runId}`;
  const memberId = `block-member-${runId}`;
  const owner = client(ownerId);
  const member = client(memberId);
  const chatId = `block-chat-${runId}`;
  const chat = (db) => doc(db, "chats", chatId);
  const history = (db) => doc(chat(db), "messages", "history");
  const block = (db, from, to) => doc(db, "users", from, "blockedUsers", to);
  const send = (db, uid, id) => setDoc(doc(chat(db), "messages", id), {
    senderId: uid, text: "New message", createdAt: serverTimestamp(),
  });
  const call = (db, from, to, suffix) => startTestCall(db, from, to, chatId, `block-call-${runId}-${suffix}`);
  await setDoc(chat(owner), { id: chatId, participantIds: [ownerId, memberId] });
  await introduce(member, chatId, memberId, "history", { unreadCount: { [memberId]: 1 } });
  await call(member, memberId, ownerId, "pending");
  await setDoc(block(owner, ownerId, memberId), { blockedAt: serverTimestamp() });

  assert.equal((await getDocFromServer(block(owner, ownerId, memberId))).exists(), true);
  await denied(getDocFromServer(block(member, ownerId, memberId)));
  await denied(getDocsFromServer(collection(outsider, "users", ownerId, "blockedUsers")));
  await denied(deleteDoc(block(member, ownerId, memberId)));
  await denied(setDoc(block(member, ownerId, outsiderId), { blockedAt: serverTimestamp() }));
  await denied(setDoc(block(owner, ownerId, ownerId), { blockedAt: serverTimestamp() }));

  for (const [db, uid, peer] of [[owner, ownerId, memberId], [member, memberId, ownerId]]) {
    assert.equal((await getDocFromServer(history(db))).get("text"), "First message");
    await denied(send(db, uid, "blocked"));
    await denied(updateDoc(chat(db), { lastMessage: "Blocked preview" }));
    await denied(updateDoc(chat(db), { [`typing.${uid}`]: true }));
    await denied(updateDoc(chat(db), { [`unreadCount.${peer}`]: increment(1) }));
    await denied(call(db, uid, peer, uid));
  }
  await denied(setDoc(doc(member, "chats", `second-${chatId}`), {
    id: `second-${chatId}`, participantIds: [ownerId, memberId],
  }));
  await denied(updateDoc(history(member), { text: "Blocked edit", edited: true }));
  await updateDoc(history(owner), { readBy: arrayUnion(ownerId) });
  await updateDoc(chat(member), { [`unreadCount.${memberId}`]: 0 });

  const incoming = doc(owner, "calls", `block-call-${runId}-pending`);
  await denied(updateDoc(incoming, { status: "accepted", updatedAt: serverTimestamp() }));
  await updateDoc(incoming, { status: "declined", updatedAt: serverTimestamp() });

  await setDoc(block(member, memberId, ownerId), { blockedAt: serverTimestamp() });
  await deleteDoc(block(owner, ownerId, memberId));
  await denied(send(member, memberId, "still-blocked"));
  await deleteDoc(block(member, memberId, ownerId));
  await send(member, memberId, "unblocked");
  await call(owner, ownerId, memberId, "unblocked");
  assert.equal((await getDocsFromServer(collection(chat(owner), "messages"))).size, 2);

  const savedId = `${ownerId}_${ownerId}`;
  await setDoc(doc(owner, "chats", savedId), { id: savedId, participantIds: [ownerId] });
  await setDoc(doc(owner, "chats", savedId, "messages", "saved"), {
    senderId: ownerId, text: "Saved message", createdAt: serverTimestamp(),
  });
});

rulesTest("direct introductions are limited by sender while replies, legacy history and saved messages still work", async () => {
  const sender = `intro-${runId}`;
  const db = client(sender);
  const chats = ["intro-first", "intro-second", "intro-legacy"].map((id) => `${id}-${runId}`);
  const adminApp = initializeAdminApp({ projectId }, `intro-test-${runId}`);
  const admin = getAdminFirestore(adminApp);
  const quota = doc(db, "users", sender, "contactLimits", "firstMessage");
  const message = (actor, chat, id) => doc(actor, "chats", chat, "messages", id);
  const data = (uid) => ({ senderId: uid, text: "Normal message", createdAt: serverTimestamp() });
  try {
    for (const [i, id] of chats.entries()) {
      await setDoc(doc(db, "chats", id), { id, participantIds: [sender, i === 1 ? outsiderId : memberId] });
    }
    await denied(setDoc(doc(db, "chats", "false-preview-" + runId), {
      id: "false-preview-" + runId, participantIds: [sender, outsiderId], lastMessage: "No message",
    }));
    await denied(updateDoc(doc(db, "chats", chats[1]), { lastMessage: "No message" }));
    await denied(updateDoc(doc(db, "chats", chats[1]), { [`unreadCount.${outsiderId}`]: increment(1) }));
    await denied(setDoc(message(db, chats[0], "without-limit"), data(sender)));
    await denied(updateDoc(doc(db, "chats", chats[0]), { contactMessageId: "fake" }));
    await denied(setDoc(quota, { chatId: chats[0], messageId: "fake", sentAt: serverTimestamp() }));
    await introduce(db, chats[0], sender, "first");
    await denied(introduce(db, chats[1], sender, "too-soon"));
    await denied(deleteDoc(quota));
    await denied(getDocFromServer(doc(member, quota.path)));
    await setDoc(message(member, chats[0], "reply"), data(memberId));
    await setDoc(message(db, chats[0], "follow-up"), data(sender));
    assert.equal((await getDocFromServer(message(member, chats[0], "follow-up"))).exists(), true);
    assert.equal((await getDocFromServer(message(db, chats[1], "too-soon"))).exists(), false);

    await admin.doc(`chats/${chats[2]}/messages/older`).set({ senderId: memberId, text: "History", createdAt: new Date() });
    const established = writeBatch(db);
    established.set(message(db, chats[2], "legacy-follow-up"), data(sender));
    established.update(doc(db, "chats", chats[2]), { contactMessageId: "older" });
    await established.commit();
    assert.equal((await getDocFromServer(quota)).get("chatId"), chats[0]);
    await admin.doc(quota.path).update({ sentAt: new Date(Date.now() - 16000) });
    await introduce(db, chats[1], sender, "after-wait");
  } finally {
    await admin.terminate();
    await deleteAdminApp(adminApp);
  }
});

rulesTest("a repeat voice or video call to the same person requires the cooldown even after decline", async () => {
  const callerId = `call-cooldown-${runId}`;
  const db = client(callerId);
  const chatId = `call-cooldown-chat-${runId}`;
  const first = `first-call-${runId}`;
  const second = `second-call-${runId}`;
  const limit = doc(db, "users", callerId, "callLimits", memberId);
  const adminApp = initializeAdminApp({ projectId }, `call-limit-test-${runId}`);
  const admin = getAdminFirestore(adminApp);
  try {
    await setDoc(doc(db, "chats", chatId), { id: chatId, participantIds: [callerId, memberId] });
    await denied(setDoc(doc(db, "calls", first), {
      id: first, callerId, calleeId: memberId, chatId, roomName: "test-room", type: "audio", status: "ringing",
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await startTestCall(db, callerId, memberId, chatId, first);
    await updateDoc(doc(member, "calls", first), { status: "declined", updatedAt: serverTimestamp() });
    await denied(startTestCall(db, callerId, memberId, chatId, second, "video"));
    await denied(deleteDoc(limit));
    await denied(getDocFromServer(doc(member, limit.path)));
    const log = { senderId: callerId, text: "", type: "call", callType: "audio", callStatus: "declined", duration: 0, createdAt: serverTimestamp() };
    await denied(setDoc(doc(db, "chats", chatId, "messages", second), log));
    const logged = writeBatch(db);
    logged.set(doc(db, "chats", chatId, "messages", first), log);
    logged.update(doc(db, "chats", chatId), { lastCallLogId: first, lastMessage: `__call__|declined|audio|${callerId}` });
    await logged.commit();
    await denied(updateDoc(doc(db, "chats", chatId), { lastMessage: "No message after a call" }));
    await admin.doc(limit.path).update({ startedAt: new Date(Date.now() - 31000) });
    await startTestCall(db, callerId, memberId, chatId, second, "video");
  } finally {
    await admin.terminate();
    await deleteAdminApp(adminApp);
  }
});

rulesTest("group membership and mention counters follow separate permissions", async () => {
  const groupId = `group-${runId}`;
  const ownerGroup = doc(owner, "groups", groupId);
  const memberGroup = doc(member, "groups", groupId);
  await setDoc(ownerGroup, {
    ownerId, ownerName: "Owner", admins: [ownerId], members: [ownerId, memberId],
    memberCount: 2, unreadCounts: {}, createdAt: serverTimestamp(),
  });
  const myGroups = query(collection(member, "groups"), where("members", "array-contains", memberId));
  assert.equal((await getDocsFromServer(myGroups)).size, 1);
  await denied(updateDoc(memberGroup, { admins: [ownerId, memberId] }));
  await denied(updateDoc(memberGroup, { members: [ownerId, memberId, outsiderId], memberCount: 3 }));
  await denied(getDocFromServer(doc(outsider, "groups", groupId)));

  const message = doc(ownerGroup, "messages", "mention");
  const batch = writeBatch(owner);
  batch.set(message, {
    senderId: ownerId, senderName: "Owner", text: "@member",
    imageUrl: "https://example.com/image.jpg", imageWidth: 100, imageHeight: 100,
    mentionedMemberIds: [memberId], createdAt: serverTimestamp(),
    readBy: [ownerId], reactions: {},
  });
  batch.update(ownerGroup, {
    lastMessage: {
      messageId: message.id, senderId: ownerId, senderName: "Owner",
      text: "@member", type: "image", createdAt: serverTimestamp(),
    },
    [`unreadCounts.${memberId}`]: increment(1),
    [`unreadMentionCounts.${memberId}`]: increment(1),
  });
  await batch.commit();
  const received = await getDocFromServer(memberGroup);
  assert.equal(received.data().unreadMentionCounts[memberId], 1);
  const memberMessage = doc(memberGroup, "messages", message.id);
  await denied(updateDoc(memberMessage, { text: "changed", edited: true }));
  await updateDoc(memberMessage, { readBy: arrayUnion(memberId), lastReadBy: memberId });
  await updateDoc(memberGroup, {
    [`unreadCounts.${memberId}`]: 0,
    [`unreadMentionCounts.${memberId}`]: 0,
  });

  await updateDoc(ownerGroup, {
    members: [memberId], admins: [memberId], memberCount: 1,
    ownerId: memberId, ownerName: "Member", memberChange: { memberId: ownerId, action: "remove" },
  });
  await denied(getDocFromServer(ownerGroup));
  await updateDoc(memberGroup, { deleting: true });
  await deleteDoc(doc(memberGroup, "messages", message.id));
  await deleteDoc(memberGroup);
});

rulesTest("channel comments and viewer records stay within their authorized operations", async () => {
  const channelId = `channel-${runId}`;
  const ownerChannel = doc(owner, "channels", channelId);
  const memberChannel = doc(member, "channels", channelId);
  const ownerPost = doc(ownerChannel, "posts", "post");
  const memberPost = doc(memberChannel, "posts", "post");
  await setDoc(ownerChannel, { ownerId, subscriberCount: 1 });
  await setDoc(ownerPost, {
    authorId: ownerId, text: "Post", createdAt: serverTimestamp(),
    reactions: {}, commentCount: 0, views: 0,
  });
  const photo = doc(ownerChannel, "posts", "photo");
  const photoUrl = "https://example.com/channel-photo.jpg";
  await setDoc(photo, {
    authorId: ownerId, text: "", createdAt: serverTimestamp(),
    imageUrl: photoUrl, imageWidth: 800, imageHeight: 600,
    reactions: {}, commentCount: 0, views: 0,
  });
  const publishedPhoto = await getDocFromServer(doc(memberChannel, "posts", photo.id));
  assert.equal(publishedPhoto.data()?.imageUrl, photoUrl);
  assert.equal(publishedPhoto.data()?.imageWidth, 800);
  assert.equal(publishedPhoto.data()?.imageHeight, 600);

  let batch = writeBatch(member);
  batch.set(doc(memberChannel, "subscribers", memberId), { uid: memberId, subscribedAt: serverTimestamp() });
  batch.update(memberChannel, { subscriberCount: increment(1) });
  await batch.commit();
  await updateDoc(memberChannel, { [`unreadCounts.${memberId}`]: 0 });

  batch = writeBatch(member);
  const comment = doc(memberPost, "comments", "comment");
  batch.set(comment, { authorId: memberId, text: "Reply", createdAt: serverTimestamp(), reactions: {} });
  batch.update(memberPost, { commentCount: increment(1) });
  await batch.commit();
  await denied(updateDoc(doc(outsider, "channels", channelId, "posts", "post", "comments", "comment"), {
    text: "changed",
  }));
  const activity = doc(memberChannel, "commentActivity", "notified-comment");
  const activityData = { postId: memberPost.id, authorId: memberId, createdAt: serverTimestamp() };
  await denied(setDoc(activity, activityData));
  await denied(setDoc(doc(memberChannel, "commentActivity", comment.id), activityData));
  batch = writeBatch(member);
  batch.set(doc(memberPost, "comments", activity.id), {
    authorId: memberId, text: "Notified reply", createdAt: serverTimestamp(), reactions: {},
  });
  batch.update(memberPost, { commentCount: increment(1) });
  batch.set(activity, activityData);
  await batch.commit();
  assert.equal((await getDocFromServer(activity)).data().postId, memberPost.id);
  await denied(getDocFromServer(doc(outsider, "channels", channelId, "commentActivity", activity.id)));
  await denied(deleteDoc(doc(outsider, "channels", channelId, "commentActivity", activity.id)));
  await deleteDoc(activity);
  await updateDoc(comment, { "reactions.heart": arrayUnion(memberId) });
  await denied(updateDoc(memberPost, { views: increment(1) }));

  batch = writeBatch(member);
  batch.set(doc(memberPost, "viewers", memberId), { uid: memberId, viewedAt: serverTimestamp() });
  batch.update(memberPost, { views: increment(1) });
  await batch.commit();
  await denied(getDocFromServer(doc(guest, "channels", channelId, "posts", "post", "viewers", memberId)));
  await deleteDoc(doc(ownerPost, "viewers", memberId));

  const poll = doc(ownerChannel, "posts", "poll");
  await setDoc(poll, {
    authorId: ownerId, text: "Poll", createdAt: serverTimestamp(),
    reactions: {}, commentCount: 0, views: 0, type: "poll",
    poll: {
      question: "Which option?",
      options: Array.from({ length: 10 }, (_, index) => ({ id: `o${index}`, label: `Option ${index}` })),
      multiple: false,
    },
    pollVotes: Object.fromEntries(Array.from({ length: 10 }, (_, index) => [`o${index}`, []])),
  });
  await updateDoc(doc(memberChannel, "posts", poll.id), { "pollVotes.o9": arrayUnion(memberId) });

  const adminApp = initializeAdminApp({ projectId }, `moderated-channel-${runId}`);
  const admin = getAdminFirestore(adminApp);
  try {
    const archived = admin.doc(`channels/${channelId}/moderatedPosts/${ownerPost.id}`);
    const hide = admin.batch();
    hide.set(archived, { authorId: ownerId, text: "Post" });
    hide.delete(admin.doc(ownerPost.path));
    await hide.commit();
    await denied(getDocFromServer(doc(ownerChannel, "moderatedPosts", ownerPost.id)));
    await denied(getDocFromServer(doc(guest, "channels", channelId, "posts", ownerPost.id, "comments", comment.id)));
    await denied(setDoc(ownerPost, {
      authorId: ownerId, text: "Post", createdAt: serverTimestamp(),
      reactions: {}, commentCount: 0, views: 0,
    }));
  } finally {
    await admin.terminate();
    await deleteAdminApp(adminApp);
  }
});
