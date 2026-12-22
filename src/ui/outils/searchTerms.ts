export function searchable(text: string) {
  return text.toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
