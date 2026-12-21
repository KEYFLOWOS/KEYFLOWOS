/**
 * FU-CONTACT-EDIT-DOOR, part 3 (e): the contact form's email check agrees with the server's.
 *
 * The form accepted anything shaped `name@host.tld` (`^[^\s@]+@[^\s@]+\.[^\s@]+$`); the contact routes validate with
 * class-validator's @IsEmail(), which is validator.js isEmail with its defaults. `tessa@example.c` passed the form and
 * was refused by the server with a 400. The expected column below was produced once by running validator.js
 * 13.15.26 isEmail on each address (the version the server resolves); the server stays the authority, and a
 * mismatch is still said as a refusal. Every address is on a reserved domain (example.com, .test, .example,
 * .invalid) or, where the case is the host's own syntax, is a host no mailbox can have.
 *
 * Rows tagged RED-BEFORE fail on the packet's source base.
 */
import { describe, it, expect } from "vitest";
import { validateEmail } from "../validators";

const SERVER_ACCEPTS: Array<[string, boolean, string]> = [
  ["tessa@example.com", true, ""],
  ["t+tag@example.co.test", true, ""],
  ["t@sub.example.com", true, ""],
  ["t@example.invalid", true, ""],
  ["o'quill@example.com", true, ""],
  ["ü@example.com", true, ""],
  ["t@bücher.example", true, ""],
  ["t@example.xn--kf-test", true, ""],
  ["t@example", false, ""],
  ["t q@example.com", false, ""],
  ["t@example.com.", false, "RED-BEFORE: a trailing dot on the host"],
  ["tessa@example.c", false, "RED-BEFORE: a one-letter top-level domain"],
  ["t@example.c1", false, "RED-BEFORE: a digit in the top-level domain"],
  ["t@example.c0m", false, "RED-BEFORE: a digit in the top-level domain"],
  ["t@example.123", false, "RED-BEFORE: a numeric top-level domain"],
  ["t..q@example.com", false, "RED-BEFORE: two dots together"],
  [".t@example.com", false, "RED-BEFORE: a leading dot"],
  ["t.@example.com", false, "RED-BEFORE: a trailing dot in the name"],
  ["t@-example.com", false, "RED-BEFORE: a host label starting with a hyphen"],
  ["t@example-.com", false, "RED-BEFORE: a host label ending with a hyphen"],
  ["t@exa_mple.com", false, "RED-BEFORE: an underscore in the host"],
  ["t@example..com", false, "RED-BEFORE: an empty host label"],
  ["t,q@example.com", false, "RED-BEFORE: a comma in the name"],
  ["t@[192.0.2.1]", false, "RED-BEFORE: an address literal"],
  [`t@${"x".repeat(64)}.example.com`, false, "RED-BEFORE: a host label over 63 characters"],
  [`${"x".repeat(65)}@example.com`, false, "RED-BEFORE: a name over 64 characters"],
  [`t@${"x".repeat(60)}.${"y".repeat(60)}.${"z".repeat(60)}.${"w".repeat(60)}.abcdefghij.example`, false, "RED-BEFORE: over 254 characters"],
  // FU-CED-EMAIL-CHECK-FULL-WIDTH: full-width host chars and UTF-8 byte limits (verified against validator@13.15.26)
  ["t@ｅｘａｍｐｌｅ.com", false, "RED-BEFORE(FU-CED-EMAIL-CHECK-FULL-WIDTH): full-width characters in host label"],
  ["t@example.ｃｏｍ", false, "RED-BEFORE(FU-CED-EMAIL-CHECK-FULL-WIDTH): full-width characters in top-level domain"],
  ["ｔｅｓｔ@example.com", true, "FU-CED-EMAIL-CHECK-FULL-WIDTH: full-width characters in local part allowed by server"],
  [`${"ü".repeat(32)}@example.com`, true, "FU-CED-EMAIL-CHECK-FULL-WIDTH: multibyte name at exact 64 UTF-8 byte limit"],
  [`${"ü".repeat(33)}@example.com`, false, "RED-BEFORE(FU-CED-EMAIL-CHECK-FULL-WIDTH): multibyte name over 64 UTF-8 bytes (33 chars = 66 bytes)"],
  [`${"あ".repeat(21)}@example.com`, true, "FU-CED-EMAIL-CHECK-FULL-WIDTH: 3-byte UTF-8 name within 64-byte limit (63 bytes)"],
  [`${"あ".repeat(22)}@example.com`, false, "RED-BEFORE(FU-CED-EMAIL-CHECK-FULL-WIDTH): 3-byte UTF-8 name over 64 UTF-8 bytes (66 bytes)"],
  [`t@${"é".repeat(30)}.${"é".repeat(30)}.${"é".repeat(30)}.${"é".repeat(40)}.com`, false, "RED-BEFORE(FU-CED-EMAIL-CHECK-FULL-WIDTH): multibyte host over 254 UTF-8 bytes"],
  ["t@example.©©", false, "RED-BEFORE(FU-CED-EMAIL-CHECK-FULL-WIDTH): copyright sign U+00A9 rejected in top-level domain"],
];

describe("validateEmail agrees with the server's isEmail", () => {
  for (const [address, accepted, note] of SERVER_ACCEPTS) {
    it(`${note ? `${note}: ` : ""}${JSON.stringify(address.length > 60 ? `${address.slice(0, 40)}...` : address)} is ${accepted ? "accepted" : "refused"}`, () => {
      expect(validateEmail(address) === null).toBe(accepted);
    });
  }

  it("an empty value is not an error (the field is optional)", () => {
    expect(validateEmail("")).toBeNull();
  });

  it("RED-BEFORE: spaces around an address are not an error: the client trims before it sends", () => {
    expect(validateEmail("  tessa@example.com ")).toBeNull();
  });

  it("LIMIT: a quoted name, which the server accepts, is refused by the form", () => {
    expect(validateEmail('"front desk"@example.com')).not.toBeNull();
  });

  it("RED-BEFORE: a refused address is said in plain words", () => {
    expect(validateEmail("tessa@example.c")).toBe("Please enter a valid email address");
  });
});
