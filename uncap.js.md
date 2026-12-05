# So, Discord yells at me that there is an 11/10 chance you're trying to scam me. Is this code safe? I don't know code!!
Yeah, most websites have these warnings, its a very good safety feature! So, let me explain the code in an easy to understand way!

## Deep dive
```js
const fields = [
    "#input-widget",
    "#ui-name-entry",
    "#ui-bio-entry",
  ].map(id => `${id}[maxlength]`).join(", ");
  ```
This creates a **CSS** selector containing all of The Last Show's text input elements, which have the `maxlength` attribute, this enforces the character limit.

```js
const removeLimits = () => {
  document.querySelectorAll(fields).forEach(field => {
    field.removeAttribute("maxlength");
  });
};
```
This function finds all of the matching `fields` on the page, and removes the `maxlength` attribute on them, stripping the limit away and allowing you to type your massive strokes (or names that cause generation errors, sorry!)

```js
const observer = new MutationObserver(removeLimits);
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["maxlength"],
  });

  removeLimits();
```
This bit of the code sets up an **observer** to check when the page updates, This little code always runs when The Last Show is open, once a new UI appears, it will run `removeLimits` to strip the limits away from the text fields.

Hopefully this clears up any confusion with hacking concerns!!
