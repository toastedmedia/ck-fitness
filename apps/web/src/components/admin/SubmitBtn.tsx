"use client";
import { useFormStatus } from "react-dom";
import { btnCls } from "./ui";

/** A form button that says what is happening while a slow action runs. */
export function SubmitBtn({
  children,
  busy,
  variant = "ghost",
}: {
  children: React.ReactNode;
  busy: string;
  variant?: "primary" | "ghost";
}) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className={btnCls(variant)}>
      {pending ? busy : children}
    </button>
  );
}
