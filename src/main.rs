// Local adapter used by the Python and Java walkthroughs.
use serde_json::{Value, json};
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut args = std::env::args().skip(1);
    let source = std::fs::read_to_string(args.next().ok_or("expected file.dc")?)?;
    let name = args.next().ok_or("expected template name")?;
    let result = dc_web::render(
        &json!({"source":source,"name":name,"input":std::io::read_to_string(std::io::stdin())?}),
    );
    if let Some(error) = result["error"].as_str() {
        return Err(error.into());
    }
    if result["name"] != Value::String(name) {
        return Err("unknown template".into());
    }
    println!("{}", result["output"].as_str().ok_or("missing output")?);
    Ok(())
}
