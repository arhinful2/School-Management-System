import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('sirbusDesktop', {
  getLicenseState: () => ipcRenderer.invoke('desktop:get-license-state'),
  importLicenseFile: () => ipcRenderer.invoke('desktop:import-license-file'),
  setCloudSession: (tokens: { cloud_token?: string; local_token?: string; device_id?: string }) =>
    ipcRenderer.invoke('desktop:set-cloud-session', tokens),
  triggerSyncNow: () => ipcRenderer.invoke('desktop:trigger-sync'),
  getDiagnostics: () => ipcRenderer.invoke('desktop:diagnostics'),
});
