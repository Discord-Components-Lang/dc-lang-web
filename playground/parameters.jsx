import * as React from "react";
import { Check, ChevronDown, ChevronRight, Plus, Trash2, X } from "lucide";
import schema from "../../dc-lang-rust/crates/core/schema.json";
import { Icon } from "./icon";

const reserved = new Set([
  ...Object.keys(schema.components),
  ...schema.buttons,
  ...schema.inputs,
  "struct",
  "const",
  "if",
  "else",
  "for",
  "in",
  "true",
  "false",
]);
const primitives = [
  "String",
  "Int",
  "Float",
  "Bool",
  "Timestamp",
  "User",
  "Role",
  "Channel",
  "Category",
  "Mentionable",
  "ChannelType",
];

function nameError(name, node, field, t) {
  if (!/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(name))
    return t(
      "Use snake_case, starting with a lowercase Latin letter.|Используйте snake_case, начиная со строчной латинской буквы.",
    );
  if (reserved.has(name))
    return t("Reserved by DC Lang.|Имя зарезервировано в DC Lang.");
  if (
    node.fields.some((other) => other !== field && other.first.value === name)
  )
    return t("This name is already in use.|Имя уже используется.");
}

function parse(field, source, types) {
  if (!field) return { name: "", type: "String", raw: "", value: "" };
  const { first, eq, last } = field;
  const raw = eq ? source.slice(eq.to, last.to).trim() : "";
  const declared = source
    .slice(first.to, eq?.from ?? last.to)
    .replace(/[:\s]/g, "");
  const type =
    declared ||
    types?.[first.value] ||
    (/^(true|false)$/.test(raw) ? "Bool" : /^-?\d+$/.test(raw) ? "Int" : "");
  let value = raw;
  if (raw.startsWith('"')) {
    try {
      value = JSON.parse(raw);
    } catch {
      /* Keep DC-specific escapes intact. */
    }
  }
  return {
    name: first.value,
    type: type || (raw.startsWith('"') ? "String" : "auto"),
    raw,
    value,
    declared,
  };
}

function encode(type, value) {
  if (!value) return "";
  switch (type) {
    case "String":
      return JSON.stringify(value);
    case "Int":
      return /^-?\d+$/.test(value) &&
        Number(value) >= -2147483648 &&
        Number(value) <= 2147483647
        ? value
        : null;
    case "Timestamp":
      return /^-?\d+$/.test(value) && Math.abs(Number(value)) <= 8640000000000
        ? value
        : null;
    case "Float":
      return /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value) &&
        Number.isFinite(Number(value))
        ? value
        : null;
    case "Bool":
    case "ChannelType":
      return value;
    case "User":
    case "Role":
    case "Category":
    case "Channel":
    case "Mentionable": {
      const id =
        type === "Mentionable" ? value.replace(/^(user|role):/, "") : value;
      return /^[1-9]\d{0,19}$/.test(id) && BigInt(id) <= 18446744073709551615n
        ? JSON.stringify(value)
        : null;
    }
    default:
      if (type.startsWith("List<")) {
        try {
          const list = JSON.parse(value);
          if (Array.isArray(list)) return value;
        } catch {
          return null;
        }
      }
      return /^[a-zA-Z][\w.]*$/.test(value) ? value : null;
  }
}

// Replace only the declaration and its bound references. Keep neighbouring
// fields, fixed modal headers, inline comments and unrelated templates intact.
function declarationChange(node, field, declaration, source) {
  if (!field) {
    const previous = node.fields.at(-1);
    const from = node.close?.from ?? node.identifier.to;
    if (!node.close) return { from, to: from, insert: "(" + declaration + ")" };
    if (!previous) return { from, to: from, insert: declaration };
    const pos = (previous.comma || previous.last).to;
    return {
      from: pos,
      to: pos,
      insert: (previous.comma ? " " : ", ") + declaration,
    };
  }
  const { first, last, comma } = field;
  if (declaration)
    return { from: first.from, to: last.to, insert: declaration };
  if (comma) return { from: first.from, to: comma.to, insert: "" };
  const previous = node.fields[node.fields.indexOf(field) - 1]?.comma;
  if (!previous) return { from: first.from, to: last.to, insert: "" };
  const gap = source.slice(previous.to, first.from);
  return { from: previous.from, to: last.to, insert: gap.trim() ? gap : "" };
}

function Row({
  node,
  field,
  source,
  types,
  typeNames,
  replace,
  edit,
  t,
  cancel,
}) {
  const original = parse(field, source, types);
  const [name, setName] = React.useState(original.name);
  const [type, setType] = React.useState(original.type);
  const [value, setValue] = React.useState(original.value);
  const [problem, setProblem] = React.useState("");
  const raw =
    type === original.type && value === original.value
      ? original.raw
      : encode(type, value);
  const dirty =
    !field ||
    name !== original.name ||
    type !== original.type ||
    raw !== original.raw;
  const error =
    nameError(name, node, field, t) ||
    (raw === null &&
      t("Invalid default for |Недопустимое значение для ") + type) ||
    problem;
  const options =
    type === "Bool"
      ? ["true", "false"]
      : type === "ChannelType"
        ? Object.keys(schema.channels)
        : null;
  const placeholder = t("Default value|Значение по умолчанию");
  function reset() {
    if (!field) return cancel();
    setName(original.name);
    setType(original.type);
    setValue(original.value);
    setProblem("");
  }
  async function save(remove = false) {
    if (!remove && error) return;
    const text = source.text;
    const annotation =
      type === "auto" ||
      (!original.declared && type === original.type && field && raw)
        ? ""
        : ": " + type;
    const declaration = remove
      ? ""
      : name + annotation + (raw ? " = " + raw : "");
    const change = declarationChange(node, field, declaration, source);
    if (field && (remove || name !== original.name)) {
      const refs = await source.references(field.first.from);
      if (text !== source.text || !refs)
        return setProblem(
          t("Could not check references.|Не удалось проверить ссылки."),
        );
      if (remove && refs.length)
        return setProblem(
          t("Still used in this template.|Переменная используется в шаблоне."),
        );
      for (const ref of refs) {
        if (
          ref.from < change.to ||
          text.slice(ref.from, ref.to) !== original.name
        )
          continue;
        change.insert += text.slice(change.to, ref.from) + name;
        change.to = ref.to;
      }
    }
    replace(change, node);
  }
  function update(next) {
    setProblem("");
    setValue(next);
    const literal = encode(type, next);
    if (
      field?.eq &&
      field.last.value === original.raw &&
      name === original.name &&
      type === original.type &&
      literal &&
      type !== "auto" &&
      !type.startsWith("List<") &&
      (type !== "String" || original.raw.startsWith('"'))
    ) {
      edit(field.last, literal);
    }
  }
  return (
    <form
      className="variable"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") reset();
      }}
    >
      <input
        className="var-name"
        aria-label={t("Variable name|Имя переменной")}
        autoFocus={!field}
        placeholder={t("variable_name|название_переменной")}
        spellCheck={false}
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setProblem("");
        }}
        aria-invalid={!!name && !!nameError(name, node, field, t)}
      />
      <span>:</span>
      <select
        aria-label={t("Data type|Тип данных")}
        value={type}
        onChange={(e) => {
          setType(e.target.value);
          setProblem("");
          if (
            !value ||
            encode(e.target.value, value) === null ||
            ["Bool", "ChannelType"].includes(e.target.value)
          )
            setValue("");
        }}
      >
        {!typeNames.includes(type) && (
          <option value={type}>
            {type === "auto" ? t("Inferred|Авто") : type}
          </option>
        )}
        {typeNames.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
      <span>=</span>
      {options ? (
        <select
          aria-label={name || placeholder}
          value={value}
          onChange={(e) => update(e.target.value)}
        >
          <option value="">{t("No default|Без значения")}</option>
          {value && !options.includes(value) && <option>{value}</option>}
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ) : (
        <input
          className="var-default"
          aria-label={name || placeholder}
          placeholder={placeholder}
          value={value}
          spellCheck={false}
          onChange={(e) => update(e.target.value)}
        />
      )}
      <div className="var-tools">
        {dirty && (
          <button
            type="submit"
            disabled={!!error}
            title={t("Save variable|Сохранить переменную")}
          >
            <Icon paths={Check} />
          </button>
        )}
        <button
          type="button"
          title={
            dirty ? t("Cancel|Отмена") : t("Remove variable|Удалить переменную")
          }
          onClick={() => (dirty ? reset() : save(true))}
        >
          <Icon paths={dirty ? X : Trash2} />
        </button>
      </div>
      {error && (name || field) && <small role="alert">{error}</small>}
    </form>
  );
}

export function Parameters({ node, model, t, ...props }) {
  const fields = node.fields.filter((f) => !f.header);
  const [open, setOpen] = React.useState(!!fields.length);
  const [adding, setAdding] = React.useState(false);
  const base = [...primitives, ...model.structures];
  const typeNames = [...base, ...base.map((s) => "List<" + s + ">")];
  const shared = {
    node,
    t,
    typeNames,
    types: model.types?.[node.title],
    ...props,
  };
  return (
    <div className="parameters">
      <div className="variable-heading">
        <button aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon paths={open ? ChevronDown : ChevronRight} />
          {t("Variables|Переменные")}
        </button>
        <button
          disabled={adding && open}
          title={t("Add variable|Добавить переменную")}
          aria-label={t("Add variable|Добавить переменную")}
          onClick={() => {
            setOpen(true);
            setAdding(true);
          }}
        >
          <Icon paths={Plus} />
        </button>
      </div>
      <div hidden={!open}>
        {fields.map((field, i) => (
          <Row key={i} {...shared} field={field} />
        ))}
        {adding && <Row {...shared} cancel={() => setAdding(false)} />}
        {!adding && !fields.length && (
          <button className="first-variable" onClick={() => setAdding(true)}>
            {t("Add variable|Добавить переменную")}
          </button>
        )}
      </div>
    </div>
  );
}
