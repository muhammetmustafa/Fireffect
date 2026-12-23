const test = require("node:test");
const assert = require("node:assert/strict");

require("../shared/currencies.js");
require("../shared/money-parser.js");
const { parse } = globalThis.FireffectMoneyParser;

/** Compact form: "1000 USD", "10..20 EUR", joined by "; ". */
function read(text, context) {
  return parse(text, context)
    .map((m) => `${m.values.map((v) => Number(v.toFixed(6))).join("..")} ${m.code}`)
    .join("; ");
}

function table(name, cases, context) {
  test(name, () => {
    for (const [text, expected] of cases) {
      assert.equal(read(text, context), expected, `input: ${JSON.stringify(text)}`);
    }
  });
}

table("requested formats", [
  ["1000usd", "1000 USD"],
  ["1000$", "1000 USD"],
  ["1,000,000rmb", "1000000 CNY"],
]);

table("codes and symbols on either side", [
  ["$1000", "1000 USD"],
  ["$ 1,234.56", "1234.56 USD"],
  ["USD 1000", "1000 USD"],
  ["USD1000", "1000 USD"],
  ["Price (USD): 1000", "1000 USD"],
  ["US$50", "50 USD"],
  ["U.S.$50", "50 USD"],
  ["$50 USD", "50 USD"],
  ["$50 CAD", "50 CAD"],
  ["$50 (AUD)", "50 AUD"],
  ["CAD $50", "50 CAD"],
  ["$CAD 50", "50 CAD"],
  ["50$ CAD", "50 CAD"],
  ["C$20, A$30, NZ$40, HK$50, S$60, NT$70, R$80", "20 CAD; 30 AUD; 40 NZD; 50 HKD; 60 SGD; 70 TWD; 80 BRL"],
  ["£9.99", "9.99 GBP"],
  ["₹500", "500 INR"],
  ["Rs. 500", "500 INR"],
  ["500 ₽", "500 RUB"],
  ["500 руб.", "500 RUB"],
  ["₩10,000", "10000 KRW"],
  ["RM 25", "25 MYR"],
  ["Rp 150.000", "150000 IDR"],
  ["500 TL", "500 TRY"],
  ["120 zł", "120 PLN"],
  ["299 Kč", "299 CZK"],
  ["CHF 45.50", "45.5 CHF"],
  ["S/ 50", "50 PEN"],
  ["99 kr", "99 SEK"],
  ["0.5 BTC", "0.5 BTC"],
  ["99¢", "0.99 USD"],
]);

table("number formats", [
  ["1.234,56 €", "1234.56 EUR"],
  ["€1.299", "1299 EUR"],
  ["1 234 567,89 €", "1234567.89 EUR"],
  ["1\u202f234,50\u00a0€", "1234.5 EUR"],
  ["CHF 1'234.50", "1234.5 CHF"],
  ["CHF 1’234.50", "1234.5 CHF"],
  ["₹12,34,567", "1234567 INR"],
  ["$3.459", "3.459 USD"],
  ["$.99", "0.99 USD"],
  ["KWD 1.250", "1.25 KWD"],
  ["100,- €", "100 EUR"],
  ["CHF 5.–", "5 CHF"],
  ["5€50", "5.5 EUR"],
  ["-$50", "-50 USD"],
  ["$-50", "-50 USD"],
  ["−50 €", "-50 EUR"],
  ["１０００円", "1000 JPY"],
]);

table("magnitudes", [
  ["$10k", "10000 USD"],
  ["$1.5M", "1500000 USD"],
  ["$2 billion", "2000000000 USD"],
  ["3bn USD", "3000000000 USD"],
  ["5 M€", "5000000 EUR"],
  ["2,5 Mio. €", "2500000 EUR"],
  ["₹5 lakh", "500000 INR"],
  ["₹2 crore", "20000000 INR"],
  ["5 млн руб", "5000000 RUB"],
  ["100万円", "1000000 JPY"],
  ["1億2000万円", "120000000 JPY"],
  ["3.5万元", "35000 CNY"],
  ["5만원", "50000 KRW"],
]);

table("ranges", [
  ["$10-20", "10..20 USD"],
  ["$10 – $20", "10 USD; 20 USD"],
  ["10-20 USD", "10..20 USD"],
  ["€5 to 10 per day", "5..10 EUR"],
  ["$1-2 million", "1000000..2000000 USD"],
  ["$10 - 15 items", "10 USD"],
]);

table("spelled-out names", [
  ["20 dollars", "20 USD"],
  ["a 10-dollar bill", "10 USD"],
  ["50 Canadian dollars", "50 CAD"],
  ["five hundred dollars", "500 USD"],
  ["one hundred and twenty-five euros", "125 EUR"],
  ["a million bucks", "1000000 USD"],
  ["half a million dollars", "500000 USD"],
  ["50 cents", "0.5 USD"],
  ["20 quid", "20 GBP"],
]);

table("other scripts", [
  ["۱۲۰٬۰۰۰ تومان", "1200000 IRR"],
  ["۵ میلیون تومان", "50000000 IRR"],
  ["٥٠٠ ريال سعودي", "500 SAR"],
  ["100 د.إ", "100 AED"],
  ["价格1000元", "1000 CNY"],
  ["500 บาท", "500 THB"],
  ["50.000 đ", "50000 VND"],
]);

table("several amounts in one text", [
  ["100 USD 90 EUR", "100 USD; 90 EUR"],
  ["was $20.00, now $15.00!", "20 USD; 15 USD"],
  ["Qty 2 $ 10.00", "10 USD"],
  ["$19.99$19.99", "19.99 USD; 19.99 USD"],
  ["iPhone 15 999 USD", "999 USD"],
], { lang: "en" });

table("not money", [
  ["TOP 10", ""],
  ["PHP 8.3", ""],
  ["COP 28", ""],
  ["CVE-2024-1234", ""],
  ["call 555-1234", ""],
  ["1080p at 60 fps", ""],
  ["TRY it, all 50 of them", ""],
  ["we lost 20 pounds", ""],
  ["6 Ft tall, 10 all day", ""],
  ["version 1.2.3", ""],
  ["$5G", ""],
  ["$0", ""],
  ["AMD 7600", ""],
  ["they won 3, we won 10 won", ""],
  ["$ and nothing else", ""],
]);

test("ambiguous symbols follow the page", () => {
  assert.equal(read("$50", { regions: ["CA"] }), "50 CAD");
  assert.equal(read("$50", { regions: ["CA"], pageCurrency: "USD" }), "50 USD");
  assert.equal(read("$50", { pageCurrency: "EUR" }), "50 USD");
  assert.equal(read("¥50", { regions: ["CN"] }), "50 CNY");
  assert.equal(read("99 kr", { regions: ["NO"] }), "99 NOK");
  assert.equal(read("R500", { regions: ["ZA"] }), "500 ZAR");
  assert.equal(read("R500"), "");
});

test("offsets cover exactly the amount", () => {
  const text = "Pay ۱۰۰ USD or US$ 50 today";
  assert.deepEqual(parse(text).map((m) => text.slice(m.start, m.end)), ["۱۰۰ USD", "US$ 50"]);
});

test("long digit-heavy text stays fast", () => {
  const started = Date.now();
  parse("12 345 6,789.01 $ - 7 to 9 abc ".repeat(3000));
  assert.ok(Date.now() - started < 2000);
});
