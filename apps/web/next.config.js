import createNextIntlPlugin from "next-intl/plugin";

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: [
    "@orelvo/web-ui",
    "@orelvo/web-core",
    "@orelvo/filter-builder-ui",
    "@orelvo/form-builder-ui",
    "@orelvo/bpmn-ui",
    "@orelvo/data-schema-ui",
    "@orelvo/table-builder-ui",
    "@orelvo/ai-assist-ui",
  ],
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
