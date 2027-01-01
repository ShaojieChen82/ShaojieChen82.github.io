(() => {
  const section = document.querySelector(".hardware");
  if (!section) return;
  const tabs = section.querySelectorAll(".toggle button");
  tabs.forEach(tab => tab.addEventListener("click", () => {
    tabs.forEach(button => {
      button.setAttribute("aria-pressed", String(button === tab));
      document.getElementById(button.getAttribute("aria-controls")).hidden = button !== tab;
    });
  }));

  // Plain image links remain available on browsers without native dialogs.
  const dialog = document.createElement("dialog");
  if (!dialog.showModal) return;
  dialog.className = "hardware-zoom";
  dialog.innerHTML = '<form method="dialog"><button type="submit" autofocus>Close ×</button></form><img alt="">';
  const zoom = dialog.querySelector("img");
  document.body.appendChild(dialog);
  section.querySelectorAll("figure a").forEach(link => {
    link.addEventListener("click", event => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      zoom.alt = link.querySelector("img").alt;
      zoom.src = link.href;
      dialog.setAttribute("aria-label", zoom.alt);
      dialog.showModal();
    });
  });
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
})();
