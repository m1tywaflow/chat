import { parseArgs } from "node:util";
import { cert, deleteApp, initializeApp } from "firebase-admin/app";
import { FieldPath, FieldValue, getFirestore } from "firebase-admin/firestore";
import {
  mergeConversationPins,
  pinFields,
  readLegacyConversationPins,
} from "../src/lib/firestore/conversationPins.ts";

const { values } = parseArgs({
  options: { project: { type: "string" }, apply: { type: "boolean" } },
});
if (!values.project) {
  console.error("Usage: node --experimental-strip-types scripts/migrate-conversation-pins.mjs --project PROJECT_ID [--apply]");
  process.exit(1);
}
if (process.env.FIRESTORE_EMULATOR_HOST &&
    (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST) || !values.project.startsWith("demo-"))) {
  throw new Error("Use a local Firestore emulator and a demo project for emulator runs.");
}

const options = { projectId: values.project };
const configuredProject = process.env.FIREBASE_ADMIN_PROJECT_ID;
if (!process.env.FIRESTORE_EMULATOR_HOST && configuredProject) {
  if (configuredProject !== values.project) throw new Error("The requested project does not match the configured Firebase Admin project.");
  options.credential = cert({
    projectId: configuredProject,
    clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
  });
}
const app = initializeApp(options);
const db = getFirestore(app);
const fields = [...Object.values(pinFields), "order"];
const profiles = db.collection("users").select(...fields).orderBy(FieldPath.documentId()).limit(250);
let cursor;
let scanned = 0;
let candidates = 0;
let migrated = 0;

try {
  for (;;) {
    const page = await (cursor ? profiles.startAfter(cursor) : profiles).get();
    if (page.empty) break;
    for (const profile of page.docs) {
      scanned++;
      if (!readLegacyConversationPins(profile.data())) continue;
      candidates++;
      if (!values.apply) continue;

      const pinsRef = profile.ref.collection("settings").doc("pins");
      const didMigrate = await db.runTransaction(async (transaction) => {
        const [current, pins] = await transaction.getAll(profile.ref, pinsRef);
        const legacy = readLegacyConversationPins(current.data());
        if (!legacy) return false;
        transaction.set(pinsRef, mergeConversationPins(legacy, pins.data()), { merge: true });
        transaction.update(profile.ref, Object.fromEntries(fields
          .filter((field) => Object.hasOwn(legacy, field))
          .map((field) => [field, FieldValue.delete()])));
        return true;
      });
      if (didMigrate) migrated++;
    }
    cursor = page.docs.at(-1);
  }
  console.log(JSON.stringify({ project: values.project, dryRun: !values.apply, scanned, candidates, migrated }));
} finally {
  await db.terminate();
  await deleteApp(app);
}
