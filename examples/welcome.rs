fn main() -> Result<(), dc_lang_core::Error> {
    let source = include_str!("templates/Welcome.dc");
    let program = dc_lang_core::compile(source)?;
    let args = serde_json::json!({"name": "Ada", "show": true});
    println!("{}", program.render("Welcome", args)?);
    Ok(())
}
