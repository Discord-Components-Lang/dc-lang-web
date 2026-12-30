import * as React from "react";
import * as Popover from "@radix-ui/react-popover";
import {
  Smile,
  PawPrint,
  Apple,
  Bike,
  Car,
  Lightbulb,
  Heart,
  Flag,
  Search,
  Server,
} from "lucide";
import { emojiSource, serverEmoji } from "./discord/render";
import { Icon } from "./icon";

// Discord's TSV is ordered by category. Match section boundaries by alias, not line number.
const categories = [
  ["grinning", Smile, "People|Люди"],
  ["dog", PawPrint, "Nature|Природа"],
  ["green_apple", Apple, "Food|Еда"],
  ["soccer", Bike, "Activity|Занятия"],
  ["red_car", Car, "Travel|Путешествия"],
  ["watch", Lightbulb, "Objects|Предметы"],
  ["pink_heart", Heart, "Symbols|Символы"],
  ["checkered_flag", Flag, "Flags|Флаги"],
  ["handshake_tone1", Smile, "Skin tones|Оттенки кожи"],
];
let current = 0;
const emojis = EMOJI_LIST.split("\n").map((line) => {
  const [char, name, ...aliases] = line.split("\t");
  const i = categories.findIndex((c) => c[0] === name);
  if (i >= 0) current = i;
  return {
    char,
    name,
    group: current,
    search: [char, name, ...aliases].join(" "),
  };
});
const aliases = new Map();
for (const emoji of emojis)
  for (const alias of emoji.search.split(" ").slice(1))
    aliases.set(alias, emoji.char);
export function aliasImage(name) {
  const char = aliases.get(name);
  return char && emojiSource(char);
}
export function EmojiIcon({ value, custom }) {
  const item =
    custom &&
    (custom.find((item) => item.code === value) || serverEmoji(value));
  const alias = value.match(/^:(\w+):$/);
  const src = item?.url || (alias ? aliasImage(alias[1]) : emojiSource(value));
  return src ? (
    <img
      alt={item ? ":" + item.name + ":" : value}
      src={src}
      referrerPolicy="no-referrer"
    />
  ) : (
    <span>{value}</span>
  );
}
function Art({ item }) {
  const url = item.url || emojiSource(item.char);
  return url ? (
    <img alt="" src={url} loading="lazy" referrerPolicy="no-referrer" />
  ) : (
    item.char
  );
}
// Capture the selection before the popover moves focus to its search box.
function insertionTarget(source) {
  if (source.focused) return source;
  const field = document.activeElement;
  if (
    !field?.matches(
      "#visual textarea, #visual .block-field input:not([type]), #visual .var-default",
    )
  )
    return null;
  let start = field.selectionStart,
    end = field.selectionEnd;
  return {
    insert(text) {
      if (!field.isConnected) return;
      field.setRangeText(text, start, end, "end");
      start = end = field.selectionEnd;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    },
    focus() {
      field.focus();
    },
  };
}
export function EmojiPicker({ t, notice, custom = [], source, value, onPick }) {
  const [open, setOpen] = React.useState(false);
  const label = t("Emoji|Эмодзи");
  const target = React.useRef(null);
  const [group, select] = React.useState(0);
  const [query, filter] = React.useState("");
  const [alias, format] = React.useState(false);
  const [hover, inspect] = React.useState(null);
  const groups = custom.length
    ? [["guild", Server, "Server|Сервер"], ...categories]
    : categories;
  const active = groups[group] ? group : 0;
  const term = query
    .trim()
    .toLowerCase()
    .replaceAll(":", "")
    .replaceAll(" ", "_");
  const rows = !open
    ? []
    : [
        ...custom.map((item) => ({
          ...item,
          group: 0,
          search: item.name.toLowerCase(),
        })),
        ...(custom.length
          ? emojis.map((item) => ({ ...item, group: item.group + 1 }))
          : emojis),
      ].filter((item) =>
        term ? item.search.includes(term) : item.group === active,
      );
  const pasted = open && serverEmoji(query.trim());
  if (pasted) rows.unshift(pasted);
  const selected = hover || rows[0];
  async function choose(item) {
    if (onPick) {
      setOpen(false);
      onPick(item?.code || item?.char || "");
      return;
    }
    const text = item.code || (alias ? ":" + item.name + ":" : item.char);
    target.current?.insert(text);
    try {
      await navigator.clipboard.writeText(text);
      notice("Emoji copied|Эмодзи скопирован");
    } catch {
      notice("Clipboard unavailable|Буфер обмена недоступен");
    }
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(open) => {
        setOpen(open);
        if (open && custom.length) select(0);
        filter("");
        inspect(null);
      }}
    >
      <Popover.Trigger
        id={onPick ? undefined : "emoji-trigger"}
        className={onPick ? "field-emoji" : undefined}
        onPointerDown={() => {
          if (source) target.current = insertionTarget(source);
        }}
        onKeyDown={() => {
          target.current = null;
        }}
        title={
          value
            ? label + " · " + value
            : onPick
              ? t("Emoji (optional)|Эмодзи (необязательно)")
              : label
        }
        aria-label={label}
      >
        {value ? (
          <EmojiIcon value={value} custom={custom} />
        ) : (
          <Icon paths={Smile} />
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="emoji-panel"
          onCloseAutoFocus={(event) => {
            if (target.current) {
              event.preventDefault();
              target.current.focus();
              target.current = null;
            }
          }}
          align="end"
          sideOffset={6}
          collisionPadding={8}
          aria-label={t("Emoji|Эмодзи")}
        >
          <label className="file-search">
            <Icon paths={Search} />
            <input
              aria-label={t("Find emoji|Поиск эмодзи")}
              placeholder={
                onPick
                  ? t(
                      "Search or paste a Discord emoji|Поиск или код эмодзи Discord",
                    )
                  : t("Find emoji|Поиск эмодзи")
              }
              type="search"
              value={query}
              onChange={(e) => {
                filter(e.target.value);
                inspect(null);
              }}
            />
          </label>
          <div className="emoji-body">
            <div className="emoji-groups">
              {groups.map(([id, path, label], i) => (
                <button
                  key={id}
                  title={t(label)}
                  aria-label={t(label)}
                  aria-pressed={!term && i === active}
                  onClick={() => {
                    select(i);
                    filter("");
                    inspect(null);
                  }}
                >
                  <Icon paths={path} />
                </button>
              ))}
            </div>
            <div className="emoji-grid" key={term + active}>
              <strong>
                {term ? t("Results|Результаты") : t(groups[active][2])}
              </strong>
              {rows.length === 0 && <p>{t("No matches|Ничего не найдено")}</p>}
              {rows.map((item) => (
                <button
                  key={item.code || item.char}
                  aria-label={":" + item.name + ":"}
                  onFocus={() => inspect(item)}
                  onMouseEnter={() => inspect(item)}
                  onClick={() => choose(item)}
                >
                  <Art item={item} />
                </button>
              ))}
            </div>
          </div>
          <div className="emoji-bottom">
            {selected && (
              <>
                <Art item={selected} />
                <span>:{selected.name}:</span>
              </>
            )}
            {onPick ? (
              value && (
                <button className="clear-emoji" onClick={() => choose(null)}>
                  {t("Remove emoji|Убрать эмодзи")}
                </button>
              )
            ) : selected?.code ? (
              <small>Discord</small>
            ) : (
              <select
                value={alias ? "alias" : "unicode"}
                onChange={(e) => format(e.target.value === "alias")}
                aria-label={t("Copy as|Копировать как")}
              >
                <option value="unicode">Unicode</option>
                <option value="alias">:emoji:</option>
              </select>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
