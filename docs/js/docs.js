/**
 * Minimal zero-dependency UI enhancements for the Terminales y Mazmorras
 * static GitHub Pages documentation (zero cookies, zero tracking, zero external CDNs).
 */
document.addEventListener("DOMContentLoaded", () => {
  const menuBtn = document.querySelector(".mobile-menu-btn");
  const nav = document.getElementById("mobile-nav");
  if (!menuBtn || !nav) return;

  menuBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    const isOpen = nav.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", String(isOpen));
  });

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (
      nav.classList.contains("open") &&
      target instanceof Node &&
      !nav.contains(target) &&
      target !== menuBtn
    ) {
      nav.classList.remove("open");
      menuBtn.setAttribute("aria-expanded", "false");
    }
  });

  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      nav.classList.remove("open");
      menuBtn.setAttribute("aria-expanded", "false");
    });
  });
});
