import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";

export type DialCountry = { code: CountryCode; dial: string };

export const DIAL_COUNTRIES: DialCountry[] = getCountries().map((code) => ({ code, dial: getCountryCallingCode(code) }));

export function isDialCountry(code: string): code is CountryCode {
  return DIAL_COUNTRIES.some((c) => c.code === code);
}

/** Full international number (e.g. +254712345678), or null when the number is not valid for that country. */
export function toE164(national: string, country: string): string | null {
  if (!isDialCountry(country)) return null;
  const parsed = parsePhoneNumberFromString(national, country);
  return parsed?.isValid() ? parsed.number : null;
}

/** Google's Noto flag artwork for a two-letter country code. */
export function flagUrl(code: string): string {
  const points = [...code.toUpperCase()].map((ch) => (0x1f1e6 + ch.charCodeAt(0) - 65).toString(16));
  return `https://cdn.jsdelivr.net/gh/googlefonts/noto-emoji@main/third_party/region-flags/waved-svg/emoji_u${points.join("_")}.svg`;
}
