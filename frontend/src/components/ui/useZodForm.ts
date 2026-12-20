"use client";

import { useCallback, useState, type FormEvent } from "react";
import { type z } from "zod";
import { validateFormValues, validateSingleField, type FieldErrors } from "@/lib/form-validation";

export interface UseZodFormOptions<TValues extends Record<string, unknown>> {
  schema: z.ZodType<TValues>;
  initialValues: TValues;
  transformBeforeValidate?: (values: TValues) => unknown;
  onValidSubmit: (data: TValues) => void;
}

export function useZodForm<TValues extends Record<string, unknown>>({
  schema,
  initialValues,
  transformBeforeValidate,
  onValidSubmit,
}: UseZodFormOptions<TValues>) {
  const [values, setValues] = useState<TValues>(initialValues);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);
  const [submitCount, setSubmitCount] = useState(0);

  const preparePayload = useCallback(
    (nextValues: TValues): unknown =>
      transformBeforeValidate ? transformBeforeValidate(nextValues) : nextValues,
    [transformBeforeValidate]
  );

  const setFieldValue = useCallback(
    <K extends keyof TValues>(field: K, value: TValues[K]) => {
      setValues((prev) => {
        const next = { ...prev, [field]: value };
        if (touched[String(field)] || submitCount > 0) {
          const nextError = validateSingleField(schema, preparePayload(next), String(field));
          setFieldErrors((prevErrors) => {
            const copy = { ...prevErrors };
            if (nextError) {
              copy[String(field)] = nextError;
            } else {
              delete copy[String(field)];
            }
            return copy;
          });
        }
        return next;
      });
    },
    [preparePayload, schema, submitCount, touched]
  );

  const handleFieldBlur = useCallback(
    (field: keyof TValues) => {
      const key = String(field);
      setTouched((prev) => ({ ...prev, [key]: true }));
      const error = validateSingleField(schema, preparePayload(values), key);
      setFieldErrors((prev) => {
        const copy = { ...prev };
        if (error) {
          copy[key] = error;
        } else {
          delete copy[key];
        }
        return copy;
      });
    },
    [preparePayload, schema, values]
  );

  const handleSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setSubmitCount((c) => c + 1);
      const outcome = validateFormValues(schema, preparePayload(values));
      if (!outcome.valid) {
        setFormError(outcome.formError);
        setFieldErrors(outcome.fieldErrors);
        return false;
      }
      setFormError(undefined);
      setFieldErrors({});
      onValidSubmit(outcome.data);
      return true;
    },
    [onValidSubmit, preparePayload, schema, values]
  );

  const resetForm = useCallback(() => {
    setValues(initialValues);
    setFieldErrors({});
    setTouched({});
    setFormError(undefined);
    setSubmitCount(0);
  }, [initialValues]);

  return {
    values,
    fieldErrors,
    formError,
    setFieldValue,
    handleFieldBlur,
    handleSubmit,
    resetForm,
  };
}
