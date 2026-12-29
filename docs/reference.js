// Bundle the IntelliJ plugin's illustrated reference with the page for offline hovers.
import { readFileSync } from "node:fs";
const project = "../dc-lang-intellij/";
const descriptions = {
  message:
    "A Components V2 message with up to 40 components, including nested items.",
  modal: "A form with one to five labels or text blocks.",
  action_row: "A row of up to five buttons or a single select.",
  string_select: "Choose from a list of predefined options.",
  short: "A single-line text field.",
  paragraph: "A multiline text field.",
  section: "Display text alongside a button or thumbnail.",
  text: "Render Discord Markdown and interpolated values.",
  thumbnail: "A small image next to section text.",
  media_gallery: "Arrange up to ten images or videos in a gallery.",
  file: "Display a file attachment.",
  separator: "Add space and an optional divider.",
  container: "Group content in a panel with an optional accent color.",
  label: "Describe a single form control.",
  file_upload: "Request files in a form.",
  radio_group: "Choose one option.",
  checkbox_group: "Choose multiple options.",
  checkbox: "A single on/off choice.",
  collapsible: "A group of expandable items.",
  overflow_menu: "Open a menu of actions.",
  menu_action_item: "An action inside a menu.",
  color_picker: "Choose a color in a form.",
  option: "An individual choice.",
  media: "One media gallery entry.",
  item: "An expandable item.",
  group: "Group actions within a menu.",
  link: "A button opening a URL.",
  premium: "A purchase button for a Discord SKU.",
};
export const reference = Object.fromEntries(
  readFileSync(project + "docs/REFERENCE.md", "utf8")
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const [name, , ru] = block.split("\n");
      const en =
        descriptions[name] ??
        (name.endsWith("_select")
          ? "Select " +
            name.replace("_select", "") +
            " entries from the server."
          : "A " + name + " button in an action row or section.");
      const params = Array.from(block.matchAll(/^- `(\w+)` — (.+)$/gm), (m) => [
        m[1],
        m[2].replaceAll("&lt;", "<").replaceAll("&gt;", ">"),
      ]);
      const image =
        "data:image/png;base64," +
        readFileSync(
          project + "src/main/resources/docs/" + name + ".png",
        ).toString("base64");
      return [name, { ru, en, params, image }];
    }),
);
