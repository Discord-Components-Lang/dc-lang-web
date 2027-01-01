import React from "react";
import { Plus, X, Check } from "lucide";
import { Icon } from "./icon";
import schema from "../../dc-lang-rust/crates/core/schema.json";
import { setArgument } from "./blocks";

const channels = {
  TEXT: "Text|Текстовый",
  VOICE: "Voice|Голосовой",
  FORUM: "Forum|Форум",
  CATEGORY: "Category|Категория",
  ANNOUNCEMENT: "Announcements|Новости",
  STAGE_VOICE: "Stage|Сцена",
  MEDIA: "Media|Медиа",
  PUBLIC_THREAD: "Public thread|Открытая ветка",
  PRIVATE_THREAD: "Private thread|Закрытая ветка",
  ANNOUNCEMENT_THREAD: "Announcement thread|Ветка новостей",
  DM: "DM|Личный",
  GROUP_DM: "Group DM|Групповой",
  DIRECTORY: "Directory|Каталог",
};
const files = {
  IMAGE: "Images|Изображения",
  VIDEO: "Video|Видео",
  AUDIO: "Audio|Аудио",
};
const entities = {
  role_select: "Role",
  user_select: "User",
  channel_select: "Channel",
  mentionable_select: "Mentionable",
};

function AddValue({ t, placeholder, valid, add }) {
  const [value, setValue] = React.useState("");
  const ok = valid(value);
  function submit() {
    if (ok) {
      add(value);
      setValue("");
    }
  }
  return (
    <div className="add-value">
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => setValue(e.target.value.trim())}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        }}
      />
      <button
        disabled={!ok}
        onClick={submit}
        aria-label={t("Add|Добавить") + " " + placeholder}
      >
        <Icon paths={Plus} />
      </button>
    </div>
  );
}

function Filters({ t, selected, change, file }) {
  const names = file ? files : channels;
  const keys = file
    ? [
        ...Object.keys(files),
        ...new Set([
          ".pdf",
          ".zip",
          ...selected.filter((x) => x.startsWith(".")),
        ]),
      ]
    : Object.keys(channels);
  const add = (v) => change([...selected, v]);
  return (
    <>
      <div className="option-choices">
        {keys.map((k) => {
          const on = selected.includes(k);
          return (
            <button
              key={k}
              aria-pressed={on}
              title={k}
              disabled={file && !on && selected.length >= 10}
              onClick={() =>
                on ? change(selected.filter((x) => x !== k)) : add(k)
              }
            >
              {on && <Icon paths={Check} />}
              {names[k] ? t(names[k]) : k}
            </button>
          );
        })}
      </div>
      {file && (
        <AddValue
          t={t}
          placeholder={t("Extension (.svg)|Расширение (.svg)")}
          valid={(v) =>
            /^\.[a-zA-Z0-9._+-]+$/.test(v) &&
            selected.length < 10 &&
            !selected.includes(v.toLowerCase())
          }
          add={(v) => add(v.toLowerCase())}
        />
      )}
    </>
  );
}

// Only edit a dedicated typed literal. Shared constants, parameters and
// computed lists stay linked to their original declarations in code.
function defaults(source, node, raw) {
  const type = entities[node.name];
  if (!type) return;
  if (!raw) return { type, ids: [] };
  if (!/^DEFAULTS_\d+$/.test(raw)) return;
  const text = source.text;
  if (text.split(raw).length !== 3) return;
  const match = new RegExp(
    String.raw`^const ${raw}: List<${type}> = (\[[^\n]*?\])(?=\n|$)`,
    "m",
  ).exec(text);
  if (!match || match.index >= node.first.from) return;
  try {
    const ids = JSON.parse(match[1]);
    if (
      ids.every(
        (id) => typeof id === "string" && /^(?:(?:user|role):)?\d+$/.test(id),
      )
    )
      return { type, ids, match };
  } catch {
    /* Expressions are edited in code. */
  }
}

function Defaults({ t, data, save }) {
  const { ids, type } = data;
  const [kind, choose] = React.useState("user");
  const prefix = type === "Mentionable" ? kind + ":" : "";
  return (
    <>
      <div className="option-choices">
        {ids.map((id, i) => (
          <button
            key={i}
            onClick={() => save(ids.filter((_, j) => i !== j))}
            aria-label={t("Remove|Убрать") + " " + id}
          >
            {id}
            <Icon paths={X} />
          </button>
        ))}
      </div>
      {type === "Mentionable" && (
        <select
          aria-label={t("Type|Тип")}
          value={kind}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="user">{t("User|Пользователь")}</option>
          <option value="role">{t("Role|Роль")}</option>
        </select>
      )}
      <AddValue
        t={t}
        placeholder="Discord ID"
        valid={(v) =>
          /^[1-9]\d{0,19}$/.test(v) &&
          BigInt(v) <= 18446744073709551615n &&
          !ids.includes(prefix + v) &&
          ids.length < 25
        }
        add={(v) => save([...ids, prefix + v])}
      />
    </>
  );
}

// Keep the constant and its argument in the same editor undo transaction.
function saveDefaults(source, tokens, node, data, ids, redraw) {
  const text = source.text;
  let id = "DEFAULTS_1";
  for (let i = 2; text.includes(id); i++) id = "DEFAULTS_" + i;
  const decl =
    "const " + id + ": List<" + data.type + "> = " + JSON.stringify(ids) + "\n";
  const old = data.match;
  const from = old?.index ?? 0;
  const end = old ? from + old[0].length + (ids.length ? 0 : 1) : 0;
  const insert = old
    ? ids.length
      ? old[0].slice(0, -old[1].length) + JSON.stringify(ids)
      : ""
    : decl;
  let change;
  if (!old || !ids.length) {
    setArgument(
      {
        slice: source.slice,
        replace: (from, to, insert) => {
          change = { from, to, insert };
        },
      },
      tokens,
      node,
      "default_values",
      ids.length ? id : null,
    );
  }
  const edits = [{ from, to: end, insert }];
  if (change) edits.push(change);
  source.replaceRanges(edits);
  const delta = insert.length - (end - from);
  const start = tokens.findIndex((tok) => tok.from >= from);
  const after = tokens.findIndex((tok) => tok.from >= end);
  for (const token of tokens.slice(after)) {
    token.from += delta;
    token.to += delta;
  }
  // No template fields reference tokens inside a top-level constant.
  tokens.splice(
    start,
    after - start,
    ...(insert
      ? [{ from, to: from + insert.trimEnd().length, value: insert.trimEnd() }]
      : []),
  );
  redraw();
}

export function optionFields({
  node,
  source,
  tokens,
  t,
  labels,
  valueOf,
  set,
  field,
  redraw,
  color,
}) {
  const keys = schema.components[node.context]?.fields || [];
  const controls = new Map();
  for (const key of keys) {
    const arg = node.fields.find((f) => f.key === key);
    const raw = arg ? valueOf(arg) : "";
    const change = (v) => set(node, key, v);
    const title = t(labels[key] || key);
    let input,
      wide = true;
    if (
      key === "placeholder" ||
      (key === "value" && node.context === "text_input") ||
      (key === "description" && node.name === "label")
    ) {
      let value = "";
      if (arg) {
        try {
          value = JSON.parse(raw);
        } catch {
          value = null;
        }
      }
      if (
        typeof value === "string" &&
        (!value.includes("\n") ||
          (key === "value" && node.name === "paragraph"))
      ) {
        const Input =
          key === "value" && node.name === "paragraph" ? "textarea" : "input";
        input = (
          <Input
            value={value}
            maxLength={
              key === "value"
                ? 4000
                : key === "placeholder" && node.name.endsWith("_select")
                  ? 150
                  : 100
            }
            onChange={(e) =>
              change(e.target.value ? JSON.stringify(e.target.value) : null)
            }
          />
        );
      }
    } else if (
      ["min_values", "max_values", "min_length", "max_length"].includes(key)
    ) {
      wide = false;
      if (!arg || /^\d+$/.test(raw))
        input = (
          <input
            type="number"
            min={key.startsWith("min") ? 0 : 1}
            max={
              key.endsWith("length")
                ? 4000
                : node.name.endsWith("_select")
                  ? 25
                  : 10
            }
            value={raw}
            onChange={(e) =>
              change(
                e.target.value && /^\d+$/.test(e.target.value)
                  ? e.target.value
                  : null,
              )
            }
          />
        );
    } else if (key === "spacing") {
      if (!arg || ["LARGE", "SMALL"].includes(raw))
        input = (
          <select value={raw} onChange={(e) => change(e.target.value || null)}>
            <option value="">{t("Automatic|Авто")}</option>
            <option value="SMALL">{t("Small|Маленький")}</option>
            <option value="LARGE">{t("Large|Большой")}</option>
          </select>
        );
    } else if (key === "channel_types" || key === "file_types") {
      const file = key === "file_types";
      const selected = raw
        .slice(1, -1)
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => (/^"\.[\w.+-]+"$/.test(x) ? x.slice(1, -1) : x));
      if (
        !arg ||
        (raw.startsWith("[") &&
          raw.endsWith("]") &&
          selected.every((x) =>
            file
              ? Object.hasOwn(files, x) || /^\.[\w.+-]+$/.test(x)
              : Object.hasOwn(schema.channels, x),
          ))
      ) {
        input = (
          <Filters
            {...{ t, file, selected }}
            change={(list) =>
              change(
                list.length
                  ? "[" +
                      list
                        .map((x) => (x.startsWith(".") ? JSON.stringify(x) : x))
                        .join(", ") +
                      "]"
                  : null,
              )
            }
          />
        );
      }
    } else if (key === "default_values") {
      const data = defaults(source, node, raw);
      if (
        data &&
        (!data.match ||
          tokens.some(
            (tok) =>
              tok.from === data.match.index && tok.value.startsWith("const"),
          ))
      )
        input = (
          <Defaults
            t={t}
            data={data}
            save={(ids) =>
              saveDefaults(source, tokens, node, data, ids, redraw)
            }
          />
        );
    } else if (
      (key === "default" && node.name === "color_picker") ||
      (key === "color" && !arg)
    ) {
      input = color(arg, change);
    } else continue;
    if (!input && arg) {
      controls.set(key, field(node, arg, key));
      continue;
    }
    const Tag = [
      "default_values",
      "channel_types",
      "file_types",
      "default",
      "color",
    ].includes(key)
      ? "div"
      : "label";
    controls.set(
      key,
      <Tag key={key} className={"block-field" + (wide ? " wide" : "")}>
        <span>{title}</span>
        {input}
      </Tag>,
    );
  }
  return controls;
}
