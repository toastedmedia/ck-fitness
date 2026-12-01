import { describe, expect, it } from "vitest";
import { canSwitchDesign, showNewDesign } from "./design";

describe("showNewDesign", () => {
  it("keeps members on the current design while it is a preview", () => {
    expect(showNewDesign({ everyone: false, roles: [], cookie: undefined })).toBe(false);
    expect(showNewDesign({ everyone: false, roles: ["coach"], cookie: undefined })).toBe(
      false,
    );
  });
  it("shows owners and admins the new design by default", () => {
    expect(showNewDesign({ everyone: false, roles: ["owner"], cookie: undefined })).toBe(
      true,
    );
    expect(showNewDesign({ everyone: false, roles: ["admin"], cookie: "new" })).toBe(
      true,
    );
  });
  it("lets an owner switch back to the current design", () =>
    expect(showNewDesign({ everyone: false, roles: ["owner"], cookie: "classic" })).toBe(
      false,
    ));
  it("shows everyone the new design once it is switched on", () =>
    expect(showNewDesign({ everyone: true, roles: [], cookie: undefined })).toBe(true));
  it("a member cannot unlock the preview with a cookie", () =>
    expect(showNewDesign({ everyone: false, roles: [], cookie: "new" })).toBe(false));
});

describe("canSwitchDesign", () => {
  it("only offers the switch to owners and admins, even once it is on for everyone", () => {
    expect(canSwitchDesign({ everyone: false, roles: [] })).toBe(false);
    expect(canSwitchDesign({ everyone: false, roles: ["support"] })).toBe(false);
    expect(canSwitchDesign({ everyone: false, roles: ["owner"] })).toBe(true);
    expect(canSwitchDesign({ everyone: true, roles: [] })).toBe(false);
    expect(canSwitchDesign({ everyone: true, roles: ["admin"] })).toBe(true);
  });
});
