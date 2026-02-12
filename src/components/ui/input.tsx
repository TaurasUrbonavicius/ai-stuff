import React from "react";

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={(props.className || "") + " px-2 py-1 border rounded"} />;
}

export default Input;
