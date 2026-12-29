import * as React from "react";
export function Icon({ paths }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths.map(([tag, attrs], i) =>
        React.createElement(tag, { ...attrs, key: i }),
      )}
    </svg>
  );
}
