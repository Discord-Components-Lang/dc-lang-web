import { codeBlock } from "./code";
import schema from "../../dc-lang-rust/crates/core/schema.json";
import rust from "../examples/welcome.rs";
import python from "./welcome.py";
import java from "./Welcome.java";

export function guide(root, t, openCases, open, ask, notice) {
  root.replaceChildren();
  function add(tag, txt, parent = root) {
    const n = document.createElement(tag);
    n.textContent = txt;
    parent.append(n);
    return n;
  }
  const sidebar = add("aside", "");
  const book = add("div", ""),
    chapters = [];
  const ids = [
    "start",
    "language",
    "modules",
    "components",
    "diagnostics",
    "examples",
    "rust",
    "python-java",
  ];
  const current = location.hash.split("/")[1];
  let article;
  const para = (s) => add("p", t(s), article);
  const code = (s, lang = "dc", parent = article) =>
    codeBlock(parent, s, lang, t, ask, notice);
  function topic(s) {
    const id = ids[chapters.length];
    const link = add("a", t(s), sidebar);
    link.href = "#docs/" + id;
    article = add("article", "", book);
    article.hidden = id !== (ids.includes(current) ? current : "start");
    if (!article.hidden) link.setAttribute("aria-current", "page");
    add("h1", t(s), article);
    chapters.push({ link, article });
  }
  topic("First message|Первое сообщение");
  para(
    'Open Welcome and change the default in name: String = "Ada". Remove the default to see $name. Set show to false to hide the Join button.|Откройте Welcome и измените значение в name: String = "Ada". Уберите значение по умолчанию, чтобы увидеть $name. Задайте show равным false, чтобы скрыть кнопку Join.',
  );
  const example = (name) => {
    const b = add("button", t("Open |Открыть ") + name + ".dc", article);
    b.onclick = () => open(name);
  };
  code(openCases[0].source);
  example("Welcome");
  para(
    "Edits render automatically. Choose a component above the preview. Drag the divider to resize or double-click to reset. Open the clipboard at the bottom of the editor. Choose .dc for the source, .json for the payload or .png for the preview, then select Copy or Download. Click the filename to search or create files. Edits are saved in this browser every 10 seconds. Clearing site data removes these files.|Правки применяются автоматически. Выберите компонент над превью. Перетащите границу между панелями или дважды нажмите на неё для сброса. Нажмите значок буфера обмена внизу редактора. Выберите .dc для исходника, .json для результата или .png для снимка превью. Нажмите «Копировать» или «Скачать». Нажмите на имя файла для поиска или создания файла. Правки сохраняются в браузере каждые 10 секунд. Очистка данных сайта удалит файлы.",
  );
  para(
    "After the initial load you can edit offline. The browser runs Rust via WebAssembly without a token. The preview automatically loads thumbnails and gallery images from the HTTPS addresses in your template. PNG export requires these hosts to allow cross-origin access (CORS).|После загрузки можно редактировать шаблоны без сети. Браузер запускает Rust через WebAssembly без токена. Превью автоматически загружает миниатюры и картинки галереи по HTTPS-ссылкам из шаблона. Для экспорта в PNG серверы изображений должны разрешать доступ через CORS.",
  );
  para(
    "Use Ctrl+Space for context-aware suggestions. Hover over a component for an example and its parameters. The toolbar emoji picker copies and inserts an emoji at the cursor. In Blocks, click the smiley next to a button or menu item to set its emoji. Paste a Discord emoji code into the search field or sign in to browse server emoji.|Ctrl+Пробел открывает контекстные подсказки. Наведите курсор на компонент, чтобы увидеть пример и параметры. Смайлик на панели копирует эмодзи и вставляет его в позицию курсора. В режиме «Блоки» нажмите смайлик рядом с текстом кнопки или пункта меню. Вставьте код эмодзи Discord в поиск или войдите через Discord, чтобы выбрать эмодзи сервера.",
  );
  if (DISCORD_CONFIG)
    para(
      "Invite the bot in Settings. Under the preview choose a channel or paste a Discord message link. Done saves the destination for this component. Send and Edit apply immediately to the selected message. You need Manage Server. Only the rendered payload is shared with Supabase and Discord.|Пригласите бота в настройках. Под превью выберите канал или вставьте ссылку на сообщение Discord. Кнопка «Готово» сохраняет привязку компонента. «Отправить» и «Редактировать» срабатывают сразу для выбранного сообщения. Требуется право управления сервером. В Supabase и Discord передаётся готовое сообщение.",
    );
  topic("Language|Язык");
  para(
    "A file can contain only constants, structs or components. Use PascalCase for templates and structs, UPPER_CASE for constants and snake_case for parameters and fields. Names are case-sensitive. Put // comments after code. Braces define nesting.|Файл может содержать только константы, структуры или компоненты. Имена шаблонов и структур пишите в PascalCase, константы в UPPER_CASE, параметры и поля в snake_case. Регистр важен. Комментарий // ставьте после кода. Вложенность задают фигурные скобки.",
  );
  para(
    "Bind a JSON object by name. String, Bool, Int and Float take strings, booleans and numbers. List<T> takes an array and a struct takes an object. Omit optional keys to apply defaults in declaration order. Constants are local to the file.|Передайте JSON-объект с ключами по именам параметров. String принимает строку, Bool логическое значение, Int и Float числа. Для List<T> нужен массив, для struct объект. Пропущенные параметры получают значения по умолчанию в порядке объявления. Константы видны в пределах файла.",
  );
  para(
    "Interpolate $name or ${player.name} inside strings. Use if and else for branches. In for index, reward in player.rewards the index starts at zero. An else block after the loop handles an empty list. See Rewards in Shared examples.|Внутри строки подставляйте $name или ${player.name}. Ветви задаются через if и else. В цикле for index, reward in player.rewards индекс начинается с нуля. Блок else после цикла обрабатывает пустой список. См. Rewards в разделе «Общие примеры».",
  );
  topic("Modules|Модули");
  para("Create shared.dc and main.dc using the file menu. In main.dc press Ctrl+Space in the path or import list. F12 opens a declaration. Only direct const, struct and component declarations can be imported. Files persist locally in the browser.|В меню файлов создайте shared.dc и main.dc. В main.dc нажмите Ctrl+Пробел в пути или списке импорта. F12 открывает объявление. Доступны только собственные const, struct и component файла. Исходники сохраняются локально в браузере.");
  code('const BRAND = "DC"\nstruct Player { name: String }\ncomponent Greeting(player: Player) { text("$BRAND ${player.name}") }');
  code('import { BRAND, Player, Greeting } from "./shared.dc"\nmessage Main(player: Player) { text(BRAND) Greeting(player) }');
  topic("Components|Компоненты");
  para(
    "A component inserts message elements wherever you call it. Pass values explicitly. Calls may nest without recursion. Press F12 on a call to find its declaration. Only messages and modals appear in the preview selector. Component calls are unavailable in modals.|Вызов component вставляет элементы сообщения. Передавайте значения через параметры. Вызовы могут быть вложенными, рекурсия запрещена. Нажмите F12 на вызове для перехода к объявлению. В списке превью доступны только сообщения и формы. В формах вызывать component нельзя.",
  );
  code(
    'component Greeting(who: String) { text("Hi $who") }\nmessage Welcome {\n    Greeting(who="Ada")\n    Greeting(who="Lin")\n}',
  );
  para(
    "Put text inside a message. Group content with container and add a color with hex. Place up to five buttons or a single select in action_row. The first button argument is its label, the second is the custom_id sent to your handler. A link takes a URL instead.|Добавьте text в message. Сгруппируйте содержимое в container и задайте цвет через hex. В action_row поместите до пяти кнопок или один список выбора. Первый аргумент кнопки задаёт подпись, второй передаёт custom_id обработчику. У link вторым идёт URL.",
  );
  code(
    'message Panel() {\n    container(color=hex("#5865F2")) {\n        text("Choose an action")\n        action_row { primary("Start", "start") }\n    }\n}',
  );
  para(
    "A modal has 1–5 top-level components. Wrap one input in each label. Use short for a single line or paragraph for long text. Fixed title and custom_id headers stay out of the input object. Messages carry flags 32768 and allow up to 40 components.|В форме от одного до пяти компонентов верхнего уровня. В каждый label вложите одно поле. Для одной строки используйте short, для длинного текста paragraph. Фиксированные title и custom_id формы не входят в параметры JSON. Сообщения получают flags 32768 и содержат до 40 компонентов.",
  );
  para(
    "Expand a schema entry to see available fields and children. Fields depend on style and context. Use the listed style names in place of button and text_input.|Раскройте элемент схемы, чтобы увидеть поля и дочерние элементы. Набор полей зависит от стиля и контекста. Вместо button и text_input пишите имена стилей из списка.",
  );
  const aliases = { button: schema.buttons, text_input: schema.inputs };
  const catalog = add("div", "", article);
  catalog.className = "catalog";
  for (const [name, c] of Object.entries(schema.components)) {
    const d = add("details", "", catalog);
    add("summary", aliases[name]?.join(", ") || name, d);
    if (c.fields.length)
      add("p", t("Fields · |Поля · ") + c.fields.join(", "), d);
    if (c.children.length)
      add(
        "p",
        t("Children · |Внутри · ") +
          c.children.flatMap((n) => aliases[n] || [n]).join(", "),
        d,
      );
  }
  topic("Diagnostics|Диагностика");
  para(
    "Click a diagnostic to focus the source. DC001 marks an invalid token, DC002 a syntax error and DC003 a validation failure. Only .dc can be copied or downloaded while there are errors.|Нажмите на ошибку для перехода к коду. DC001 означает неверную лексему, DC002 ошибку синтаксиса, DC003 ошибку проверки. При ошибке можно скопировать или скачать только .dc.",
  );
  topic("Shared examples|Общие примеры");
  para(
    "These are the original templates and inputs for the Rust API. The editor uses inline defaults for Welcome and a list of strings in Rewards to reproduce the same results. Generated component IDs can differ. Keep custom_id unchanged.|Здесь приведены исходные шаблоны и параметры для Rust API. Для того же результата в редакторе Welcome задаёт имя по умолчанию, а Rewards использует список строк. Сгенерированные ID компонентов могут различаться. Значения custom_id сохраняются точно.",
  );
  for (const s of openCases) {
    add("h3", s.name + ".dc", article);
    code(s.source);
    add("h4", t("Input|Вход"), article);
    code(s.input, "json");
    const d = add("details", "", article);
    add("summary", t("Expected JSON|Эталонный JSON"), d);
    code(JSON.stringify(JSON.parse(s.expected), null, 2), "json", d);
    example(s.name);
  }
  topic("Rust");
  para(
    "Run from dc-lang-web with dc-lang-rust checked out alongside it. Compile the source once and reuse the program with different arguments.|Запускайте из dc-lang-web с соседним каталогом dc-lang-rust. Скомпилируйте шаблон один раз и вызывайте render с разными параметрами.",
  );
  code(rust, "rust");
  code("cargo run --example welcome", "bash");
  topic("Python & Java");
  para(
    "The checked-out SDK repositories contain plans only. Build the dc-lang-web command with cargo build. These examples launch that local Rust process, write UTF-8 JSON to stdin and read stdout on success. Errors go to stderr with a nonzero exit code.|В текущих репозиториях SDK есть только планы. Соберите утилиту dc-lang-web командой cargo build. Примеры запускают локальный процесс Rust, записывают JSON в UTF-8 в stdin и читают stdout при успехе. Ошибки идут в stderr с ненулевым кодом выхода.",
  );
  add("h3", "Python 3", article);
  code(python, "python");
  code("python3 docs/welcome.py", "bash");
  add("h3", "Java 17+", article);
  code(java, "java");
  code("java docs/Welcome.java", "bash");
  const benchmark = add("a", t("Python benchmarks (RU)|Бенчмарк Python"), sidebar);
  benchmark.href = "benchmark.html";
  for (const [i, chapter] of chapters.entries()) {
    const bottom = add("footer", "", chapter.article);
    for (const n of [i - 1, i + 1])
      if (chapters[n]) {
        const a = add("a", chapters[n].link.textContent, bottom);
        a.href = chapters[n].link.href;
      }
  }
}
