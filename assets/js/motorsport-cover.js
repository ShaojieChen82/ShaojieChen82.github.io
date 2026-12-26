/* One photograph at a time, with manual controls and no automatic transitions. */
customElements.define("c7-cover", class extends HTMLElement {
  connectedCallback() {
    const photos = [...this.querySelectorAll("figure")];
    const status = this.querySelector("[aria-live]");
    let index = 0;
    const change = step => {
      index = (index + photos.length + step) % photos.length;
      photos.forEach((photo, i) => { photo.hidden = index !== i; });
      const pad = n => String(n).padStart(2, "0");
      status.textContent = pad(index + 1) + " / " + pad(photos.length);
    };
    this.querySelectorAll("[data-step]").forEach(button => {
      button.onclick = () => change(Number(button.dataset.step));
    });
    this.onkeydown = e => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        change(e.key === "ArrowLeft" ? -1 : 1);
      }
    };
    let start;
    this.ontouchstart = e => { start = e.touches.length === 1 ? e.touches[0] : null; };
    this.ontouchend = e => {
      if (!start) return;
      const dx = e.changedTouches[0].clientX - start.clientX;
      const dy = e.changedTouches[0].clientY - start.clientY;
      if (Math.abs(dx) > 50 && Math.abs(dx) > 1.6 * Math.abs(dy)) change(dx < 0 ? 1 : -1);
      start = null;
    };
    change(0);
  }
});
