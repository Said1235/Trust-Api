"use client";
import { ApiReferenceReact } from "@scalar/api-reference-react";
import "@scalar/api-reference-react/style.css";

/** Self-hosted Scalar over our own OpenAPI file. Credentials are not persisted. */
export function Reference() {
  return (
    <ApiReferenceReact
      configuration={{
        url: "/v1/openapi.yaml",
        withDefaultFonts: false,
        telemetry: false,
        persistAuth: false,
        hideClientButton: true,
        showDeveloperTools: "never",
        agent: { disabled: true },
        mcp: { disabled: true },
        forceDarkModeState: "light",
        hideDarkModeToggle: true,
        servers: [{ url: typeof window === "undefined" ? "/" : window.location.origin, description: "This server" }],
      }}
    />
  );
}
