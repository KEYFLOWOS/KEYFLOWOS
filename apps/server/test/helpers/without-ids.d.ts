/** The generated-id shapes withoutIds masks: a cuid, a uuid, a hex hash of 32 or more characters. */
export declare const ID_SHAPES: RegExp[];
/** `value` as JSON with every id-shaped token masked at any depth, and without the named keys (each a clock, never a figure). */
export declare function withoutIds(value: unknown, options?: { dropKeys?: string[] }): string;
