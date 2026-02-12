import React from "react";

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={(props.className || "") + " px-2 py-1 border rounded"} />;
}

export default Select;
