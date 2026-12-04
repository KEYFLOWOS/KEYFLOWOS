/**
 * FU-CONTACT-EDIT-DOOR, part 3 (e): the contact form's email check agrees with the server's.
 *
 * The form accepted anything shaped `x@y.z` (`^[^\s@]+@[^\s@]+\.[^\s@]+$`); the contact routes validate with
 * class-validator's @IsEmail(), which is validator.js isEmail with its defaults. `cara@shop.c` passed the form and
 * was refused by the server with a 400. The expected column below was produced once by running validator.js
 * 13.15.26 isEmail on each address (the version the server resolves); the server stays the authority, and a
 * mismatch is still said as a refusal.
 *
 * Rows tagged RED-BEFORE fail on the packet's source base.
 */
import { describe, it, expect } from "vitest";
import { validateEmail } from "../validators";

const SERVER_ACCEPTS: Array<[string, boolean, string]> = [
  ["cara@shop.co", true, ""],
  ["a+tag@d.co.tt", true, ""],
  ["a@sub.d.co", true, ""],
  ["a@b.museum", true, ""],
  ["o'brien@d.com", true, ""],
  ["ü@d.com", true, ""],
  ["a@ü.com", true, ""],
  ["a@d.xn--p1ai", true, ""],
  ["a@b", false, ""],
  ["a b@c.com", false, ""],
  ["a@d.com.", false, "RED-BEFORE: a trailing dot on the host"],
  ["cara@shop.c", false, "RED-BEFORE: a one-letter top-level domain"],
  ["a@b.c1", false, "RED-BEFORE: a digit in the top-level domain"],
  ["a@d.c0m", false, "RED-BEFORE: a digit in the top-level domain"],
  ["a@c.123", false, "RED-BEFORE: a numeric top-level domain"],
  ["a..b@c.com", false, "RED-BEFORE: two dots together"],
  [".a@c.com", false, "RED-BEFORE: a leading dot"],
  ["a.@c.com", false, "RED-BEFORE: a trailing dot in the name"],
  ["a@-c.com", false, "RED-BEFORE: a host label starting with a hyphen"],
  ["a@c-.com", false, "RED-BEFORE: a host label ending with a hyphen"],
  ["a@c_d.com", false, "RED-BEFORE: an underscore in the host"],
  ["a@d..com", false, "RED-BEFORE: an empty host label"],
  ["a,b@d.com", false, "RED-BEFORE: a comma in the name"],
  ["a@[1.2.3.4]", false, "RED-BEFORE: an address literal"],
  [`a@${"x".repeat(64)}.com`, false, "RED-BEFORE: a host label over 63 characters"],
  [`${"x".repeat(65)}@d.com`, false, "RED-BEFORE: a name over 64 characters"],
  [`a@${"x".repeat(60)}.${"y".repeat(60)}.${"z".repeat(60)}.${"w".repeat(60)}.abcdefghij.com`, false, "RED-BEFORE: over 254 characters"],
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
    expect(validateEmail("  cara@shop.co ")).toBeNull();
  });

  it("LIMIT: a quoted name, which the server accepts, is refused by the form", () => {
    expect(validateEmail('"a b"@d.com')).not.toBeNull();
  });

  it("RED-BEFORE: a refused address is said in plain words", () => {
    expect(validateEmail("cara@shop.c")).toBe("Please enter a valid email address");
  });
});
