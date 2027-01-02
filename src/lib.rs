#[allow(dead_code)]
mod lsp;
use dc_lang_core::{Program, Value};
use lsp::features; // The shared LSP index refers to crate::features.
use serde_json::json;

// Preview only. Explicit arguments supplied by the CLI are always strict.
// Required inputs follow the editor convention, defaults are evaluated by core.
fn placeholder(program: &Program, name: &str, ty: &str, budget: &mut usize, depth: u8) -> Value {
    if depth > 32 || *budget == 0 {
        return Value::Null;
    }
    *budget -= 1;
    if let Some(inner) = ty.strip_prefix("List<").and_then(|s| s.strip_suffix('>')) {
        return json!([placeholder(program, name, inner, budget, depth + 1)]);
    }
    if let Some((_, fields)) = program.structures().find(|(s, _)| *s == ty) {
        let mut obj = json!({});
        for (field, kind) in fields {
            if *budget == 0 {
                break;
            }
            obj[field] = placeholder(program, field, kind, budget, depth + 1);
        }
        return obj;
    }
    match ty {
        "Int" | "Float" | "Timestamp" | "Color" => json!(0),
        "Bool" => json!(false),
        "ChannelType" => json!("TEXT"),
        "User" | "Role" | "Category" | "Channel" | "Mentionable" => {
            json!({"type":if ty=="Mentionable"{"user".to_owned()}else{ty.to_lowercase()},"id":"1"})
        }
        _ => json!(format!("${name}")),
    }
}

pub fn render(request: &Value) -> Value {
    let source = request["source"].as_str().unwrap_or_default();
    if request["feature"] == "import" {
        if request["normalize"] == true {
            return match dc_lang_core::import_json_normalized(source) {
                Ok(result) => json!(result),
                Err(e) => json!({"error":e.to_string()}),
            };
        }
        return match dc_lang_core::import_json(source) {
            Ok(dc) => json!({"source":dc}),
            Err(e) => json!({"error":e.to_string()}),
        };
    }
    let mut doc = lsp::Document::new(source.to_owned(), 1);
    if let Some(entry) = request["entry"].as_str() {
        let files = serde_json::from_value(request["files"].clone()).unwrap_or_default();
        doc.project(entry.into(), std::sync::Arc::new(files));
    }
    if request["feature"] == "ranges" || request["feature"] == "outline" {
        // CodeMirror and JS string offsets count UTF-16 code units.
        let (mut byte, mut offset) = (0, 0);
        let mut advance = |end| {
            offset += source[byte..end].encode_utf16().count();
            byte = end;
            offset
        };
        let ranges = dc_lang_core::token_ranges(source)
            .map(|r| [advance(r.start), advance(r.end)])
            .collect::<Vec<_>>();
        if request["feature"] == "ranges" {
            return json!(ranges);
        }
        let mut types = json!({});
        if let Ok(program) = &doc.program {
            for name in program.names() {
                for param in program.signature(name).unwrap().1 {
                    types[name][param.name] = json!(param.ty);
                }
            }
        }
        return json!({"ranges":ranges,"types":types});
    }
    if let Some(feature) = request["feature"].as_str() {
        return match feature {
            "tokens" => lsp::tokens(&doc),
            "hover" | "completion" | "references" | "definition" | "signatureHelp" => doc
                .feature(&format!("textDocument/{feature}"), request, "")
                .unwrap_or(Value::Null),
            _ => Value::Null,
        };
    }
    let mut result = json!({});
    if request.get("input").is_none() && request["retry"] != true {
        result["tokens"] = lsp::tokens(&doc);
    }
    let program = match &doc.program {
        Ok(p) => p,
        Err(d) => {
            result["error"] = json!(d.message);
            result["diagnostic"] = json!(d);
            return result;
        }
    };
    let mut names: Vec<_> = program.names().collect();
    names.sort_unstable();
    let requested = request["name"].as_str().unwrap_or_default();
    let Some(name) = names
        .iter()
        .copied()
        .find(|&n| n == requested)
        .or_else(|| names.first().copied())
    else {
        result["names"] = json!([]);
        return result;
    };
    let (kind, params) = program.signature(name).unwrap();
    result["name"] = json!(name);
    result["names"] = json!(names);
    result["kind"] = json!(kind);
    result["params"] = json!(params);
    let args = if request.get("input").is_none() {
        let mut args = json!({});
        let mut budget = 2048;
        for param in params.iter().filter(|p| p.required) {
            args[param.name] = placeholder(program, param.name, param.ty, &mut budget, 0)
        }
        args
    } else {
        match serde_json::from_str::<Value>(request["input"].as_str().unwrap_or_default()) {
            Ok(v) if v.is_object() => v,
            Ok(_) => {
                result["error"] = json!("Expected a JSON object");
                return result;
            }
            Err(e) => {
                result["error"] = json!(e.to_string());
                result["line"] = json!(e.line());
                result["column"] = json!(e.column());
                return result;
            }
        }
    };
    match program.render(name, args) {
        // Keep the original integer precision when copying or saving JSON.
        Ok(payload) => result["output"] = json!(serde_json::to_string_pretty(&payload).unwrap()),
        Err(e) => result["error"] = json!(e.to_string()),
    }
    result
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    use super::*;
    use std::cell::RefCell;

    // One synchronous request per worker. JS writes UTF-8 bytes after reserve
    // and reads the replaced buffer after run, before the next reserve.
    thread_local! { static BUFFER: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) }; }

    #[unsafe(no_mangle)]
    pub extern "C" fn reserve(len: usize) -> *mut u8 {
        BUFFER.with_borrow_mut(|b| {
            b.resize(len, 0);
            b.as_mut_ptr()
        })
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn run() -> usize {
        BUFFER.with_borrow_mut(|b| {
            let req = serde_json::from_slice(b).unwrap_or_default();
            *b = serde_json::to_vec(&render(&req)).unwrap();
            b.len()
        })
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn output() -> *const u8 {
        BUFFER.with_borrow(|b| b.as_ptr())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn separates_source_and_input_failures() {
        let broken = render(&json!({"source":"message Broken("}));
        assert!(
            broken["diagnostic"]["code"]
                .as_str()
                .unwrap()
                .starts_with("DC00")
        );
        let mut req =
            json!({"source":r#"message Test(name: String) { text("$name") }"#,"input":"{"});
        let syntax = render(&req);
        assert_eq!(syntax["line"], 1);
        for input in ["{}", "[]", r#"{"name":false}"#] {
            req["input"] = json!(input);
            let result = render(&req);
            assert!(result["error"].is_string());
            assert!(result["output"].is_null());
        }
    }

    #[test]
    fn selects_named_template_and_applies_defaults() {
        let result = render(
            &json!({"source":r#"message A() { text("a") } message B(name: String = "Ada") { text("$name") }"#,"name":"B","input":"{}"}),
        );
        assert_eq!(result["names"], json!(["A", "B"]));
        assert_eq!(result["params"][0]["required"], false);
        let payload: Value = serde_json::from_str(result["output"].as_str().unwrap()).unwrap();
        assert_eq!(payload["components"][0]["content"], "Ada");
    }
}

#[test]
fn modules() {
    let mut request = json!({"entry":"main.dc","files":{"shared.dc":"const BRAND = \"Hello\" struct Player { name: String } component Greeting(who:String) { text(who) }"},"source":"import { BRAND, Player, Greeting } from \"./shared.dc\"\nmessage Main(p:Player) { Greeting(BRAND) }"});
    assert!(
        render(&request)["output"]
            .as_str()
            .unwrap()
            .contains("Hello")
    );
    request["feature"] = json!("definition");
    request["position"] = json!({"line":1,"character":26});
    assert_eq!(render(&request)["uri"], "shared.dc");
}
