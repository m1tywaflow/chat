use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

#[derive(Deserialize)]
struct Field {
    text: String,
    folded: String,
}

#[derive(Deserialize)]
struct Message {
    id: String,
    timestamp: Option<i64>,
    fields: Vec<Field>,
    #[serde(skip)]
    restored: bool,
}

#[derive(Deserialize)]
struct StoredMessage {
    scope: String,
    #[serde(flatten)]
    message: Message,
}

#[derive(Serialize)]
struct Hit<'a> {
    scope: &'a str,
    id: &'a str,
    timestamp: Option<i64>,
    text: &'a str,
    restored: bool,
}

#[wasm_bindgen]
#[derive(Default)]
pub struct MessageIndex {
    scopes: HashMap<String, HashMap<String, Message>>,
}

#[wasm_bindgen]
impl MessageIndex {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self::default()
    }

    pub fn update(&mut self, scope: &str, data: &str) -> Result<(), JsValue> {
        let rows: Vec<Message> = serde_json::from_str(data).map_err(js_error)?;
        let messages = self.scopes.entry(scope.into()).or_default();
        for row in rows {
            if row.fields.is_empty() {
                messages.remove(&row.id);
            } else {
                messages.insert(row.id.clone(), row);
            }
        }
        Ok(())
    }

    pub fn restore(&mut self, data: &str) -> Result<(), JsValue> {
        let rows: Vec<StoredMessage> = serde_json::from_str(data).map_err(js_error)?;
        for StoredMessage { scope, mut message } in rows {
            message.restored = true;
            self.scopes.entry(scope).or_default().insert(message.id.clone(), message);
        }
        Ok(())
    }

    pub fn retain(&mut self, data: &str) -> Result<(), JsValue> {
        let allowed: HashSet<String> = serde_json::from_str(data).map_err(js_error)?;
        self.scopes.retain(|scope, _| allowed.contains(scope));
        Ok(())
    }

    pub fn remove(&mut self, scope: &str) {
        self.scopes.remove(scope);
    }

    pub fn search(&self, data: &str, term: &str, limit: usize) -> Result<String, JsValue> {
        let allowed: Vec<String> = serde_json::from_str(data).map_err(js_error)?;
        let mut hits = Vec::new();
        if !term.is_empty() {
            for scope in &allowed {
                let Some(messages) = self.scopes.get(scope) else { continue };
                for message in messages.values() {
                    if let Some(field) = message.fields.iter().find(|field| field.folded.contains(term)) {
                        hits.push(Hit {
                            scope,
                            id: &message.id,
                            timestamp: message.timestamp,
                            text: &field.text,
                            restored: message.restored,
                        });
                    }
                }
            }
        }
        let newest_first = |left: &Hit, right: &Hit| {
            right.timestamp.cmp(&left.timestamp)
                .then_with(|| left.scope.cmp(right.scope))
                .then_with(|| left.id.cmp(right.id))
        };
        if hits.len() > limit {
            hits.select_nth_unstable_by(limit, newest_first);
            hits.truncate(limit);
        }
        hits.sort_unstable_by(newest_first);
        serde_json::to_string(&hits).map_err(js_error)
    }
}

fn js_error(error: serde_json::Error) -> JsValue {
    JsValue::from_str(&error.to_string())
}
