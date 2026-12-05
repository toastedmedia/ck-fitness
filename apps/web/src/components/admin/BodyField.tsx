"use client";
import { useState } from "react";
import { BlockEditor } from "@/components/admin/BlockEditor";

/** The block editor inside an ordinary form: what you build is posted as `name`. */
export function BodyField({
  name,
  defaultValue,
}: {
  name: string;
  defaultValue: string;
}) {
  const [body, setBody] = useState(defaultValue);
  return (
    <>
      <BlockEditor value={body} onChange={setBody} />
      <input type="hidden" name={name} value={body} />
    </>
  );
}
