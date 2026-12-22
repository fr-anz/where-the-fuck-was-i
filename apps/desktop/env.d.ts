import type { Bridge } from "./electron/backend";
declare global {
	interface Window {
		spot: Bridge & {
			platform: NodeJS.Platform;
			pickDirectory(defaultPath?: string): Promise<string | null>;
			pickFile(
				defaultPath?: string,
			): Promise<{ projectRoot: string; path: string } | null>;
		};
	}
}
