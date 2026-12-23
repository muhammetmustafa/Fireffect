/**
 * Currency data: ISO codes, the ways people write them, and conversion helpers.
 * Loaded by background, options, and content scripts (safe to inject repeatedly).
 */
(() => {
  if (globalThis.FireffectCurrencies) return;

  const FIAT_CODES = (
    "AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD " +
    "CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD " +
    "GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KRW KWD KYD KZT LAK " +
    "LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD " +
    "OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN " +
    "SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XOF XPF " +
    "YER ZAR ZMW"
  ).split(" ");
  const CRYPTO_CODES = ["BTC", "ETH", "LTC", "XRP", "SOL", "BNB", "DOGE", "USDT", "USDC"];
  const ALL_CODES = [...FIAT_CODES, ...CRYPTO_CODES];

  /** Codes also accepted in lowercase ("1000usd"). The rest collide with words ("all", "try", "top"). */
  const LOWERCASE_OK = new Set(
    (
      "USD EUR GBP JPY CNY INR AUD CAD NZD CHF HKD SGD TWD KRW SEK NOK DKK PLN CZK HUF THB MYR IDR VND AED " +
      "SAR ILS ZAR BRL MXN RUB UAH KZT PKR BDT LKR NPR EGP NGN KES GHS QAR KWD BHD OMR JOD IRR IQD AZN BGN " +
      "RON CLP UYU BTC USDT USDC"
    ).split(" ")
  );

  /** Extra evidence required for codes that commonly mean something else ("TOP 10", "PHP 8", "COP 28"). */
  const CODE_RULES = {
    ALL: { noPrefix: true, formatted: true },
    TOP: { noPrefix: true, formatted: true },
    CUP: { noPrefix: true, formatted: true },
    SOS: { noPrefix: true, formatted: true },
    AMD: { formattedPrefix: true },
    PHP: { min: 10 },
    COP: { min: 100 },
  };

  /**
   * Symbols and names shared by several currencies. Resolved from the page's declared
   * currency, then its country (domain / lang), then the default. No default = no guess.
   */
  const FAMILIES = {
    dollar: {
      default: "USD",
      byRegion: {
        US: "USD", CA: "CAD", AU: "AUD", NZ: "NZD", HK: "HKD", SG: "SGD", TW: "TWD", MX: "MXN", AR: "ARS",
        CL: "CLP", CO: "COP", UY: "UYU", DO: "DOP", CU: "CUP", JM: "JMD", TT: "TTD", BB: "BBD", BS: "BSD",
        BZ: "BZD", BM: "BMD", FJ: "FJD", GY: "GYD", KY: "KYD", LR: "LRD", NA: "NAD", SB: "SBD", SR: "SRD",
        BN: "BND",
      },
    },
    yen: { default: "JPY", byRegion: { JP: "JPY", CN: "CNY" } },
    yuan: { default: "CNY", byRegion: { CN: "CNY", TW: "TWD", HK: "HKD", MO: "MOP" } },
    pound: {
      default: "GBP",
      byRegion: { UK: "GBP", GB: "GBP", EG: "EGP", LB: "LBP", SY: "SYP", GI: "GIP", FK: "FKP" },
    },
    krona: { default: "SEK", byRegion: { SE: "SEK", NO: "NOK", DK: "DKK", IS: "ISK" } },
    krone: { default: "NOK", byRegion: { NO: "NOK", DK: "DKK" } },
    rupee: {
      default: "INR",
      byRegion: { IN: "INR", PK: "PKR", LK: "LKR", NP: "NPR", MU: "MUR", SC: "SCR" },
    },
    rial: { default: "IRR", byRegion: { IR: "IRR", OM: "OMR", YE: "YER", SA: "SAR", QA: "QAR" } },
    riyal: { default: "SAR", byRegion: { SA: "SAR", QA: "QAR" } },
    dirham: { default: "AED", byRegion: { AE: "AED", MA: "MAD" } },
    dinar: {
      default: null,
      byRegion: {
        KW: "KWD", BH: "BHD", JO: "JOD", IQ: "IQD", TN: "TND", DZ: "DZD", LY: "LYD", RS: "RSD",
      },
    },
    peso: {
      default: "MXN",
      byRegion: {
        MX: "MXN", AR: "ARS", CL: "CLP", CO: "COP", UY: "UYU", DO: "DOP", CU: "CUP", PH: "PHP",
      },
    },
    franc: { default: "CHF", byRegion: { CH: "CHF", SN: "XOF", CI: "XOF", CM: "XAF", RW: "RWF" } },
    cfa: { default: "XOF", byRegion: { CM: "XAF", GA: "XAF", TD: "XAF", CG: "XAF", CF: "XAF" } },
    shilling: { default: "KES", byRegion: { KE: "KES", TZ: "TZS", UG: "UGX" } },
    lira: { default: "TRY", byRegion: { TR: "TRY", LB: "LBP", SY: "SYP" } },
    ruble: { default: "RUB", byRegion: { RU: "RUB", BY: "BYN" } },
    cent: {
      default: "USD",
      byRegion: {
        US: "USD", CA: "CAD", AU: "AUD", NZ: "NZD", SG: "SGD", HK: "HKD",
        DE: "EUR", FR: "EUR", IE: "EUR", NL: "EUR", IT: "EUR", ES: "EUR", AT: "EUR", BE: "EUR", FI: "EUR",
      },
    },
  };

  /**
   * Written forms. `code` is an ISO code or "@family". Variants are "|"-separated.
   *   at:      "both" (default), "prefix" or "suffix" — side of the number it may appear on
   *   cs:      case-sensitive
   *   regions: only on pages from these countries (short forms that are ambiguous elsewhere)
   *   mult:    subunits / superunits (cents, toman)
   *   min:     ignore smaller amounts
   *   word:    a spelled-out name; also allowed after "five hundred" and in "10-dollar"
   */
  const MARKERS = [
    // Symbols
    { code: "@dollar", v: "$|﹩" },
    { code: "USD", v: "US$|U$|U.S.$|US $|$US|$ US|USD$" },
    { code: "CAD", v: "CA$|C$|CDN$|CAN$|$CA|$ CA" },
    { code: "AUD", v: "AU$|A$|$AU|$ AU" },
    { code: "NZD", v: "NZ$|$NZ|$ NZ" },
    { code: "HKD", v: "HK$|$HK" },
    { code: "SGD", v: "SG$|S$" },
    { code: "TWD", v: "NT$|NTD|新台幣|新臺幣|台幣|臺幣|台币" },
    { code: "BRL", v: "R$" },
    { code: "MXN", v: "MX$|Mex$" },
    { code: "ARS", v: "AR$" },
    { code: "CLP", v: "CLP$|CL$" },
    { code: "COP", v: "COL$|COP$" },
    { code: "UYU", v: "$U|UY$" },
    { code: "DOP", v: "RD$" },
    { code: "JMD", v: "J$|JA$" },
    { code: "TTD", v: "TT$" },
    { code: "BBD", v: "Bds$" },
    { code: "BZD", v: "BZ$" },
    { code: "XCD", v: "EC$" },
    { code: "FJD", v: "FJ$" },
    { code: "NAD", v: "N$" },
    { code: "MOP", v: "MOP$" },
    { code: "EUR", v: "€|€uro" },
    { code: "@pound", v: "£|₤" },
    { code: "EGP", v: "E£|EG£|ج.م|جنيه مصري" },
    { code: "@yen", v: "¥" },
    { code: "CNY", v: "CN¥|RMB¥|RMB|人民币|人民幣" },
    { code: "JPY", v: "JP¥|日元|日圓|日本円" },
    { code: "INR", v: "₹|₹." },
    { code: "@rupee", v: "₨|Rs", cs: true },
    { code: "@rupee", v: "Rs.|Re.", cs: true, at: "prefix" },
    { code: "RUB", v: "₽" },
    { code: "KRW", v: "₩" },
    { code: "TRY", v: "₺" },
    { code: "TRY", v: "TL", cs: true },
    { code: "VND", v: "₫|VNĐ" },
    { code: "ILS", v: "₪|NIS", cs: true },
    { code: "UAH", v: "₴" },
    { code: "NGN", v: "₦" },
    { code: "PHP", v: "₱|Php" , cs: true, min: 10 },
    { code: "THB", v: "฿" },
    { code: "CRC", v: "₡" },
    { code: "PYG", v: "₲" },
    { code: "GHS", v: "₵|GH₵|GH¢" },
    { code: "KZT", v: "₸" },
    { code: "AZN", v: "₼" },
    { code: "GEL", v: "₾" },
    { code: "LAK", v: "₭" },
    { code: "MNT", v: "₮" },
    { code: "BDT", v: "৳" },
    { code: "AFN", v: "؋" },
    { code: "AMD", v: "֏" },
    { code: "KHR", v: "៛" },
    { code: "@rial", v: "﷼" },
    { code: "BTC", v: "₿" },
    { code: "ETH", v: "Ξ" },
    { code: "@cent", v: "¢", mult: 0.01, at: "suffix" },

    // Latin abbreviations
    { code: "@krona", v: "kr" },
    { code: "@krona", v: "kr.", at: "prefix" },
    { code: "CHF", v: "SFr|Fr.|SFr.", cs: true, at: "prefix" },
    { code: "CHF", v: "Fr|SFr", cs: true, at: "suffix", regions: ["CH"] },
    { code: "PLN", v: "zł|zl|złotych|złote|złoty|zloty|zlotys", at: "suffix" },
    { code: "CZK", v: "Kč", at: "both" },
    { code: "HUF", v: "Ft", cs: true, at: "suffix", regions: ["HU"] },
    { code: "RON", v: "lei|leu", at: "suffix" },
    { code: "MYR", v: "RM", cs: true },
    { code: "IDR", v: "Rp", cs: true },
    { code: "IDR", v: "Rp.", cs: true, at: "prefix" },
    { code: "AED", v: "Dhs|Dh", cs: true },
    { code: "AED", v: "Dhs.|Dh.", cs: true, at: "prefix" },
    { code: "@dirham", v: "DH", cs: true, regions: ["MA", "AE"] },
    { code: "SAR", v: "SR", cs: true, regions: ["SA"] },
    { code: "QAR", v: "QR", cs: true, regions: ["QA"] },
    { code: "KWD", v: "KD", cs: true, regions: ["KW"] },
    { code: "BHD", v: "BD", cs: true, regions: ["BH"] },
    { code: "JOD", v: "JD", cs: true, regions: ["JO"] },
    { code: "TND", v: "DT", cs: true, regions: ["TN"] },
    { code: "DZD", v: "DA", cs: true, regions: ["DZ"] },
    { code: "EGP", v: "LE|L.E.", cs: true, regions: ["EG"] },
    { code: "ZAR", v: "R", cs: true, at: "prefix", regions: ["ZA"] },
    { code: "GTQ", v: "Q", cs: true, at: "prefix", regions: ["GT"] },
    { code: "HNL", v: "L", cs: true, at: "prefix", regions: ["HN"] },
    { code: "BWP", v: "P", cs: true, at: "prefix", regions: ["BW"] },
    { code: "PEN", v: "S/|S/.", cs: true, at: "prefix" },
    { code: "PAB", v: "B/.", cs: true, at: "prefix" },
    { code: "BOB", v: "Bs|Bs.", cs: true, regions: ["BO"] },
    { code: "VES", v: "Bs|Bs.", cs: true, regions: ["VE"] },
    { code: "KES", v: "KSh|Ksh|KShs", cs: true },
    { code: "KES", v: "KSh.|Ksh.", cs: true, at: "prefix" },
    { code: "TZS", v: "TSh|Tsh", cs: true },
    { code: "UGX", v: "USh|Ush", cs: true },
    { code: "@cfa", v: "FCFA|F CFA|CFA", cs: true },
    { code: "BDT", v: "Tk", cs: true },
    { code: "BDT", v: "Tk.", cs: true, at: "prefix" },
    { code: "RSD", v: "din", at: "suffix", regions: ["RS"] },
    { code: "UZS", v: "so'm", at: "suffix" },

    // Cyrillic
    { code: "@ruble", v: "руб|рублей|рубля|рубль|рублях|р", at: "suffix" },
    { code: "RUB", v: "коп|копеек|копейки", mult: 0.01, at: "suffix" },
    { code: "UAH", v: "грн|гривень|гривні|гривня|гривен", at: "suffix" },
    { code: "KZT", v: "тг|тенге", at: "suffix" },
    { code: "BGN", v: "лв|лева", at: "suffix" },
    { code: "MKD", v: "ден|денари", at: "suffix" },
    { code: "RSD", v: "дин|динара", at: "suffix" },
    { code: "KGS", v: "сом|сомов", at: "suffix" },
    { code: "UZS", v: "сум|сўм", at: "suffix" },
    { code: "USD", v: "долл|долларов|доллара|доллар|доларів", at: "suffix" },
    { code: "EUR", v: "евро|євро", at: "suffix" },

    // CJK, Thai, Vietnamese
    { code: "@yuan", v: "元|圓|圆|块钱|块|塊", at: "suffix" },
    { code: "CNY", v: "角", mult: 0.1, at: "suffix" },
    { code: "JPY", v: "円", at: "suffix" },
    { code: "KRW", v: "원", at: "suffix" },
    { code: "USD", v: "美元|美金|米ドル|ドル|달러|미국 달러" },
    { code: "EUR", v: "欧元|歐元|ユーロ|유로" },
    { code: "GBP", v: "英镑|英鎊|ポンド|파운드" },
    { code: "HKD", v: "港元|港币|港幣" },
    { code: "KRW", v: "韩元|韓元|ウォン" },
    { code: "CNY", v: "人民元|위안" },
    { code: "JPY", v: "엔", at: "suffix" },
    { code: "THB", v: "บาท", at: "suffix" },
    { code: "VND", v: "đ|đồng", at: "suffix" },

    // Arabic, Persian, Hebrew, Hindi
    { code: "IRR", v: "تومان|تومن|toman|tomans", mult: 10, at: "suffix", word: true },
    { code: "@rial", v: "ریال|ريال", at: "suffix" },
    { code: "SAR", v: "ر.س|ريال سعودي" },
    { code: "QAR", v: "ر.ق|ريال قطري" },
    { code: "OMR", v: "ر.ع|ريال عماني" },
    { code: "AED", v: "د.إ|درهم إماراتي" },
    { code: "MAD", v: "د.م|درهم مغربي" },
    { code: "@dirham", v: "درهم", at: "suffix" },
    { code: "KWD", v: "د.ك|دينار كويتي" },
    { code: "BHD", v: "د.ب|دينار بحريني" },
    { code: "JOD", v: "د.أ|دينار أردني" },
    { code: "IQD", v: "د.ع|دينار عراقي" },
    { code: "@dinar", v: "دينار", at: "suffix" },
    { code: "EGP", v: "جنيه", at: "suffix" },
    { code: "@lira", v: "ليرة|لیر", at: "suffix" },
    { code: "USD", v: "دلار|دولار", at: "suffix" },
    { code: "EUR", v: "یورو|يورو", at: "suffix" },
    { code: "ILS", v: 'ש"ח|ש״ח|שקל|שקלים|שקל חדש', at: "suffix" },
    { code: "INR", v: "रुपये|रुपए|रुपया|रु", at: "suffix" },

    // Spelled-out names
    { code: "USD", v: "US dollars|US dollar|U.S. dollars|U.S. dollar|American dollars|greenbacks", at: "suffix", word: true },
    { code: "CAD", v: "Canadian dollars|Canadian dollar", at: "suffix", word: true },
    { code: "AUD", v: "Australian dollars|Australian dollar|Aussie dollars", at: "suffix", word: true },
    { code: "NZD", v: "New Zealand dollars|New Zealand dollar", at: "suffix", word: true },
    { code: "HKD", v: "Hong Kong dollars|Hong Kong dollar", at: "suffix", word: true },
    { code: "SGD", v: "Singapore dollars|Singapore dollar", at: "suffix", word: true },
    { code: "TWD", v: "Taiwan dollars|New Taiwan dollars", at: "suffix", word: true },
    { code: "@dollar", v: "dollars|dollar|dólares|dólar|dolares|dollari|dolar", at: "suffix", word: true },
    { code: "@dollar", v: "bucks|buck", cs: true, at: "suffix", word: true },
    { code: "@cent", v: "cents|cent", cs: true, mult: 0.01, at: "suffix", word: true },
    { code: "EUR", v: "euros|euro|euroa|eur.", at: "suffix", word: true },
    { code: "GBP", v: "pounds sterling|pound sterling|British pounds|British pound|quid", at: "suffix", word: true },
    { code: "GBP", v: "pence", mult: 0.01, at: "suffix", word: true },
    { code: "EGP", v: "Egyptian pounds|Egyptian pound", at: "suffix", word: true },
    { code: "JPY", v: "Japanese yen|yen", at: "suffix", word: true },
    { code: "CNY", v: "Chinese yuan|yuan|renminbi|kuai", at: "suffix", word: true },
    { code: "KRW", v: "Korean won|South Korean won", at: "suffix", word: true },
    { code: "KRW", v: "won", cs: true, min: 1000, at: "suffix", word: true },
    { code: "INR", v: "Indian rupees|Indian rupee", at: "suffix", word: true },
    { code: "PKR", v: "Pakistani rupees", at: "suffix", word: true },
    { code: "@rupee", v: "rupees|rupee", at: "suffix", word: true },
    { code: "@ruble", v: "rubles|ruble|roubles|rouble", at: "suffix", word: true },
    { code: "TRY", v: "Turkish lira|Turkish liras|Türk Lirası|lirası", at: "suffix", word: true },
    { code: "@lira", v: "lira|liras", at: "suffix", word: true },
    { code: "CHF", v: "Swiss francs|Swiss franc|Franken", at: "suffix", word: true },
    { code: "@franc", v: "francs|franc", at: "suffix", word: true },
    { code: "SEK", v: "Swedish kronor|Swedish krona|kronor|krona", at: "suffix", word: true },
    { code: "NOK", v: "Norwegian kroner|Norwegian krone", at: "suffix", word: true },
    { code: "DKK", v: "Danish kroner|Danish krone", at: "suffix", word: true },
    { code: "@krone", v: "kroner|krone", at: "suffix", word: true },
    { code: "ISK", v: "krónur|króna", at: "suffix", word: true },
    { code: "CZK", v: "koruna|koruny|korun", at: "suffix", word: true },
    { code: "HUF", v: "forints|forint", at: "suffix", word: true },
    { code: "THB", v: "baht", at: "suffix", word: true },
    { code: "MYR", v: "ringgit", at: "suffix", word: true },
    { code: "IDR", v: "rupiah", at: "suffix", word: true },
    { code: "VND", v: "dong", cs: true, min: 1000, at: "suffix", word: true },
    { code: "ILS", v: "shekels|shekel", at: "suffix", word: true },
    { code: "@dirham", v: "dirhams|dirham", at: "suffix", word: true },
    { code: "@riyal", v: "riyals|riyal", at: "suffix", word: true },
    { code: "@rial", v: "rials|rial", at: "suffix", word: true },
    { code: "@dinar", v: "dinars|dinar", at: "suffix", word: true },
    { code: "NGN", v: "naira", at: "suffix", word: true },
    { code: "GHS", v: "cedis|cedi", at: "suffix", word: true },
    { code: "ZAR", v: "rands|rand", at: "suffix", word: true },
    { code: "BRL", v: "reais", at: "suffix", word: true },
    { code: "MXN", v: "Mexican pesos|pesos mexicanos", at: "suffix", word: true },
    { code: "ARS", v: "pesos argentinos|Argentine pesos", at: "suffix", word: true },
    { code: "COP", v: "pesos colombianos|Colombian pesos", at: "suffix", word: true },
    { code: "CLP", v: "pesos chilenos|Chilean pesos", at: "suffix", word: true },
    { code: "PHP", v: "Philippine pesos", at: "suffix", word: true },
    { code: "@peso", v: "pesos|peso", at: "suffix", word: true },
    { code: "PEN", v: "soles", at: "suffix", word: true, regions: ["PE"] },
    { code: "UAH", v: "hryvnias|hryvnia", at: "suffix", word: true },
    { code: "KZT", v: "tenge", at: "suffix", word: true },
    { code: "BDT", v: "taka", at: "suffix", word: true },
    { code: "AZN", v: "manat", at: "suffix", word: true },
    { code: "GEL", v: "lari", at: "suffix", word: true },
    { code: "BGN", v: "leva", at: "suffix", word: true },
    { code: "@shilling", v: "shillings", at: "suffix", word: true },
    { code: "BTC", v: "bitcoins|bitcoin", at: "suffix", word: true },
  ];

  for (const code of ALL_CODES) {
    MARKERS.push({ code, v: code, cs: !LOWERCASE_OK.has(code), isCode: true, ...CODE_RULES[code] });
  }

  /** "." followed by three digits is a thousands separator for these ("€1.299"). */
  const DOT_THOUSANDS = new Set(
    (
      "EUR BRL ARS CLP COP UYU PYG IDR VND TRY DKK NOK ISK SEK CZK PLN HUF RON BGN RSD MKD BAM ALL " +
      "RUB UAH BYN IRR CRC BOB VES"
    ).split(" ")
  );
  /** ...and a decimal point for these ("KWD 1.250"). */
  const THREE_DECIMALS = new Set(["KWD", "BHD", "OMR", "JOD", "TND", "LYD", "IQD", ...CRYPTO_CODES]);

  function resolveCode(code, context = {}) {
    if (!code.startsWith("@")) return code;
    const family = FAMILIES[code.slice(1)];
    if (context.pageCurrency && familyCodes(family).has(context.pageCurrency)) {
      return context.pageCurrency;
    }
    for (const region of context.regions || []) {
      if (family.byRegion[region]) return family.byRegion[region];
    }
    return family.default;
  }

  function familyCodes(family) {
    if (!family.codes) {
      family.codes = new Set(Object.values(family.byRegion));
      if (family.default) family.codes.add(family.default);
    }
    return family.codes;
  }

  /** True when an explicit code may refine a symbol: "$50 CAD" yes, "$50 EUR" no. */
  function codeRefines(markerCode, isoCode) {
    if (!markerCode.startsWith("@")) return markerCode === isoCode;
    return familyCodes(FAMILIES[markerCode.slice(1)]).has(isoCode);
  }

  function convert(amount, from, to, rates) {
    const fromRate = rates?.[from];
    const toRate = rates?.[to];
    if (!(fromRate > 0) || !(toRate > 0)) return null;
    return (amount / fromRate) * toRate;
  }

  function formatMoney(amount, code, { compact = true } = {}) {
    const abs = Math.abs(amount);
    const options = { style: "currency", currency: code };
    if (compact && abs >= 1e6) {
      options.notation = "compact";
      options.minimumFractionDigits = 0;
      options.maximumFractionDigits = 2;
    } else if (abs > 0 && (abs < 0.01 || (CRYPTO_CODES.includes(code) && abs < 1))) {
      options.minimumSignificantDigits = 1;
      options.maximumSignificantDigits = 3;
    }
    try {
      return new Intl.NumberFormat(undefined, options).format(amount);
    } catch {
      // Codes that are not three letters (USDT, DOGE) are rejected by Intl.
      const digits = abs < 1 ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: 2 };
      return `${new Intl.NumberFormat(undefined, digits).format(amount)} ${code}`;
    }
  }

  const DEFAULT_SETTINGS = { enabled: true, target: "USD", position: "after" };

  function normalizeSettings(raw) {
    return {
      enabled: raw?.enabled !== false,
      target: ALL_CODES.includes(raw?.target) ? raw.target : DEFAULT_SETTINGS.target,
      position: raw?.position === "before" ? "before" : "after",
    };
  }

  globalThis.FireffectCurrencies = {
    FIAT_CODES,
    CRYPTO_CODES,
    ALL_CODES,
    MARKERS,
    DOT_THOUSANDS,
    THREE_DECIMALS,
    resolveCode,
    codeRefines,
    convert,
    formatMoney,
    normalizeSettings,
  };
})();
