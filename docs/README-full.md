# أطلس القاهرة — Cairo Atlas

> النسخة العربية أولًا، ثم الإنجليزية في القسم الثاني.

---

## 1. ما هذا

أطلس تفاعلي لمدينة القاهرة على مستوى **الأحياء (الأقسام)**، مبني بالكامل من بيانات عامة
نُزّلت فعلًا وقت البناء: حدود الأحياء من مجموعة البيانات التشغيلية المشتركة لمصر
(OCHA / CAPMAS)، وأرقام السكان من تعدادات 1996 و2006 و2017 وتقدير 2023،
والطبقات العملية من OpenStreetMap.

- **47 شكلًا** على الخريطة: 46 قسمًا إحصائيًا + «خارج الزمام» (الأرض الواقعة خارج
  النطاق الممسوح، ومساحتها 1,417 كم²، ولا رقم سكان لها لأنها ليست قسمًا في التعداد).
- **السكان 2017:** 9,539,673 — وهو مجموع الأقسام الـ46، ويطابق تمامًا إجمالي المحافظة
  المنشور في جدول التعداد.
- **المساحة:** 2,774 كم² مقيسة من أشكال الحدود، مقابل 2,770.9 كم² في ملف المصدر.
- **تاريخ البيانات:** 2026-12-13 · **تاريخ البناء:** 2026-12-13.

## 2. كيف تشغّله

**أسرع طريقة:** افتح الملف `dist/cairo-atlas.html` بالنقر المزدوج. ملف واحد مستقل
(حوالي 1.5 ميغابايت) يحتوي البيانات والترجمات كلها داخله: بلا سيرفر، بلا إنترنت، بلا تثبيت.

**نسخة التطوير:**

```bash
node scripts/serve.mjs      # ثم افتح http://localhost:5173/
```

**إعادة البناء من المصادر:**

```bash
npm run fetch     # ينزّل كل الملفات العامة إلى data/raw/ ويسجّل رابط كل ملف وبصمته
npm run build     # يحوّلها إلى data/*.json و data/*.geojson
npm run verify    # فحوص على الأرقام والمصادر والترجمات
npm run bundle    # يبني dist/cairo-atlas.html
```

يتطلب Node 18 أو أحدث، وبلا أي حزمة خارجية (لا `npm install`، لا CDN، لا خطوط من الإنترنت).

## 3. ما يعمل

- **خريطة 47 شكلًا** بحدود حقيقية، مع تكبير وتحريك بالسحب والعجلة، ومقياس رسم بالكيلومتر.
- **شبكة سداسية** بنمط ألعاب الحضارات، تُلوَّن بنفس متغير الخريطة.
- **14 متغير تلوين:** السكان في 1996 و2006 و2017 وتقدير 2023، الكثافة، المساحة،
  وعدد المستشفيات والمدارس والجامعات والحدائق والمولات والمباني الحكومية وأقسام الشرطة ومحطات المترو.
- **شريط زمني** لأزرار سنوات التعداد.
- **طبقات:** المترو والمونوريل والقطار الكهربائي، محطات المترو، محطات السكك الحديدية،
  المستشفيات، المدارس، الجامعات، الشرطة، المطافئ، الحدائق، المولات، المباني الحكومية،
  الطرق الرئيسية، الكباري، النيل، الحدود، الأسماء، الشبكة السداسية.
- **لوحة تفاصيل** لكل حي: بطاقات أرقام، جدول قيم مع سنة كل قيمة، رسم للسكان عبر سنوات التعداد،
  وعدد الخدمات المرسومة داخله.
- **لوحة تفاصيل لكل نقطة** (مستشفى، مدرسة، محطة، حديقة…) مع وسوم OSM.
- **ترتيب الأحياء** في قائمة قابلة للنقر تحدّد الحي على الخريطة.
- **بحث** يتقبّل اختلاف الهمزات والتاء المربوطة والتشكيل والحروف اللاتينية المشكولة.
- **جدول بيانات كامل** قابل للترتيب من أي عمود، مع صف إجماليات.
- **تصدير:** جدول الأحياء CSV، كل النقاط CSV، كل البيانات JSON (بترميز UTF-8 مع BOM ليفتح في Excel بعربية سليمة).
- **إحدى عشرة لغة** مع اتجاه RTL/LTR تلقائي، ومُحدِّد لغة، ولغة افتراضية قابلة للضبط وتُحفظ.
- **نافذة المصادر** داخل التطبيق: كل مصدر برابطه وترخيصه وتاريخه وحالته، وقائمة الفجوات،
  وجدول كل ملف منزّل ببصمة SHA-256.

## 4. اللغات

العربية، English، Français، Português، Español، Kiswahili، አማርኛ، Hausa، Yorùbá، isiZulu، Soomaali.

كل لغة في ملف مستقل: `src/i18n/<code>.json`، ببنية مسطحة `"key": "text"`.

**تنبيه مهم:** العربية والإنجليزية كُتبتا مع التطبيق. اللغات التسع الأخرى تُرجمت من نفس قائمة
المفاتيح (وبعضها مأخوذ من ترجمات أطلس أفريقيا حيث تطابق النص) **ولم يراجعها متحدث أصلي**، وتظهر
بنجمة في قائمة اللغة الافتراضية. لا تُعامَل كترجمات معتمدة.

## 5. المصادر

| # | الطبقة | المصدر | الرابط | الترخيص | تاريخ البيانات |
|---|---|---|---|---|---|
| 1 | حدود الأحياء — COD-AB Egypt, admin level 2 | OCHA / CAPMAS (HDX) | <https://data.humdata.org/dataset/cod-ab-egy> | CC BY-IGO | إصدار 2023 |
| 2 | تعداد 1996 و2006 و2017 وتقدير 2023 لكل قسم | CAPMAS، مُجمَّع في citypopulation.de | <https://www.citypopulation.de/en/egypt/admin/01__al_qāhirah/> | بيانات التعداد: CAPMAS (عامة) · التجميع: citypopulation.de بإسناد | تعداد 1996-11-19، 2006-11-11، 2017-03-28؛ تقدير 2023-07-01 |
| 3 | المترو والطرق والكباري والنيل والمستشفيات والمدارس والجامعات والشرطة والمطافئ والحدائق والمولات والمباني الحكومية | OpenStreetMap contributors، عبر Overpass API | <https://www.openstreetmap.org/copyright> | ODbL 1.0 | لقطة OSM بتاريخ 2026-12-13 |

كل ملف منزّل مع بصمته في `data/raw/manifest.json`، ومعروض داخل التطبيق.

### لماذا citypopulation.de وليس موقع الجهاز المركزي مباشرة؟

موقع CAPMAS صار تطبيق JavaScript بلا نقطة بيانات عامة، و`censusinfo.capmas.gov.eg` لم يعد
يُحلّ من الشبكة. الأرقام المستخدمة هي أرقام التعداد كما ينشرها citypopulation.de مع نسبتها إلى
CAPMAS، وقد تحقّقنا منها بمطابقة مجموع الأقسام الـ46 (9,539,673) مع إجمالي المحافظة المنشور
في نفس الجدول — تطابق تام.

## 6. الفجوات المعلنة داخل التطبيق

- **الأسر لكل حي:** غير موجودة في أي مصدر تم الحصول عليه، فالتطبيق يعرض شرطة بدل رقم مشتق.
- **سنوات تعداد ناقصة:** بعض الأحياء بلا رقم في 1996 أو 2006 في الجدول المنشور.
- **خارج الزمام:** شكل بلا رقم سكان لأنه ليس قسمًا في التعداد.
- **تبسيط الحدود:** خطوط الحدود مبسّطة للعرض، والمساحات مقيسة من الشكل المبسّط وتُعرض مساحة المصدر بجانبها.
- **تغطية OSM:** غير متساوية؛ عدد المدارس في حي ما يعكس ما هو مرسوم في OSM، لا ما هو موجود فعلًا.
- **خطوط المترو:** وسوم OSM لا تحمل رقم الخط بشكل موثوق، فالمجموعات الثلاث هي أنظمة السكك
  (مترو، مونوريل، قطار كهربائي خفيف) وليست خطوطًا مرقّمة.

---

## English

## What this is

An interactive atlas of the city of Cairo at **district (qism)** level, built entirely from public
data downloaded at build time: district boundaries from the Egypt Common Operational Dataset
(OCHA / CAPMAS), population from the 1996, 2006 and 2017 censuses plus the 2023 estimate, and the
practical layers from OpenStreetMap.

- **47 shapes**: 46 census qisms plus "outside the cadastral zone" (1,417 km² of desert fringe that
  is not a census unit, so it carries no population figure).
- **Population 2017:** 9,539,673 across the 46 qisms, which matches the published governorate total
  exactly.
- **Area:** 2,774 km² measured from the boundary geometry, against 2,770.9 km² in the source file.

## How to run it

Open `dist/cairo-atlas.html` by double-clicking: one self-contained file (~1.5 MB) with the data and
all translations inlined, no server, no network, no install. For development use
`node scripts/serve.mjs`, and rebuild with `npm run fetch && npm run build && npm run verify && npm run bundle`.

## Sources

| Layer | Source | Licence | Vintage |
|---|---|---|---|
| District boundaries | COD-AB Egypt admin level 2, OCHA / CAPMAS via HDX | CC BY-IGO | 2023 release |
| Population 1996 / 2006 / 2017 / 2023 estimate | CAPMAS census results, compiled by citypopulation.de | CAPMAS public census figures; compilation by citypopulation.de with attribution | censuses 1996-11-19, 2006-11-11, 2017-03-28; estimate 2023-07-01 |
| Metro, roads, bridges, Nile, hospitals, schools, universities, police, fire, parks, malls, government | OpenStreetMap contributors, via the Overpass API | ODbL 1.0 | OSM snapshot 2026-12-13 |

## Stated gaps

Households per district (no source obtained, shown as a dash rather than derived); missing census
years for a few districts; the non-census fringe polygon; simplified boundary lines; uneven OSM
coverage; metro lines grouped by rail system rather than by line number, because the OSM tags do not
carry a reliable line number.

## Languages

Arabic and English were written with the app. The other nine are translated from the same key list
(some strings reused from the Africa atlas where the wording matches) and have not been checked by a
native speaker; they are shown with an asterisk and must not be treated as final translations.

## Android

`android/` holds the WebView shell: a single activity, no permissions at all in the manifest (so the
app cannot reach the network even if the page asked), and a hardware back button that asks the page
first. Build with `ANDROID_HOME=~/android ./android/build.sh` (aapt2 + javac + d8 + zipalign + apksigner,
no Gradle).
