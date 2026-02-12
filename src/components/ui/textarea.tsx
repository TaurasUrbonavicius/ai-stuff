import React from "react";

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={(props.className || "") + " px-2 py-1 border rounded"} />;
}

export default Textarea;
