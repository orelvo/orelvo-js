import createNextIntlPlugin from "next-intl/plugin";

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@orelvo/web-ui", "@orelvo/web-core", "@orelvo/filter-builder-ui", "@orelvo/form-builder-ui"],
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
