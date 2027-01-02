(function(global, factory) {
  typeof exports === "object" && typeof module !== "undefined" ? module.exports = factory() : typeof define === "function" && define.amd ? define(factory) : (global = typeof globalThis !== "undefined" ? globalThis : global || self, global.hotkeys = factory());
})(this, (function() {
  "use strict";/*!
 * hotkeys-js v4.2.2
 * A simple micro-library for defining and dispatching keyboard shortcuts. It has no dependencies.
 * 
 * @author kenny wong <wowohoo@qq.com>
 * @license MIT
 * @homepage https://jaywcjlove.github.io/hotkeys-js
 */

  const isff = typeof navigator !== "undefined" ? navigator.userAgent.toLowerCase().indexOf("firefox") > 0 : false;
  function addEvent(object, event, method, useCapture) {
    if (object.addEventListener) {
      object.addEventListener(event, method, useCapture);
    } else if (object.attachEvent) {
      object.attachEvent(`on${event}`, method);
    }
  }
  function removeEvent(object, event, method, useCapture) {
    if (object.removeEventListener) {
      object.removeEventListener(event, method, useCapture);
    } else if (object.detachEvent) {
      object.detachEvent(`on${event}`, method);
    }
  }
  function getMods(modifier, key) {
    const modsKeys = key.slice(0, key.length - 1);
    const modsCodes = [];
    for (let i = 0; i < modsKeys.length; i++) {
      const modCode = modifier[modsKeys[i].toLowerCase()];
      if (modCode) modsCodes.push(modCode);
    }
    return modsCodes;
  }
  function getKeys(key, splitKey) {
    if (typeof key !== "string") key = "";
    key = key.replace(/\s/g, (blank) => splitKey.indexOf(blank) === -1 ? "" : blank);
    const keys = key.trim().split(",");
    let index = keys.lastIndexOf("");
    for (; index >= 0; ) {
      keys[index - 1] += ",";
      keys.splice(index, 1);
      index = keys.lastIndexOf("");
    }
    return keys.map((item) => item.trim());
  }
  function compareArray(a1, a2) {
    const arr1 = a1.length >= a2.length ? a1 : a2;
    const arr2 = a1.length >= a2.length ? a2 : a1;
    let isIndex = true;
    for (let i = 0; i < arr1.length; i++) {
      if (arr2.indexOf(arr1[i]) === -1) isIndex = false;
    }
    return isIndex;
  }
  function getLayoutIndependentKeyCode(event, keyMap, modifierMap2) {
    let key = event.keyCode || event.which || event.charCode;
    if (key && event.code && /^Numpad/.test(event.code)) {
      if (event.code === "NumpadEnter" && key !== 229 && "num_enter" in keyMap) {
        return keyMap.num_enter;
      }
      return key;
    }
    if (event.key) {
      const eventKey = event.key.toLowerCase();
      if (event.altKey && !event.ctrlKey && /^[[\]{}\\`]$/.test(eventKey) && /^Digit\d$/.test(event.code)) {
        return event.code.charCodeAt(5);
      }
      const isDigitKey = eventKey === "+" && key >= 48 && key <= 57;
      if (eventKey in keyMap && !isDigitKey) {
        if (key === 229 && eventKey.length > 1) return key;
        return keyMap[eventKey];
      }
      if (eventKey in modifierMap2) {
        return modifierMap2[eventKey];
      }
      if (/^[0-9]$/.test(event.key)) {
        return event.key.charCodeAt(0);
      }
      if (/^[a-z]$/i.test(event.key)) {
        return event.key.toUpperCase().charCodeAt(0);
      }
    }
    if (event.code && /^Key[A-Z]$/.test(event.code)) {
      key = event.code.charCodeAt(3);
    }
    return key;
  }
  const _keyMap = {
    backspace: 8,
    "⌫": 8,
    tab: 9,
    clear: 12,
    enter: 13,
    "↩": 13,
    "↩︎": 13,
    // with the text style selector, as in the README
    return: 13,
    esc: 27,
    escape: 27,
    space: 32,
    " ": 32,
    // `event.key` of the space bar
    left: 37,
    up: 38,
    right: 39,
    down: 40,
    /// https://w3c.github.io/uievents/#events-keyboard-key-location
    arrowup: 38,
    arrowdown: 40,
    arrowleft: 37,
    arrowright: 39,
    del: 46,
    delete: 46,
    ins: 45,
    insert: 45,
    home: 36,
    end: 35,
    pageup: 33,
    pagedown: 34,
    capslock: 20,
    num_0: 96,
    num_1: 97,
    num_2: 98,
    num_3: 99,
    num_4: 100,
    num_5: 101,
    num_6: 102,
    num_7: 103,
    num_8: 104,
    num_9: 105,
    num_multiply: 106,
    num_add: 107,
    num_enter: 108,
    num_subtract: 109,
    num_decimal: 110,
    num_divide: 111,
    "⇪": 20,
    ",": 188,
    ".": 190,
    "/": 191,
    "?": 191,
    "`": 192,
    "-": isff ? 173 : 189,
    "=": isff ? 61 : 187,
    "+": isff ? 61 : 187,
    ";": isff ? 59 : 186,
    "'": 222,
    "{": 219,
    "}": 221,
    "[": 219,
    "]": 221,
    "\\": 220
  };
  const _modifier = {
    // shiftKey
    "⇧": 16,
    shift: 16,
    // altKey
    "⌥": 18,
    alt: 18,
    option: 18,
    // ctrlKey
    "⌃": 17,
    ctrl: 17,
    control: 17,
    // metaKey
    "⌘": 91,
    cmd: 91,
    meta: 91,
    command: 91
  };
  const modifierMap = {
    16: "shiftKey",
    18: "altKey",
    17: "ctrlKey",
    91: "metaKey",
    shiftKey: 16,
    ctrlKey: 17,
    altKey: 18,
    metaKey: 91
  };
  const _mods = {
    16: false,
    18: false,
    17: false,
    91: false
  };
  const _handlers = {};
  for (let k = 1; k < 20; k++) {
    _keyMap[`f${k}`] = 111 + k;
  }
  let _downKeys = [];
  const _physicalKeyCodes = /* @__PURE__ */ new Map();
  const _resolvedEventKeys = /* @__PURE__ */ new WeakMap();
  let winListendFocus = null;
  let winListendFullscreen = null;
  let winListendPrint = null;
  let winListendKeyup = null;
  let _scope = "all";
  let _paused = false;
  const elementEventMap = /* @__PURE__ */ new Map();
  const code = (x) => _keyMap[x.toLowerCase()] || _modifier[x.toLowerCase()] || x.toUpperCase().charCodeAt(0);
  const getKey = (x) => Object.keys(_keyMap).find((k) => _keyMap[k] === x);
  const getModifier = (x) => Object.keys(_modifier).find((k) => _modifier[k] === x);
  const pause = () => {
    _paused = true;
  };
  const resume = () => {
    _paused = false;
  };
  const setScope = (scope) => {
    _scope = scope || "all";
  };
  const getScope = () => {
    return _scope;
  };
  const getPressedKeyCodes = () => {
    return _downKeys.slice(0);
  };
  const getPressedKeyString = () => {
    return _downKeys.map(
      (c) => getKey(c) || getModifier(c) || String.fromCharCode(c)
    );
  };
  const getAllKeyCodes = () => {
    const result = [];
    Object.keys(_handlers).forEach((k) => {
      _handlers[k].forEach(({ key, scope, mods, shortcut, splitKey, label }) => {
        const info = {
          scope,
          shortcut,
          mods,
          keys: key.split(splitKey).map((v) => code(v))
        };
        if (label !== void 0) info.label = label;
        result.push(info);
      });
    });
    return result;
  };
  const filter = (event) => {
    const target = event.composedPath && event.composedPath()[0] || event.target || event.srcElement;
    const { tagName } = target;
    let flag = true;
    const isInput = tagName === "INPUT" && ![
      "checkbox",
      "radio",
      "range",
      "button",
      "file",
      "reset",
      "submit",
      "color"
    ].includes(target.type);
    if (target.isContentEditable || (isInput || tagName === "TEXTAREA" || tagName === "SELECT") && !target.readOnly) {
      flag = false;
    }
    return flag;
  };
  const isPressed = (keyCode) => {
    if (typeof keyCode === "string") {
      keyCode = code(keyCode);
    }
    return _downKeys.indexOf(keyCode) !== -1;
  };
  const deleteScope = (scope, newScope) => {
    if (!scope) scope = getScope();
    for (const key in _handlers) {
      if (Object.prototype.hasOwnProperty.call(_handlers, key)) {
        const handlers = _handlers[key];
        _handlers[key] = handlers.filter((item) => item.scope !== scope);
        handlers.forEach((item) => {
          if (item.scope === scope) removeKeyEvent(item.element);
        });
      }
    }
    if (getScope() === scope) setScope(newScope || "all");
  };
  function resetPressedKeys() {
    _downKeys = [];
    clearPhysicalKeyCodes();
    for (const k in _mods) _mods[k] = false;
    for (const k in _modifier) hotkeys2[k] = false;
  }
  function clearPhysicalKeyCodes() {
    _physicalKeyCodes.clear();
  }
  function eventKeyCode(event) {
    const cached = _resolvedEventKeys.get(event);
    if (cached !== void 0) return cached;
    const physicalCode = event.code;
    const remembered = physicalCode ? _physicalKeyCodes.get(physicalCode) : void 0;
    const key = remembered !== void 0 ? remembered : getLayoutIndependentKeyCode(event, _keyMap, _modifier);
    _resolvedEventKeys.set(event, key);
    return key;
  }
  function clearModifier(event) {
    let key = eventKeyCode(event);
    const isOtherSideHeld = Array.from(_physicalKeyCodes).some(
      ([physicalCode, keyCode]) => physicalCode !== event.code && keyCode === key
    );
    if (event.code && isOtherSideHeld && key in _mods && event[modifierMap[key]]) {
      _physicalKeyCodes.delete(event.code);
      return;
    }
    if (event.key && event.key.toLowerCase() === "capslock") {
      key = code(event.key);
    }
    const i = _downKeys.indexOf(key);
    if (i >= 0) {
      _downKeys.splice(i, 1);
    }
    if (event.key && event.key.toLowerCase() === "meta") {
      _downKeys.splice(0, _downKeys.length);
      clearPhysicalKeyCodes();
    } else if (event.code) {
      _physicalKeyCodes.delete(event.code);
    }
    if (key === 93 || key === 224) key = 91;
    if (key in _mods) {
      _mods[key] = false;
      for (const k in _modifier)
        if (_modifier[k] === key) hotkeys2[k] = false;
    }
  }
  const unbind = (keysInfo, ...args) => {
    if (typeof keysInfo === "undefined") {
      Object.keys(_handlers).forEach((key) => {
        if (Array.isArray(_handlers[key])) {
          _handlers[key].forEach((info) => eachUnbind(info));
        }
        delete _handlers[key];
      });
      removeKeyEvent(null);
    } else if (Array.isArray(keysInfo)) {
      keysInfo.forEach((info) => {
        if (info.key) eachUnbind(info);
      });
    } else if (typeof keysInfo === "object") {
      if (keysInfo.key) eachUnbind(keysInfo);
    } else if (typeof keysInfo === "string") {
      let [scope, method] = args;
      if (typeof scope === "function") {
        method = scope;
        scope = "";
      }
      eachUnbind({
        key: keysInfo,
        scope,
        method,
        splitKey: "+"
      });
    }
  };
  const eachUnbind = ({
    key,
    scope,
    method,
    splitKey = "+"
  }) => {
    const multipleKeys = getKeys(key, splitKey);
    multipleKeys.forEach((originKey) => {
      const unbindKeys = originKey.split(splitKey);
      const len = unbindKeys.length;
      const lastKey = unbindKeys[len - 1];
      const keyCode = lastKey === "*" ? "*" : code(lastKey);
      if (!_handlers[keyCode]) return;
      if (!scope) scope = getScope();
      const keyCodes = unbindKeys.map(code);
      const unbindElements = [];
      _handlers[keyCode] = _handlers[keyCode].filter((record) => {
        const isMatchingMethod = method ? record.method === method : true;
        const isUnbind = isMatchingMethod && record.scope === scope && compareArray(record.key.split(record.splitKey).map(code), keyCodes);
        if (isUnbind) unbindElements.push(record.element);
        return !isUnbind;
      });
      unbindElements.forEach((element) => removeKeyEvent(element));
    });
  };
  function eventHandler(event, handler, scope, element, capture, downKeys, mods) {
    if (handler.element !== element || handler.capture !== capture) {
      return;
    }
    let modifiersMatch;
    const lastKey = code(handler.key.split(handler.splitKey).pop());
    const isModifierOnly = handler.mods.length === 0 && lastKey in _mods;
    if (handler.scope === scope || handler.scope === "all") {
      modifiersMatch = handler.mods.length > 0;
      for (const y in mods) {
        if (Object.prototype.hasOwnProperty.call(mods, y)) {
          if (!mods[y] && handler.mods.indexOf(+y) > -1 || mods[y] && +y !== lastKey && handler.mods.indexOf(+y) === -1) {
            modifiersMatch = false;
          }
        }
      }
      if (handler.mods.length === 0 && (isModifierOnly || !mods[16] && !mods[18] && !mods[17] && !mods[91]) || modifiersMatch || handler.shortcut === "*") {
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
  function dispatch(event, element, capture) {
    const asterisk = _handlers["*"];
    let key = eventKeyCode(event);
    if (event.key && event.key.toLowerCase() === "capslock") {
      return;
    }
    const filterFn = hotkeys2.filter || filter;
    if (!filterFn.call(this, event)) return;
    if (key === 93 || key === 224) key = 91;
    if (event.type === "keydown" && event.code && key !== 229 && !_physicalKeyCodes.has(event.code)) {
      _physicalKeyCodes.set(event.code, key);
    }
    if (_downKeys.indexOf(key) === -1 && key !== 229) _downKeys.push(key);
    ["metaKey", "ctrlKey", "altKey", "shiftKey"].forEach((keyName) => {
      const keyNum = modifierMap[keyName];
      if (event[keyName] && _downKeys.indexOf(keyNum) === -1) {
        _downKeys.push(keyNum);
      } else if (!event[keyName] && _downKeys.indexOf(keyNum) > -1) {
        _downKeys.splice(_downKeys.indexOf(keyNum), 1);
      } else if (keyName === "metaKey" && event[keyName]) {
        _downKeys = _downKeys.filter((k) => k in modifierMap || k === key);
      }
    });
    for (const k in _modifier) {
      if (Object.prototype.hasOwnProperty.call(_modifier, k)) {
        const eventKey = modifierMap[_modifier[k]];
        hotkeys2[k] = Boolean(event[eventKey]);
      }
    }
    if (key in _mods) {
      _mods[key] = true;
      if (!asterisk && !(key in _handlers)) return;
    }
    for (const e in _mods) {
      if (Object.prototype.hasOwnProperty.call(_mods, e)) {
        _mods[e] = event[modifierMap[e]];
      }
    }
    if (event.getModifierState && !(event.altKey && !event.ctrlKey) && event.getModifierState("AltGraph")) {
      if (_downKeys.indexOf(17) === -1) {
        _downKeys.push(17);
      }
      if (_downKeys.indexOf(18) === -1) {
        _downKeys.push(18);
      }
      _mods[17] = true;
      _mods[18] = true;
    }
    const downKeys = event.type === "keyup" ? _downKeys.slice() : _downKeys;
    let mods = _mods;
    if (event.type === "keyup") {
      mods = {};
      for (const modKey in _mods) {
        if (Object.prototype.hasOwnProperty.call(_mods, modKey)) {
          mods[modKey] = _mods[modKey];
        }
      }
    }
    if (event.type === "keyup" && key in _mods) {
      if (downKeys.indexOf(key) === -1) downKeys.push(key);
      mods[key] = true;
    }
    if (event.type === "keyup") clearModifier(event);
    const scope = getScope();
    if (_paused) return;
    if (asterisk) {
      for (let i = 0; i < asterisk.length; i++) {
        if (event.type === "keydown" && asterisk[i].keydown || event.type === "keyup" && asterisk[i].keyup) {
          eventHandler(event, asterisk[i], scope, element, capture, downKeys, mods);
        }
      }
    }
    if (!(key in _handlers)) return;
    const handlerKey = _handlers[key];
    const keyLen = handlerKey.length;
    for (let i = 0; i < keyLen; i++) {
      if (event.type === "keydown" && handlerKey[i].keydown || event.type === "keyup" && handlerKey[i].keyup) {
        if (handlerKey[i].key) {
          const record = handlerKey[i];
          const { splitKey } = record;
          const keyShortcut = record.key.split(splitKey);
          const _downKeysCurrent = [];
          for (let a = 0; a < keyShortcut.length; a++) {
            _downKeysCurrent.push(code(keyShortcut[a]));
          }
          if (_downKeysCurrent.sort().join("") === downKeys.slice().sort().join("")) {
            eventHandler(event, record, scope, element, capture, downKeys, mods);
          }
        }
      }
    }
  }
  const hotkeys2 = function hotkeys22(key, option, method) {
    _downKeys = [];
    clearPhysicalKeyCodes();
    let mods = [];
    let scope = "all";
    let element = document;
    let i = 0;
    let keyup = false;
    let keydown = true;
    let splitKey = "+";
    let capture = false;
    let single = false;
    let label;
    if (method === void 0 && typeof option === "function") {
      method = option;
    }
    if (Object.prototype.toString.call(option) === "[object Object]") {
      const opts = option;
      if (opts.scope) scope = opts.scope;
      if (opts.element) element = opts.element;
      if (opts.keyup) keyup = opts.keyup;
      if (opts.keydown !== void 0) keydown = opts.keydown;
      if (opts.capture !== void 0) capture = opts.capture;
      if (typeof opts.splitKey === "string") splitKey = opts.splitKey;
      if (opts.single === true) single = true;
      if (typeof opts.label === "string") label = opts.label;
    }
    if (typeof option === "string") scope = option;
    const keys = getKeys(key, splitKey);
    if (single) unbind({ key, scope, splitKey });
    for (; i < keys.length; i++) {
      const currentKey = keys[i].split(splitKey);
      mods = [];
      if (currentKey.length > 1) mods = getMods(_modifier, currentKey);
      let finalKey = currentKey[currentKey.length - 1];
      finalKey = finalKey === "*" ? "*" : code(finalKey);
      if (!(finalKey in _handlers)) _handlers[finalKey] = [];
      const record = {
        keyup,
        keydown,
        scope,
        mods,
        shortcut: keys[i],
        method,
        key: keys[i],
        splitKey,
        element,
        capture
      };
      if (label !== void 0) record.label = label;
      _handlers[finalKey].push(record);
    }
    if (typeof element !== "undefined" && typeof window !== "undefined") {
      const listeners = elementEventMap.get(element) || [];
      if (!listeners.some((item) => item.capture === capture)) {
        const keydownListener = (event = window.event) => dispatch(event, element, capture);
        const keyupListenr = (event = window.event) => {
          dispatch(event, element, capture);
          clearModifier(event);
        };
        listeners.push({ keydownListener, keyupListenr, capture });
        elementEventMap.set(element, listeners);
        addEvent(element, "keydown", keydownListener, capture);
        addEvent(element, "keyup", keyupListenr, capture);
      }
      if (!winListendFocus) {
        const listener = (event) => {
          if (event.target !== window) return;
          resetPressedKeys();
        };
        winListendFocus = { listener, capture };
        addEvent(window, "focus", listener, capture);
        addEvent(window, "blur", listener, capture);
      }
      if (!winListendFullscreen && typeof document !== "undefined") {
        const fullscreenListener = resetPressedKeys;
        const webkitListener = resetPressedKeys;
        document.addEventListener("fullscreenchange", fullscreenListener);
        document.addEventListener("webkitfullscreenchange", webkitListener);
        winListendFullscreen = { fullscreen: fullscreenListener, webkit: webkitListener };
      }
      if (!winListendPrint) {
        winListendPrint = resetPressedKeys;
        addEvent(window, "afterprint", winListendPrint);
      }
      if (!winListendKeyup) {
        winListendKeyup = (event) => clearModifier(event);
        addEvent(window, "keyup", winListendKeyup);
      }
    }
  };
  function isSameShortcut(a, b, splitKey) {
    if (a === b) return true;
    const toKeys = (shortcut) => shortcut.toLowerCase().split(splitKey).map((name) => _keyMap[name] || _modifier[name] || name);
    const keysA = toKeys(a);
    const keysB = toKeys(b);
    return keysA.pop() === keysB.pop() && keysA.sort().join() === keysB.sort().join();
  }
  function trigger(shortcut, scope = "all") {
    const previousKeys = _downKeys;
    const previousMods = {};
    for (const k in _mods) previousMods[k] = _mods[k];
    const previousModifiers = {};
    for (const k in _modifier) previousModifiers[k] = hotkeys2[k];
    const handlers = Object.values(_handlers).flat();
    if (!handlers.some((item) => item.shortcut === shortcut)) {
      shortcut = shortcut.replace(/\s/g, "");
    }
    const inScope = (item) => item.scope === scope || item.scope === "all";
    const binding = handlers.find(
      (item) => inScope(item) && isSameShortcut(item.shortcut, shortcut, item.splitKey)
    ) || handlers.find((item) => inScope(item) && item.shortcut === "*");
    const keys = shortcut.split(binding ? binding.splitKey : "+");
    const keyName = keys[keys.length - 1];
    const keyCode = code(keyName);
    const eventCode = /^[a-z]$/i.test(keyName) ? `Key${keyName.toUpperCase()}` : /^[0-9]$/.test(keyName) ? `Digit${keyName}` : "";
    try {
      _downKeys = keys.map(code);
      for (const k in _mods) _mods[k] = _downKeys.indexOf(Number(k)) !== -1;
      for (const k in _modifier) hotkeys2[k] = _mods[_modifier[k]];
      Object.keys(_handlers).forEach((key) => {
        const dataList = (_handlers[key] || []).filter(
          (item) => inScope(item) && (item.shortcut === "*" || isSameShortcut(item.shortcut, shortcut, item.splitKey))
        );
        dataList.forEach((data) => {
          if (data && typeof data.method === "function") {
            let event;
            try {
              event = document.createEvent("KeyboardEvent");
            } catch (e) {
              event = document.createEvent("Event");
            }
            if (event.initKeyboardEvent) {
              event.initKeyboardEvent(
                "keydown",
                false,
                true,
                window,
                keyName,
                0,
                _mods[17],
                _mods[18],
                _mods[16],
                _mods[91]
              );
            } else {
              event.initEvent("keydown", false, true);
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
              metaKey: { value: _mods[91] }
            });
            data.keys = _downKeys.slice(0);
            data.method(event, data);
          }
        });
      });
    } finally {
      _downKeys = previousKeys;
      for (const k in _mods) _mods[k] = previousMods[k];
      for (const k in _modifier) hotkeys2[k] = previousModifiers[k];
    }
  }
  function removeElementListeners(element, usedCaptures = []) {
    const remaining = (elementEventMap.get(element) || []).filter((item) => {
      if (usedCaptures.includes(item.capture)) return true;
      removeEvent(element, "keyup", item.keyupListenr, item.capture);
      removeEvent(element, "keydown", item.keydownListener, item.capture);
      return false;
    });
    if (remaining.length > 0) elementEventMap.set(element, remaining);
    else elementEventMap.delete(element);
  }
  function removeKeyEvent(element) {
    const values = Object.values(_handlers).flat();
    if (values.length <= 0 || elementEventMap.size <= 0) {
      resetPressedKeys();
      Array.from(elementEventMap.keys()).forEach((el) => removeElementListeners(el));
      Object.keys(_handlers).forEach((key) => delete _handlers[key]);
      if (winListendFocus) {
        const { listener, capture } = winListendFocus;
        removeEvent(window, "focus", listener, capture);
        removeEvent(window, "blur", listener, capture);
        winListendFocus = null;
      }
      if (winListendFullscreen && typeof document !== "undefined") {
        document.removeEventListener("fullscreenchange", winListendFullscreen.fullscreen);
        document.removeEventListener("webkitfullscreenchange", winListendFullscreen.webkit);
        winListendFullscreen = null;
      }
      if (winListendPrint) {
        removeEvent(window, "afterprint", winListendPrint);
        winListendPrint = null;
      }
      if (winListendKeyup) {
        removeEvent(window, "keyup", winListendKeyup);
        winListendKeyup = null;
      }
      return;
    }
    if (element) {
      const usedCaptures = values.filter((item) => item.element === element).map((item) => item.capture);
      removeElementListeners(element, usedCaptures);
    }
  }
  resetPressedKeys();
  const _api = {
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
    modifierMap
  };
  for (const a in _api) {
    const key = a;
    if (Object.prototype.hasOwnProperty.call(_api, key)) {
      hotkeys2[key] = _api[key];
    }
  }
  if (typeof window !== "undefined") {
    const _hotkeys = window.hotkeys;
    hotkeys2.noConflict = (deep) => {
      if (deep && window.hotkeys === hotkeys2) {
        window.hotkeys = _hotkeys;
      }
      return hotkeys2;
    };
    window.hotkeys = hotkeys2;
  }
  return hotkeys2;
}));
if (typeof module === "object" && module.exports) {
  module.exports.default = module.exports;
}
if (typeof define === "function" && define.amd) {
  define([], function() {
    return hotkeys;
  });
}
//# sourceMappingURL=hotkeys-js.umd.cjs.map
