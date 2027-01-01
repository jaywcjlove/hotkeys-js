import {
  KeyCodeInfo,
  HotkeysEvent,
  UnbindInfo,
  HotkeysOptions,
  KeyHandler,
  HotkeysInterface,
  SetScope,
  GetScope,
  GetPressedKeyCodes,
  GetPressedKeyString,
  GetAllKeyCodes,
  Filter,
  IsPressed,
  DeleteScope,
  Unbind,
  HotkeysAPI,
} from './types';
import { addEvent, removeEvent, getMods, getKeys, compareArray, getLayoutIndependentKeyCode } from './utils';
import { _keyMap, _modifier, modifierMap, _mods, _handlers } from './var';

/** Record the pressed keys */
let _downKeys: number[] = [];
/**
 * Logical code captured for a physical `event.code` on its accepted keydown.
 * Repeats and keyup reuse it, so a modifier released first cannot rename the
 * key (`/` on keydown, `7` on keyup) and leave the original code pressed.
 */
const _physicalKeyCodes = new Map<string, number>();
/** One event can reach several elements; each listener must resolve it once. */
const _resolvedEventKeys = new WeakMap<KeyboardEvent, number>();
/** Whether the window has already listened to focus changes */
let winListendFocus: { listener: EventListener; capture: boolean } | null =
  null;
/** Whether we already listen to fullscreen change (to clear stuck _downKeys) */
let winListendFullscreen: { fullscreen: EventListener; webkit: EventListener } | null = null;
/** Whether the window has already listened to the afterprint event (to clear stuck _downKeys) */
let winListendPrint: EventListener | null = null;
/** Whether the window has already listened to keyup (to clear keys released outside of the bound element) */
let winListendKeyup: EventListener | null = null;
/** Default hotkey scope */
let _scope: string = 'all';
/**
 * When true, registered handlers are not called. Bindings stay in place and
 * pressed keys are still tracked, so resume continues from the keys held now.
 */
let _paused = false;
/** Map to record elements with bound events, at most one entry per capture value */
const elementEventMap = new Map<
  HTMLElement | Document,
  {
    keydownListener: EventListener;
    keyupListenr: EventListener;
    capture: boolean;
  }[]
>();

/** Return key code */
const code = (x: string): number =>
  _keyMap[x.toLowerCase()] ||
  _modifier[x.toLowerCase()] ||
  x.toUpperCase().charCodeAt(0);

const getKey = (x: number): string | undefined =>
  Object.keys(_keyMap).find((k) => _keyMap[k] === x);
const getModifier = (x: number): string | undefined =>
  Object.keys(_modifier).find((k) => _modifier[k] === x);

/** Stop calling every registered hotkey handler until resume(). */
const pause = () => {
  _paused = true;
};
/**
 * Call registered hotkey handlers again. Does nothing when not paused, so a
 * resume without a pause leaves listening as it was.
 */
const resume = () => {
  _paused = false;
};

/** Set or get the current scope (defaults to 'all') */
const setScope: SetScope = (scope) => {
  _scope = scope || 'all';
};
/** Get the current scope */
const getScope: GetScope = () => {
  return _scope;
};
/** Get the key codes of the currently pressed keys */
const getPressedKeyCodes: GetPressedKeyCodes = () => {
  return _downKeys.slice(0);
};

const getPressedKeyString: GetPressedKeyString = () => {
  return _downKeys.map(
    (c) => getKey(c) || getModifier(c) || String.fromCharCode(c)
  );
};

const getAllKeyCodes: GetAllKeyCodes = () => {
  const result: KeyCodeInfo[] = [];
  Object.keys(_handlers).forEach((k) => {
    _handlers[k].forEach(({ key, scope, mods, shortcut, splitKey, label }) => {
      const info: KeyCodeInfo = {
        scope,
        shortcut,
        mods,
        keys: key.split(splitKey).map((v) => code(v)),
      };
      if (label !== undefined) info.label = label;
      result.push(info);
    });
  });
  return result;
};

/** hotkey is effective only when filter return true */
const filter: Filter = (event) => {
  // Shadow DOM retargets event.target to the host; composedPath()[0] is the inner element when the root is open.
  const target = ((event.composedPath && event.composedPath()[0]) ||
    event.target ||
    event.srcElement) as HTMLElement;
  const { tagName } = target;
  let flag = true;
  const isInput =
    tagName === 'INPUT' &&
    ![
      'checkbox',
      'radio',
      'range',
      'button',
      'file',
      'reset',
      'submit',
      'color',
    ].includes((target as HTMLInputElement).type);
  // ignore: isContentEditable === 'true', <input> and <textarea> when readOnly state is false, <select>
  if (
    target.isContentEditable ||
    ((isInput || tagName === 'TEXTAREA' || tagName === 'SELECT') &&
      !(target as HTMLInputElement | HTMLTextAreaElement).readOnly)
  ) {
    flag = false;
  }
  return flag;
};

/** Determine whether the pressed key matches a specific key, returns true or false */
const isPressed: IsPressed = (keyCode) => {
  if (typeof keyCode === 'string') {
    keyCode = code(keyCode); // Convert to key code
  }
  return _downKeys.indexOf(keyCode) !== -1;
};

/** Loop through and delete all handlers with the specified scope */
const deleteScope: DeleteScope = (scope, newScope) => {
  // If no scope is specified, get the current scope
  if (!scope) scope = getScope();

  for (const key in _handlers) {
    if (Object.prototype.hasOwnProperty.call(_handlers, key)) {
      const handlers = _handlers[key];
      // Keep the old array intact: dispatch may be looping over it when a handler deletes its scope.
      _handlers[key] = handlers.filter((item) => item.scope !== scope);
      handlers.forEach((item) => {
        if (item.scope === scope) removeKeyEvent(item.element);
      });
    }
  }

  // If the current scope has been deleted, reset the scope to 'all'
  if (getScope() === scope) setScope(newScope || 'all');
};

function resetPressedKeys(): void {
  _downKeys = [];
  clearPhysicalKeyCodes();
  for (const k in _mods) _mods[k] = false;
  for (const k in _modifier) (hotkeys as any)[k] = false;
}

function clearPhysicalKeyCodes(): void {
  _physicalKeyCodes.clear();
}

/**
 * Code used for both keydown and keyup.
 * An accepted keydown stores the code it actually tracked. Later events for
 * that physical key, including repeats, reuse it until keyup or a reset.
 * Without `event.code`, resolution stays on the event itself.
 */
function eventKeyCode(event: KeyboardEvent): number {
  const cached = _resolvedEventKeys.get(event);
  if (cached !== undefined) return cached;

  const physicalCode = event.code;
  const remembered = physicalCode ? _physicalKeyCodes.get(physicalCode) : undefined;
  const key = remembered !== undefined
    ? remembered
    : getLayoutIndependentKeyCode(event, _keyMap, _modifier);
  _resolvedEventKeys.set(event, key);
  return key;
}

/** Clear modifier keys */
function clearModifier(event: KeyboardEvent): void {
  let key = eventKeyCode(event);

  // The left and the right key of a modifier share one code, so it stays pressed until both are released.
  const isOtherSideHeld = Array.from(_physicalKeyCodes).some(
    ([physicalCode, keyCode]) => physicalCode !== event.code && keyCode === key
  );
  if (event.code && isOtherSideHeld && key in _mods && (event as any)[(modifierMap as any)[key]]) {
    _physicalKeyCodes.delete(event.code);
    return;
  }

  if (event.key && event.key.toLowerCase() === 'capslock') {
    // Ensure that when capturing keystrokes in modern browsers,
    // uppercase and lowercase letters (such as R and r) return the same key value.
    // https://github.com/jaywcjlove/hotkeys-js/pull/514
    // https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/key
    key = code(event.key);
  }
  const i = _downKeys.indexOf(key);

  // Remove the pressed key from the list
  if (i >= 0) {
    _downKeys.splice(i, 1);
  }
  // Special handling for the command key: fix the issue where keyup only triggers once for command combos
  if (event.key && event.key.toLowerCase() === 'meta') {
    _downKeys.splice(0, _downKeys.length);
    // Other physical keys never receive keyup while command is held.
    clearPhysicalKeyCodes();
  } else if (event.code) {
    _physicalKeyCodes.delete(event.code);
  }

  // Clear modifier keys: shiftKey, altKey, ctrlKey, (command || metaKey)
  if (key === 93 || key === 224) key = 91;
  if (key in _mods) {
    _mods[key] = false;

    // Reset the modifier key status to false
    for (const k in _modifier)
      if (_modifier[k] === key) (hotkeys as any)[k] = false;
  }
}

const unbind: Unbind = (
  keysInfo?: string | UnbindInfo | UnbindInfo[],
  ...args: any[]
): void => {
  // unbind(), unbind all keys
  if (typeof keysInfo === 'undefined') {
    Object.keys(_handlers).forEach((key) => {
      if (Array.isArray(_handlers[key])) {
        _handlers[key].forEach((info) => eachUnbind(info));
      }
      delete _handlers[key];
    });
    removeKeyEvent(null);
  } else if (Array.isArray(keysInfo)) {
    // support like : unbind([{key: 'ctrl+a', scope: 's1'}, {key: 'ctrl-a', scope: 's2', splitKey: '-'}])
    keysInfo.forEach((info) => {
      if (info.key) eachUnbind(info);
    });
  } else if (typeof keysInfo === 'object') {
    // support like unbind({key: 'ctrl+a, ctrl+b', scope:'abc'})
    if (keysInfo.key) eachUnbind(keysInfo);
  } else if (typeof keysInfo === 'string') {
    // support old method
    let [scope, method] = args;
    if (typeof scope === 'function') {
      method = scope;
      scope = '';
    }
    eachUnbind({
      key: keysInfo,
      scope,
      method,
      splitKey: '+',
    });
  }
};

/** Unbind hotkeys for a specific scope */
const eachUnbind = ({
  key,
  scope,
  method,
  splitKey = '+',
}: UnbindInfo): void => {
  const multipleKeys = getKeys(key, splitKey);
  multipleKeys.forEach((originKey) => {
    const unbindKeys = originKey.split(splitKey);
    const len = unbindKeys.length;
    const lastKey = unbindKeys[len - 1];
    const keyCode = lastKey === '*' ? '*' : code(lastKey);
    if (!_handlers[keyCode]) return;
    // If scope is not provided, get the current scope
    if (!scope) scope = getScope();
    const keyCodes = unbindKeys.map(code);
    const unbindElements: (HTMLElement | Document)[] = [];
    _handlers[keyCode] = _handlers[keyCode].filter((record) => {
      // Check if the method matches; if method is provided, must be equal to unbind
      const isMatchingMethod = method ? record.method === method : true;
      const isUnbind =
        isMatchingMethod &&
        record.scope === scope &&
        compareArray(record.key.split(record.splitKey).map(code), keyCodes);
      if (isUnbind) unbindElements.push(record.element);
      return !isUnbind;
    });
    unbindElements.forEach((element) => removeKeyEvent(element));
  });
};

/** Handle the callback function for the corresponding hotkey */
function eventHandler(
  event: KeyboardEvent,
  handler: HotkeysEvent,
  scope: string,
  element: HTMLElement | Document,
  capture: boolean,
  downKeys: number[],
  mods: Record<number, boolean>
): void {
  if (handler.element !== element || handler.capture !== capture) {
    return;
  }
  let modifiersMatch: boolean;
  // The last key can be a modifier as well: `ctrl` or `ctrl+shift`
  const lastKey = code(handler.key.split(handler.splitKey).pop()!);
  const isModifierOnly = handler.mods.length === 0 && lastKey in _mods;

  // Check if it is within the current scope
  if (handler.scope === scope || handler.scope === 'all') {
    // Check whether modifier keys match (returns true if they do)
    modifiersMatch = handler.mods.length > 0;

    for (const y in mods) {
      if (Object.prototype.hasOwnProperty.call(mods, y)) {
        if (
          (!mods[y] && handler.mods.indexOf(+y) > -1) ||
          (mods[y] && +y !== lastKey && handler.mods.indexOf(+y) === -1)
        ) {
          modifiersMatch = false;
        }
      }
    }

    if (
      (handler.mods.length === 0 &&
        (isModifierOnly || (!mods[16] && !mods[18] && !mods[17] && !mods[91]))) ||
      modifiersMatch ||
      handler.shortcut === '*'
    ) {
      handler.keys = [];
      handler.keys = handler.keys.concat(downKeys);
      if (handler.method(event, handler) === false) {
        if (event.preventDefault) event.preventDefault();
        else event.returnValue = false;
        if (event.stopPropagation) event.stopPropagation();
        if (event.cancelBubble) event.cancelBubble = true;
      }
    }
  }
}

/** Handle the keydown event */
function dispatch(
  this: any,
  event: KeyboardEvent,
  element: HTMLElement | Document,
  capture: boolean
): void {
  const asterisk = _handlers['*'];
  let key = eventKeyCode(event);

  // Ensure that when capturing keystrokes in modern browsers,
  // uppercase and lowercase letters (such as R and r) return the same key value.
  // https://github.com/jaywcjlove/hotkeys-js/pull/514
  // https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/key
  // CapsLock key
  // There's an issue where `keydown` and `keyup` events are not triggered after CapsLock is enabled to activate uppercase.
  if (event.key && event.key.toLowerCase() === 'capslock') {
    return;
  }
  // Form control filter: by default, shortcut keys are not triggered in form elements
  const filterFn = (hotkeys as any).filter || filter;
  if (!filterFn.call(this, event)) return;

  // In Gecko (Firefox), the command key code is 224; unify it with WebKit (Chrome)
  // In WebKit, left and right command keys have different codes
  if (key === 93 || key === 224) key = 91;
  // Only an accepted keydown owns the physical-key identity. Filtered presses,
  // CapsLock, and IME 229 are left untracked so keyup can fall back.
  if (
    event.type === 'keydown' &&
    event.code &&
    key !== 229 &&
    !_physicalKeyCodes.has(event.code)
  ) {
    _physicalKeyCodes.set(event.code, key);
  }

  /**
   * Collect bound keys
   * If an Input Method Editor is processing key input and the event is keydown, return 229.
   * https://stackoverflow.com/questions/25043934/is-it-ok-to-ignore-keydown-events-with-keycode-229
   * http://lists.w3.org/Archives/Public/www-dom/2010JulSep/att-0182/keyCode-spec.html
   */
  if (_downKeys.indexOf(key) === -1 && key !== 229) _downKeys.push(key);
  /**
   * Jest test cases are required.
   * ===============================
   */
  ['metaKey', 'ctrlKey', 'altKey', 'shiftKey'].forEach((keyName) => {
    const keyNum = (modifierMap as any)[keyName] as number;
    if ((event as any)[keyName] && _downKeys.indexOf(keyNum) === -1) {
      _downKeys.push(keyNum);
    } else if (!(event as any)[keyName] && _downKeys.indexOf(keyNum) > -1) {
      _downKeys.splice(_downKeys.indexOf(keyNum), 1);
    } else if (keyName === 'metaKey' && (event as any)[keyName]) {
      // If the command key is pressed, clear all non-modifier keys except the current event key.
      // This is because keyup for non-modifier keys will NEVER be triggered when command is pressed.
      // This is a known browser limitation.
      _downKeys = _downKeys.filter((k) => k in modifierMap || k === key);
    }
  });
  /**
   * -------------------------------
   */
  // Register special modifier keys to the `hotkeys` object. Every key event
  // does it, since the events of the modifier itself may never reach the page.
  for (const k in _modifier) {
    if (Object.prototype.hasOwnProperty.call(_modifier, k)) {
      const eventKey = (modifierMap as any)[_modifier[k]] as string;
      (hotkeys as any)[k] = Boolean((event as any)[eventKey]);
    }
  }
  if (key in _mods) {
    _mods[key] = true;

    if (!asterisk && !(key in _handlers)) return;
  }

  // Bind the modifier keys in modifierMap to the event
  for (const e in _mods) {
    if (Object.prototype.hasOwnProperty.call(_mods, e)) {
      _mods[e] = (event as any)[(modifierMap as any)[e]];
    }
  }
  /**
   * https://github.com/jaywcjlove/hotkeys/pull/129
   * This solves the issue in Firefox on Windows where hotkeys corresponding to special characters would not trigger.
   * An example of this is ctrl+alt+m on a Swedish keyboard which is used to type μ.
   * Browser support: https://caniuse.com/#feat=keyboardevent-getmodifierstate
   */
  if (
    event.getModifierState &&
    !(event.altKey && !event.ctrlKey) &&
    event.getModifierState('AltGraph')
  ) {
    if (_downKeys.indexOf(17) === -1) {
      _downKeys.push(17);
    }

    if (_downKeys.indexOf(18) === -1) {
      _downKeys.push(18);
    }

    _mods[17] = true;
    _mods[18] = true;
  }

  const downKeys = event.type === 'keyup' ? _downKeys.slice() : _downKeys;
  // Keyup handlers must see modifiers from before clearModifier. A copy lets
  // the released modifier stay set for this event only.
  let mods: Record<number, boolean> = _mods;
  if (event.type === 'keyup') {
    mods = {};
    for (const modKey in _mods) {
      if (Object.prototype.hasOwnProperty.call(_mods, modKey)) {
        mods[modKey] = _mods[modKey];
      }
    }
  }
  if (event.type === 'keyup' && key in _mods) {
    if (downKeys.indexOf(key) === -1) downKeys.push(key);
    mods[key] = true;
  }
  if (event.type === 'keyup') clearModifier(event);

  // Get the current scope (defaults to 'all')
  const scope = getScope();
  // pause() keeps the bindings and the pressed-key bookkeeping above, and
  // only stops the handlers from running until resume().
  if (_paused) return;
  // Handle any hotkeys registered as '*'
  if (asterisk) {
    for (let i = 0; i < asterisk.length; i++) {
      if (
        (event.type === 'keydown' && asterisk[i].keydown) ||
        (event.type === 'keyup' && asterisk[i].keyup)
      ) {
        eventHandler(event, asterisk[i], scope, element, capture, downKeys, mods);
      }
    }
  }
  // If the key is not registered, return
  if (!(key in _handlers)) return;

  const handlerKey = _handlers[key];
  const keyLen = handlerKey.length;
  for (let i = 0; i < keyLen; i++) {
    if (
      (event.type === 'keydown' && handlerKey[i].keydown) ||
      (event.type === 'keyup' && handlerKey[i].keyup)
    ) {
      if (handlerKey[i].key) {
        const record = handlerKey[i];
        const { splitKey } = record;
        const keyShortcut = record.key.split(splitKey);
        const _downKeysCurrent: number[] = []; // Store the current key codes
        for (let a = 0; a < keyShortcut.length; a++) {
          _downKeysCurrent.push(code(keyShortcut[a]));
        }
        if (_downKeysCurrent.sort().join('') === downKeys.slice().sort().join('')) {
          // Match found, call the handler
          eventHandler(event, record, scope, element, capture, downKeys, mods);
        }
      }
    }
  }
}

const hotkeys = function hotkeys(
  key: string,
  option?: string | HotkeysOptions | KeyHandler,
  method?: KeyHandler
): void {
  _downKeys = [];
  clearPhysicalKeyCodes();
  let mods: number[] = [];
  /** Default scope is 'all', meaning effective in all scopes */
  let scope: string = 'all';
  /** Element to which the hotkey events are bound */
  let element: HTMLElement | Document = document;
  let i = 0;
  let keyup = false;
  let keydown = true;
  let splitKey = '+';
  let capture = false;
  /** Allow only a single callback */
  let single = false;
  /** Description shown by getAllKeyCodes(); omitted when not set */
  let label: string | undefined;

  // Determine if the second argument is a function (no options provided)
  if (method === undefined && typeof option === 'function') {
    method = option;
  }

  // Parse options object
  if (Object.prototype.toString.call(option) === '[object Object]') {
    const opts = option as HotkeysOptions;
    if (opts.scope) scope = opts.scope; // Set scope
    if (opts.element) element = opts.element; // Set binding element
    if (opts.keyup) keyup = opts.keyup;
    if (opts.keydown !== undefined) keydown = opts.keydown;
    if (opts.capture !== undefined) capture = opts.capture;
    if (typeof opts.splitKey === 'string') splitKey = opts.splitKey;
    if (opts.single === true) single = true;
    if (typeof opts.label === 'string') label = opts.label;
  }

  if (typeof option === 'string') scope = option;

  /** List of hotkeys to handle */
  const keys = getKeys(key, splitKey);

  // If only one callback is allowed, unbind the existing one first
  if (single) unbind({ key, scope, splitKey });

  // Handle each hotkey
  for (; i < keys.length; i++) {
    const currentKey = keys[i].split(splitKey); // Split into individual keys
    mods = [];

    // If it's a combination, extract modifier keys
    if (currentKey.length > 1) mods = getMods(_modifier, currentKey);

    // Convert non-modifier key to key code
    let finalKey: string | number = currentKey[currentKey.length - 1];
    finalKey = finalKey === '*' ? '*' : code(finalKey); // '*' means match all hotkeys

    // Initialize handler array if this key has no handlers yet
    if (!(finalKey in _handlers)) _handlers[finalKey] = [];

    const record: HotkeysEvent = {
      keyup,
      keydown,
      scope,
      mods,
      shortcut: keys[i],
      method: method!,
      key: keys[i],
      splitKey,
      element,
      capture,
    };
    if (label !== undefined) record.label = label;
    _handlers[finalKey].push(record);
  }
  // Register hotkey event listeners on the global document
  if (typeof element !== 'undefined' && typeof window !== 'undefined') {
    const listeners = elementEventMap.get(element) || [];
    if (!listeners.some((item) => item.capture === capture)) {
      // @ts-expect-error - window.event is deprecated IE property
      const keydownListener = (event: Event = window.event) =>
        dispatch(event as KeyboardEvent, element, capture);
      // @ts-expect-error - window.event is deprecated IE property
      const keyupListenr = (event: Event = window.event) => {
        dispatch(event as KeyboardEvent, element, capture);
        clearModifier(event as KeyboardEvent);
      };
      listeners.push({ keydownListener, keyupListenr, capture });
      elementEventMap.set(element, listeners);
      addEvent(element, 'keydown', keydownListener, capture);
      addEvent(element, 'keyup', keyupListenr, capture);
    }
    // Clear keys and modifiers when focus changes because keyup may happen outside the page.
    if (!winListendFocus) {
      const listener = (event: Event) => {
        if (event.target !== window) return;
        resetPressedKeys();
      };
      winListendFocus = { listener, capture };
      addEvent(window, 'focus', listener, capture);
      addEvent(window, 'blur', listener, capture);
    }
    // Register fullscreen change once: keyup can be lost when entering fullscreen (e.g. Alt+F), so clear stuck keys
    if (!winListendFullscreen && typeof document !== 'undefined') {
      const fullscreenListener = resetPressedKeys;
      const webkitListener = resetPressedKeys;
      document.addEventListener('fullscreenchange', fullscreenListener);
      document.addEventListener('webkitfullscreenchange', webkitListener);
      winListendFullscreen = { fullscreen: fullscreenListener, webkit: webkitListener };
    }
    // Register afterprint once: the print dialog swallows keyup and Chrome sends no focus event after it, so clear stuck keys
    if (!winListendPrint) {
      winListendPrint = resetPressedKeys;
      addEvent(window, 'afterprint', winListendPrint);
    }
    // Register keyup once: when focus leaves a bound element while a key is held, the element never gets its keyup
    if (!winListendKeyup) {
      winListendKeyup = (event) => clearModifier(event as KeyboardEvent);
      addEvent(window, 'keyup', winListendKeyup);
    }
  }
} as HotkeysInterface;

/** Whether both shortcuts are the same keys, `cmd+s` is the same as `Command+S` */
function isSameShortcut(a: string, b: string, splitKey: string): boolean {
  if (a === b) return true;
  // A name that is not a key must not be compared by its first letter
  const toKeys = (shortcut: string) =>
    shortcut.toLowerCase().split(splitKey).map((name) => _keyMap[name] || _modifier[name] || name);
  const keysA = toKeys(a);
  const keysB = toKeys(b);
  return keysA.pop() === keysB.pop() && keysA.sort().join() === keysB.sort().join();
}

function trigger(shortcut: string, scope: string = 'all'): void {
  const previousKeys = _downKeys;
  const previousMods: Record<number, boolean> = {};
  for (const k in _mods) previousMods[k] = _mods[k];
  const previousModifiers: Record<string, boolean | undefined> = {};
  for (const k in _modifier) previousModifiers[k] = (hotkeys as any)[k];

  // Exact separators take priority; wildcard-only triggers use their own.
  const handlers = Object.values(_handlers).flat();
  // Bindings are stored without the blanks they were written with.
  if (!handlers.some((item) => item.shortcut === shortcut)) {
    shortcut = shortcut.replace(/\s/g, '');
  }
  // Like a real keypress in `scope`, handlers bound to 'all' fire too.
  const inScope = (item: HotkeysEvent) => item.scope === scope || item.scope === 'all';
  const binding = handlers.find(
    (item) => inScope(item) && isSameShortcut(item.shortcut, shortcut, item.splitKey)
  ) || handlers.find((item) => inScope(item) && item.shortcut === '*');
  const keys = shortcut.split(binding ? binding.splitKey : '+');
  const keyName = keys[keys.length - 1];
  const keyCode = code(keyName);
  const eventCode = /^[a-z]$/i.test(keyName)
    ? `Key${keyName.toUpperCase()}`
    : /^[0-9]$/.test(keyName)
      ? `Digit${keyName}`
      : '';

  try {
    _downKeys = keys.map(code);
    for (const k in _mods) _mods[k] = _downKeys.indexOf(Number(k)) !== -1;
    for (const k in _modifier) (hotkeys as any)[k] = _mods[_modifier[k]];

    Object.keys(_handlers).forEach((key) => {
      // A handler called before may have unbound this key
      const dataList = (_handlers[key] || []).filter(
        (item) =>
          inScope(item) &&
          (item.shortcut === '*' || isSameShortcut(item.shortcut, shortcut, item.splitKey))
      );
      dataList.forEach((data) => {
        if (data && typeof data.method === 'function') {
          let event: KeyboardEvent;
          try {
            event = document.createEvent('KeyboardEvent');
          } catch {
            // SAFETY: initEvent and the keyboard fields below provide the legacy Event interface.
            event = document.createEvent('Event') as KeyboardEvent;
          }
          if (event.initKeyboardEvent) {
            event.initKeyboardEvent(
              'keydown', false, true, window, keyName, 0,
              _mods[17], _mods[18], _mods[16], _mods[91]
            );
          } else {
            event.initEvent('keydown', false, true);
          }
          Object.defineProperties(event, {
            key: { value: keyName },
            code: { value: eventCode },
            keyCode: { value: keyCode },
            which: { value: keyCode },
            target: { value: data.element },
            ctrlKey: { value: _mods[17] },
            altKey: { value: _mods[18] },
            shiftKey: { value: _mods[16] },
            metaKey: { value: _mods[91] },
          });
          data.keys = _downKeys.slice(0);
          data.method(event, data);
        }
      });
    });
  } finally {
    _downKeys = previousKeys;
    for (const k in _mods) _mods[k] = previousMods[k];
    for (const k in _modifier) (hotkeys as any)[k] = previousModifiers[k];
  }
}

/** Remove the listeners of one element, except those with a capture value that is still used */
function removeElementListeners(
  element: HTMLElement | Document,
  usedCaptures: boolean[] = []
): void {
  const remaining = (elementEventMap.get(element) || []).filter((item) => {
    if (usedCaptures.includes(item.capture)) return true;
    removeEvent(element, 'keyup', item.keyupListenr, item.capture);
    removeEvent(element, 'keydown', item.keydownListener, item.capture);
    return false;
  });
  if (remaining.length > 0) elementEventMap.set(element, remaining);
  else elementEventMap.delete(element);
}

/** Clean up event listeners. After unbinding, check whether the element still has any hotkeys bound. Remove the event listeners that are not used anymore. */
function removeKeyEvent(element: HTMLElement | Document | null): void {
  const values = Object.values(_handlers).flat();

  // Full teardown must see the map before the per-element delete. Removing the
  // last element first left this sweep with an empty map.
  if (values.length <= 0 || elementEventMap.size <= 0) {
    resetPressedKeys();
    // Remove all event listeners from all elements
    Array.from(elementEventMap.keys()).forEach((el) => removeElementListeners(el));
    // Clear all handlers
    Object.keys(_handlers).forEach((key) => delete _handlers[key]);
    // Remove the global window focus listeners
    if (winListendFocus) {
      const { listener, capture } = winListendFocus;
      removeEvent(window, 'focus', listener, capture);
      removeEvent(window, 'blur', listener, capture);
      winListendFocus = null;
    }
    // Remove fullscreen change listeners
    if (winListendFullscreen && typeof document !== 'undefined') {
      document.removeEventListener('fullscreenchange', winListendFullscreen.fullscreen);
      document.removeEventListener('webkitfullscreenchange', winListendFullscreen.webkit);
      winListendFullscreen = null;
    }
    // Remove the afterprint listener
    if (winListendPrint) {
      removeEvent(window, 'afterprint', winListendPrint);
      winListendPrint = null;
    }
    // Remove the window keyup listener
    if (winListendKeyup) {
      removeEvent(window, 'keyup', winListendKeyup);
      winListendKeyup = null;
    }
    return;
  }

  if (element) {
    const usedCaptures = values.filter((item) => item.element === element).map((item) => item.capture);
    removeElementListeners(element, usedCaptures);
  }
}

// Expose boolean modifier flags before the first keyboard event.
resetPressedKeys();

const _api: Omit<HotkeysAPI, 'noConflict'> = {
  getPressedKeyString,
  setScope,
  getScope,
  pause,
  resume,
  deleteScope,
  getPressedKeyCodes,
  getAllKeyCodes,
  isPressed,
  filter,
  trigger,
  unbind,
  keyMap: _keyMap,
  modifier: _modifier,
  modifierMap,
};

for (const a in _api) {
  const key = a as keyof typeof _api;
  if (Object.prototype.hasOwnProperty.call(_api, key)) {
    (hotkeys as any)[key] = _api[key];
  }
}

if (typeof window !== 'undefined') {
  const _hotkeys = (window as any).hotkeys;
  (hotkeys as HotkeysInterface).noConflict = (deep?: boolean) => {
    if (deep && (window as any).hotkeys === hotkeys) {
      (window as any).hotkeys = _hotkeys;
    }
    return hotkeys as HotkeysInterface;
  };
  (window as any).hotkeys = hotkeys;
}

// Export for both ESM and CommonJS
export default hotkeys as HotkeysInterface;
export type { KeyHandler, HotkeysEvent };
