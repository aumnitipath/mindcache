import { defineConfig } from "@playwright/test";
export default defineConfig({
	testDir: "tests",
	testMatch: "**/*.spec.ts",
	workers: 1,
	use: { channel: "chrome", baseURL: "https://test.example", trace: "off" },
	projects: [
		{ name: "desktop", use: { viewport: { width: 1366, height: 900 } } },
		{
			name: "mobile",
			use: {
				viewport: { width: 390, height: 844 },
				isMobile: true,
				hasTouch: true,
			},
		},
	],
});
