import React from "react";

export function Button({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...props} className={(props.className || "") + " px-3 py-1 rounded bg-gray-200"}>
      {children}
    </button>
  );
}

export default Button;
