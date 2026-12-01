import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // a tela de lojas não pode ser aberta dentro de outro site nem guardada em cache
  async headers() {
    return [{
      source: "/admin",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "Cache-Control", value: "no-store" },
      ],
    }];
  },
};

export default nextConfig;
