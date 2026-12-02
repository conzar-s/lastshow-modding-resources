// run in browser console to uncap your character limit
(() => {
  const fields = [
    "#input-widget",
    "#ui-name-entry",
    "#ui-bio-entry",
  ].map(id => `${id}[maxlength]`).join(", ");

  const removeLimits = () => {
    document.querySelectorAll(fields).forEach(field => {
      field.removeAttribute("maxlength");
    });
  };

  const observer = new MutationObserver(removeLimits);
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["maxlength"],
  });

  removeLimits();
})();
