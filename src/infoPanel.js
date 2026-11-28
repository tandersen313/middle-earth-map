// ---------------------------------------------------------------------------
// infoPanel.js – the parchment panel on the right (its HTML is in index.html).
//
// Anything can show information in it:
//
//   showInfo({ title, subtitle, body, source, extra }, onClose)
//
// "extra" is an optional list of { heading, lines } sections shown under the
// description (e.g. "Frodo's journey: 29 Sept 3018 – reached Bree").
// "onClose" is an optional function called when the panel is closed or
// replaced by something else – markers use it to un-highlight their pin.
// ---------------------------------------------------------------------------

const panel = document.getElementById('info-panel');
let closeCallback = null;

export function showInfo({ title, subtitle = '', body = '', source = '', extra = [] }, onClose) {
  runCloseCallback(); // tell whoever was shown before that they're replaced
  closeCallback = onClose ?? null;

  document.getElementById('info-name').textContent = title;
  document.getElementById('info-years').textContent = subtitle;
  document.getElementById('info-description').textContent = body;
  document.getElementById('info-source').textContent = source;

  // Build the extra sections. We use textContent (never innerHTML) so text
  // from the JSON files is always shown as plain text.
  const extraBox = document.getElementById('info-extra');
  extraBox.replaceChildren();
  for (const section of extra) {
    const heading = document.createElement('h3');
    heading.textContent = section.heading;
    const list = document.createElement('ul');
    for (const line of section.lines) {
      const item = document.createElement('li');
      item.textContent = line;
      list.append(item);
    }
    extraBox.append(heading, list);
  }

  panel.classList.remove('hidden');
}

export function hideInfo() {
  runCloseCallback();
  panel.classList.add('hidden');
}

function runCloseCallback() {
  if (closeCallback) closeCallback();
  closeCallback = null;
}

document.getElementById('info-close').addEventListener('click', hideInfo);
