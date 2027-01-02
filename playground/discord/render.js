/* Adapted from dc-lang-intellij 7eea1a6, src/main/resources/preview.html
 * (Apache-2.0). Scoped to a ShadowRoot; web controls, local rendering only. */
import images from "../../target/twemoji.json";

// Twemoji 17.0.3, Twitter and contributors, CC BY 4.0. Unmodified PNGs.
const clusters = new Intl.Segmenter("und", { granularity: "grapheme" });
export function emojiSource(segment) {
  if (segment.charCodeAt(0) < 128 && segment.length === 1) return;
  const key = segment.includes("\u200d")
    ? segment
    : segment.replaceAll("\ufe0f", "");
  const png =
    images[Array.from(key, (ch) => ch.codePointAt(0).toString(16)).join("-")];
  return png && "data:image/png;base64," + png;
}

// A pasted Discord emoji can be previewed even without the server catalog.
export function serverEmoji(code) {
  const match = /^<(a?):(\w{2,32}):(\d{17,20})>$/.exec(code);
  if (!match) return;
  const [, animated, name, id] = match;
  const url =
    "https://cdn.discordapp.com/emojis/" +
    id +
    (animated ? ".gif" : ".png") +
    "?size=64";
  return { code, name, id, url };
}

export function drawPreview(
  root,
  frame,
  data,
  translate,
  mobile,
  custom = new Map(),
  localOnly = false,
) {
  function el(tag, cls = "", text) {
    const n = document.createElement(tag);
    n.className = cls;
    if (text != null) {
      if (tag === "code" || tag === "pre" || cls === "inlineSpoiler")
        n.textContent = String(text);
      else richText(n, String(text));
    }
    return n;
  }
  function btn(label, cls = "", fn) {
    const b = el("button", cls, label);
    b.type = "button";
    if (fn) b.onclick = fn;
    return b;
  }
  function appendEmoji(node, item) {
    const img = document.createElement("img");
    img.alt = ":" + item.name + ":";
    img.referrerPolicy = "no-referrer";
    img.onerror = () => img.replaceWith(":" + item.name + ":");
    img.src = item.url;
    img.className = "unicodeEmoji";
    node.append(img);
  }
  // Imported labels and media stay local. Only a structured emoji can
  // resolve to a catalog image or a validated Discord CDN URL.
  function appendLabel(node, { emoji, label }) {
    if (emoji?.id) {
      const code = `<${emoji.animated ? "a" : ""}:${emoji.name}:${emoji.id}>`;
      const item =
        custom.get(emoji.id) || (navigator.onLine && serverEmoji(code));
      if (item) appendEmoji(node, item);
      else node.append(":" + emoji.name + ":");
      node.append(" ");
    } else if (emoji) unicode(node, emoji.name + " ");
    if (label) richText(node, label);
  }
  const color = (v) =>
    "#" + (Number(v) & 0xffffff).toString(16).padStart(6, "0");

  function richText(node, s) {
    if (localOnly || !s.includes("<")) return unicode(node, s);
    let at = 0;
    for (const m of s.matchAll(/<a?:\w+:(\d+)>/g)) {
      const item = custom.get(m[1]) || (navigator.onLine && serverEmoji(m[0]));
      if (!item) continue;
      unicode(node, s.slice(at, m.index));
      appendEmoji(node, item);
      at = m.index + m[0].length;
    }
    unicode(node, s.slice(at));
  }
  function unicode(node, s) {
    let written = 0;
    for (const { segment, index } of clusters.segment(s)) {
      const src = emojiSource(segment);
      if (!src) continue;
      if (index > written) node.append(s.slice(written, index));
      const icon = document.createElement("span");
      icon.className = "unicodeEmoji";
      icon.textContent = segment;
      icon.style.backgroundImage = 'url("' + src + '")';
      node.append(icon);
      written = index + segment.length;
    }
    if (written < s.length) node.append(s.slice(written));
  }
  const timeStyles = {
    t: { timeStyle: "short" },
    T: { timeStyle: "medium" },
    d: { year: "numeric", month: "2-digit", day: "2-digit" },
    D: { dateStyle: "long" },
    f: { dateStyle: "long", timeStyle: "short" },
    F: { dateStyle: "full", timeStyle: "short" },
    s: {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "numeric",
      minute: "2-digit",
    },
    S: {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
    },
  };
  const timeFormats = new Map();
  function localTime(date, style) {
    if (!timeFormats.has(style))
      timeFormats.set(
        style,
        new Intl.DateTimeFormat(
          document.documentElement.lang,
          timeStyles[style],
        ),
      );
    return timeFormats.get(style).format(date);
  }
  const relativeFormat = new Intl.RelativeTimeFormat(
    document.documentElement.lang,
  );
  const timeUnits = [
    ["year", 31557600],
    ["month", 2629800],
    ["week", 604800],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
    ["second", 1],
  ];
  function relativeTime(seconds) {
    const delta = seconds - Math.floor(Date.now() / 1000);
    const [unit, scale] =
      timeUnits.find(([, scale]) => Math.abs(delta) >= scale) ||
      timeUnits.at(-1);
    return relativeFormat.format(
      (delta > 0 ? 1 : -1) * Math.round(Math.abs(delta) / scale),
      unit,
    );
  }
  let relativeClock;
  function updateTimes() {
    const stamps = frame.querySelectorAll("time[data-seconds]");
    if (!stamps.length) {
      clearInterval(relativeClock);
      relativeClock = null;
      return;
    }
    let changed = false;
    for (const node of stamps) {
      const value = relativeTime(Number(node.dataset.seconds));
      if (node.textContent !== value) {
        node.textContent = value;
        changed = true;
      }
    }
    if (changed) sizeSections();
  }
  function timestampText(parent, text) {
    let offset = 0;
    for (const match of text.matchAll(/<t:(-?\d{1,13})(?::([tTdDfFsSR]))?>/g)) {
      const seconds = Number(match[1]),
        date = new Date(seconds * 1000),
        style = match[2] || "f";
      if (!Number.isFinite(date.getTime())) continue;
      richText(parent, text.slice(offset, match.index));
      const node = el("time", "discordTime");
      node.dateTime = date.toISOString();
      node.dataset.raw = match[0];
      node.title = localTime(date, "F");
      if (style === "R") {
        node.dataset.seconds = seconds;
        node.textContent = relativeTime(seconds);
        relativeClock ??= setInterval(updateTimes, 1000);
      } else node.textContent = localTime(date, style);
      parent.append(node);
      offset = match.index + match[0].length;
    }
    richText(parent, text.slice(offset));
  }
  function inline(s) {
    const f = document.createDocumentFragment();
    const pattern =
      /(\x60[^\x60]+\x60|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\|\|[^|]+\|\||\*[^*]+\*|_[^_]+_|\[[^\]]+\]\(https?:\/\/[^)]+\)|https?:\/\/\S+|<a?:\w+:\d+>|<@>|<[@#][!&]?\d+>|@everyone|@here)/g;
    for (const [i, t] of s.split(pattern).entries()) {
      if (i % 2 === 0) {
        timestampText(f, t);
        continue;
      }
      const tag = { "**": "strong", __: "u", "~~": "s", "||": "span" }[
        t.slice(0, 2)
      ];
      if (tag) {
        let n = el(tag);
        timestampText(n, t.slice(2, -2));
        f.append(t.startsWith("||") ? spoiler(n) : n);
      } else if (/^[*_]/.test(t)) {
        const n = el("em");
        timestampText(n, t.slice(1, -1));
        f.append(n);
      } else if (t.startsWith("\x60")) f.append(el("code", "", t.slice(1, -1)));
      else if (/^<a?:/.test(t)) richText(f, t);
      else if (t === "<@>")
        f.append(
          el(
            "span",
            "mention unknownUser",
            translate("@unknown-user|@неизвестный-пользователь"),
          ),
        );
      else if (/^[<@]/.test(t)) f.append(el("span", "mention", t));
      else
        f.append(
          el(
            "span",
            "link",
            t.startsWith("[") ? t.slice(1, t.indexOf("]")) : t,
          ),
        );
    }
    return f;
  }
  function markdown(s) {
    const n = el("div", "markup");
    let pre, list;
    for (let line of String(s ?? "").split("\n")) {
      if (line.startsWith("\x60\x60\x60")) {
        list = null;
        if (pre) pre = null;
        else {
          pre = el("pre");
          n.append(pre);
        }
        continue;
      }
      if (pre) {
        pre.append(line + "\n");
        continue;
      }
      // A heading styles the text. Keep the relative order of list and quote wrappers.
      let heading = "",
        marker = "",
        quote = false,
        outerQuote = false;
      for (;;) {
        const prefix = line.match(/^(#{1,3}|-#|>|\d{1,9}\.|[-*]) /)?.[1];
        if (!prefix) break;
        if (prefix === ">" && !quote) {
          quote = true;
          outerQuote = !marker;
        } else if (prefix.includes("#") && !heading) heading = prefix;
        else if (!marker && /^[-*\d]/.test(prefix) && prefix !== "-#")
          marker = prefix;
        else break;
        line = line.slice(prefix.length + 1);
      }
      let parent = n;
      const kind = marker.endsWith(".") ? "ol" : "ul";
      if (
        list &&
        (!marker ||
          list.localName !== kind ||
          (list.parentNode !== n) !== outerQuote)
      )
        list = null;
      if (outerQuote) {
        parent = list?.parentNode ?? el("blockquote");
        if (!list) n.append(parent);
      }
      if (marker) {
        if (!list) {
          list = el(kind);
          if (kind === "ol") list.start = parseInt(marker, 10);
          parent.append(list);
        }
        parent = el("li");
        list.append(parent);
      }
      if (quote && !outerQuote) {
        const inner = el("blockquote");
        parent.append(inner);
        parent = inner;
      }
      if (heading || parent === n) {
        const node = el(
          { "-#": "small", "#": "h1", "##": "h2", "###": "h3" }[heading] ||
            "div",
        );
        parent.append(node);
        parent = node;
      }
      parent.append(inline(line || "\u00a0"));
    }
    return n;
  }
  function spoiler(n) {
    if (n.tagName === "SPAN") {
      const cover = el("span", "inlineSpoiler", n.textContent);
      cover.tabIndex = 0;
      cover.setAttribute("role", "button");
      cover.setAttribute("aria-label", translate("Spoiler|Спойлер"));
      cover.onclick = () => cover.replaceWith(n);
      cover.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          cover.click();
        }
      };
      return cover;
    }
    const wrap = el("span", "veil");
    wrap.style.display = "block";
    wrap.tabIndex = 0;
    wrap.setAttribute("role", "button");
    wrap.setAttribute(
      "aria-label",
      translate("Reveal spoiler|Показать спойлер"),
    );
    n.classList.add("spoiled");
    n.inert = true;
    wrap.append(n);
    wrap.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        wrap.click();
      }
    };
    wrap.onclick = () => {
      n.classList.remove("spoiled");
      n.inert = false;
      wrap.replaceWith(n);
    };
    return wrap;
  }
  function media(c, thumb = false, onSize) {
    const n = el("div", "media" + (thumb ? " thumb" : ""));
    if (thumb)
      n.style.width =
        ([mobile ? 64 : 85, 85, mobile ? 48 : 64, 64, 40][c.size ?? 0] || 80) +
        "px";
    const url = String(c.media?.url ?? "");
    const remote = URL.canParse(url) ? new URL(url) : null;
    const label = c.description || url || translate("Media|Медиа");
    n.title = label;
    if (
      !localOnly &&
      remote?.protocol === "https:" &&
      !remote.username &&
      !remote.password
    ) {
      // Only media fields can request images. Never interpret text as HTML.
      const img = el("img");
      img.alt = c.description || "";
      img.referrerPolicy = "no-referrer";
      img.decoding = "async";
      img.onload = () => onSize?.(img.naturalWidth, img.naturalHeight);
      img.onerror = () => {
        n.replaceChildren(
          c.description ||
            translate("Image unavailable|Изображение недоступно"),
        );
        n.classList.add("unavailable");
      };
      function load() {
        n.replaceChildren(img);
        img.src = url;
      }
      if (navigator.onLine) load();
      else {
        n.textContent = label;
        window.addEventListener("online", load, { once: true, signal });
      }
    } else n.textContent = label;
    return c.spoiler ? spoiler(n) : n;
  }
  // Match the web client's rows. Only the single item uses the full, uncropped frame.
  function gallery(items) {
    const count = items.length;
    const root = el("div", "gallery" + (count === 1 ? " one" : ""));
    if (!count) return root;
    const slots = [];
    function row(kind, length) {
      const band = el("div", "mosaic " + kind);
      root.append(band);
      for (let i = 0; i < length; i++) {
        const index = slots.length,
          slot = el("div", "slot");
        slots.push(slot);
        band.append(slot);
        slot.append(
          media(
            items[index],
            false,
            count === 1
              ? (w, h) => {
                  if (!w || !h) return;
                  const scale = Math.min(1, 600 / w, 350 / h);
                  root.style.width = Math.max(1, Math.round(w * scale)) + "px";
                  ratio(0, w + " / " + h);
                }
              : undefined,
          ),
        );
      }
    }
    if (count <= 4) row(["", "single", "pair", "triple", "quad"][count], count);
    else {
      if (count % 3 === 1) row("hero", 1);
      if (count % 3 === 2) row("pair", 2);
      row("squares", count - slots.length);
    }
    // Reserve space while images load. Multi-item galleries use fixed crops.
    const ratio = (index, value) =>
      slots[index].style.setProperty("--ratio", value);
    let width = 600;
    if (count === 1) {
      width = 240;
      ratio(0, "240 / 160");
    } else if (count === 2 || count === 3) {
      width = 516;
      if (count === 3) {
        ratio(0, "1");
        ratio(1, "198.5 / 173");
        ratio(2, "198.5 / 173");
      }
    } else if (count === 4) slots.forEach((_, i) => ratio(i, "298 / 173"));
    else if (count % 3 === 1) ratio(0, "600 / 350");
    else if (count % 3 === 0) width = 599;
    if (count % 3 === 2) {
      ratio(0, "1");
      ratio(1, "1");
    }
    root.style.width = width + "px";
    return root;
  }
  let popup, opener;
  function closeMenu(restore = false) {
    if (!popup) return;
    popup.remove();
    popup = null;
    opener.setAttribute("aria-expanded", "false");
    if (restore) opener.focus({ preventScroll: true });
    opener = null;
  }
  const controller = new AbortController();
  const { signal } = controller;
  document.addEventListener(
    "click",
    (event) => {
      const path = event.composedPath();
      if (popup && !path.includes(popup) && !path.includes(opener)) closeMenu();
    },
    { capture: true, signal },
  );
  root.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") closeMenu(true);
    },
    { signal },
  );
  frame.addEventListener(
    "scroll",
    (event) => {
      if (popup && !popup.contains(event.target)) closeMenu();
    },
    { capture: true, signal },
  );
  function menu(anchor, width) {
    closeMenu();
    const n = (popup = el("div", "dropdown"));
    opener = anchor;
    anchor.setAttribute("aria-expanded", "true");
    if (width) n.style.width = Math.min(width, frame.clientWidth - 16) + "px";
    const r = anchor.getBoundingClientRect();
    frame.append(n);
    const position = () => {
      if (!n.isConnected) return;
      const bounds = frame.getBoundingClientRect();
      if (root.host.closest(".tile")) {
        const scale = bounds.width / frame.offsetWidth;
        const bottom = (r.bottom - bounds.top) / scale;
        const top = (r.top - bounds.top) / scale;
        const below = frame.clientHeight - bottom - 8;
        const up = n.scrollHeight > below && top > below;
        frame.style.position = "relative";
        n.style.position = "absolute";
        n.style.left =
          Math.max(
            0,
            Math.min(
              frame.clientWidth - n.offsetWidth,
              (r.left - bounds.left) / scale,
            ),
          ) + "px";
        n.style.maxHeight =
          Math.max(40, Math.min(350, up ? top - 8 : below)) + "px";
        n.style.top =
          frame.scrollTop + (up ? top - n.offsetHeight - 4 : bottom + 4) + "px";
        return;
      }
      n.style.left =
        Math.max(
          bounds.left + 8,
          Math.min(bounds.right - n.offsetWidth - 8, r.left),
        ) + "px";
      const below = bounds.bottom - r.bottom - 12,
        above = r.top - bounds.top - 12;
      const up = n.scrollHeight > below && above > below;
      n.style.maxHeight =
        Math.max(40, Math.min(350, up ? above : below)) + "px";
      n.style.top = (up ? r.top - n.offsetHeight - 8 : r.bottom + 8) + "px";
    };
    queueMicrotask(position);

    return n;
  }
  const users = ["@Alex", "@Mira", translate("@Sasha|@Саша")],
    roles = [
      "@Admin",
      translate("@Moderator|@Модератор"),
      translate("@Player|@Игрок"),
    ];
  const channelExamples = [
    [0, translate("# general|# общий")],
    [0, translate("# events|# события")],
    [1, translate("Direct messages|Личные сообщения")],
    [2, translate("🔊 Voice|🔊 Голосовой")],
    [3, translate("Group chat|Групповой чат")],
    [4, translate("Category|Категория")],
    [5, translate("# news|# новости")],
    [10, translate("Announcements|Ветка объявлений")],
    [11, translate("Discussion|Обсуждение")],
    [12, translate("Team|Команда")],
    [13, translate("Stage|Трибуна")],
    [14, translate("Directory|Каталог")],
    [15, translate("Forum|Форум")],
    [16, translate("Media|Медиа")],
  ];
  function colorPicker(c) {
    let value = c.default == null ? null : color(c.default);
    const field = el("div", "colorField"),
      button = btn("", "colorButton"),
      chip = el("span", "swatch"),
      label = el("span");
    const clear = btn("×", "clearColor", () => {
      value = null;
      draw();
      button.focus();
    });
    button.setAttribute("aria-expanded", "false");
    clear.setAttribute("aria-label", translate("Clear color|Очистить цвет"));
    button.append(chip, label, icon(18, "M3 8l9 9 9-9"));
    field.append(button, clear);
    function draw() {
      label.textContent =
        value?.toUpperCase() ?? translate("Select a color|Выберите цвет");
      chip.style.backgroundColor = value ?? "";
      clear.hidden = c.required !== false || !value;
      if (value) field.closest(".field")?.classList.remove("invalid");
    }
    draw();
    button.validate = () => {
      const ok = c.required === false || !!value;
      field.closest(".field").classList.toggle("invalid", !ok);
      return ok;
    };
    button.onclick = () => {
      if (opener === button) return closeMenu();
      const panel = menu(button, 254),
        square = el("div", "spectrum"),
        cursor = el("span"),
        hue = el("input", "hue");
      panel.classList.add("palette");
      hue.type = "range";
      hue.min = 0;
      hue.max = 360;
      hue.step = "any";
      hue.setAttribute("aria-label", translate("Hue|Оттенок"));
      const hex = el("label", "hex", "#"),
        input = el("input");
      input.type = "text";
      input.pattern = "[a-fA-F0-9]{6}";
      input.placeholder = "RRGGBB";
      input.setAttribute("aria-label", "HEX");
      hex.append(input);
      square.append(cursor);
      panel.append(square, hue, hex);
      let h = 0,
        s = 1,
        v = 1;
      function position() {
        square.style.setProperty("--hue", "hsl(" + h + " 100% 50%)");
        cursor.style.left = s * 100 + "%";
        cursor.style.top = (1 - v) * 100 + "%";
        hue.value = h;
      }
      function fromHex(rgb) {
        const [r, g, b] = rgb.match(/../g).map((x) => parseInt(x, 16) / 255);
        v = Math.max(r, g, b);
        const delta = v - Math.min(r, g, b);
        s = v ? delta / v : 0;
        if (delta)
          h =
            (360 +
              60 *
                (v === r
                  ? (g - b) / delta
                  : v === g
                    ? 2 + (b - r) / delta
                    : 4 + (r - g) / delta)) %
            360;
        position();
      }
      function update() {
        const channel = (n) => {
          const k = (n + h / 60) % 6;
          return Math.round(
            255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))),
          )
            .toString(16)
            .padStart(2, "0");
        };
        input.value = channel(5) + channel(3) + channel(1);
        value = "#" + input.value;
        position();
        draw();
      }
      input.value = value?.slice(1) ?? "";
      fromHex(input.value || "5865f2");
      input.oninput = () => {
        input.value = input.value.replace(/^#/, "");
        if (input.value.length === 6 && input.validity.valid) {
          value = "#" + input.value;
          fromHex(input.value);
          draw();
        }
      };
      input.onkeydown = (e) => {
        if (e.key === "Enter" && input.validity.valid) closeMenu(true);
      };
      hue.oninput = () => {
        h = Number(hue.value);
        update();
      };
      function pick(e) {
        const rect = square.getBoundingClientRect(),
          clamp = (n) => Math.min(1, Math.max(0, n));
        s = clamp((e.clientX - rect.left) / rect.width);
        v = 1 - clamp((e.clientY - rect.top) / rect.height);
        update();
      }
      square.onpointerdown = (e) => {
        square.setPointerCapture(e.pointerId);
        pick(e);
      };
      square.onpointermove = (e) => {
        if (square.hasPointerCapture(e.pointerId)) pick(e);
      };
      queueMicrotask(() => input.focus({ preventScroll: true }));
    };
    return field;
  }
  function select(c) {
    const channels = channelExamples
      .filter(([type]) =>
        c.channel_types?.length
          ? Array.isArray(c.channel_types) && c.channel_types.includes(type)
          : type === 0 || type === 2,
      )
      .map(([, label]) => label);
    let options =
      c.type === 3
        ? c.options || []
        : { 5: users, 6: roles, 7: [...users, ...roles], 8: channels }[
            c.type
          ].map((label) => ({ label }));
    if (Array.isArray(c.default_values))
      options = [
        ...c.default_values.map((x) => ({
          label: (x.type === "channel" ? "#" : "@") + x.id,
          default: true,
        })),
        ...options,
      ];
    let selected = new Set(options.filter((x) => x.default));
    const b = btn("", "select");
    b.validate = () =>
      b.disabled ||
      selected.size >= (c.required === false ? 0 : (c.min_values ?? 1));
    if (c.type === 3 && c.custom_id) b.dataset.select = c.custom_id;
    b.disabled = !!c.disabled;
    const draw = () => {
      b.replaceChildren();
      if (selected.size) {
        for (const option of selected) {
          if (b.hasChildNodes()) b.append(", ");
          appendLabel(b, option);
        }
        return;
      }
      richText(
        b,
        c.placeholder ||
          (!data.flags ? translate("Choose an option|Выберите нужное") : "") ||
          {
            5: translate("Select a user|Выберите участника"),
            6: translate("Select a role|Выберите роль"),
            7: translate("Users and roles|Участники и роли"),
            8: translate("Select a channel|Выберите канал"),
          }[c.type] ||
          translate("Select an option|Выберите вариант"),
      );
    };
    draw();
    b.onclick = () => {
      if (opener === b) return closeMenu();
      const n = menu(b, b.offsetWidth);
      if (c.type !== 3)
        n.append(
          el("div", "sub", translate("Sample data|Демонстрационные данные")),
        );
      const connect = b.hasAttribute("data-connect");
      const multi = c.type === 3 && c.max_values > 1 && !connect;
      function choose(routes) {
        const panel = menu(b, b.offsetWidth);
        panel.append(
          el(
            "div",
            "sub",
            translate("Choose one destination|Выберите один переход"),
          ),
        );
        for (const { option, target, go } of routes) {
          const action = btn("", "", () => {
            closeMenu(true);
            go();
          });
          appendLabel(action, option);
          const hint = el("div", "sub");
          hint.textContent = option.value + " → " + target;
          action.append(hint);
          panel.append(action);
        }
        panel.querySelector("button").focus({ preventScroll: true });
      }
      function commit(items) {
        closeMenu(true);
        if (c.type === 3 && items.length)
          b.dispatchEvent(
            new CustomEvent("dc-select", {
              bubbles: true,
              detail: { select: c, options: items, choose },
            }),
          );
      }
      const confirm =
        multi &&
        btn(translate("Confirm|Подтвердить"), "chosen", () =>
          commit([...selected]),
        );
      for (const o of options) {
        const entry = btn("", selected.has(o) ? "chosen" : "", () => {
          if (connect) return commit([o]);
          if (selected.has(o) && (c.min_values === 0 || c.max_values > 1))
            selected.delete(o);
          else if ((c.max_values ?? 1) === 1) {
            selected.clear();
            selected.add(o);
          } else if (selected.size < c.max_values) selected.add(o);
          entry.classList.toggle("chosen", selected.has(o));
          draw();
          if (confirm) confirm.disabled = !b.validate();
          else if (c.type === 3 || (c.max_values ?? 1) === 1)
            commit([...selected]);
        });
        appendLabel(entry, o);
        if (connect) {
          const hint = el("div", "sub");
          hint.textContent = o.value + " ●";
          entry.append(hint);
        }
        if (o.description) entry.append(el("div", "sub", o.description));
        n.append(entry);
      }
      if (confirm) {
        confirm.disabled = !b.validate();
        n.append(confirm);
      }
      if (c.type === 3) {
        n.onkeydown = (event) => {
          if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
          event.preventDefault();
          event.stopPropagation();
          const items = [...n.querySelectorAll("button:enabled")];
          items[
            (items.indexOf(event.target) +
              (event.key === "ArrowUp" ? -1 : 1) +
              items.length) %
              items.length
          ]?.focus();
        };
        n.querySelector("button")?.focus({ preventScroll: true });
      }
    };
    return b;
  }
  function stack(list, cls = "") {
    let n = el("div", "stack " + cls);
    for (const c of list || []) n.append(component(c));
    return n;
  }
  function icon(size, d, cls = "") {
    const ns = "http://www.w3.org/2000/svg",
      svg = document.createElementNS(ns, "svg"),
      path = document.createElementNS(ns, "path");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("width", size);
    svg.setAttribute("height", size);
    svg.setAttribute("class", cls);
    path.setAttribute("d", d);
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
    return svg;
  }
  let nextFold = 0;
  function fold(item) {
    const root = el("div", "fold"),
      trigger = btn("", "trigger"),
      caption = el("span", "triggerText");
    caption.append(el("span", "triggerLabel", item.label));
    if (item.description) caption.append(el("span", "sub", item.description));
    trigger.append(caption, icon(18, "M4 9l8 8 8-8", "chevron"));
    const panel = el("div", "panel"),
      clip = el("div", "panelClip");
    trigger.id = "fold-" + ++nextFold;
    panel.id = trigger.id + "-panel";
    trigger.setAttribute("aria-controls", panel.id);
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-labelledby", trigger.id);
    clip.append(stack(item.components, "panelContent"));
    panel.append(clip);
    const expand = (open) => {
      trigger.setAttribute("aria-expanded", String(open));
      panel.inert = !open;
    };
    expand(!!item.expanded);
    trigger.onclick = () => {
      expand(panel.inert);
      sizeSections();
    };
    root.append(trigger, panel);
    return root;
  }
  function overflow(groups) {
    const b = btn("", "overflow", (e) => {
      if (opener === b) return closeMenu();
      const pop = menu(b);
      pop.classList.add("actions");
      pop.setAttribute("role", "menu");
      pop.setAttribute(
        "aria-label",
        translate("More actions|Дополнительные действия"),
      );
      for (const g of groups) {
        const group = el("div", "menuGroup");
        group.setAttribute("role", "group");
        if (g.label) {
          group.append(el("div", "groupLabel", g.label));
          group.setAttribute("aria-label", g.label);
        }
        for (const a of g.components) group.append(component(a));
        pop.append(group);
      }
      const items = [...pop.querySelectorAll("button:enabled")];
      if (e.detail === 0) items[0]?.focus({ preventScroll: true });
      pop.onkeydown = (event) => {
        if (event.key === "Tab") return closeMenu(true);
        if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
        event.preventDefault();
        const index = items.indexOf(root.activeElement);
        items[
          (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) %
            items.length
        ]?.focus();
      };
    });
    const dots = icon(16, "M4 12h0M12 12h0M20 12h0");
    dots.firstChild.setAttribute("stroke-width", "4");
    b.append(dots);
    b.setAttribute(
      "aria-label",
      translate("More actions|Дополнительные действия"),
    );
    b.setAttribute("aria-haspopup", "menu");
    b.setAttribute("aria-expanded", "false");
    return b;
  }
  function action(c) {
    const caption = el("span"),
      link = c.style === 3;
    appendLabel(caption, c);
    const target = link
      ? c.url || translate("Missing URL|Укажите url")
      : c.custom_id || translate("Missing custom_id|Укажите custom_id");
    const b = btn("", c.style === 2 ? "danger" : "", () => {
      closeMenu(true);
      frame.querySelector(".actionResult")?.remove();
      const toast = el(
        "div",
        "actionResult",
        (link
          ? translate("Link · |Ссылка · ")
          : translate("Action · |Действие · ")) + target,
      );
      toast.setAttribute("role", "status");
      frame.append(toast);
      setTimeout(() => {
        toast.remove();
      }, 4000);
    });
    b.setAttribute("role", "menuitem");
    b.disabled = !!c.disabled;
    b.title = target;
    if (c.description) caption.append(el("span", "sub", c.description));
    b.append(caption);
    if (link) b.append(icon(20, "M8 6h10v10M18 6 6 18", "menuArrow"));
    return b;
  }
  function textInput(c) {
    const multiline = c.style === 2,
      input = el(multiline ? "textarea" : "input");
    if (multiline) input.rows = 3;
    else input.type = "text";
    input.placeholder = c.placeholder || "";
    input.value = c.value || "";
    input.required = c.required !== false;
    input.minLength = Math.max(0, c.min_length || 0);
    input.maxLength = Math.max(1, c.max_length || 4000);
    return input;
  }
  function attachInput(field, input, title) {
    const error = el("span", "fieldError"),
      hint = el("em", "fieldError");
    title.append(hint);
    field.append(error);
    input.validate = () => {
      const len = input.value.length,
        min = input.minLength,
        max = input.maxLength;
      const empty = !len && input.required,
        tooLong = len > max,
        tooShort = len > 0 && len < min;
      const invalid = empty || tooLong || tooShort;
      input.setAttribute("aria-invalid", String(invalid));
      field.classList.toggle("invalid", invalid);
      hint.textContent = !invalid
        ? ""
        : empty
          ? translate(" Required field.| Обязательное поле.")
          : translate(" Length must be | Допустимая длина ") +
            min +
            "–" +
            max +
            ".";
      error.textContent = tooLong
        ? translate("Too long|Слишком длинное значение")
        : tooShort
          ? translate("Too short|Слишком короткое значение")
          : "";
      return !invalid;
    };
    input.oninput = () => {
      if (input.tagName === "TEXTAREA") {
        input.style.height = "90px";
        input.style.height = Math.min(300, input.scrollHeight + 2) + "px";
      }
      input.validate();
    };
    if (input.value) input.validate();
  }
  function component(c) {
    let n;
    switch (c.type) {
      case 1: {
        n = el("div", "row");
        const children = el("div", "children");
        for (const item of c.components) children.append(component(item));
        n.append(children);
        break;
      }
      case 2: {
        n = btn("", "button s" + c.style);
        n.disabled = !!c.disabled;
        if (c.custom_id) n.dataset.action = c.custom_id;
        n.title = c.url || c.custom_id || "";
        const contents = el("div", "contents"),
          content = el("div", "content");
        const label = el("div", "label");
        appendLabel(label, c);
        if (c.label == null && c.style === 6) label.append("◆ Premium");
        content.append(label);
        if (c.style === 5)
          content.append(
            icon(
              16,
              "M11 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6 M16 2h6v6M22 2l-6 6",
              "launchIcon",
            ),
          );
        contents.append(content);
        n.append(contents);
        break;
      }
      case 3:
      case 5:
      case 6:
      case 7:
      case 8:
        n = select(c);
        break;
      case 4:
        n = textInput(c);
        break;
      case 9: {
        n = el("div", "section");
        const children = el("div", "children"),
          texts = el("div", "textChildren");
        if (c.accessory) {
          const accessory = el("div", "accessory");
          accessory.append(component(c.accessory));
          children.append(accessory);
        }
        for (const t of c.components) texts.append(component(t));
        children.append(texts, el("div", "sizer"));
        n.append(children);
        break;
      }
      case 10:
        n = markdown(c.content);
        break;
      case 11:
        return media(c, true);
      case 12:
        n = gallery(c.items);
        break;
      case 13: {
        n = el("div", "file");
        const info = el("div", "", c.file.url.replace("attachment://", ""));
        const meta = el("small", "", translate("Attachment|Вложение"));

        info.append(meta);
        n.append(info);
        break;
      }
      case 14:
        n = el(
          "div",
          "divider" +
            (c.divider !== false ? " line" : "") +
            (c.spacing === 2 ? " large" : ""),
        );
        break;
      case 17:
        n = stack(c.components, "box container");
        if (c.accent_color != null) {
          n.classList.add("accent");
          n.style.setProperty("--accent", color(c.accent_color));
        }
        break;
      case 18: {
        n = el("div", "field stack");
        const title = el("strong", "", c.label);
        if (
          c.component &&
          c.component.required !== false &&
          c.component.type !== 23
        )
          title.append(el("span", "required", " *"));
        n.append(title);
        if (c.description) n.append(el("div", "sub", c.description));
        if (c.component) {
          const control = component(c.component);
          (control.querySelector(".colorButton") || control).setAttribute(
            "aria-label",
            c.label || "",
          );
          n.append(control);
          if (c.component.type === 4) attachInput(n, control, title);
          if (c.component.type === 23) {
            n.classList.add("singleCheck");
            const input = control.querySelector("input");
            input.setAttribute("aria-label", c.label);
            title.onclick = () => input.click();
          }
        }
        break;
      }
      case 19:
        n = el("input");
        n.type = "file";
        n.validate = () =>
          n.files.length >= (c.required === false ? 0 : (c.min_values ?? 1)) &&
          n.files.length <= (c.max_values ?? 1);
        n.multiple = c.max_values > 1;
        if (Array.isArray(c.file_types))
          n.accept = c.file_types
            .map((x) => (String(x).startsWith(".") ? x : x + "/*"))
            .join(",");
        break;
      case 21:
      case 22:
      case 23: {
        n = el("div", "stack");
        if (c.type !== 23) {
          n.tabIndex = -1;
          n.validate = () =>
            n.querySelectorAll(":checked").length >=
            (c.required === false ? 0 : (c.min_values ?? 1));
        }
        for (const o of c.options || [c]) {
          const row = el("label", "choice"),
            input = el("input");
          input.type = c.type === 21 ? "radio" : "checkbox";
          input.name = c.custom_id;
          input.checked = !!o.default;
          const caption = el("div", "", o.label);
          if (o.description) caption.append(el("div", "sub", o.description));
          row.append(input, caption);
          n.append(row);
          if (c.type === 22)
            input.onchange = () => {
              if (n.querySelectorAll(":checked").length > c.max_values)
                input.checked = false;
            };
        }
        break;
      }
      case 24:
        n = el("div", "folds");
        for (const i of c.items) n.append(fold(i));
        break;
      case 25:
        n = overflow(c.groups);
        break;
      case 26:
        n = action(c);
        break;
      case 28:
        n = colorPicker(c);
        break;
      default:
        n = el("span", "sub", "…");
    }
    return c.spoiler ? spoiler(n) : n;
  }
  function sizeSections() {
    const sections = [...frame.querySelectorAll(".section .children")];
    for (const node of sections) node.classList.add("measure");
    const widths = sections.map((node) =>
      Math.ceil(node.getBoundingClientRect().width),
    );
    sections.forEach((node, i) => {
      node.classList.remove("measure");
      node.querySelector(".sizer").style.width = widths[i] + "px";
    });
  }
  function draw() {
    const main = el("main");
    frame.append(main);

    const modal = !data.flags;
    if (modal) {
      const backdrop = el("div", "backdrop"),
        box = el("div", "modal"),
        end = el("div", "end");
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-label", data.title);
      const reset = () => {
        if (
          !frame.dispatchEvent(
            new CustomEvent("dc-cancel", { bubbles: true, cancelable: true }),
          )
        )
          return;
        closeMenu();
        frame.replaceChildren();
        draw();
      };
      const header = el("div", "modalHeader"),
        close = btn("", "modalClose", reset);
      close.setAttribute("aria-label", translate("Close|Закрыть"));
      close.append(icon(24, "M5 5l14 14M19 5 5 19"));
      header.append(
        el("span", "appIcon", "C"),
        el("h2", "", data.title),
        close,
      );

      const body = el("div", "modalBody"),
        notice = el("div", "notice"),
        note = el("div");
      note.append(
        translate(
          "This form will be received by |Эта форма будет получена приложением ",
        ),
        el("strong", "", "Component"),
        translate(
          ". Do not share passwords or other sensitive information.|. Не указывайте свои пароли и прочую конфиденциальную информацию.",
        ),
      );
      notice.append(icon(16, "M12 3 2 21h20ZM12 10v4M12 17v.2"), note);
      body.append(notice, stack(data.components, "modalFields"));
      end.append(
        btn(translate("Cancel|Отмена"), "ghost", reset),
        btn(translate("Submit|Отправить"), "primary", () => {
          const invalid = [...body.querySelectorAll("*")].filter(
            (n) => n.validate && !n.validate(),
          );
          if (invalid.length) {
            invalid[0].focus();
            return;
          }
          if (
            !frame.dispatchEvent(
              new CustomEvent("dc-submit", { bubbles: true, cancelable: true }),
            )
          )
            return;
          end.replaceChildren(
            el(
              "div",
              "sub",
              translate(
                "Preview only. No data sent.|Демо · данные не отправлены",
              ),
            ),
          );
        }),
      );
      box.append(header, body, end);
      backdrop.append(box);
      main.append(backdrop);
    } else {
      const list = el("ol", "scrollerInner"),
        item = el("li", "messageListItem");
      const message = el("div", "message cozyMessage groupStart wrapper cozy"),
        body = el("div", "contents");
      const header = el("h3", "header"),
        author = el("span", "headerText"),
        badge = el("span", "botTag");
      badge.append(el("span", "botText", translate("APP|БОТ")));
      author.append(el("span", "username", "Component"), badge);
      const stamp = el("span", "timestamp");
      stamp.append(
        el(
          "time",
          "",
          new Date().toLocaleTimeString(document.documentElement.lang, {
            hour: "2-digit",
            minute: "2-digit",
          }),
        ),
      );
      header.append(author, stamp);
      body.append(el("div", "avatar", "C"), header);
      const accessories = el("div", "accessories"),
        wrapper = el("div");
      wrapper.append(stack(data.components, "components"));
      accessories.append(wrapper);
      message.append(body, accessories);
      item.append(message);
      list.append(item);
      main.append(list);
    }
    sizeSections();
  }
  draw();
  const observer = new ResizeObserver(() => {
    closeMenu();
    sizeSections();
  });
  observer.observe(frame);
  document.fonts.ready.then(() => {
    if (!signal.aborted) sizeSections();
  });
  return () => {
    controller.abort();
    observer.disconnect();
    clearInterval(relativeClock);
  };
}
