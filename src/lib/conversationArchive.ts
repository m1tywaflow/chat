import type { ConversationItem } from "./mergeConversations";

export function conversationKey(item: Pick<ConversationItem, "type" | "id">) {
  return `${item.type}:${item.id}`;
}

// Both folders share the existing pin order. Keep the hidden folder's slots in place.
export function mergePinOrder(allIds: string[], reorderedIds: string[]) {
  const visible = new Set(reorderedIds);
  let next = 0;
  return allIds.map((id) => visible.has(id) ? reorderedIds[next++] : id);
}

export function partitionConversations(
  items: ConversationItem[],
  archivedKeys: ReadonlySet<string>
) {
  const inbox: ConversationItem[] = [];
  const archived: ConversationItem[] = [];

  for (const item of items) {
    if (item.type === "chat" && item.data.deleted) continue;
    const saved = item.type === "chat" && item.data.isSaved;
    if (saved || !archivedKeys.has(conversationKey(item))) {
      inbox.push(item);
    } else {
      archived.push(item);
    }
  }
  return { inbox, archived };
}
