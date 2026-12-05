export type LeadRequiredField = "full_name" | "email" | "phone";

export type LeadRequiredFieldInput = Record<LeadRequiredField, string>;

export type LeadFieldErrors = Partial<Record<LeadRequiredField, string>>;

export function validateLeadRequiredFields(form: LeadRequiredFieldInput): LeadFieldErrors {
  const errors: LeadFieldErrors = {};

  if (!form.full_name.trim()) errors.full_name = "leads.errors.nameRequired";
  if (!form.email.trim()) errors.email = "leads.errors.emailRequired";
  if (!form.phone.trim()) errors.phone = "leads.errors.phoneRequired";

  return errors;
}
