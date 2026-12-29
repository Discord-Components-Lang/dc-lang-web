[English](README.md) · **Русский**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/logo-dark.svg">
    <img alt="DC Lang" width="360" src=".github/logo-light.svg">
  </picture>
</p>

# DC Lang · Web

**В планах.** Справочник языка и локальная проверка шаблонов в браузере. Реализации и выпуска для установки пока нет.

## Первая задача

Хранить документацию и playground вместе. Выполнять JS/TS и WASM в браузере. Проверить рендеринг при отключённой сети.

[План реализации](playground/PLAN.md) · [Следующие шаги](docs/PLAN.md)

## Как проверить шаблоны сейчас

Если рядом лежат dc-lang-examples и dc-lang-rust, запустите эталонные примеры на Rust из этого каталога.

```sh
cargo run --manifest-path ../dc-lang-examples/rust/Cargo.toml
```

Для нового примера укажите входные данные и ожидаемое поведение.

[Лицензия Apache 2.0](LICENSE)
