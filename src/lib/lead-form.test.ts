import { describe, expect, it } from "vitest";
import { validateLeadRequiredFields } from "./lead-form";

const completeForm = {
  full_name: "Test Person",
  email: "test@example.ch",
  phone: "+41 79 123 45 67",
};

describe("validateLeadRequiredFields", () => {
  it("meldet einen fehlenden Namen am Namensfeld", () => {
    expect(validateLeadRequiredFields({ ...completeForm, full_name: " " }).full_name)
      .toBe("leads.errors.nameRequired");
  });

  it("meldet eine fehlende E-Mail am E-Mail-Feld", () => {
    expect(validateLeadRequiredFields({ ...completeForm, email: "" }).email)
      .toBe("leads.errors.emailRequired");
  });

  it("meldet eine fehlende Telefonnummer am Telefonfeld", () => {
    expect(validateLeadRequiredFields({ ...completeForm, phone: "" }).phone)
      .toBe("leads.errors.phoneRequired");
  });

  it("akzeptiert vollständige Pflichtfelder", () => {
    expect(validateLeadRequiredFields(completeForm)).toEqual({});
  });
});
