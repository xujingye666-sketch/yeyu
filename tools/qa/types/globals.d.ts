// Ambient declarations for the type-checked scripts listed in tsconfig.json. Data shapes owned by a
// script are JSDoc typedefs in that script; this file only declares what the checked files cannot see.

/** Stored or third-party JSON (cards, presets, user data) whose unknown fields are kept as they are. */
type OpenRecord = { [key: string]: any };
