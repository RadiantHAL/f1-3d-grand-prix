// Tabs, settings modal and read-only calendar for the career hub. Game logic stays in F1Game.
const root = document.getElementById("overlay-career")!;
const modal = root.querySelector(".hub-modal")!;
const grid = document.getElementById("career-calendar-grid")!;
const title = document.getElementById("career-hq-title")!;

function showTab(name: string): void {
  root.querySelectorAll<HTMLElement>("[data-hub-tab]").forEach((b) => b.classList.toggle("active", b.dataset.hubTab === name));
  root.querySelectorAll<HTMLElement>("[data-hub-pane]").forEach((p) => p.classList.toggle("hidden", p.dataset.hubPane !== name));
}

function drawCalendar(): void {
  const round = Number(/ROUND (\d+)/.exec(title.textContent ?? "")?.[1] ?? 1);
  const cells = Array.from(grid.querySelectorAll(".cal-chip.on"), (chip, i) => {
    const cell = document.createElement("div");
    cell.className = "cal-chip on" + (i + 1 === round ? " now" : i + 1 < round ? " done" : "");
    cell.innerHTML = chip.innerHTML;
    return cell;
  });
  document.getElementById("hub-calendar")!.replaceChildren(...cells);
}

root.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest("button");
  if (!btn) return;
  if (btn.dataset.hubTab) showTab(btn.dataset.hubTab);
  if (btn.hasAttribute("data-hub-settings")) modal.classList.remove("hidden");
  if (btn.hasAttribute("data-hub-close")) modal.classList.add("hidden");
  btn.blur(); // otherwise Enter would press this button as well as start the round
});

new MutationObserver(drawCalendar).observe(grid, { childList: true });
new MutationObserver(drawCalendar).observe(title, { childList: true });

// every visit (including after a race) lands on Overview
let wasHidden = true;
new MutationObserver(() => {
  const hidden = root.classList.contains("hidden");
  if (wasHidden && !hidden) {
    showTab("overview");
    modal.classList.add("hidden");
  }
  wasHidden = hidden;
}).observe(root, { attributes: true, attributeFilter: ["class"] });
