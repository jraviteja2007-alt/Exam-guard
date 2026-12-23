import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('examGuardDesktop', {
  getDeviceInfo: () => ipcRenderer.invoke('device:info'),
  setKioskMode: (enabled: boolean) => ipcRenderer.invoke('kiosk:set', enabled),
  emergencyExit: (recoveryCode: string) => ipcRenderer.invoke('kiosk:emergencyExit', recoveryCode),
  saveOfflinePackage: (args: { examId: string; payload: unknown; signature: string }) =>
    ipcRenderer.invoke('offline:savePackage', args),
  listOfflinePackages: () => ipcRenderer.invoke('offline:listPackages'),
  getOfflineAnswers: (examId: string) => ipcRenderer.invoke('offline:getAnswers', examId),
  saveOfflineAnswer: (args: { examId: string; questionId: string; answer: unknown }) =>
    ipcRenderer.invoke('offline:saveAnswer', args),
  recordOfflineEvent: (args: { eventId: string; examId: string; event: unknown }) =>
    ipcRenderer.invoke('offline:recordEvent', args),
  getPendingSync: (examId: string) => ipcRenderer.invoke('offline:getPendingSync', examId),
  markOfflineSubmitted: (examId: string) => ipcRenderer.invoke('offline:markSubmitted', examId),
  markOfflineSynced: (examId: string) => ipcRenderer.invoke('offline:markSynced', examId),
});
