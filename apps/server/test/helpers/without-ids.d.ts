/** The generated-id shapes withoutIds masks: a cuid, a uuid, an md5, sha1 or sha256 hex hash. */
export declare const ID_SHAPES: RegExp[];
/** `value` as JSON with every id-shaped token masked at any depth (id keys as distinct `<id#n>`), and without the named keys at row level (the value, or each element of a top-level array; each a clock, never a figure). */
export declare function withoutIds(value: unknown, options?: { dropKeys?: string[] }): string;
