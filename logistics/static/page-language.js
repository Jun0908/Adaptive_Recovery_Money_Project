import { currentLanguage, setLanguage, t } from "./language.js";

export function translation(labels, name) {
  return labels[name]?.[currentLanguage() === "en" ? 1 : 0] ?? name;
}

export function localizePage(labels) {
  document.documentElement.lang = currentLanguage();
  for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
  for (const node of document.querySelectorAll("[data-i18n-label]")) {
    node.setAttribute("aria-label", t(node.dataset.i18nLabel));
  }
  for (const node of document.querySelectorAll("[data-label]")) {
    node.textContent = translation(labels, node.dataset.label);
  }
  for (const button of document.querySelectorAll("[data-language]")) {
    button.setAttribute("aria-pressed", String(button.dataset.language === currentLanguage()));
  }
}

export function bindLanguage(paint) {
  for (const button of document.querySelectorAll("[data-language]")) {
    button.addEventListener("click", () => {
      setLanguage(button.dataset.language);
      paint();
    });
  }
  paint();
}
