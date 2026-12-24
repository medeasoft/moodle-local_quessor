export const SUPPORTED_LOCALES = ["en", "tr", "de", "fr", "es", "bg", "ka", "ro", "it", "pt", "ru"] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: SupportedLocale = "en";

export interface LocaleMetadata {
  label: string;
  flag: string;
  ogLocale: string;
}

export const LOCALE_METADATA: Record<SupportedLocale, LocaleMetadata> = {
  en: { label: "English", flag: "🇬🇧", ogLocale: "en_US" },
  tr: { label: "Türkçe", flag: "🇹🇷", ogLocale: "tr_TR" },
  de: { label: "Deutsch", flag: "🇩🇪", ogLocale: "de_DE" },
  fr: { label: "Français", flag: "🇫🇷", ogLocale: "fr_FR" },
  es: { label: "Español", flag: "🇪🇸", ogLocale: "es_ES" },
  bg: { label: "Български", flag: "🇧🇬", ogLocale: "bg_BG" },
  ka: { label: "ქართული", flag: "🇬🇪", ogLocale: "ka_GE" },
  ro: { label: "Română", flag: "🇷🇴", ogLocale: "ro_RO" },
  it: { label: "Italiano", flag: "🇮🇹", ogLocale: "it_IT" },
  pt: { label: "Português", flag: "🇵🇹", ogLocale: "pt_PT" },
  ru: { label: "Русский", flag: "🇷🇺", ogLocale: "ru_RU" }
};
