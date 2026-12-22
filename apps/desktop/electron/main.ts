import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { MessageChannel, Worker } from "node:worker_threads";
import {
	app,
	BrowserWindow,
	dialog,
	type IpcMainInvokeEvent,
	globalShortcut,
	ipcMain,
} from "electron";
import { fileLocation } from "./git";
import type { Bridge } from "./backend";

app.setName("where-the-fuck-was-i");
app.on("window-all-closed", () => app.quit());
app
	.whenReady()
	.then(async () => {
		const dev = process.env.VITE_DEV_SERVER_URL;
		if (dev && dev !== "http://127.0.0.1:1420/")
			throw new Error("Invalid development URL");
		const url =
			dev ?? pathToFileURL(join(__dirname, "../dist/index.html")).href;
		const window = new BrowserWindow({
			title: "Where The Fuck Was I?",
			width: 660,
			height: 420,
			minWidth: 560,
			maxWidth: 780,
			minHeight: 360,
			maxHeight: 540,
			resizable: false,
			center: true,
			useContentSize: true,
			backgroundColor: "#ffffff",
			autoHideMenuBar: true,
			webPreferences: {
				preload: join(__dirname, "preload.cjs"),
				contextIsolation: true,
				nodeIntegration: false,
				sandbox: true,
			},
		});
		window.removeMenu();
		try {
			globalShortcut.register("CommandOrControl+Shift+S", () => {
				if (window.isDestroyed()) return;
				if (window.isMinimized()) window.restore();
				window.show();
				window.focus();
			});
			app.on("will-quit", () => globalShortcut.unregisterAll());
		} catch {
			/* Global shortcuts may be restricted by the compositor. */
		}
		const contents = window.webContents;
		contents.on("will-navigate", (event) => event.preventDefault());
		contents.setWindowOpenHandler(() => ({ action: "deny" }));
		contents.session.setPermissionRequestHandler(
			(sender, permission, callback, details) => {
				callback(
					sender === contents &&
						sender.getURL() === url &&
						details.isMainFrame &&
						permission === "media" &&
						"mediaTypes" in details &&
						details.mediaTypes?.join() === "audio",
				);
			},
		);
		contents.session.setPermissionCheckHandler(
			(sender, permission, _origin, details) =>
				sender === contents &&
				sender.getURL() === url &&
				permission === "media" &&
				details.mediaType === "audio",
		);
		const worker = new Worker(join(__dirname, "backend.cjs"));
		worker.on("error", (error) => {
			console.error(error);
			app.exit(1);
		});
		app.on("before-quit", () => {
			void worker.terminate();
		});
		function validateSender(event: IpcMainInvokeEvent) {
			if (
				event.sender !== contents ||
				event.senderFrame !== contents.mainFrame ||
				contents.getURL() !== url
			)
				throw new Error("Invalid sender");
		}
		async function pick(
			event: IpcMainInvokeEvent,
			property: "openDirectory" | "openFile",
			defaultPath?: string,
		) {
			validateSender(event);
			const result = await dialog.showOpenDialog(window, {
				defaultPath,
				properties: [property],
			});
			return result.canceled ? null : (result.filePaths[0] ?? null);
		}
		ipcMain.handle("pick_directory", (event, defaultPath?: string) =>
			pick(event, "openDirectory", defaultPath),
		);
		ipcMain.handle("pick_file", async (event, defaultPath?: string) => {
			const file = await pick(event, "openFile", defaultPath);
			return file ? fileLocation(file) : null;
		});
		const channels = [
			"list",
			"save",
			"update",
			"delete",
			"detect_editor",
			"detectDesktop",
			"entire_sessions",
			"entire_session_info",
			"inspect_slot",
			"resume",
		] satisfies (keyof Bridge)[];
		for (const channel of channels) {
			ipcMain.handle(channel, (event, arg) => {
				validateSender(event);
				return new Promise((resolve, reject) => {
					const { port1, port2 } = new MessageChannel();
					port1.once("message", ({ value, error }) =>
						error ? reject(new Error(error)) : resolve(value),
					);
					port1.once("close", () => reject(new Error("Backend disconnected")));
					worker.postMessage({ channel, arg, port: port2 }, [port2]);
				});
			});
		}
		await window.loadURL(url);
	})
	.catch((error) => {
		console.error(error);
		app.exit(1);
	});
