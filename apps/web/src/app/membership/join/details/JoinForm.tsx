"use client";

import { useActionState } from "react";
import { Field } from "@/components/ui/Field";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { continueToPayment, type JoinState } from "./actions";

export function JoinForm({ offer, promo }: { offer: string; promo: string }) {
  const [state, action] = useActionState<JoinState, FormData>(continueToPayment, {});
  return (
    <form action={action} className="mt-6 flex flex-col gap-4" noValidate>
      <input type="hidden" name="o" value={offer} />
      <input type="hidden" name="code" value={promo} />
      <div className="hidden" aria-hidden="true">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <Field
        label="First name"
        name="first_name"
        autoComplete="given-name"
        maxLength={80}
        defaultValue={state.name}
        error={state.error === "name" ? "Please add your first name." : undefined}
      />
      <Field
        label="Email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        maxLength={200}
        hint="Use the same email as your app account, if you have one."
        defaultValue={state.email}
        error={state.error === "email" ? "Please check your email address." : undefined}
      />
      <Field
        label="Phone (optional)"
        name="phone"
        type="tel"
        autoComplete="tel"
        maxLength={40}
      />
      <SubmitButton>Continue to payment</SubmitButton>
    </form>
  );
}
