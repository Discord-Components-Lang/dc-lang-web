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
export function Account({ t, notice, getMessage, onEmoji, valid }) {
  const [session, user] = React.useState(null);
  const [open, show] = React.useState(false);
  const [guilds, list] = React.useState(null);
  const [guild, choose] = React.useState("");
  const [channels, catalog] = React.useState([]);
  const [channel, destination] = React.useState("");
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
    try {
      const auth = connect().auth;
      const { data } = auth.onAuthStateChange((event, s) => {
        const identity = s?.user?.identities?.find(
          (i) => i.provider === "discord",
        );
        user(
          identity?.identity_data?.full_name ||
            identity?.provider_id ||
            (identity ? "Discord" : null),
        );
        if (!s || event === "SIGNED_OUT") {
          pendingGuilds.current = null;
          pendingCatalog.current = null;
        }
        if (!s) {
          reset();
          list(null);
        }
      });
      return () => data.subscription.unsubscribe();
    } catch {
      warn("Storage unavailable|Хранилище недоступно");
    }
  }, []);
  async function run(fn, operation = "discord") {
    const id = ++generation.current;
    wait(operation);
    warn("");
    try {
      await fn(() => generation.current === id);
    } catch (e) {
      if (id === generation.current) warn(describeError(e, operation));
    } finally {
      if (id === generation.current) wait(false);
    }
  }
  async function login() {
    const { error } = await connect().auth.signInWithOAuth({
      provider: "discord",
      options: { redirectTo: location.origin + location.pathname },
    });
    if (error) throw error;
  }
  function loadGuilds() {
    reset();
    list(null);
    run(async (current) => {
      const response = await request("guilds", {}, pendingGuilds);
      if (current()) list(response.guilds);
    }, "guilds");
  }
  function select(id) {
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
      notice("Emoji list updated|Список эмодзи обновлён");
    }, "catalog");
  }
  function send() {
    const payload = getMessage();
    const server = guilds.find((g) => g.id === guild),
      target = channels.find((c) => c.id === channel);
    if (!payload || !server || !target) return;
    if (
      !window.confirm(
        t("Send the rendered message to|Отправить готовое сообщение в") +
          " " +
          server.name +
          " / #" +
          target.name +
          "?",
      )
    )
      return;
    run(async (current) => {
      await request("send", { guild, channel, payload });
      if (current()) {
        show(false);
        notice("Message sent|Сообщение отправлено");
      }
    }, "send");
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(v) => {
        show(v);
        if (v && session && !guilds && !busy) loadGuilds();
      }}
    >
      <Popover.Trigger
        className="account-trigger"
        title={session || t("Sign in with Discord|Войти через Discord")}
      >
        {session || "Discord"}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={8}
          className="file-popover account"
        >
          {!session ? (
            <button disabled={!!busy} onClick={() => run(login)}>
              {t("Sign in with Discord|Войти через Discord")}
            </button>
          ) : (
            <>
              <a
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
              <button
                className="ui-button outline refresh-servers"
                disabled={!!busy}
                onClick={loadGuilds}
              >
                {t("Refresh servers|Обновить серверы")}
              </button>
              {busy === "guilds" && (
                <p role="status">{t("Loading servers…|Загружаем серверы…")}</p>
              )}
              {guilds?.length > 0 && (
                <select
                  aria-label={t("Server|Сервер")}
                  disabled={!!busy}
                  value={guild}
                  onChange={(e) => select(e.target.value)}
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
              {guild && !busy && !channels.length && !error && (
                <p>
                  {t(
                    "Sending requires Manage Server and a writable text channel.|Для отправки нужны право управления сервером и доступный текстовый канал.",
                  )}
                </p>
              )}
              {!!channels.length && (
                <>
                  <select
                    disabled={!!busy}
                    value={channel}
                    aria-label={t("Channel|Канал")}
                    onChange={(e) => destination(e.target.value)}
                  >
                    <option value="">
                      {t("Select channel|Выберите канал")}
                    </option>
                    {channels.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    className="ui-button primary"
                    disabled={!valid || !getMessage() || !!busy || !channel}
                    onClick={send}
                  >
                    {t("Send message|Отправить сообщение")}
                  </button>
                </>
              )}
              <button
                onClick={() =>
                  run(async () => {
                    const { error } = await connect().auth.signOut({
                      scope: "local",
                    });
                    if (error) throw error;
                  })
                }
              >
                {t("Sign out|Выйти")}
              </button>
            </>
          )}
          {busy === "catalog" && (
            <p role="status">
              {t("Loading channels and emoji…|Загружаем каналы и эмодзи…")}
            </p>
          )}
          {busy && busy !== "guilds" && busy !== "catalog" && (
            <p role="status">{t("Waiting for Discord…|Ожидание Discord…")}</p>
          )}
          {error && <p role="alert">{t(error)}</p>}
          {error && guild && !channels.length && !busy && (
            <button className="ui-button outline" onClick={() => select(guild)}>
              {t("Reload channels and emoji|Загрузить каналы и эмодзи заново")}
            </button>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
