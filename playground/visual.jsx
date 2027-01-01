import * as React from "react";
import { EmojiPicker, EmojiIcon } from "./emoji";
import { optionFields } from "./options";
import { Parameters } from "./parameters.jsx";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  Ban,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  CodeXml,
  Ellipsis,
  GripVertical,
  FolderInput,
  Plus,
  Trash2,
} from "lucide";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Icon } from "./icon";
import { Button, DropdownMenuContent } from "./ui.jsx";
import {
  outline,
  childOptions,
  addition,
  removal,
  reorder,
  accepts,
  transfer,
  changeButton,
  changeMenuStyle,
  setArgument,
} from "./blocks";
import schema from "../../dc-lang-rust/crates/core/schema.json";
import "./visual.css";

const { components, buttons, inputs } = schema;
const names = {
  message: "Message|Сообщение",
  modal: "Modal|Модальное окно",
  container: "Container|Контейнер",
  text: "Text|Текст",
  separator: "Divider|Разделитель",
  action_row: "Action row|Кнопки и меню",
  button: "Button|Кнопка",
  default: "Default|Обычная",
  primary: "Primary|Основная",
  secondary: "Secondary|Вторичная",
  success: "Success|Успех",
  danger: "Danger|Опасность",
  link: "Link|Ссылка",
  premium: "Purchase|Покупка",
  label: "Field|Поле",
  short: "Single line|Одна строка",
  paragraph: "Paragraph|Абзац",
  section: "Section|Секция",
  thumbnail: "Thumbnail|Миниатюра",
  media_gallery: "Gallery|Галерея",
  media: "Media|Медиа",
  file: "File|Файл",
  option: "Option|Вариант",
  string_select: "Dropdown|Список",
  user_select: "Users|Пользователи",
  role_select: "Roles|Роли",
  channel_select: "Channels|Каналы",
  mentionable_select: "Users and roles|Люди и роли",
  file_upload: "File upload|Загрузка файла",
  radio_group: "Single choice|Один вариант",
  checkbox_group: "Multiple choice|Несколько вариантов",
  checkbox: "Checkbox|Флажок",
  color_picker: "Color picker|Выбор цвета",
  collapsible: "Accordion|Раскрывающийся список",
  item: "Item|Пункт",
  overflow_menu: "Menu button|Кнопка-Меню",
  group: "Group|Группа",
  menu_action_item: "Menu item|Пункт меню",
};
// An empty group is an editable draft. Keep the compiler diagnostic in Code.
export function draftHint(error, t) {
  if (!error) return;
  if (error === "empty template")
    return t(
      "Add a block to preview this template.|Добавьте блок, чтобы увидеть превью.",
    );
  const name = error.match(/^unexpected or missing children for (\w+)$/)?.[1];
  if (name && Object.hasOwn(names, name))
    return (
      t("Add a block to “|Добавьте содержимое в блок «") +
      t(names[name]) +
      t("” to see the preview.|», чтобы увидеть превью.")
    );
  if (error.endsWith("duplicate custom_id"))
    return t("Use a unique ID for this block.|Укажите уникальный ID блока.");
  if (error.endsWith("invalid link"))
    return t("Check the link URL.|Проверьте адрес ссылки.");
  const length = error.match(/: (\w+) requires 1\.\.=([0-9]+) characters$/);
  if (length && Object.hasOwn(labels, length[1]))
    return t(
      `Enter 1–${length[2]} characters for “${t(labels[length[1]])}”.|Введите от 1 до ${length[2]} символов в поле «${t(labels[length[1]])}».`,
    );
  if (error.endsWith("section: missing accessory"))
    return t(
      "Add a button, menu or thumbnail to the section.|Добавьте в секцию кнопку, меню или миниатюру.",
    );
}
const labels = {
  title: "Title|Название",
  content: names.text,
  custom_id: "ID",
  style: "Style|Стиль",
  color: "Color|Цвет",
  description: "Description|Описание",
  value: "Value|Значение",
  emoji: "Emoji|Эмодзи",
  url: "URL",
  sku_id: "SKU",
  size: "Size|Размер",
  spoiler: "Spoiler|Спойлер",
  divider: "Show divider|Показывать линию",
  spacing: "Spacing|Отступ",
  disabled: "Disabled|Отключено",
  required: "Required|Обязательно",
  placeholder: "Placeholder|Подсказка",
  min_values: "Min. choices|Минимум",
  max_values: "Max. choices|Максимум",
  min_length: "Min. length|Мин. длина",
  max_length: "Max. length|Макс. длина",
  default: "Default|По умолчанию",
  expanded: "Expanded|Раскрыто",
  file_types: "File types|Типы файлов",
  channel_types: "Channel types|Типы каналов",
  default_values: "Defaults|По умолчанию",
};
function stringValue(raw) {
  // Some DC Lang escapes, such as a literal dollar, are not JSON escapes.
  if (!raw.startsWith('"')) return;
  try {
    return JSON.parse(raw);
  } catch {
    return;
  }
}
function colorLiteral(node, spec, tokens) {
  const { key, first, eq, last } = spec;
  const numeric =
    (node.name === "container" && key === "color") ||
    (node.name === "color_picker" && key === "default");
  const start = eq ? tokens.indexOf(eq) + 1 : tokens.indexOf(first);
  const parts = tokens.slice(start, tokens.indexOf(last) + 1);
  const raw = parts.map((token) => token.value).join("");
  const hex = /^hex\("(#[\da-fA-F]{6})"\)$/.exec(raw);
  if (hex && parts.length === 1) {
    return {
      value: hex[1].toUpperCase(),
      changes: (next) => [[last, 'hex("' + next + '")']],
    };
  }
  if (hex && parts.length === 4) {
    return {
      value: hex[1].toUpperCase(),
      changes: (next) => [[parts[2], JSON.stringify(next)]],
    };
  }
  if (parts.length === 8 && /^rgb\(\d+,\d+,\d+\)$/.test(raw)) {
    const channels = [parts[2], parts[4], parts[6]];
    if (channels.some((c) => Number(c.value) > 255)) return;
    return {
      value:
        "#" +
        channels
          .map((c) => Number(c.value).toString(16).padStart(2, "0"))
          .join("")
          .toUpperCase(),
      changes: (next) =>
        channels.map((c, i) => [
          c,
          String(parseInt(next.slice(1 + i * 2, 3 + i * 2), 16)),
        ]),
    };
  }
  if (
    numeric &&
    parts.length === 1 &&
    /^\d+$/.test(raw) &&
    Number(raw) <= 0xffffff
  ) {
    return {
      value: "#" + Number(raw).toString(16).padStart(6, "0").toUpperCase(),
      changes: (next) => [[last, String(parseInt(next.slice(1), 16))]],
    };
  }
}
const styles = buttons.filter((b) => b !== "premium");
function ButtonStyle({ value, t, change, choices = styles }) {
  const label =
    choices === styles
      ? t("Button type|Вид кнопки")
      : t("Item style|Стиль пункта");
  function style(name) {
    return (
      <>
        <span className="button-line" data-style={name} aria-hidden="true" />
        {t(names[name])}
      </>
    );
  }
  return (
    <div className="block-field">
      <span>{label}</span>
      <Menu.Root modal={false}>
        <Menu.Trigger className="button-style" aria-label={label} title={label}>
          {style(value)}
          <Icon paths={ChevronDown} />
        </Menu.Trigger>
        <DropdownMenuContent
          className="block-menu"
          align="start"
          collisionPadding={8}
        >
          <Menu.RadioGroup value={value} onValueChange={change}>
            {choices.map((v) => (
              <Menu.RadioItem key={v} value={v} data-slot="dropdown-menu-item">
                {style(v)}
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </DropdownMenuContent>
      </Menu.Root>
    </div>
  );
}

const sizeNames = {
  LARGE_RESPONSIVE: "Large · responsive|Большая · адаптивная",
  LARGE: "Large|Большая",
  MEDIUM_RESPONSIVE: "Medium · responsive|Средняя · адаптивная",
  MEDIUM: "Medium|Средняя",
  SMALL: "Small|Маленькая",
};
const menuStyles = ["default", "danger", "link"];
function ButtonFields({ node, controls, field, children }) {
  const { visible, caption, emoji, description } = controls;
  const target = visible.find((f) => f.key === "custom_id" || f.key === "url");
  const title = visible.find((f) => f.key === "title");
  const style = visible.find((f) => f.key === "style");
  return (
    <div className="button-fields">
      <div className="button-main">
        {children || (style && field(node, style, "style"))}
        {target && field(node, target, "target")}
      </div>
      <div className="button-caption">
        {emoji}
        {caption || (title && field(node, title, "title"))}
      </div>
      {description}
      {visible.map((f, i) =>
        f === target || f === title || f === style ? null : field(node, f, i),
      )}
    </div>
  );
}

function MenuEntry({
  node,
  t,
  valueOf,
  field,
  expanded,
  change,
  custom,
  controls,
}) {
  const [open, setOpen] = React.useState(expanded);
  const values = Object.fromEntries(
    node.fields.map((f) => {
      const raw = valueOf(f);
      return [f.key, stringValue(raw) ?? raw];
    }),
  );
  const style = (values.style || "DEFAULT").toLowerCase();
  const editable =
    (!values.style || values.style === style.toUpperCase()) &&
    menuStyles.includes(style) &&
    (values.url != null || values.custom_id != null);
  const target = values.url || values.custom_id;
  const disabled = values.disabled === "true";
  return (
    <>
      <button
        className="menu-entry"
        data-style={style}
        data-muted={disabled}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon paths={open ? ChevronDown : ChevronRight} />
        {values.emoji && (
          <span className="entry-emoji">
            <EmojiIcon value={values.emoji} custom={custom} />
          </span>
        )}
        <span className="entry-copy">
          <span>{values.title || t(names.menu_action_item)}</span>
          {values.description && <small>{values.description}</small>}
        </span>
        {disabled && (
          <span
            title={t(labels.disabled)}
            aria-label={t(labels.disabled)}
            role="img"
          >
            <Icon paths={Ban} />
          </span>
        )}
        {target && (
          <code title={target}>
            {values.url ? target.replace(/^https?:\/\//, "") : target}
          </code>
        )}
        {style === "link" && <Icon paths={ArrowUpRight} />}
      </button>
      {open && (
        <div className="entry-editor">
          <ButtonFields {...{ node, controls, field }}>
            {editable && (
              <ButtonStyle
                value={style}
                choices={menuStyles}
                t={t}
                change={(next) => {
                  if (next !== style) change(next);
                }}
              />
            )}
          </ButtonFields>
        </div>
      )}
    </>
  );
}

function ColorField({ value, commit, t }) {
  const [hex, setHex] = React.useState(value);
  function update(next) {
    setHex(next);
    if (/^#[\da-f]{6}$/i.test(next) && next !== value) commit(next);
  }
  return (
    <span className="block-color">
      <input
        type="color"
        aria-label={t(labels.color)}
        value={value}
        onChange={(e) => update(e.target.value.toUpperCase())}
      />
      <input
        type="text"
        aria-label="HEX"
        spellCheck={false}
        value={hex}
        maxLength={7}
        onChange={(e) =>
          update(e.target.value.replace(/^([\da-f]{6})$/i, "#$1"))
        }
        onBlur={() => setHex(value)}
      />
    </span>
  );
}

function BlockMenu({ title, add, children }) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        className={add ? "component-add" : "component-more"}
        aria-label={title}
        title={title}
      >
        <Icon paths={add ? Plus : Ellipsis} />
        {add && <span>{add}</span>}
      </Menu.Trigger>
      <DropdownMenuContent
        className="block-menu"
        align="end"
        collisionPadding={8}
      >
        {children}
      </DropdownMenuContent>
    </Menu.Root>
  );
}
function Command({ icon, title, disabled, onSelect }) {
  return (
    <Menu.Item
      data-slot="dropdown-menu-item"
      disabled={disabled}
      onSelect={onSelect}
    >
      {icon && <Icon paths={icon} />}
      {title}
    </Menu.Item>
  );
}

function childErrors(n, t) {
  const end = n % 100;
  const word =
    end >= 11 && end <= 14
      ? "ошибок"
      : n % 10 === 1
        ? "ошибка"
        : [2, 3, 4].includes(n % 10)
          ? "ошибки"
          : "ошибок";
  return t(
    `${n} error${n === 1 ? "" : "s"} in child blocks|Есть ${n} ${word} в дочерних элементах`,
  );
}

function Builder({
  source,
  model,
  custom,
  issues,
  choose,
  t,
  refresh,
  openCode,
  folded,
  focus,
  select,
}) {
  const { tokens, roots } = model;
  const [closed, setClosed] = React.useState(
    () => new Set(tokens.filter((tok) => folded?.has(tok.from))),
  );
  // Restore focus once after a structural change, never during a drag or a fold.
  const active = React.useRef(null);
  React.useLayoutEffect(() => {
    const row = active.current;
    if (!row) return;
    const target =
      (select &&
        (row.querySelector(".button-caption input") ||
          row.querySelector("textarea,input:not([type])"))) ||
      row.querySelector("select,.button-style,.component-more,.fold");
    target?.focus({ preventScroll: true });
    if (select) target?.select?.();
    (target || row).scrollIntoView({ block: "nearest" });
  }, [focus, select]);
  const [expanded, expand] = React.useState(new Set());
  const drag = React.useRef(null);
  const [picker, setPicker] = React.useState(null);
  const [marker, setMarker] = React.useState(null);
  function clearDrag() {
    drag.current = null;
    setMarker(null);
  }
  function replace(change, expand, select = false) {
    if (!change) return;
    const { from, to, insert, mapPosition, focus } = change;
    const next = new Set();
    const reveal = new Set();
    for (let n = expand; n; n = n.parent) reveal.add(n.first);
    for (const token of closed) {
      if (reveal.has(token)) continue;
      if (token.from < from) next.add(token.from);
      else if (token.from >= to)
        next.add(token.from + insert.length - (to - from));
      else if (mapPosition) {
        const pos = mapPosition(token.from);
        if (pos != null) next.add(pos);
      }
    }
    source.replace(from, to, insert);
    refresh({ folded: next, focus, select });
  }
  // Literal edits leave the tree intact, including focus and caret in the active field.
  function edit(token, value) {
    editLiterals([[token, value]]);
  }
  // Apply all three RGB channels in one undo step, preserving gaps and comments.
  function editLiterals(changes) {
    const from = changes[0][0].from;
    const to = changes.at(-1)[0].to;
    let insert = "";
    let cursor = from;
    for (const [token, value] of changes) {
      insert += source.slice(cursor, token.from) + value;
      cursor = token.to;
    }
    source.replace(from, to, insert);
    let delta = 0,
      index = 0;
    for (const token of tokens) {
      token.from += delta;
      if (token === changes[index]?.[0]) {
        const value = changes[index++][1];
        delta += value.length - token.value.length;
        token.value = value;
      }
      token.to += delta;
    }
  }
  function valueOf({ first, eq, last }) {
    return source.slice(eq ? eq.to : first.from, last.to).trim();
  }
  // Optional controls are present even when the corresponding argument is
  // absent. Only write a literal once the user actually chooses a value.
  const [, redraw] = React.useReducer((n) => n + 1, 0);
  function set(node, key, value) {
    setArgument(source, tokens, node, key, value);
    redraw();
  }
  function controls(node) {
    const { name, fields, context } = node;
    const available = components[context]?.fields || [];
    function color(arg, change) {
      if (!arg)
        return (
          <button
            className="add-color"
            onClick={() => change('hex("#5865F2")')}
          >
            <Icon paths={Plus} />
            {t("Add color|Добавить цвет")}
          </button>
        );
      const literal = colorLiteral(node, arg, tokens);
      if (!literal) return;
      return (
        <div className="optional-color">
          <ColorField
            value={literal.value}
            t={t}
            commit={(next) => {
              editLiterals(literal.changes(next));
              redraw();
            }}
          />
          <button
            aria-label={t("Remove color|Убрать цвет")}
            onClick={() => change(null)}
          >
            <Icon paths={Trash2} />
          </button>
        </div>
      );
    }
    const options = optionFields({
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
    });
    const hidden = new Set(options.keys());
    // A modal label and its sole input share one settings panel.
    if (
      name === "label" &&
      node.children?.length === 1 &&
      !node.children[0].logic &&
      node.children[0].context !== "unknown"
    ) {
      options.delete("description");
    } else if (
      node.parent?.name === "label" &&
      node.parent.children.length === 1
    ) {
      const parentOptions = optionFields({
        node: node.parent,
        source,
        tokens,
        t,
        labels,
        valueOf,
        set,
        field,
        redraw,
        color,
      });
      options.set("description", parentOptions.get("description"));
    }
    function literal(key) {
      const arg = fields.find((f) => f.key === key);
      if (!arg) return "";
      const value = valueOf(arg);
      return value === arg.last.value ? stringValue(value) : undefined;
    }
    function optionalText(key, label, maxLength, placeholder) {
      const value = literal(key);
      // Leave multiline strings and expressions in the general field editor.
      if (value === undefined || value.includes("\n")) return;
      hidden.add(key);
      return (
        <label
          className={key === "description" ? "block-field wide" : "block-field"}
        >
          <span title={key}>{t(label)}</span>
          <input
            value={value}
            placeholder={placeholder}
            maxLength={maxLength}
            onChange={(e) =>
              set(
                node,
                key,
                e.target.value ? JSON.stringify(e.target.value) : null,
              )
            }
          />
        </label>
      );
    }
    const optional = t("Optional|Необязательно");
    const caption =
      styles.includes(name) &&
      optionalText(
        "title",
        names.text,
        80,
        literal("emoji") ? optional : undefined,
      );
    const description =
      !hidden.has("description") &&
      available.includes("description") &&
      optionalText(
        "description",
        labels.description,
        name === "media" || name === "thumbnail" ? 1024 : 100,
        optional,
      );
    let emoji, size;
    if (
      available.includes("emoji") &&
      name !== "premium" &&
      (name !== "option" || node.parent.context === "string_select")
    ) {
      const value = literal("emoji");
      if (value !== undefined) {
        hidden.add("emoji");
        emoji = (
          <EmojiPicker
            custom={custom}
            t={t}
            value={value}
            onPick={(v) => set(node, "emoji", v ? JSON.stringify(v) : null)}
          />
        );
      }
    }
    if (name === "thumbnail") {
      const arg = fields.find((f) => f.key === "size");
      const raw = arg && valueOf(arg);
      const value = raw && (stringValue(raw) ?? raw);
      if (!arg || schema.sizes.includes(value)) {
        hidden.add("size");
        size = (
          <label className="thumb-size">
            <span>{t(labels.size)}</span>
            <select
              value={value || ""}
              onChange={(e) => set(node, "size", e.target.value || null)}
            >
              <option value="">{t("Automatic|Авто")}</option>
              {schema.sizes.map((s) => (
                <option key={s} value={s}>
                  {t(sizeNames[s])}
                </option>
              ))}
            </select>
          </label>
        );
      }
    }
    const flags = [];
    for (const key of available) {
      if (
        ![
          "disabled",
          "required",
          "expanded",
          "spoiler",
          "divider",
          "default",
        ].includes(key)
      )
        continue;
      if (name === "color_picker" && key === "default") continue;
      if (
        name.endsWith("_select") &&
        (key === "required" || key === "disabled")
      ) {
        let root = node;
        while (root.parent) root = root.parent;
        if ((root.name === "modal") !== (key === "required")) continue;
      }
      const arg = fields.find((f) => f.key === key);
      const raw = arg && valueOf(arg);
      if (arg && !["true", "false"].includes(raw)) continue;
      const initial = key === "required" || key === "divider";
      const checked = arg ? raw === "true" : initial;
      hidden.add(key);
      const toggle = () =>
        set(
          node,
          key,
          !checked === initial && (!arg || arg.eq) ? null : String(!checked),
        );
      if (options.size && name !== "container") {
        options.set(
          key,
          <label className="block-field wide" key={key}>
            <input type="checkbox" checked={checked} onChange={toggle} />
            <span>{t(labels[key])}</span>
          </label>,
        );
        continue;
      }
      flags.push(
        <Menu.CheckboxItem
          key={key}
          data-slot="dropdown-menu-item"
          checked={checked}
          onCheckedChange={toggle}
        >
          <span className="flag-check">
            <Menu.ItemIndicator>
              <Icon paths={Check} />
            </Menu.ItemIndicator>
          </span>
          {t(labels[key])}
        </Menu.CheckboxItem>,
      );
    }
    const visible = fields.filter((f) => !hidden.has(f.key));
    return { emoji, caption, description, size, flags, visible, options };
  }
  function field(node, spec, index) {
    const { first, last } = spec;
    const { name, context } = node;
    const key = spec.key ?? first.value;
    const raw = last.value;
    const value = valueOf(spec);
    const label = t(
      context === "button" && key === "title"
        ? names.text
        : Object.hasOwn(labels, key)
          ? labels[key]
          : key,
    );
    let control = (
      <button
        type="button"
        className="expression"
        title={t("Edit in code|Изменить в коде")}
        onClick={() => openCode(first.from, last.to)}
      >
        <code>{value}</code>
        <Icon paths={CodeXml} />
      </button>
    );
    const literal = value === raw ? stringValue(raw) : undefined;
    const color = colorLiteral(node, spec, tokens);
    if (color) {
      control = (
        <ColorField
          value={color.value}
          t={t}
          commit={(next) => {
            editLiterals(color.changes(next));
            redraw();
          }}
        />
      );
    } else if (typeof literal === "string") {
      const Input =
        name === "text" || literal.includes("\n") ? "textarea" : "input";
      control = (
        <Input
          rows={1}
          defaultValue={literal}
          onChange={(e) => edit(last, JSON.stringify(e.target.value))}
        />
      );
    } else if (value === raw && ["true", "false"].includes(raw)) {
      control = (
        <input
          type="checkbox"
          defaultChecked={raw === "true"}
          onChange={(e) => edit(last, String(e.target.checked))}
        />
      );
    } else if (value === raw && /^\d+$/.test(raw)) {
      control = (
        <input
          type="number"
          min="0"
          defaultValue={raw}
          onChange={(e) => {
            if (/^\d+$/.test(e.target.value)) edit(last, e.target.value);
          }}
          onBlur={(e) => (e.target.value = last.value)}
        />
      );
    }
    const Tag = control.type === ColorField ? "div" : "label";
    return (
      <Tag
        className={
          control.type === "button" && value.length > 16
            ? "block-field wide"
            : "block-field"
        }
        key={index}
      >
        <span title={key}>{label}</span>
        {control}
      </Tag>
    );
  }
  function place(
    node,
    parent,
    index = parent.children.length,
    newItem = false,
  ) {
    const change = transfer(
      source.text,
      tokens,
      node,
      parent,
      index,
      t,
      newItem,
    );
    replace(change, parent, false);
  }

  // A collapsible contains named items. Never invent one on a normal drop.
  function intoList(node, list) {
    return (
      list.name === "collapsible" &&
      components.item.children.includes(node.context)
    );
  }
  function dropZone(target, insideOnly = false) {
    function destination(event) {
      const node = drag.current;
      if (!node || node === target) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const y = (event.clientY - rect.top) / rect.height;
      if (
        insideOnly ||
        !target.parent ||
        (target.children && y >= 0.22 && y <= 0.78)
      ) {
        if (accepts(target, node) || intoList(node, target))
          return { target, where: "inside", parent: target };
        return;
      }
      const parent = target.parent;
      if (!accepts(parent, node)) return;
      const after = y >= 0.5;
      const index = parent.children.indexOf(target) + Number(after);
      if (parent.children[index]?.name === "else") return;
      if (node.parent === parent) {
        const start = parent.children.indexOf(node);
        const end = index - Number(start < index);
        if (
          start === end ||
          parent.children
            .slice(Math.min(start, end), Math.max(start, end) + 1)
            .some((n) => n.logic)
        )
          return;
      }
      return { target, parent, index, where: after ? "after" : "before" };
    }
    return {
      onDragOver(e) {
        if (!drag.current) return;
        e.preventDefault();
        const dest = destination(e);
        e.dataTransfer.dropEffect = dest ? "move" : "none";
        if (dest?.target !== marker?.target || dest?.where !== marker?.where)
          setMarker(dest);
      },
      onDragLeave(e) {
        if (!e.currentTarget.contains(e.relatedTarget)) setMarker(null);
      },
      onDrop(e) {
        const node = drag.current;
        if (!node) return;
        e.preventDefault();
        const dest = destination(e);
        clearDrag();
        if (!dest) return;
        const { parent, index } = dest;
        if (intoList(node, parent)) {
          const items = parent.children.filter((c) => c.name === "item");
          if (items.length === 1) place(node, items[0]);
          else setPicker({ at: parent, node, list: parent });
        } else place(node, parent, index);
      },
    };
  }
  function movePicker({ node, list }) {
    const destinations = [];
    function visit(parent, path) {
      if (!parent.children || parent === node) return;
      const label = parent.logic
        ? parent.title
        : parent.parent
          ? t(names[parent.name] ?? parent.name)
          : parent.title;
      const siblings =
        parent.parent?.children.filter((c) => c.name === parent.name) || [];
      const number =
        siblings.length > 1 ? " " + (siblings.indexOf(parent) + 1) : "";
      const title =
        parent.name === "item" && parent.fields.length
          ? " " + valueOf(parent.fields[0])
          : "";
      const here = path.concat(label + number + title);
      if (parent !== node.parent && accepts(parent, node))
        destinations.push({ parent, label: here.join(" / ") });
      if (intoList(node, parent) && childOptions(parent).includes("item")) {
        const create = t("Create item and move|Создать пункт и перенести");
        destinations.push({
          parent,
          label: list ? create : here.join(" / ") + " / " + create,
          newItem: true,
        });
      }
      for (const child of parent.children) visit(child, here);
    }
    for (const root of list ? [list] : roots) visit(root, []);
    return (
      <div
        className="move-picker"
        role="group"
        aria-label={t("Move to…|Переместить в…")}
        onKeyDown={(e) => {
          if (e.key === "Escape") setPicker(null);
        }}
      >
        {destinations.length === 0 && (
          <span>{t("No compatible groups|Нет подходящих групп")}</span>
        )}
        {destinations.map(({ parent, label, newItem }, i) => (
          <button
            key={i}
            onClick={() => place(node, parent, parent.children.length, newItem)}
          >
            {label}
          </button>
        ))}
        <button onClick={() => setPicker(null)}>{t("Cancel|Отмена")}</button>
      </div>
    );
  }
  function block(node, index, siblings) {
    const { name, children, first, logic } = node;
    const template = siblings === roots;
    const title = logic
      ? node.title
      : t(Object.hasOwn(names, name) ? names[name] : name);
    const error = issues[first.from];
    const nested = Object.keys(issues).filter(
      (offset) => Number(offset) > first.from && Number(offset) < node.last.to,
    ).length;
    const options = [
      ...new Set(
        childOptions(node).map((o) => (styles.includes(o) ? "button" : o)),
      ),
    ];
    const variants = inputs.includes(name) ? inputs : null;
    const isButton = styles.includes(name);
    const entry = name === "menu_action_item";
    const group = name === "group";
    const groupName =
      group && node.fields.length && stringValue(valueOf(node.fields[0]));
    const quickAdd =
      name === "overflow_menu"
        ? t("Add group|Добавить группу")
        : group
          ? t("Add menu item|Добавить пункт")
          : null;
    function add(o) {
      replace(
        addition(source.text, node, o === "button" ? "primary" : o, t),
        node,
        true,
      );
    }
    function switchButton(next) {
      if (next !== name) replace(changeButton(source.text, node, next));
    }
    const movable = !template && !logic;
    const up = movable && index > 0 && !siblings[index - 1].logic;
    const down =
      movable && index + 1 < siblings.length && !siblings[index + 1].logic;
    const collapsed = closed.has(first);
    // Keep component calls intact. Their arguments may be expressions and
    // positional values, so edit the original range in the source editor.
    const invocation = node.context === "unknown" && /^[A-Z]/.test(name);
    const extra = movable && !invocation ? controls(node) : { flags: [] };
    const visibleFields = template
      ? node.fields.filter((f) => f.header)
      : extra.visible;
    const fields = isButton ? (
      <ButtonFields node={node} controls={extra} field={field}>
        <ButtonStyle value={name} t={t} change={switchButton} />
      </ButtonFields>
    ) : !entry && (visibleFields?.length || extra.description) ? (
      <div className="block-fields">
        {visibleFields.map((f, i) => field(node, f, i))}
        {extra.description}
      </div>
    ) : null;
    const inlineFields =
      typeof groupName === "string" ||
      (!error &&
        name === "container" &&
        node.fields.length === 1 &&
        node.fields[0].key === "color" &&
        !!colorLiteral(node, node.fields[0], tokens));
    const move = (start, end) =>
      replace(reorder(source.text, siblings, start, end));
    function toggle() {
      const next = new Set(closed);
      if (collapsed) next.delete(first);
      else next.add(first);
      setClosed(next);
    }
    const editCode = () => openCode(first.from, node.last.to);
    const more = !!extra.options?.size;
    const showMore = expanded.has(first);
    function toggleMore() {
      const next = new Set(expanded);
      if (showMore) next.delete(first);
      else next.add(first);
      expand(next);
    }
    return (
      <div
        key={index}
        className={"component" + (template ? " template" : "")}
        ref={focus === first.from ? active : null}
        data-marker={marker?.target === node ? marker.where : undefined}
        data-kind={name}
        onFocusCapture={template ? () => choose(node.title) : undefined}
      >
        <div
          className={"component-line" + (children ? " group-line" : "")}
          {...dropZone(node)}
        >
          {movable && (
            <span
              className="grip"
              draggable
              title={t("Drag to move|Перетащите для перемещения")}
              onDragStart={(e) => {
                drag.current = node;
                setPicker(null);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("application/x-dc-block", String(index));
                e.dataTransfer.setDragImage(
                  e.currentTarget.parentElement,
                  10,
                  16,
                );
              }}
              onDragEnd={clearDrag}
            >
              <Icon paths={GripVertical} />
            </span>
          )}
          {children ? (
            <button
              className="fold"
              aria-expanded={!collapsed}
              onClick={toggle}
              title={logic ? title : name}
              aria-label={
                group ? title + (groupName ? " " + groupName : "") : undefined
              }
            >
              <Icon paths={collapsed ? ChevronRight : ChevronDown} />
              {logic ? (
                <code>{title}</code>
              ) : (
                (!group || !inlineFields || collapsed) && (
                  <span>{groupName || title}</span>
                )
              )}
              {template && <strong>{node.title}</strong>}
            </button>
          ) : entry ? (
            <MenuEntry
              {...{ node, t, valueOf, field, custom }}
              controls={extra}
              expanded={focus === first.from}
              change={(next) =>
                replace(changeMenuStyle(source.text, node, next))
              }
            />
          ) : variants ? (
            <label className="block-field input-style">
              <span>{t(labels.style)}</span>
              <select
                aria-label={t(labels.style)}
                data-variant={name}
                value={name}
                onChange={(e) =>
                  replace({
                    from: first.from,
                    to: first.to,
                    insert: e.target.value,
                    focus: first.from,
                  })
                }
              >
                {variants.map((v) => (
                  <option key={v} value={v}>
                    {t(names[v])}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            !isButton &&
            (name !== "text" || error || !fields) &&
            (invocation ? (
              <button className="expression" onClick={editCode}>
                {source.text.slice(first.from, node.last.to)}
              </button>
            ) : (
              <span className="leaf-name" title={name}>
                {title}
              </span>
            ))
          )}
          {!entry && !isButton && extra.emoji}
          {extra.size}
          {(error || (collapsed && nested > 0)) && (
            <span className="block-error" role="alert">
              {error && (draftHint(error, t) || error)}
              {collapsed && nested > 0 && <span>{childErrors(nested, t)}</span>}
            </span>
          )}
          {(!children || (inlineFields && !collapsed)) && fields}
          {children && !(group && inlineFields && !collapsed) && (
            <div className="spacer" />
          )}
          {more && !collapsed && (
            <button
              className="block-options-toggle"
              aria-expanded={showMore}
              onClick={toggleMore}
            >
              {t("More|Ещё")}
              <Icon paths={showMore ? ChevronUp : ChevronDown} />
            </button>
          )}
          {quickAdd && children ? (
            <button
              className="component-add"
              aria-label={quickAdd}
              title={quickAdd}
              onClick={() => add(group ? "menu_action_item" : "group")}
            >
              <Icon paths={Plus} />
              <span>{group ? t("Item|Пункт") : t(names.group)}</span>
            </button>
          ) : (
            options.length > 0 && (
              <BlockMenu
                title={t("Add to |Добавить в блок ") + title}
                add={t("Add|Добавить")}
              >
                {options.map((o) => (
                  <Command
                    key={o}
                    title={t(names[o] ?? o)}
                    onSelect={() => add(o)}
                  />
                ))}
              </BlockMenu>
            )
          )}
          {movable ? (
            <BlockMenu title={t("Actions for |Действия для блока ") + title}>
              {extra.flags}
              {extra.flags.length > 0 && (
                <Menu.Separator className="flag-divider" />
              )}
              <Command
                icon={ChevronUp}
                title={t("Move up|Вверх")}
                disabled={!up}
                onSelect={() => move(index, index - 1)}
              />
              <Command
                icon={ChevronDown}
                title={t("Move down|Вниз")}
                disabled={!down}
                onSelect={() => move(index, index + 1)}
              />
              <Command
                icon={FolderInput}
                title={t("Move to…|Переместить в…")}
                onSelect={() => setPicker({ at: node, node })}
              />
              <Command
                icon={CodeXml}
                title={t("Edit in code|Изменить в коде")}
                onSelect={editCode}
              />
              <Command
                icon={Trash2}
                title={t("Delete|Удалить")}
                onSelect={() => replace(removal(source.text, node))}
              />
            </BlockMenu>
          ) : (
            <button
              className="jump"
              title={t("Edit in code|Изменить в коде")}
              aria-label={t("Edit in code|Изменить в коде")}
              onClick={editCode}
            >
              <Icon paths={CodeXml} />
            </button>
          )}
        </div>
        {more && showMore && !collapsed && (
          <div className="block-options">
            {[...extra.options.values()]}
            <button className="options-done" onClick={toggleMore}>
              {t("Done|Готово")}
            </button>
          </div>
        )}
        {picker?.at === node && movePicker(picker)}
        {children && !collapsed && (
          <div className="component-body">
            {!inlineFields && fields}
            {template && (
              <Parameters {...{ node, model, t, source, edit, replace }} />
            )}
            {children.map(block)}
            {!children.length && (
              <div className="empty-group" {...dropZone(node, true)}>
                {name === "collapsible"
                  ? t(
                      "Add an item or drop a block here|Добавьте пункт или перенесите сюда блок",
                    )
                  : name === "section"
                    ? t(
                        "Add text and a button, menu or thumbnail|Нужны текст и кнопка, меню или миниатюра",
                      )
                    : t(
                        "Add or drop a block here|Добавьте или перенесите сюда блок",
                      )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
  function addTemplate(kind) {
    const base = kind === "message" ? "Message" : "Modal";
    let name = base;
    for (let i = 2; roots.some((r) => r.title === name); i++) name = base + i;
    const from = source.text.length;
    const prefix = from ? "\n\n" : "";
    const header =
      kind === "modal"
        ? 'title="' +
          t("Modal|Модальное окно") +
          '", custom_id="' +
          name.toLowerCase() +
          '"'
        : "";
    const insert = prefix + kind + " " + name + "(" + header + ") {\n}";
    replace({ from, to: from, insert, focus: from + prefix.length });
    choose(name);
  }
  return (
    <div className="visual-tree">
      {roots.map(block)}
      <div className="add-template">
        <Menu.Root modal={false}>
          <Menu.Trigger asChild>
            <Button variant="outline">
              <Icon paths={Plus} />
              {t("Add component|Добавить компонент")}
            </Button>
          </Menu.Trigger>
          <DropdownMenuContent
            className="block-menu"
            align="start"
            side="top"
            collisionPadding={8}
          >
            {["message", "modal"].map((kind) => (
              <Command
                key={kind}
                title={t(names[kind])}
                onSelect={() => addTemplate(kind)}
              />
            ))}
          </DropdownMenuContent>
        </Menu.Root>
      </div>
    </div>
  );
}

export function mountVisual(element, source, getRanges, t, openCode, choose) {
  const root = createRoot(element);
  let generation = 0,
    issues = {},
    custom = [],
    draw;
  refresh.catalog = (rows) => {
    custom = rows;
    draw?.();
  };
  refresh.report = (next) => {
    issues = next || {};
    draw?.();
  };
  return refresh;
  async function refresh({ folded, focus, select } = {}) {
    const key = ++generation;
    draw = null;
    if (element.hidden) {
      root.render(null);
      return;
    }
    element.inert = true;
    const text = source.text;
    const ranges = await getRanges(text);
    if (key !== generation) return;
    if (text !== source.text) return refresh();
    if (ranges === undefined) {
      root.render(
        <div className="visual-empty" role="status">
          {t("Loading…|Загрузка…")}
        </div>,
      );
      return;
    }
    let model;
    try {
      if (Array.isArray(ranges?.ranges)) {
        model = outline(text, ranges.ranges);
        model.types = ranges.types;
      }
    } catch {
      // Invalid or unsupported syntax stays untouched in the code editor.
    }
    element.inert = false;
    draw = () =>
      root.render(
        model &&
          (model.roots.length ||
            !model.tokens.length ||
            ["struct", "const", "component"].includes(
              model.tokens[0].value,
            )) ? (
          <Builder
            key={key}
            {...{
              source,
              model,
              custom,
              issues,
              choose,
              select,
              t,
              refresh,
              openCode,
              folded,
              focus,
            }}
          />
        ) : (
          <div className="visual-empty">
            <p>
              {t("Couldn’t read this template.|Не удалось разобрать шаблон.")}
            </p>
            <Button variant="outline" onClick={() => openCode()}>
              {t("Open code|Открыть код")}
            </Button>
          </div>
        ),
      );
    draw();
  }
}
