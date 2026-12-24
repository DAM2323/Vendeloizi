import { expect, it } from "vitest";
import { DICTIONARIES } from "../../lib/shared/i18n";
import { limaDay, saleTime, shortDate, weekday } from "../../lib/shared/i18n/dates";

const { en, es } = DICTIONARIES;

it("counts days in Lima, not in UTC", () => {
  expect(limaDay(new Date("2026-12-25T04:59:00Z"))).toBe("2026-12-24");
  expect(limaDay(new Date("2026-12-25T05:00:00Z"))).toBe("2026-12-25");
});

it.each([
  ["2026-12-24T21:12:00Z", "Today, 4:12 PM", "Hoy, 4:12 p. m."],
  ["2026-12-24T05:05:00Z", "Today, 12:05 AM", "Hoy, 12:05 a. m."],
  ["2026-12-24T17:00:00Z", "Today, 12:00 PM", "Hoy, 12:00 p. m."],
  ["2026-12-24T04:59:00Z", "Yesterday, 11:59 PM", "Ayer, 11:59 p. m."],
  ["2026-12-20T16:05:00Z", "Dec 20, 11:05 AM", "20 dic, 11:05 a. m."],
])("%s reads %s and %s", (iso, english, spanish) => {
  expect(saleTime(en, iso, "2026-12-24")).toBe(english);
  expect(saleTime(es, iso, "2026-12-24")).toBe(spanish);
});

it("knows yesterday across a new year", () => {
  expect(saleTime(en, "2026-12-31T20:00:00Z", "2027-01-01")).toBe("Yesterday, 3:00 PM");
});

it("names days and months in each language", () => {
  expect([weekday(en, "2026-12-23"), weekday(es, "2026-12-23"), weekday(es, "2026-12-26")]).toEqual(["Wed", "Mié", "Sáb"]);
  expect([shortDate(en, "2026-12-05"), shortDate(es, "2026-12-05")]).toEqual(["Dec 5", "5 dic"]);
});
