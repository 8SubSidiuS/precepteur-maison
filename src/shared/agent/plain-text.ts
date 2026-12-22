import { z } from "zod";

/** Adjacent inequalities can resemble tags. Keep real HTML names/attributes subject to the guard. */
function withoutMathComparisons(value: string) {
  return value.replace(
    /(?<=[\p{L}\p{N})\]])<(?![abipqsu](?:\s|>))\p{L}(?:\s+(?:et|ou)\s+[\p{L}\p{N}]+)?>(?=[\p{L}\p{N}(+−-])/giu,
    "",
  );
}
export const text = (max = 600) =>
  z
    .string()
    // Check before trimming so controls at either edge are also refused; TAB/LF/CR remain valid.
    .regex(
      /^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]*$/u,
      "Retirez les caractères de contrôle invisibles du texte.",
    )
    .trim()
    .min(1)
    .max(max)
    .refine(
      // Invisible separators can hide names or answers. Preserve combining marks,
      // qualified emoji joiners and the three keyboard/RGI subdivision flags.
      (value) => {
        const checked = value
          .replace(
            /(\p{Extended_Pictographic}(?:[\ufe0e\ufe0f]|\p{Emoji_Modifier})?)\u200d(?=\p{Extended_Pictographic})/gu,
            "$1",
          )
          .replace(
            /\u{1f3f4}\u{e0067}\u{e0062}(?:\u{e0065}\u{e006e}\u{e0067}|\u{e0073}\u{e0063}\u{e0074}|\u{e0077}\u{e006c}\u{e0073})\u{e007f}/gu,
            "🏴",
          );
        return !Array.from(checked).some(
          (char) =>
            /\p{Default_Ignorable_Code_Point}/u.test(char) &&
            !/\p{M}/u.test(char),
        );
      },
      "Retirez les caractères invisibles de séparation ou de direction du texte.",
    )
    .refine(
      (value) => {
        // Glyph selectors are kept in storage, but must not disguise links or tags.
        const checked = value.replace(/\p{Default_Ignorable_Code_Point}/gu, "");
        return (
          !/(?:https?:\/\/|www\.|javascript:|data:|\]\s*\()/iu.test(checked) &&
          !/<\/?[a-z!][^<>]*>/iu.test(withoutMathComparisons(checked))
        );
      },
      "Texte brut requis, sans lien, HTML ni image encodée.",
    );
