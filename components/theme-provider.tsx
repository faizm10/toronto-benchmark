"use client";

import { ThemeProvider as NextThemes } from "next-themes";

// shadcn reads the .dark class; Fabric Kit reads data-theme. Set both.
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemes attribute={["class", "data-theme"]} defaultTheme="dark" enableSystem={false} disableTransitionOnChange>
      {children}
    </NextThemes>
  );
}
