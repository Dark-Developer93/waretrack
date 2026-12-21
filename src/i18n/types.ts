// What a dictionary is made of (see index.ts).

/** Something a text can be filled with. */
export type Value = string | number;
/** The values for a text's {placeholders}. */
export type Vars = Record<string, Value>;
/** A wording that has to change with a number: it is handed the same variables the English text takes. */
export type Wording = (vars: Vars) => string;
/** English text → its wording in another language. */
export type Dictionary = Record<string, string | Wording>;
