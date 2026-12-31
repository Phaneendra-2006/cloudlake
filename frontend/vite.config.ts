import tailwindcss from "@tailwindcss/vite";
import { readFileSync } from "node:fs";
export default ({ mode }: { mode: string }) => ({
  plugins: [tailwindcss()],
  define: {
    SALES: JSON.stringify(
      mode === "portfolio" ? readFileSync("../backend/sales.csv", "utf8") : "",
    ),
  },
});
