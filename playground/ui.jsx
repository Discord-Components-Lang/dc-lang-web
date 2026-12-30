import { Account } from "./account";
// Adapted from shadcn/ui (new-york-v4, MIT). Only the variants used here
// are included. Project CSS replaces Tailwind utilities.
import { Icon } from "./icon";
import { EmojiPicker } from "./emoji";
import { files, refreshFiles } from "./files";
import * as React from "react";
import {
  Palette,
  Check,
  FilePlus2,
  FileCode2,
  Search,
  ChevronDown,
} from "lucide";
import { createPortal } from "react-dom";
import * as Popover from "@radix-ui/react-popover";
import { createRoot } from "react-dom/client";
import { cva } from "class-variance-authority";
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";

const buttonVariants = cva("ui-button", {
  variants: { variant: { default: "primary", outline: "outline" } },
  defaultVariants: { variant: "default" },
});

export function Button({ className, variant = "default", ...props }) {
  return (
    <button
      data-slot="button"
      data-variant={variant}
      className={buttonVariants({ variant, className })}
      {...props}
    />
  );
}

export function DropdownMenuContent({ sideOffset = 4, ...props }) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        data-slot="dropdown-menu-content"
        sideOffset={sideOffset}
        {...props}
      />
    </DropdownMenuPrimitive.Portal>
  );
}

function ExportPopover({ t, valid, exportFile }) {
  const [open, setOpen] = React.useState(false);
  const [format, setFormat] = React.useState("dc");
  const selected = valid ? format : "dc";
  const label = t("Copy or download|Копировать или скачать");
  function run(action) {
    setOpen(false);
    exportFile(selected, action);
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger id="export-trigger" title={label} aria-label={label}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="7" y="2" width="8" height="4" rx="1.5" />
          <path d="M7 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h2M15 4h2a2 2 0 0 1 2 2v1" />
          <rect x="10" y="10" width="11" height="12" rx="1.5" />
          <path d="M13 14h5m-5 4h3" />
        </svg>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="export-popover"
          aria-label={label}
          side="top"
          align="end"
          sideOffset={8}
          collisionPadding={12}
        >
          <fieldset>
            <legend>{t("Format|Формат")}</legend>
            <div className="formats">
              {["dc", "json", "png"].map((ext) => (
                <label key={ext}>
                  <input
                    type="radio"
                    name="format"
                    value={ext}
                    checked={selected === ext}
                    disabled={!valid && ext !== "dc"}
                    onChange={() => setFormat(ext)}
                  />
                  <span>.{ext}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="export-buttons">
            <Button
              variant="outline"
              id="download"
              onClick={() => run("download")}
            >
              {t("Download|Скачать")}
            </Button>
            <Button id="copy" onClick={() => run("copy")}>
              {t("Copy|Копировать")}
            </Button>
          </div>
          <Popover.Arrow className="pointer" width={14} height={7} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

const themes = [
  ["light", "Light|Светлая"],
  ["dark", "Ash|Пепельная"],
  ["darker", "Dark|Тёмная"],
  ["midnight", "Onyx|Оникс"],
];

function ThemeMenu({ t, panel }) {
  const [selected, setSelected] = React.useState(panel.dataset.discordTheme);
  const title = t("Discord theme|Тема Discord");
  function choose(id) {
    panel.dataset.discordTheme = id;
    setSelected(id);
  }
  return (
    <DropdownMenuPrimitive.Root modal={false}>
      <DropdownMenuPrimitive.Trigger
        id="theme"
        title={title}
        aria-label={title}
      >
        <Icon paths={Palette} />
      </DropdownMenuPrimitive.Trigger>
      <DropdownMenuContent
        className="theme-menu"
        align="end"
        sideOffset={8}
        collisionPadding={10}
        aria-label={title}
      >
        <DropdownMenuPrimitive.RadioGroup
          value={selected}
          onValueChange={choose}
        >
          {themes.map(([id, label]) => (
            <DropdownMenuPrimitive.RadioItem
              data-slot="dropdown-menu-item"
              key={id}
              value={id}
            >
              <span
                className="swatch"
                data-discord-theme={id}
                aria-hidden="true"
              />
              {t(label)}
              <DropdownMenuPrimitive.ItemIndicator>
                <Icon paths={Check} />
              </DropdownMenuPrimitive.ItemIndicator>
            </DropdownMenuPrimitive.RadioItem>
          ))}
        </DropdownMenuPrimitive.RadioGroup>
      </DropdownMenuContent>
    </DropdownMenuPrimitive.Root>
  );
}

export function mountActions(
  node,
  exportNode,
  themeNode,
  emojiNode,
  source,
  documentKey,
  toggleLanguage,
  notice,
  exportFile,
  getMessage,
  updateCatalog,
) {
  const root = createRoot(node);
  function Actions({ t, valid }) {
    const [custom, setCustom] = React.useState([]);
    function onEmoji(rows) {
      setCustom(rows);
      updateCatalog(rows);
    }
    return (
      <>
        <Account
          documentKey={documentKey()}
          toggleLanguage={toggleLanguage}
          t={t}
          valid={valid}
          notice={notice}
          getMessage={getMessage}
          onEmoji={onEmoji}
        />
        {createPortal(
          <EmojiPicker
            source={source}
            key={custom[0]?.id || "local"}
            custom={custom}
            t={t}
            notice={notice}
          />,
          emojiNode,
        )}
        {createPortal(
          <ThemeMenu panel={themeNode.closest("#discord")} t={t} />,
          themeNode,
        )}
        {createPortal(
          <ExportPopover t={t} valid={valid} exportFile={exportFile} />,
          exportNode,
        )}
      </>
    );
  }
  return (t, valid) => root.render(<Actions t={t} valid={valid} />);
}
function FileList({ importJson, t, active, samples, openFile, home = false }) {
  const [query, search] = React.useState("");
  const [creating, create] = React.useState(false);
  const [error, setError] = React.useState("");
  const recent = [...files.keys()].sort(
    (a, b) => files.get(b).time - files.get(a).time,
  );
  const matches = recent.filter((name) =>
    (name + ".dc").toLowerCase().includes(query.trim().toLowerCase()),
  );
  function submit(e) {
    e.preventDefault();
    const name = e.currentTarget.elements.filename.value
      .trim()
      .replace(/\.dc$/i, "")
      .trim();
    refreshFiles(active);
    if (!name || /[\\/:*?"<>|\x00-\x1f]/.test(name) || /^\.+$/.test(name))
      return setError(t("Enter a valid filename|Введите допустимое имя файла"));
    if (
      [...files.keys(), ...samples.map((s) => s.name)].some(
        (n) => n.toLowerCase() === name.toLowerCase(),
      )
    )
      return setError(t("This name is already in use|Это имя уже занято"));
    openFile(name);
  }
  const add = creating ? (
    <form onSubmit={submit} className="new-file">
      <label>
        {t("File name|Имя файла")}
        <input
          autoFocus
          name="filename"
          placeholder="Message.dc"
          autoComplete="off"
          maxLength={96}
          onChange={() => setError("")}
        />
      </label>
      {error && <span role="alert">{error}</span>}
      <div>
        <button type="button" onClick={() => create(false)}>
          {t("Cancel|Отмена")}
        </button>
        <Button type="submit">{t("Create|Создать")}</Button>
      </div>
    </form>
  ) : (
    <>
      <button className="create-file" onClick={() => create(true)}>
        <Icon paths={FilePlus2} />
        {t("New file|Создать файл")}
      </button>
      <button className="import-json" onClick={importJson}>
        <Icon paths={FileCode2} />
        {t("Import JSON|Импорт JSON")}
      </button>
    </>
  );
  const filter = (
    <label className="file-search">
      <Icon paths={Search} />
      <input
        type="search"
        aria-label={t("Search files|Поиск файлов")}
        placeholder={t("Search files|Поиск файлов")}
        value={query}
        onChange={(e) => search(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (matches[0] || others[0]))
            openFile(matches[0] || others[0].name);
        }}
      />
    </label>
  );
  const others = samples.filter(
    ({ name }) =>
      !files.has(name) &&
      (name + ".dc").toLowerCase().includes(query.trim().toLowerCase()),
  );
  const list = (
    <div className="recent-files">
      {!!recent.length && <h2>{t("Recent files|Недавние файлы")}</h2>}
      {home && recent.length > 6 && filter}
      {matches.slice(0, home || query ? undefined : 6).map((name) => (
        <button
          key={name}
          onClick={() => openFile(name)}
          aria-current={active === name ? "true" : undefined}
        >
          <Icon paths={FileCode2} />
          <span>{name}.dc</span>
          {active === name && <Icon paths={Check} />}
        </button>
      ))}
      {others.length > 0 && (
        <>
          <h2>{t("Examples|Примеры")}</h2>
          {others.map(({ name }) => (
            <button key={name} onClick={() => openFile(name)}>
              <Icon paths={FileCode2} />
              {name}.dc
            </button>
          ))}
        </>
      )}
      {!matches.length && !others.length && (
        <p>
          {query
            ? t("No files found|Ничего не найдено")
            : t("No recent files|Нет недавних файлов")}
        </p>
      )}
    </div>
  );
  if (!home)
    return creating ? (
      add
    ) : (
      <>
        {filter}
        {add}
        {list}
      </>
    );
  return (
    <div className="start">
      <div>
        <h1>{t("Start|Начало работы")}</h1>
        {add}
        {!creating && (
          <button onClick={() => (location.hash = "docs")}>
            <Icon paths={FileCode2} />
            {t("Read the guide|Открыть справочник")}
          </button>
        )}
      </div>
      {list}
    </div>
  );
}
function FileMenu(props) {
  const [open, setOpen] = React.useState(false);
  return (
    <Popover.Root
      open={open}
      onOpenChange={(value) => {
        if (value) refreshFiles(props.active);
        setOpen(value);
      }}
    >
      <Popover.Trigger id="file">
        <span>{props.active}.dc</span>
        <Icon paths={ChevronDown} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="file-popover"
          align="start"
          sideOffset={6}
          collisionPadding={8}
          aria-label={props.t("Files|Файлы")}
        >
          <FileList
            {...props}
            importJson={() => {
              setOpen(false);
              props.importJson();
            }}
            openFile={(name) => {
              setOpen(false);
              props.openFile(name);
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
export function mountFiles(home, node, samples, openFile, importJson) {
  const root = createRoot(home);
  return (t, active) => {
    const props = { t, active, samples, openFile, importJson };
    root.render(
      active ? (
        createPortal(<FileMenu {...props} />, node)
      ) : (
        <FileList {...props} home />
      ),
    );
  };
}
