import { contextBridge, ipcRenderer } from "electron";
const spot: Window["spot"] = {
	pickDirectory: (defaultPath) =>
		ipcRenderer.invoke("pick_directory", defaultPath),
	pickFile: (defaultPath) => ipcRenderer.invoke("pick_file", defaultPath),
	platform: process.platform,
	list: () => ipcRenderer.invoke("list"),
	save: (arg) => ipcRenderer.invoke("save", arg),
	update: (arg) => ipcRenderer.invoke("update", arg),
	delete: (arg) => ipcRenderer.invoke("delete", arg),
	detect_editor: (arg) => ipcRenderer.invoke("detect_editor", arg),
	detectDesktop: () => ipcRenderer.invoke("detectDesktop"),
	entire_sessions: (arg) => ipcRenderer.invoke("entire_sessions", arg),
	entire_session_info: (arg) => ipcRenderer.invoke("entire_session_info", arg),
	inspect_slot: (arg) => ipcRenderer.invoke("inspect_slot", arg),
	resume: (arg) => ipcRenderer.invoke("resume", arg),
};
contextBridge.exposeInMainWorld("spot", spot);
