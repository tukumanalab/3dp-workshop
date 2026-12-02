import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
const editorDevUrl = process.env.EDITOR_DEV_URL?.replace(/\/+$/, "");
const solidcraftDevUrl = process.env.SOLIDCRAFT_DEV_URL?.replace(/\/+$/, "");

const nextConfig: NextConfig = {
  basePath: "/3dp",
  // dev 実行中に next build すると .next が壊れるため、dev の出力先を分ける
  distDir: isDev ? ".next-dev" : ".next",
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  // エディタは末尾スラッシュ前提(相対パス参照)のため、/editor/ を /editor に 308 させない
  skipTrailingSlashRedirect: true,
  serverExternalPackages: ["@prisma/client"],
  async rewrites() {
    // 開発時のみ: エディタ(別 dev サーバ)を同一オリジンで見せる。basePath を自動付与しない。
    const rules = [];
    if (isDev && editorDevUrl) {
      rules.push({
        source: "/editor/:path*",
        destination: `${editorDevUrl}/:path*`,
      });
    }
    // SolidCraft の web 版（scripts/serve-editor-dev.mjs を SERVE_PREFIX=/3dp/solidcraft で起動）。
    // その dev サーバはプレフィックス付きのパスだけを配信するので、/3dp/solidcraft を付けて転送する。
    if (isDev && solidcraftDevUrl) {
      rules.push({
        source: "/solidcraft/:path*",
        destination: `${solidcraftDevUrl}/3dp/solidcraft/:path*`,
      });
    }
    return rules;
  },
};

export default nextConfig;
