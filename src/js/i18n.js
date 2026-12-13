/* i18n.js — one translation file per language, number formatting, direction. */
(function () {
  const Atlas = (window.Atlas = window.Atlas || {});

  // The eleven interface languages. `dir` drives RTL/LTR for the whole document.
  const LANGS = [
    { code: 'ar', native: 'العربية', dir: 'rtl' },
    { code: 'en', native: 'English', dir: 'ltr' },
    { code: 'fr', native: 'Français', dir: 'ltr', reviewed: false },
    { code: 'pt', native: 'Português', dir: 'ltr', reviewed: false },
    { code: 'es', native: 'Español', dir: 'ltr', reviewed: false },
    { code: 'sw', native: 'Kiswahili', dir: 'ltr', reviewed: false },
    { code: 'am', native: 'አማርኛ', dir: 'ltr', reviewed: false },
    { code: 'ha', native: 'Hausa', dir: 'ltr', reviewed: false },
    { code: 'yo', native: 'Yorùbá', dir: 'ltr', reviewed: false },
    { code: 'zu', native: 'isiZulu', dir: 'ltr', reviewed: false },
    { code: 'so', native: 'Soomaali', dir: 'ltr', reviewed: false },
  ];

  // BCP 47 tags used for Intl. Arabic keeps Latin digits, which is what data
  // tables and coordinates use in Egypt.
  const LOCALE = {
    ar: 'ar-EG-u-nu-latn', en: 'en-GB', fr: 'fr-FR', pt: 'pt-PT', es: 'es-ES',
    sw: 'sw-KE', am: 'am-ET', ha: 'ha-NG', yo: 'yo-NG', zu: 'zu-ZA', so: 'so-SO',
  };

  const dict = {};
  let lang = 'ar';

  async function load() {
    if (window.__ATLAS_I18N__) {
      Object.assign(dict, window.__ATLAS_I18N__);
      return;
    }
    await Promise.all(LANGS.map(async (l) => {
      const res = await fetch(`i18n/${l.code}.json`);
      if (!res.ok) throw new Error(`i18n/${l.code}.json: HTTP ${res.status}`);
      dict[l.code] = await res.json();
    }));
  }

  function set(code) {
    lang = dict[code] ? code : 'en';
    const meta = LANGS.find((l) => l.code === lang) || LANGS[1];
    document.documentElement.lang = lang;
    document.documentElement.dir = meta.dir;
    return lang;
  }

  /** Translate a key; falls back to English, then to the key itself. */
  function t(key) {
    const d = dict[lang] || {};
    if (d[key] != null) return d[key];
    const e = dict.en || {};
    if (e[key] != null) return e[key];
    return key;
  }

  /** Pick a localised field out of a data object: {ar: '…', en: '…'} */
  function pick(obj, field) {
    if (!obj) return '';
    const v = obj[field];
    if (v == null) return '';
    if (typeof v === 'string') return v;
    return v[lang] || v.en || Object.values(v)[0] || '';
  }

  const cache = {};
  function nf(opts) {
    const key = lang + JSON.stringify(opts);
    if (!cache[key]) {
      try { cache[key] = new Intl.NumberFormat(LOCALE[lang] || 'en', opts); }
      catch (e) { cache[key] = new Intl.NumberFormat('en', opts); }
    }
    return cache[key];
  }

  function num(v, digits) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    return nf({ maximumFractionDigits: digits || 0, minimumFractionDigits: 0 }).format(v);
  }

  function compact(v) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '—';
    const abs = Math.abs(v);
    if (abs >= 1e9) return nf({ maximumFractionDigits: 1 }).format(v / 1e9) + 'B';
    if (abs >= 1e6) return nf({ maximumFractionDigits: 1 }).format(v / 1e6) + 'M';
    if (abs >= 1e4) return nf({ maximumFractionDigits: 0 }).format(v / 1e3) + 'k';
    return num(v, abs < 10 ? 1 : 0);
  }

  /** Money in billions, the way GDP is read at this scale. */
  function billions(v) {
    if (!Number.isFinite(v)) return '—';
    if (Math.abs(v) >= 1e9) return nf({ maximumFractionDigits: 0 }).format(v / 1e9) + 'B';
    if (Math.abs(v) >= 1e6) return nf({ maximumFractionDigits: 1 }).format(v / 1e6) + 'M';
    return num(v, 0);
  }

  function date(iso) {
    if (!iso) return '—';
    try {
      return new Intl.DateTimeFormat(LOCALE[lang] || 'en', { dateStyle: 'medium' }).format(new Date(iso));
    } catch (e) { return iso; }
  }

  Atlas.i18n = { LANGS, LOCALE, load, set, t, pick, num, compact, billions, date, get lang() { return lang; } };
})();
