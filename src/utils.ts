const isff: boolean =
  typeof navigator !== 'undefined'
    ? navigator.userAgent.toLowerCase().indexOf('firefox') > 0
    : false;

/** Bind event */
function addEvent(
  object: HTMLElement | Document | Window,
  event: string,
  method: EventListenerOrEventListenerObject,
  useCapture?: boolean
): void {
  if (object.addEventListener) {
    object.addEventListener(event, method, useCapture);
    // @ts-expect-error - attachEvent is only available on IE
  } else if (object.attachEvent) {
    // @ts-expect-error - attachEvent is only available on IE
    object.attachEvent(`on${event}`, method);
  }
}

function removeEvent(
  object: HTMLElement | Document | Window,
  event: string,
  method: EventListenerOrEventListenerObject,
  useCapture?: boolean
): void {
  if (object.removeEventListener) {
    object.removeEventListener(event, method, useCapture);
    // @ts-expect-error - removeEvent is only available on IE
  } else if (object.detachEvent) {
    // @ts-expect-error - detachEvent is only available on IE
    object.detachEvent(`on${event}`, method);
  }
}

/** Convert modifier keys to their corresponding key codes, other keys like `a` in `ctrl+a+s` are left out */
function getMods(modifier: Record<string, number>, key: string[]): number[] {
  const modsKeys = key.slice(0, key.length - 1);
  const modsCodes: number[] = [];
  for (let i = 0; i < modsKeys.length; i++) {
    const modCode = modifier[modsKeys[i].toLowerCase()];
    if (modCode) modsCodes.push(modCode);
  }
  return modsCodes;
}

/** Process the input key string and convert it to an array */
function getKeys(key: string | undefined, splitKey: string): string[] {
  if (typeof key !== 'string') key = '';
  // Match any whitespace character, including spaces, tabs, form feeds, etc., unless it separates the keys
  key = key.replace(/\s/g, (blank) => (splitKey.indexOf(blank) === -1 ? '' : blank));
  const keys = key.trim().split(','); // Allow multiple shortcuts separated by ','
  let index = keys.lastIndexOf('');

  // Shortcut may include ',' — special handling needed
  for (; index >= 0; ) {
    keys[index - 1] += ',';
    keys.splice(index, 1);
    index = keys.lastIndexOf('');
  }

  return keys.map((item) => item.trim());
}

/** Compare arrays of modifier keys */
function compareArray(a1: number[], a2: number[]): boolean {
  const arr1 = a1.length >= a2.length ? a1 : a2;
  const arr2 = a1.length >= a2.length ? a2 : a1;
  let isIndex = true;

  for (let i = 0; i < arr1.length; i++) {
    if (arr2.indexOf(arr1[i]) === -1) isIndex = false;
  }
  return isIndex;
}

/**
 * Get a normalized key code from keyboard event.
 *
 * For Latin letters, prefer `event.key` so alternate Latin layouts such as
 * Dvorak/Colemak match the typed character.
 *
 * For non-Latin layouts, fall back to `event.code` for KeyA-KeyZ so bindings
 * like `ctrl+m` still work on Cyrillic/Greek keyboards.
 */
function getLayoutIndependentKeyCode(
  event: KeyboardEvent,
  keyMap: Record<string, number>,
  modifierMap: Record<string, number>
): number {
  let key = event.keyCode || event.which || event.charCode;

  // Numpad keys share `key` with the main row ('0', '.', '-', '/'), so keep their key code.
  if (key && event.code && /^Numpad/.test(event.code)) {
    // Numpad Enter reports keyCode 13 like the main Enter key; map it to `num_enter`.
    if (event.code === 'NumpadEnter' && key !== 229 && 'num_enter' in keyMap) {
      return keyMap.num_enter;
    }
    return key;
  }

  if (event.key) {
    const eventKey = event.key.toLowerCase();
    // On macOS, Option types brackets on the digit keys of many layouts: German Option+5 is `[`.
    // Use `event.code`, because Safari reports the key code of the bracket.
    if (event.altKey && !event.ctrlKey && /^[[\]{}\\`]$/.test(eventKey) && /^Digit\d$/.test(event.code)) {
      return event.code.charCodeAt(5); // "Digit5"[5] = "5" -> 53
    }
    // Czech and Swiss layouts type `+` on the `1` key, which stays `1`.
    const isDigitKey = eventKey === '+' && key >= 48 && key <= 57;
    if (eventKey in keyMap && !isDigitKey) {
      // While an input method composes text, Enter, Escape and the arrows
      // belong to it: the browser reports 229 but still names the key.
      if (key === 229 && eventKey.length > 1) return key;
      return keyMap[eventKey];
    }

    if (eventKey in modifierMap) {
      return modifierMap[eventKey];
    }

    if (/^[0-9]$/.test(event.key)) {
      return event.key.charCodeAt(0);
    }

    if (/^[a-z]$/i.test(event.key)) {
      return event.key.toUpperCase().charCodeAt(0);
    }
  }

  // Convert physical key code (KeyA-KeyZ) to corresponding ASCII code (65-90)
  // when the typed character is not a Latin letter.
  if (event.code && /^Key[A-Z]$/.test(event.code)) {
    key = event.code.charCodeAt(3); // "KeyA"[3] = "A" -> 65
  }

  return key;
}

export {
  isff,
  getMods,
  getKeys,
  addEvent,
  removeEvent,
  compareArray,
  getLayoutIndependentKeyCode,
};
