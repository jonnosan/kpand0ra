/** Where the sound of an effect is. In the single-file page tools/single.mjs puts the sounds themselves in the place of these names. */
const AT: Readonly<Record<string, string>> = {
  dark_echo: "./clips/dark_echo.m4a", duck_echo: "./clips/duck_echo.m4a", sink: "./clips/sink.m4a", shift_echo: "./clips/shift_echo.m4a", chord_comb: "./clips/chord_comb.m4a",
  ensemble: "./clips/ensemble.m4a", worn_tape: "./clips/worn_tape.m4a", dust: "./clips/dust.m4a", sub_drop: "./clips/sub_drop.m4a", tide: "./clips/tide.m4a",
};
export const clips = (id: string) => AT[id] ?? "";
