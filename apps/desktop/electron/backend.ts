import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { parentPort, type MessagePort } from "node:worker_threads";
import { z } from "zod";
import {
	captureDesktopWindows,
	detectDesktop,
	resumeDesktopWindows,
} from "./desktop";
import { desktopWindow, location, slot } from "@where-the-fuck-was-i/shared";
import { Store } from "./db";
import { dataHome, readActive, resume } from "./editor";
import { listSessions, sessionInfo } from "./entire";
import { capture, inspect } from "./git";

const directory = join(dataHome, "dev.holdmyspot.desktop");
mkdirSync(directory, { recursive: true });
const db = new Store(join(directory, "slots.db"));

const project = z.strictObject({ root: z.string().min(1) });
const snapshot = z.strictObject({ slot });
const id = z.string().min(1);
function command<T, R>(schema: z.ZodType<T>, run: (arg: T) => R) {
	return { run, dispatch: (value: unknown) => run(schema.parse(value)) };
}
const handlers = {
	list: command(z.undefined(), () => db.list()),
	detectDesktop: command(z.undefined(), () => detectDesktop()),
	save: command(
		z.strictObject({
			root: z.string(),
			windows: desktopWindow.array().optional(),
			active: location.nullable(),
			nextMove: z.string().nullable(),
		}),
		({ root, active, nextMove, windows }) => {
			const saved = capture(
				root,
				active,
				nextMove,
				windows ?? captureDesktopWindows(),
			);
			db.insert(saved);
			return saved;
		},
	),
	update: command(snapshot, ({ slot }) => db.update(slot)),
	delete: command(z.strictObject({ id }), ({ id }) => db.delete(id)),
	detect_editor: command(
		z.strictObject({ root: z.string().nullable() }),
		({ root }) => readActive(root),
	),
	entire_sessions: command(project, ({ root }) => listSessions(root)),
	entire_session_info: command(project.extend({ id }), ({ root, id }) =>
		sessionInfo(root, id),
	),
	inspect_slot: command(snapshot, ({ slot }) => inspect(slot)),
	resume: command(
		z.strictObject({
			root: z.string(),
			active: location.nullable(),
			windows: desktopWindow.array().optional(),
		}),
		async ({ root, active, windows = [] }) => {
			let editor = "";
			if (active) {
				try {
					if (!root) throw new Error("Choose a project directory");
					editor = resume(root, active);
				} catch (error) {
					if (!windows.length) throw error;
					editor = "File unavailable";
				}
			}
			const desktop = await resumeDesktopWindows(windows);
			return [editor, desktop].filter(Boolean).join(" · ");
		},
	),
};
type Handler<K extends keyof typeof handlers> = (typeof handlers)[K]["run"];
export type Bridge = {
	[K in keyof typeof handlers]: (
		...args: K extends "list" | "detectDesktop" ? [] : Parameters<Handler<K>>
	) => Promise<Awaited<ReturnType<Handler<K>>>>;
};
parentPort?.on(
	"message",
	async ({
		channel,
		arg,
		port,
	}: {
		channel: keyof Bridge;
		arg: unknown;
		port: MessagePort;
	}) => {
		try {
			port.postMessage({ value: await handlers[channel].dispatch(arg) });
		} catch (error) {
			port.postMessage({ error: String(error) });
		} finally {
			port.close();
		}
	},
);
