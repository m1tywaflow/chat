import { parseArgs } from "node:util";
import { createHash } from "node:crypto";
import { cert, deleteApp, initializeApp } from "firebase-admin/app";
import { FieldPath, FieldValue, getFirestore } from "firebase-admin/firestore";
import { v2 as cloudinary } from "cloudinary";

const { values } = parseArgs({ options: {
  project: { type: "string" },
  apply: { type: "boolean" },
  seal: { type: "boolean" },
  verify: { type: "boolean" },
  "group-shared-only": { type: "boolean" },
  "test-chat": { type: "string" },
} });
if (values.seal && !values.apply) throw new Error("--seal requires --apply.");
if (values.verify && values.apply) throw new Error("--verify only reads migration state.");
const cloud = process.env.CLOUDINARY_CLOUD_NAME || "dgylh67ms";
cloudinary.config({
  cloud_name: cloud,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});
const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
if (!projectId || values.project !== projectId || process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Specify the configured Firebase project with --project.");
}

const app = initializeApp({
  projectId,
  credential: cert({
    projectId,
    clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
  }),
});
const db = getFirestore(app);

function parseUpload(value) {
  if (typeof value !== "string") return null;
  const url = URL.canParse(value) && new URL(value);
  if (!url || url.origin !== "https://res.cloudinary.com") return null;
  let parts;
  try {
    parts = url.pathname.split("/").map(decodeURIComponent);
  } catch {
    return null;
  }
  const [, account, resource, delivery, version, ...file] = parts;
  if (account !== cloud || !["image", "video"].includes(resource) || delivery !== "upload" ||
      !/^v\d+$/.test(version) || !file.every((segment) => /^[\w.% -]+$/.test(segment))) return null;
  const match = /^(.+)\.([a-z0-9]{2,8})$/.exec(file.join("/"));
  if (!match) return null;
  const [, publicId, format] = match;
  return { key: `${resource}/${publicId}`, resource, publicId, format, version: version.slice(1) };
}

async function* documents(query) {
  const ordered = query.orderBy(FieldPath.documentId()).limit(250);
  let cursor;
  for (;;) {
    const page = await (cursor ? ordered.startAfter(cursor) : ordered).get();
    yield* page.docs;
    if (page.size < 250) return;
    cursor = page.docs.at(-1);
  }
}

const fields = ["imageUrl", "voiceUrl", "replyTo.imageUrl", "replyTo.voiceUrl"];

function audienceFor(path) {
  const [collection, id, children, , nested, , ...rest] = path.split("/");
  if (rest.length || !/^[\w-]{1,200}$/.test(id)) return null;
  if (children === "messages" && !nested && (collection === "chats" || collection === "groups")) {
    return { kind: collection === "chats" ? "chat" : "group", id };
  }
  if (collection === "channels" && children === "posts" && (!nested || nested === "comments")) {
    return { kind: "channel", id };
  }
  return null;
}

function isPrivateSource(asset) {
  if (!asset.refs.some(({ audience }) => audience.kind === "chat")) return false;
  // The voice upload folder is also used in groups. Some early uploads have no folder.
  const origins = new Set(asset.refs.filter(({ field }) => !field.includes("."))
    .map(({ audience, forwardedFrom }) => forwardedFrom ?? audience.kind));
  if (values["group-shared-only"]) {
    return origins.size === 2 && origins.has("chat") && origins.has("group") &&
      asset.refs.some(({ audience }) => audience.kind === "group") &&
      asset.refs.every(({ audience }) => audience.kind !== "channel") &&
      (!asset.publicId.includes("/") || /^chat_(?:images|videos|voice)\//.test(asset.publicId));
  }
  if (origins.has("channel")) return false;
  if (/^chat_(?:images|videos)\//.test(asset.publicId)) return true;
  return origins.size === 1 && origins.has("chat") &&
    (!asset.publicId.includes("/") || asset.publicId.startsWith("chat_voice/"));
}

async function scan() {
  const assets = new Map();
  const summary = { scanned: 0, privateAssets: 0, otherSources: 0, unsupported: 0, references: {} };
  for (const collection of ["messages", "posts", "comments"]) {
    for await (const doc of documents(db.collectionGroup(collection).select(...fields, "forwardedFrom.sourceType"))) {
      const audience = audienceFor(doc.ref.path);
      if (!audience) continue;
      summary.scanned++;
      for (const field of fields) {
        const url = doc.get(field);
        if (typeof url !== "string" || !url || url.startsWith("/api/chat-media/")) continue;
        const asset = parseUpload(url);
        if (!asset) {
          if (audience.kind === "chat") summary.unsupported++;
          continue;
        }
        let entry = assets.get(asset.key);
        if (!entry) {
          entry = { ...asset, refs: [] };
          assets.set(asset.key, entry);
        }
        entry.refs.push({ ref: doc.ref, field, url, audience, version: asset.version, format: asset.format,
          forwardedFrom: doc.get("forwardedFrom.sourceType") });
      }
    }
  }
  return { assets, summary };
}

function stableId(...parts) {
  const hex = createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

async function cloudResource(resource, type, publicId) {
  return cloudinary.api.resource(publicId, { resource_type: resource, type }).catch((error) => {
    if ((error.http_code ?? error.error?.http_code) === 404) return null;
    throw error;
  });
}

async function statusOf(url) {
  const response = await fetch(url, { headers: { Range: "bytes=0-63" }, redirect: "error", signal: AbortSignal.timeout(15000) });
  await response.body?.cancel();
  return response.status;
}

const journal = db.collection("legacyChatMediaMigrations");

async function digest(url) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(60000) });
  if (!response.ok || !response.body) throw new Error("Could not verify the attachment bytes.");
  const hash = createHash("sha256");
  for await (const chunk of response.body) hash.update(chunk);
  return hash.digest("hex");
}

async function stage(asset) {
  const { key, resource, publicId, refs } = asset;
  const id = stableId(key);
  const entryRef = journal.doc(id);
  const original = await cloudResource(resource, "upload", publicId);
  if (!original) {
    const statuses = await Promise.all([...new Set(refs.map(({ url }) => url))].map(statusOf));
    return statuses.every((status) => [401, 403, 404].includes(status)) ? "missing" : "missingButAccessible";
  }
  const format = original.format;
  if (!/^[a-z0-9]{2,8}$/.test(format) ||
      refs.some((ref) => ref.version !== String(original.version) || ref.format !== format)) {
    throw new Error("A Firestore link points to a different source version or format.");
  }
  const protectedId = `chat-private/legacy/${id}`;
  const secured = await cloudResource(resource, "authenticated", protectedId) ??
    await cloudinary.uploader.upload(original.secure_url, {
      public_id: protectedId, resource_type: resource, type: "authenticated", overwrite: false,
    });
  if (secured.format !== format) {
    throw new Error("Protected copy changed the format.");
  }
  if (original.bytes !== secured.bytes) throw new Error("Protected copy changed the size.");
  const protectedUrl = cloudinary.url(protectedId, {
    resource_type: resource, type: "authenticated", sign_url: true, format,
  });
  const [before, after] = await Promise.all([digest(original.secure_url), digest(protectedUrl)]);
  if (before !== after) {
    throw new Error("Protected delivery does not match the source.");
  }
  await entryRef.set({ key, publicId, resource, protectedId, format, assetId: original.asset_id,
    sourceVersion: original.version, protectedAssetId: secured.asset_id, protectedVersion: secured.version,
    urls: FieldValue.arrayUnion(...new Set([original.secure_url, ...refs.map(({ url }) => url)])),
    ...(values["group-shared-only"] ? { groupShared: true } : {}),
    ...(values["test-chat"] ? { testChat: values["test-chat"] } : {}),
  }, { merge: true });

  const byDoc = Map.groupBy(refs, ({ ref }) => ref.path);
  for (const occurrences of byDoc.values()) {
    const [{ ref, audience }] = occurrences;
    await db.runTransaction(async (tx) => {
      const current = await tx.get(ref);
      if (!current.exists) return;
      const updates = {};
      for (const { field, url } of occurrences) {
        if (current.get(field) !== url) continue;
        const kind = field.endsWith("voiceUrl") ? "voice" : resource;
        const grantId = stableId(key, audience.kind, audience.id, kind);
        tx.set(db.collection("chatMediaGrants").doc(grantId), {
          kind, format, publicId: protectedId, audience,
        });
        updates[field] = `/api/chat-media/${kind}/${grantId}.${format}`;
      }
      if (Object.keys(updates).length) tx.update(ref, updates);
    });
  }
  return "staged";
}

async function seal(entry) {
  const { publicId, resource, protectedId, format, assetId, urls,
    sourceVersion, protectedAssetId, protectedVersion } = entry.data();
  const retainedId = `chat-private/legacy-original/${entry.id}`;
  const copy = await cloudResource(resource, "authenticated", protectedId);
  if (!copy || copy.format !== format) throw new Error("Protected copy is missing.");
  const original = await cloudResource(resource, "upload", publicId);
  if (original) {
    if (original.asset_id !== assetId || (sourceVersion && original.version !== sourceVersion)) {
      throw new Error("Original asset changed after staging.");
    }
    if (protectedAssetId && protectedVersion) {
      if (copy.asset_id !== protectedAssetId || copy.version !== protectedVersion) {
        throw new Error("Protected copy changed after staging.");
      }
    } else {
      // Earlier journal entries do not record the identity and version of the verified copy.
      const signed = cloudinary.url(protectedId, { resource_type: resource, type: "authenticated", sign_url: true, format });
      const [before, after] = await Promise.all([digest(original.secure_url), digest(signed)]);
      if (before !== after) throw new Error("Protected delivery does not match the source.");
    }
    await cloudinary.uploader.rename(publicId, retainedId, {
      resource_type: resource, type: "upload", to_type: "authenticated", overwrite: false, invalidate: true,
    });
  }
  const retained = await cloudResource(resource, "authenticated", retainedId);
  if (retained?.asset_id !== assetId) throw new Error("Could not verify the retained original.");
  const denied = await publicUrlsDenied(resource, urls);
  await entry.ref.update({ sealed: denied });
  return denied;
}

async function publicUrlsDenied(resource, urls) {
  const thumbnails = resource === "image" ? urls.map((url) =>
    url.replace("/image/upload/", "/image/upload/f_auto,q_auto,w_520,c_limit/")) : [];
  const publicChecks = await Promise.all([...urls, ...thumbnails].map(statusOf));
  return publicChecks.every((status) => [401, 403, 404].includes(status));
}

function inScope(asset) {
  return !values["test-chat"] || asset.refs.some(({ audience }) =>
    audience.kind === "chat" && audience.id === values["test-chat"]);
}

async function runBatches(items, count, operation) {
  for (let start = 0; start < items.length; start += count) {
    await Promise.all(items.slice(start, start + count).map(operation));
  }
}

function logFailure(error, id) {
  const message = error instanceof Error ? error.message : "Cloudinary request failed.";
  console.error(JSON.stringify({ id, error: message.replace(/https?:\/\/\S+/g, "[URL]"),
    code: error.code ?? error.http_code ?? error.error?.http_code }));
  process.exitCode = 1;
}

try {
  const { assets, summary } = await scan();
  Object.assign(summary, { staged: 0, missing: 0, missingButAccessible: 0, sealed: 0, pendingInvalidation: 0, errors: 0 });
  const candidates = [];
  for (const asset of assets.values()) {
    if (!inScope(asset) || !asset.refs.some(({ audience }) => audience.kind === "chat")) continue;
    if (!isPrivateSource(asset)) {
      summary.otherSources++;
      continue;
    }
    summary.privateAssets++;
    for (const { audience } of asset.refs) {
      summary.references[audience.kind] = (summary.references[audience.kind] ?? 0) + 1;
    }
    candidates.push(asset);
  }
  if (values.apply) {
    if (values["group-shared-only"] && candidates.length > 2) {
      throw new Error("More than two shared assets would be migrated.");
    }
    await runBatches(candidates, 3, async (asset) => {
      try {
        summary[await stage(asset)]++;
      } catch (error) {
        summary.errors++;
        logFailure(error, stableId(asset.key));
      }
    });
  }
  if (values.verify) {
    const staged = [];
    for await (const entry of documents(journal)) {
      if ((entry.get("testChat") ?? undefined) !== values["test-chat"]) continue;
      if (values["group-shared-only"] && !entry.get("groupShared")) continue;
      staged.push(entry);
    }
    summary.staged = staged.length;
    await runBatches(staged, 6, async (entry) => {
      if (assets.has(entry.get("key"))) throw new Error("A legacy link still references an original.");
      const denied = await publicUrlsDenied(entry.get("resource"), entry.get("urls"));
      summary[denied ? "sealed" : "pendingInvalidation"]++;
    });
    for (const asset of candidates) {
      const statuses = await Promise.all([...new Set(asset.refs.map(({ url }) => url))].map(statusOf));
      summary[statuses.every((status) => [401, 403, 404].includes(status)) ? "missing" : "missingButAccessible"]++;
    }
  }
  if (values.seal) {
    const remaining = (await scan()).assets;
    const staged = [];
    for await (const entry of documents(journal)) {
      if ((entry.get("testChat") ?? undefined) !== values["test-chat"] || entry.get("sealed")) continue;
      if (Boolean(entry.get("groupShared")) !== Boolean(values["group-shared-only"])) continue;
      staged.push(entry);
    }
    await runBatches(staged, 3, async (entry) => {
      try {
        if (remaining.has(entry.get("key"))) throw new Error("A legacy link still references an original; rerun staging.");
        summary[await seal(entry) ? "sealed" : "pendingInvalidation"]++;
      } catch (error) {
        summary.errors++;
        logFailure(error, entry.id);
      }
    });
  }
  console.log(JSON.stringify(summary));
  if ((values.verify || values.seal) && (summary.pendingInvalidation || summary.missingButAccessible)) {
    process.exitCode = 1;
  }
} catch (error) {
  logFailure(error);
} finally {
  await db.terminate();
  await deleteApp(app);
}
