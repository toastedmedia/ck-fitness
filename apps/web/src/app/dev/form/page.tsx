import { notFound } from "next/navigation";
import { BUILT_IN_REFERENCES } from "@ck/core";
import { FormCheck } from "@/components/form-check/FormCheck";

export const dynamic = "force-dynamic";

/** Development-only preview of the form check without signing in. 404 in production. */
export default function DevForm() {
  if (process.env.NODE_ENV === "production" && !process.env.CK_DEV_PREVIEW) notFound();
  return (
    <div className="mx-auto max-w-xl space-y-4 p-4" data-design="v2">
      <FormCheck
        references={BUILT_IN_REFERENCES}
        lessons={[]}
        firstName="Harpreet"
        owner
      />
    </div>
  );
}
