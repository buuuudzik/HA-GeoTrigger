// Keep the original select as the value and change-event source.
export function customSelect(select) {
  const label = select.labels[0];
  const options = [...select.options];
  if (!options.length || !HTMLElement.prototype.showPopover) return;
  const trigger = document.createElement("button");
  const list = document.createElement("div");
  trigger.type = "button";
  trigger.id = select.id + "-button";
  trigger.className = "choice";
  trigger.setAttribute("role", "combobox");
  trigger.setAttribute("aria-expanded", "false");
  label.id = select.id + "-label";
  label.htmlFor = trigger.id;
  trigger.setAttribute("aria-labelledby", label.id);
  list.id = select.id + "-list";
  list.className = "choices";
  list.popover = "auto";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-labelledby", label.id);
  trigger.setAttribute("aria-controls", list.id);
  select.hidden = true;
  select.after(trigger, list);
  let active = select.selectedIndex;
  const items = options.map((option, i) => {
    const item = document.createElement("div");
    item.id = list.id + "-" + i;
    item.setAttribute("role", "option");
    item.textContent = option.text;
    item.onclick = () => choose(i);
    list.append(item);
    return item;
  });
  function sync() {
    trigger.textContent = trigger.title = options[select.selectedIndex].text;
    items.forEach((item, i) =>
      item.setAttribute("aria-selected", String(i === select.selectedIndex)),
    );
  }
  function focusItem(i) {
    active = (i + items.length) % items.length;
    items.forEach((item, index) =>
      item.classList.toggle("highlight", index === active),
    );
    trigger.setAttribute("aria-activedescendant", items[active].id);
    items[active].scrollIntoView({ block: "nearest" });
  }
  function choose(i) {
    list.hidePopover();
    if (i !== select.selectedIndex) {
      select.selectedIndex = i;
      sync();
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    document.getElementById(trigger.id)?.focus({ preventScroll: true });
  }
  function position() {
    const rect = trigger.getBoundingClientRect();
    const below = innerHeight - rect.bottom;
    const above = below < 240 && rect.top > below;
    Object.assign(list.style, {
      width: rect.width + "px",
      left: rect.left + "px",
      top: above ? "auto" : rect.bottom + 5 + "px",
      bottom: above ? innerHeight - rect.top + 5 + "px" : "auto",
      maxHeight:
        Math.max(0, Math.min(300, (above ? rect.top : below) - 14)) + "px",
    });
  }
  list.onbeforetoggle = ({ newState }) => {
    const open = newState === "open";
    trigger.setAttribute("aria-expanded", String(open));
    if (open) {
      position();
      window.addEventListener("resize", position);
      window.addEventListener("scroll", position);
    } else {
      trigger.removeAttribute("aria-activedescendant");
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position);
    }
  };
  function open() {
    list.showPopover();
    focusItem(select.selectedIndex);
  }
  trigger.popoverTargetElement = list;
  list.ontoggle = ({ newState }) => {
    if (newState === "open" && !trigger.hasAttribute("aria-activedescendant"))
      focusItem(select.selectedIndex);
  };
  trigger.onkeydown = (event) => {
    const key = event.key;
    if (key === "Tab") return list.hidePopover();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const search = key.length === 1 && key !== " ";
    if (
      !search &&
      !["ArrowDown", "ArrowUp", "Home", "End", "Enter", " "].includes(key)
    )
      return;
    event.preventDefault();
    const expanded = list.matches(":popover-open");
    if (!expanded) open();
    if (key === "Enter" || key === " ") {
      if (expanded) choose(active);
    } else if (search) {
      for (let i = 1; i <= options.length; i++) {
        const index = (active + i) % options.length;
        if (options[index].text.toLowerCase().startsWith(key.toLowerCase())) {
          focusItem(index);
          break;
        }
      }
    } else if (key === "Home" || key === "End")
      focusItem(key === "Home" ? 0 : items.length - 1);
    else focusItem(active + (key === "ArrowDown" ? 1 : -1));
  };
  sync();
}
