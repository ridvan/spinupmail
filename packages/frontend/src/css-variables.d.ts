import "react";

declare module "react" {
  // React types style as known properties only; custom ones are valid too.
  interface CSSProperties {
    [variable: `--${string}`]: string | number | undefined;
  }
}
