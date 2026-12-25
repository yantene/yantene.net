/** 全角に換算した字数。半角は半分強で数える。 */
export function fullWidthLength(text: string): number {
  const width = Array.from(text).reduce(
    (total, character) => total + (/[\u0020-\u007E]/u.test(character) ? 0.55 : 1),
    0,
  );
  return Math.ceil(width);
}
