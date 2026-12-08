/**
 * Amount input helpers: thousand separators while typing + faint "تومان" suffix.
 * Used for manually-entered monetary amounts across the site.
 */
(function () {
  function toLatinDigits(str) {
    if (str == null) return '';
    const s = String(str);
    const fa = '۰۱۲۳۴۵۶۷۸۹';
    const ar = '٠١٢٣٤٥٦٧٨٩';
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      const fi = fa.indexOf(ch);
      if (fi !== -1) { out += String(fi); continue; }
      const ai = ar.indexOf(ch);
      if (ai !== -1) { out += String(ai); continue; }
      out += ch;
    }
    return out;
  }

  function digitsOnly(str) {
    return toLatinDigits(str).replace(/[^0-9]/g, '');
  }

  function formatGrouped(digits) {
    const d = digitsOnly(digits);
    if (!d) return '';
    return d.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function parseAmountNumber(value) {
    const d = digitsOnly(value);
    if (!d) return 0;
    const n = Number(d);
    return Number.isFinite(n) ? n : 0;
  }

  function wrapInput(input) {
    if (!input || input.dataset.amountWrapped === '1') return input.parentElement;
    const parent = input.parentNode;
    if (!parent) return null;
    // avoid double-wrap if already inside our wrapper
    if (parent.classList && parent.classList.contains('amount-input-wrap')) {
      input.dataset.amountWrapped = '1';
      return parent;
    }
    const wrap = document.createElement('div');
    wrap.className = 'amount-input-wrap';
    // preserve layout hints
    const cs = window.getComputedStyle ? window.getComputedStyle(input) : null;
    if (input.style.width) wrap.style.width = input.style.width;
    if (input.style.flex) wrap.style.flex = input.style.flex;
    if (input.style.margin) wrap.style.margin = input.style.margin;
    if (input.style.marginTop) wrap.style.marginTop = input.style.marginTop;
    if (input.style.marginBottom) wrap.style.marginBottom = input.style.marginBottom;
    if (input.style.marginLeft) wrap.style.marginLeft = input.style.marginLeft;
    if (input.style.marginRight) wrap.style.marginRight = input.style.marginRight;
    if (cs) {
      if (cs.display === 'block') wrap.style.display = 'block';
      if (cs.width && cs.width.endsWith('%')) wrap.style.width = cs.width;
    }
    const suffix = document.createElement('span');
    suffix.className = 'amount-input-suffix';
    suffix.textContent = 'تومان';
    suffix.setAttribute('aria-hidden', 'true');
    parent.insertBefore(wrap, input);
    wrap.appendChild(input);
    wrap.appendChild(suffix);
    input.dataset.amountWrapped = '1';
    // padding so text doesn't overlap suffix
    try {
      const pl = parseFloat(cs && cs.paddingLeft ? cs.paddingLeft : '0') || 0;
      if (pl < 56) input.style.paddingLeft = '64px';
    } catch (e) {}
    return wrap;
  }

  function setFormattedValue(input, rawDigitsOrValue, keepCaret) {
    const digits = digitsOnly(rawDigitsOrValue);
    const formatted = formatGrouped(digits);
    if (input.value !== formatted) {
      if (keepCaret && document.activeElement === input) {
        const old = input.value || '';
        const oldPos = typeof input.selectionStart === 'number' ? input.selectionStart : old.length;
        const digitsBefore = digitsOnly(old.slice(0, oldPos)).length;
        input.value = formatted;
        // restore caret by counting digits from left
        let pos = 0, seen = 0;
        while (pos < formatted.length && seen < digitsBefore) {
          if (/[0-9]/.test(formatted[pos])) seen++;
          pos++;
        }
        try { input.setSelectionRange(pos, pos); } catch (e) {}
      } else {
        input.value = formatted;
      }
    }
    input.dataset.amountDigits = digits;
    return formatted;
  }

  function enhanceAmountInput(input) {
    if (!input || input.dataset.amountEnhanced === '1') return;
    // convert number->text for formatting support
    if ((input.getAttribute('type') || '').toLowerCase() === 'number') {
      input.setAttribute('type', 'text');
    }
    input.setAttribute('inputmode', 'numeric');
    input.setAttribute('autocomplete', 'off');
    // wrap and add suffix
    wrapInput(input);
    // initial format if has value
    if (input.value) setFormattedValue(input, input.value, false);

    input.addEventListener('input', function (e) {
      setFormattedValue(input, input.value, true);
    });
    input.addEventListener('blur', function () {
      setFormattedValue(input, input.value, false);
    });
    input.addEventListener('paste', function () {
      setTimeout(function () { setFormattedValue(input, input.value, true); }, 0);
    });

    input.dataset.amountEnhanced = '1';
  }

  function getValue(inputOrId) {
    const el = typeof inputOrId === 'string' ? document.getElementById(inputOrId) : inputOrId;
    if (!el) return 0;
    return parseAmountNumber(el.value);
  }

  function setValue(inputOrId, value) {
    const el = typeof inputOrId === 'string' ? document.getElementById(inputOrId) : inputOrId;
    if (!el) return '';
    return setFormattedValue(el, value == null ? '' : String(Math.round(Number(value) || 0)), false);
  }

  function init(selectorOrRoot) {
    let root = document;
    let selector = '[data-amount-input], .js-amount-input';
    if (typeof selectorOrRoot === 'string') selector = selectorOrRoot;
    else if (selectorOrRoot && selectorOrRoot.querySelectorAll) { root = selectorOrRoot; }
    const nodes = root.querySelectorAll(selector);
    nodes.forEach(enhanceAmountInput);
  }

  function initByIds(ids) {
    (ids || []).forEach(function (id) {
      const el = document.getElementById(id);
      if (el) enhanceAmountInput(el);
    });
  }

  // inject base styles once
  function ensureStyles() {
    if (document.getElementById('amount-input-styles')) return;
    const style = document.createElement('style');
    style.id = 'amount-input-styles';
    style.textContent = `
      .amount-input-wrap{position:relative;display:inline-block;width:100%;}
      .amount-input-wrap > input{width:100%;box-sizing:border-box;}
      .amount-input-suffix{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:rgba(255,255,255,0.35);font-size:12px;pointer-events:none;line-height:1;}
      /* light contexts fallback */
      .amount-input-wrap.light .amount-input-suffix,.amount-input-wrap[data-theme="light"] .amount-input-suffix{color:rgba(0,0,0,0.35);}
    `;
    document.head.appendChild(style);
  }

  function autoEnhanceMarked(root) {
    ensureStyles();
    init(root || document);
  }

  // expose
  window.AmountInput = {
    toLatinDigits: toLatinDigits,
    digitsOnly: digitsOnly,
    formatGrouped: formatGrouped,
    parse: parseAmountNumber,
    enhance: enhanceAmountInput,
    init: init,
    initByIds: initByIds,
    get: getValue,
    set: setValue,
    ensureStyles: ensureStyles,
    autoEnhanceMarked: autoEnhanceMarked,
  };

  function observe() {
    if (!window.MutationObserver || !document.body) return;
    var mo = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var m = mutations[i];
        if (!m.addedNodes) continue;
        for (var j = 0; j < m.addedNodes.length; j++) {
          var node = m.addedNodes[j];
          if (!node || node.nodeType !== 1) continue;
          if (node.matches && (node.matches('[data-amount-input], .js-amount-input'))) enhanceAmountInput(node);
          if (node.querySelectorAll) init(node);
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { ensureStyles(); autoEnhanceMarked(document); observe(); });
  } else {
    ensureStyles();
    autoEnhanceMarked(document);
    observe();
  }
})();
