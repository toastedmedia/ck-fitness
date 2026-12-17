import { describe, expect, it } from "vitest";
import { nameCase, personName } from "./names";

describe("nameCase", () => {
  it("gives small-letter names a capital", () => {
    expect(nameCase("simran dhanjal")).toBe("Simran Dhanjal");
    expect(nameCase("anne-marie o'neil")).toBe("Anne-Marie O'Neil");
    expect(nameCase(" sukhleen  kaur Dhaliwal ")).toBe("Sukhleen  Kaur Dhaliwal");
  });
  it("calms down names typed all in capitals", () => {
    expect(nameCase("KIRANDEEP KAUR")).toBe("Kirandeep Kaur");
    expect(nameCase("RAJ O'NEIL-GILL")).toBe("Raj O'Neil-Gill");
    expect(nameCase("KV SINGH")).toBe("KV Singh");
  });
  it("leaves everything else as typed", () => {
    for (const n of [
      "Simran Kaur",
      "JP McDonald",
      "prabh@example.com",
      "jas.gill",
      "ਪ੍ਰਭ ਕੌਰ",
      "(no name)",
      "",
    ])
      expect(nameCase(n)).toBe(n);
    expect(nameCase(null)).toBe("");
  });
  it("joins first and last names, or gives nothing", () => {
    expect(personName({ first_name: "harpreet", last_name: "sidhu" })).toBe(
      "Harpreet Sidhu",
    );
    expect(personName({ first_name: "harpreet", last_name: null })).toBe("Harpreet");
    expect(personName(null)).toBe("");
  });
});
