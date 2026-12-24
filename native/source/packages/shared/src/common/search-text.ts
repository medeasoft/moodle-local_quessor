export const SEARCH_CHARACTERS = {
  from: "ABCDEFGHIJKLMNOPQRSTUVWXYZİıÇçĞğÖöŞşÜü",
  to: "abcdefghijklmnopqrstuvwxyziiccggoossuu"
} as const;

const searchCharacters = new Map(
  Array.from(SEARCH_CHARACTERS.from, (character, index) => [character, SEARCH_CHARACTERS.to[index]] as const)
);
const searchCharacterPattern = new RegExp(`[${SEARCH_CHARACTERS.from}]`, "g");

export function foldSearchText(value: string): string {
  return value.normalize("NFC").replace(searchCharacterPattern, (character) => searchCharacters.get(character) ?? character);
}

export function normalizeSearchText(value: string | null | undefined): string {
  return foldSearchText(value ?? "").toLowerCase();
}
