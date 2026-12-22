const MAX_ROWS = 10000;
const MAX_FIELD_LENGTH = 8192;
const STORE = "messages";

export function openSearchCache(name) {
    return new Promise((resolve) => {
        const request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => {
            const store = request.result.createObjectStore(STORE, { keyPath: ["scope", "id"] });
            store.createIndex("scope", "scope");
            store.createIndex("time", "time");
        };
        request.onsuccess = () => {
            const db = request.result;
            db.onversionchange = () => db.close();
            resolve(db);
        };
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
    }).catch(() => null);
}

export function readSearchCache(db) {
    return new Promise((resolve) => {
        const request = db.transaction(STORE).objectStore(STORE).getAll(undefined, MAX_ROWS);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve([]);
    }).catch(() => []);
}

export function saveSearchRows(db, scope, rows) {
    const store = db.transaction(STORE, "readwrite").objectStore(STORE);
    for (const row of rows) {
        if (!row.fields.length || row.fields.some(({ text, folded }) =>
            text.length > MAX_FIELD_LENGTH || folded.length > MAX_FIELD_LENGTH)) {
            store.delete([scope, row.id]);
        } else {
            store.put({ ...row, scope, time: row.timestamp ?? 0 });
        }
    }
    const count = store.count();
    count.onsuccess = () => {
        let excess = count.result - MAX_ROWS;
        if (excess <= 0) return;
        const request = store.index("time").openKeyCursor();
        request.onsuccess = () => {
            const cursor = request.result;
            if (!cursor || excess <= 0) return;
            store.delete(cursor.primaryKey);
            excess--;
            cursor.continue();
        };
    };
}

export function removeSearchRows(db, scope) {
    const store = db.transaction(STORE, "readwrite").objectStore(STORE);
    const request = store.index("scope").openKeyCursor(IDBKeyRange.only(scope));
    request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        store.delete(cursor.primaryKey);
        cursor.continue();
    };
}
