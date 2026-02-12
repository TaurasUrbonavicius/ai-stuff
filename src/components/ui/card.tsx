import React from "react";

export function Card({ children, className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...props} className={(className || "") + " p-4 bg-white rounded shadow"}>
      {children}
    </div>
  );
}

export default Card;
