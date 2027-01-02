import * as React from "react";
import * as Popover from "@radix-ui/react-popover";
import { createClient } from "@supabase/supabase-js";

const config = DISCORD_CONFIG;
let client;
function connect() {
  return (client ??= createClient(config.url, config.key, {
    auth: {
      flowType: "pkce",
      storage: window.sessionStorage,
      storageKey: "dc-lang-oauth",
      detectSessionInUrl: true,
    },
  }));
}
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function rpc(name, args, deadline) {
  // One bounded retry budget. Never resubmit a message if the acknowledgement is lost.
  const retries = args.op === "send" ? 0 : name === "dc_result" ? 2 : 1;
  for (let attempt = 0; ; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw Error("timeout");
    const signal = AbortSignal.timeout(
      Math.min(remaining, args.op === "send" ? 8000 : 3500),
    );
    const { data, error, status } = await connect()
      .rpc(name, args)
      .retry(false)
      .abortSignal(signal);
    if (!error) return data;
    if (status === 401 || status === 403) throw Error("session");
    if (status === 429 || error.message === "Rate limited")
      throw Error("limit");
    if (attempt < retries && (!status || status >= 500)) {
      await delay(
        Math.min(400 * (attempt + 1), Math.max(0, deadline - Date.now())),
      );
      continue;
    }
    throw Error(name === "dc_submit" ? "submit" : "result", {
      cause: status || (signal.aborted ? "timeout" : "network"),
    });
  }
}
async function request(op, body = {}, pending) {
  const started = Date.now();
  const deadline = started + (op === "send" ? 35000 : 16000);
  const old = pending?.current;
  const resume = old && old.guild === body.guild && started < old.expires;
  const ticket = resume
    ? old.ticket
    : await rpc("dc_submit", { op, body }, deadline);
  if (!ticket) throw Error("submit");
  // Only keep the last read ticket for each operation in memory, within the database retention window.
  if (pending && !resume)
    pending.current = { ticket, guild: body.guild, expires: started + 100000 };
  if (!resume) await delay(1500);
  while (Date.now() < deadline) {
    const data = await rpc("dc_result", { ticket }, deadline);
    if (data) {
      if (pending?.current?.ticket === ticket) pending.current = null;
      if (data.error) throw Error(data.error);
      return data;
    }
    await delay(Math.min(1500, Math.max(0, deadline - Date.now())));
  }
  throw Error("timeout");
}
function describeError(e, operation) {
  const reason = {
    forbidden: "Insufficient permissions|Недостаточно прав",
    session: "Sign in again with Discord.|Войдите через Discord заново.",
    limit:
      "Too many requests. Try again in a minute.|Слишком много запросов. Повторите через минуту.",
    discord:
      "The bot could not fetch data from Discord.|Бот не смог получить данные из Discord.",
    timeout: "The bot did not respond in time.|Бот не ответил вовремя.",
    submit: "Supabase request failed|Ошибка запроса к Supabase",
    result: "Could not read the bot response|Не удалось получить ответ бота",
    format: "Unexpected bot response.|Неверный формат ответа бота.",
  }[e.message];
  if (
    operation === "send" &&
    !["forbidden", "limit", "session"].includes(e.message)
  )
    return "Delivery unconfirmed. Check the channel before retrying.|Отправка не подтверждена. Проверьте канал перед повтором.";
  if (reason && ["submit", "result"].includes(e.message)) {
    const detail =
      typeof e.cause === "number"
        ? ["HTTP " + e.cause, "HTTP " + e.cause]
        : e.cause === "timeout"
          ? ["request timed out", "истекло время ожидания"]
          : ["connection interrupted", "соединение прервано"];
    return reason
      .split("|")
      .map((label, i) => label + " (" + detail[i] + ")")
      .join("|");
  }
  return (
    reason ||
    (operation === "catalog"
      ? "Could not display channels and emoji.|Не удалось отобразить каналы и эмодзи."
      : "Discord request failed.|Не удалось выполнить запрос Discord.")
  );
}
import { createPortal } from "react-dom";
import { Settings, ChevronDown } from "lucide";
import { Icon } from "./icon";
import { account, recall, remember } from "./files";
const snowflake = /^[1-9]\d{16,19}$/;
export function Account({ toggleLanguage, ...props }) {
  const { t, notice, documentKey, onEmoji } = props;
  const [session, user] = React.useState(null);
  const [open, show] = React.useState(false);
  const [error, warn] = React.useState(false);
  React.useEffect(() => {
    if (!config) return;
    try {
      const { data } = connect().auth.onAuthStateChange((_, s) => {
        queueMicrotask(() =>
          account(
            s?.user?.identities?.some((i) => i.provider === "discord")
              ? s.user.id
              : "",
            (actor, changes) =>
              rpc(
                "dc_projects",
                {
                  actor,
                  changes: changes.map((item) => ({
                    ...item,
                    select_links: true,
                    back_links: true,
                    outcome_links: true,
                  })),
                },
                Date.now() + 10000,
              ),
          ),
        );
        const identity = s?.user?.identities?.find(
          (i) => i.provider === "discord",
        );
        const d = identity?.identity_data;
        user(
          identity
            ? {
                id: s.user.id,
                name:
                  d?.full_name ||
                  d?.preferred_username ||
                  identity.provider_id ||
                  "Discord",
                avatar: d?.avatar_url,
              }
            : null,
        );
        if (!identity) onEmoji([]);
      });
      return () => data.subscription.unsubscribe();
    } catch {
      warn(true);
    }
  }, []);
  async function auth() {
    try {
      const { error } = session
        ? await connect().auth.signOut({ scope: "local" })
        : await connect().auth.signInWithOAuth({
            provider: "discord",
            options: { redirectTo: location.origin + location.pathname },
          });
      if (error) throw error;
      show(false);
    } catch {
      notice("Discord sign-in unavailable|Не удалось подключиться к Discord");
    }
  }
  return (
    <>
      <Popover.Root open={open} onOpenChange={show}>
        <Popover.Trigger
          className="account-trigger"
          aria-label={t("Settings|Настройки")}
        >
          <Icon paths={Settings} />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            className="file-popover account settings"
            side="bottom"
            align="end"
            sideOffset={8}
            collisionPadding={8}
          >
            <button
              id="lang"
              onClick={() => {
                show(false);
                toggleLanguage();
              }}
            >
              <span>{t("Language|Язык")}</span>
              <strong>{t("Русский|English")}</strong>
            </button>
            {session && (
              <div className="identity">
                {/^https:\/\/cdn\.discordapp\.com\//.test(session.avatar) ? (
                  <img src={session.avatar} alt="" width="32" height="32" />
                ) : (
                  <b>{Array.from(session.name)[0]}</b>
                )}
                <span>{session.name}</span>
              </div>
            )}
            {config && (
              <>
                <button onClick={auth}>
                  {session
                    ? t("Sign out|Выйти из аккаунта")
                    : t("Sign in with Discord|Войти через Discord")}
                </button>
                <a
                  className="ui-button primary"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={
                    "https://discord.com/oauth2/authorize?client_id=" +
                    config.id +
                    "&scope=bot&permissions=3072"
                  }
                >
                  {t("Invite bot|Пригласить бота")}
                </a>
              </>
            )}
            {error && (
              <p role="alert">
                {t("Storage unavailable|Хранилище недоступно")}
              </p>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {(config || (props.valid && !props.getMessage())) &&
        createPortal(
          props.valid && !props.getMessage() ? (
            <button className="ui-button modal-disabled" disabled>
              {t("Cannot send a modal|Нельзя отправить модальное окно")}
            </button>
          ) : session ? (
            <Delivery
              {...props}
              key={session.id + documentKey}
              owner={session.id}
            />
          ) : (
            <button className="ui-button primary" onClick={auth}>
              {t("Sign in to send|Войти для отправки")}
            </button>
          ),
          document.getElementById("delivery"),
        )}
    </>
  );
}
function Delivery({
  owner,
  documentKey,
  t,
  notice,
  getMessage,
  onEmoji,
  valid,
}) {
  const prefix = "discord:" + owner + ":";
  const key = prefix + documentKey;
  const [saved, store] = React.useState(() => recall(key) || {});
  const [message, setMessage] = React.useState(saved.message || "");
  const editing = !!saved.message;
  const [invalid, invalidInput] = React.useState(false);
  const component = JSON.parse(documentKey)[1];
  const [open, show] = React.useState(false);
  const [menu, expand] = React.useState(false);
  const [guilds, list] = React.useState(null);
  const [guild, choose] = React.useState(saved.guild || "");
  const [channel, destination] = React.useState(saved.channel || "");
  const [channels, catalog] = React.useState([]);
  const [busy, wait] = React.useState(false);
  const [error, warn] = React.useState("");
  const pendingGuilds = React.useRef(null);
  const pendingCatalog = React.useRef(null);
  const generation = React.useRef(0);
  function reset() {
    generation.current++;
    choose("");
    catalog([]);
    destination("");
    onEmoji([]);
    warn("");
    wait(false);
  }
  React.useEffect(() => {
    onEmoji([]);
    if (saved.guild && JSON.parse(documentKey)[0])
      select(saved.guild, saved.channel);
    return () => {
      generation.current++;
    };
  }, []);
  async function run(fn, operation = "discord") {
    const id = ++generation.current;
    wait(operation);
    warn("");
    try {
      await fn(() => generation.current === id);
    } catch (e) {
      if (id === generation.current) {
        warn(describeError(e, operation));
        show(true);
      }
    } finally {
      if (id === generation.current) wait(false);
    }
  }
  function loadGuilds() {
    list(null);
    run(async (current) => {
      const response = await request("guilds", {}, pendingGuilds);
      if (current()) list(response.guilds);
    }, "guilds");
  }
  function select(id, preferred = "") {
    reset();
    choose(id);
    if (!id) return;
    run(async (current) => {
      const { channels, emojis } = await request(
        "catalog",
        { guild: id },
        pendingCatalog,
      );
      if (!current()) return;
      if (!Array.isArray(channels) || !Array.isArray(emojis))
        throw Error("format");
      catalog(channels);
      destination(channels.some((c) => c.id === preferred) ? preferred : "");
      onEmoji(
        emojis
          .filter((e) => /^\d{17,20}$/.test(e.id) && /^\w{2,32}$/.test(e.name))
          .map((e) => ({
            ...e,
            code:
              "<" + (e.animated ? "a" : "") + ":" + e.name + ":" + e.id + ">",
            url:
              "https://cdn.discordapp.com/emojis/" +
              e.id +
              (e.animated ? ".gif" : ".png") +
              "?size=64",
          })),
      );
    }, "catalog");
  }

  const label = (edit) =>
    edit ? t("Edit|Редактировать") : t("Send|Отправить");
  function configure() {
    show(true);
    expand(false);
    if (!guilds && !busy) loadGuilds();
  }
  React.useEffect(() => {
    if (open && !busy && !error && !guilds) loadGuilds();
  }, [open, busy, error, guilds]);
  function bind(place) {
    if (place.message) remember(prefix + "message:" + place.message, place);
    remember(key, place);
    store(place);
    setMessage(place.message || "");
    show(false);
    invalidInput(false);
  }
  function changeMessage(raw) {
    const value = raw.trim();
    const link =
      /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/channels\/([1-9]\d{16,19})\/([1-9]\d{16,19})\/([1-9]\d{16,19})\/?(?:[?#].*)?$/.exec(
        value,
      );
    const id = link?.[3] || value;
    setMessage(id);
    invalidInput(!!id && !snowflake.test(id));
    const known = link
      ? { guild: link[1], channel: link[2] }
      : snowflake.test(id) && recall(prefix + "message:" + id);
    if (!known) return;
    if (known.guild !== guild || !channels.length)
      select(known.guild, known.channel);
    else
      destination(
        channels.some((c) => c.id === known.channel) ? known.channel : "",
      );
  }
  function apply() {
    const target = channels.find((c) => c.id === channel);
    const server = guilds?.find((g) => g.id === guild);
    if (!target || !server || invalid || busy) return;
    bind({ guild, channel, server: server.name, name: target.name, message });
  }
  function deliver(edit) {
    const payload = getMessage(documentKey);
    if (!payload || busy) return;
    const { guild, channel, message: id } = saved;
    if (!guild || !channel || (edit && !snowflake.test(id))) return configure();
    expand(false);
    show(false);
    run(async (current) => {
      const result = await request("send", {
        guild,
        channel,
        ...(edit ? { edit: { id, payload } } : { payload }),
      });
      if (!snowflake.test(result.message) || (edit && result.message !== id))
        throw Error("format");
      const next = { ...saved, message: result.message };
      remember(prefix + "message:" + result.message, next);
      remember(key, next);
      if (!current()) return;
      store(next);
      setMessage(result.message);

      show(false);
      notice(
        edit
          ? "Message updated|Сообщение изменено"
          : "Message sent|Сообщение отправлено",
      );
    }, "send");
  }
  const enabled = valid && !!getMessage();
  const locked = !!busy;
  const destinationTitle = t("Server and channel|Сервер и канал");
  const chat = saved.name || t("choose-chat|выбрать-чат");
  function closePanel() {
    show(false);
    warn("");
    invalidInput(false);
    setMessage(saved.message || "");
    if (guild !== saved.guild && (guild || saved.guild))
      select(saved.guild || "", saved.channel);
    else destination(saved.channel || "");
  }
  return (
    <>
      <Popover.Root
        open={open}
        onOpenChange={(v) => (v ? configure() : closePanel())}
      >
        <Popover.Trigger
          className="destination"
          disabled={busy === "send"}
          title={
            saved.name
              ? [saved.server, "#" + saved.name, component].join(" / ")
              : destinationTitle
          }
          aria-label={destinationTitle + " #" + chat}
        >
          <span>#{chat}</span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            className="file-popover account delivery-panel"
            align="end"
            side="top"
            sideOffset={8}
            collisionPadding={12}
          >
            <button
              className="ui-button outline refresh-servers"
              disabled={locked}
              onClick={loadGuilds}
            >
              {t("Refresh servers|Обновить серверы")}
            </button>
            {guilds?.length > 0 && (
              <select
                aria-label={t("Server|Сервер")}
                disabled={locked}
                value={guild}
                onChange={(e) => {
                  setMessage("");
                  invalidInput(false);
                  select(e.target.value);
                }}
              >
                <option value="">{t("Select server|Выберите сервер")}</option>
                {guilds.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            )}
            {guilds?.length === 0 && (
              <p>{t("No shared servers|Нет общих серверов")}</p>
            )}
            {guild && !locked && !channels.length && !error && (
              <p>
                {t(
                  "Sending requires Manage Server and a writable text channel.|Для отправки нужны право управления сервером и доступный текстовый канал.",
                )}
              </p>
            )}
            {!!channels.length && (
              <select
                disabled={locked}
                value={channel}
                aria-label={t("Channel|Канал")}
                onChange={(e) => {
                  invalidInput(false);
                  destination(e.target.value);
                  setMessage(
                    e.target.value === saved.channel ? saved.message || "" : "",
                  );
                }}
              >
                <option value="">{t("Select channel|Выберите канал")}</option>
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    #{c.name}
                  </option>
                ))}
              </select>
            )}
            <label>
              {t("Message link or ID|Ссылка или ID сообщения")}
              <input
                disabled={locked}
                placeholder={t(
                  "Leave blank for a new message|Оставьте пустым для нового сообщения",
                )}
                value={message}
                onChange={(e) => changeMessage(e.target.value)}
                aria-invalid={invalid}
              />
            </label>
            {invalid ? (
              <small role="alert">
                {t(
                  "Paste a Discord message link or numeric ID.|Вставьте ссылку на сообщение Discord или числовой ID.",
                )}
              </small>
            ) : (
              <small>
                {t(
                  "A link selects the server and channel. For an ID, choose the channel first.|Ссылка подставит сервер и канал. Для ID выберите канал.",
                )}
              </small>
            )}
            {busy === "guilds" && (
              <p role="status">{t("Loading servers…|Загружаем серверы…")}</p>
            )}
            {busy === "catalog" && (
              <p role="status">
                {t("Loading channels and emoji…|Загружаем каналы и эмодзи…")}
              </p>
            )}
            {error && guild && !channels.length && !locked && (
              <button
                className="ui-button outline"
                onClick={() => select(guild, saved.channel)}
              >
                {t(
                  "Reload channels and emoji|Загрузить каналы и эмодзи заново",
                )}
              </button>
            )}
            {error && <p role="alert">{t(error)}</p>}
            <button
              className="ui-button primary bind"
              disabled={
                locked ||
                invalid ||
                !guilds?.some((g) => g.id === guild) ||
                !channels.some((c) => c.id === channel)
              }
              onClick={apply}
            >
              {t("Done|Готово")}
            </button>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <div className="delivery-buttons">
        <button
          className="ui-button primary deliver"
          disabled={!enabled || locked}
          title={saved.name ? "#" + saved.name : destinationTitle}
          onClick={() => deliver(editing)}
        >
          {busy === "send" ? "…" : label(editing)}
        </button>
        <Popover.Root open={menu} onOpenChange={expand}>
          <Popover.Trigger
            className="ui-button primary alternate"
            aria-label={t("More actions|Другие действия")}
            disabled={locked || !enabled}
          >
            <Icon paths={ChevronDown} />
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              className="file-popover alternatives"
              align="end"
              side="top"
              sideOffset={6}
              collisionPadding={8}
            >
              <button
                onClick={() => {
                  expand(false);

                  deliver(!editing);
                }}
              >
                {label(!editing)}
              </button>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </div>
    </>
  );
}
