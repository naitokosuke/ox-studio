import { Temporal } from "temporal-polyfill-lite";
import type { Field } from "../../config.ts";

export const newPostText = (fields: Field[]): string => {
  const lines = fields.flatMap((field) => {
    if (field.type === "date" && field.required) {
      return [`${field.name}: ${Temporal.Now.plainDateISO().toString()}`];
    }
    if (field.type === "boolean" && field.name === "draft") return ["draft: true"];
    if ((field.type === "string" || field.type === "text") && field.required) {
      return [`${field.name}: ""`];
    }
    return [];
  });
  return ["---", ...lines, "---", "", ""].join("\n");
};
