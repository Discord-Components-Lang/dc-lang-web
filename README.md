**English** · [Русский](README.ru.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/logo-dark.svg">
    <img alt="DC Lang" width="360" src=".github/logo-light.svg">
  </picture>
</p>

# DC Lang · Web

**Planned site.** Read the language guide and try templates locally in a browser. No installable release or implementation is available here.

## First milestone

Keep the guide and playground together. Run JS/TS and WASM in the browser. Verify rendering offline with network access disabled.

[Implementation plan](playground/PLAN.md) · [Next steps](docs/PLAN.md)

## Try the templates today

With sibling checkouts of dc-lang-examples and dc-lang-rust, run the Rust reference cases from this directory.

```sh
cargo run --manifest-path ../dc-lang-examples/rust/Cargo.toml
```

Include the input and expected behavior when proposing a new case.

[Apache License 2.0](LICENSE)
