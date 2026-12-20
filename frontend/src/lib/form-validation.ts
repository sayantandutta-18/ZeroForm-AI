import { type z } from "zod";
import { validateWithSchema } from "../schemas/common.ts";
import type { ApiErrorDetail } from "../types/common.ts";

export type FieldErrors = Record<string, string>;

export type FormValidationOutcome<TData> =
  | { valid: true; data: TData; fieldErrors: FieldErrors }
  | { valid: false; formError: string; fieldErrors: FieldErrors };

export function mapValidationDetailsToFieldErrors(details: readonly ApiErrorDetail[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const detail of details) {
    const key = detail.field ?? "_form";
    if (!errors[key]) {
      errors[key] = detail.reason;
    }
  }
  return errors;
}

export function validateFormValues<TData>(
  schema: z.ZodType<TData>,
  values: unknown
): FormValidationOutcome<TData> {
  const result = validateWithSchema(schema, values);
  if (result.ok) {
    return { valid: true, data: result.data, fieldErrors: {} };
  }
  return {
    valid: false,
    formError: result.message,
    fieldErrors: mapValidationDetailsToFieldErrors(result.details),
  };
}

export function validateSingleField<TData>(
  schema: z.ZodType<TData>,
  values: unknown,
  fieldName: string
): string | undefined {
  const outcome = validateFormValues(schema, values);
  if (outcome.valid) {
    return undefined;
  }
  return outcome.fieldErrors[fieldName];
}
