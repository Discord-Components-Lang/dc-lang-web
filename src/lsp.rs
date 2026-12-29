// The sibling LSP exposes a binary only. Compile its document and feature
// modules directly, without its stdio transport or a second lexer.
#[path = "../../dc-lang-rust/crates/lsp/src/document.rs"]
mod document;
#[path = "../../dc-lang-rust/crates/lsp/src/features.rs"]
pub(crate) mod features;
#[path = "../../dc-lang-rust/crates/lsp/src/index.rs"]
mod index;

pub use document::Document;
use document::offset;
use serde_json::{Value as V, json};

type Result<T> = std::result::Result<T, V>;
fn error(code: i32, message: impl ToString) -> V {
    json!({"code":code,"message":message.to_string()})
}
fn invalid() -> V {
    error(-32602, "Invalid parameters or position")
}
fn string(v: &V) -> Result<&str> {
    v.as_str().ok_or_else(invalid)
}

pub fn tokens(doc: &Document) -> V {
    let reply = doc
        .feature("textDocument/semanticTokens/full", &V::Null, "")
        .unwrap_or_default();
    json!({"legend":features::LEGEND,"data":reply["data"]})
}
