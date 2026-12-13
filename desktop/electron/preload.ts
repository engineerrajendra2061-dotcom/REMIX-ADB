import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { AdbDesktopApi, AppSettings, ImportBatchState, ScanProgressEvent } from '../src/types/models';

const api: AdbDesktopApi = {
  utils: {
    getPathForFile: (file: File) => {
      try {
        return webUtils.getPathForFile(file);
      } catch {
        return '';
      }
    }
  },
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
    setFullscreen: (enabled: boolean) => ipcRenderer.invoke('window:setFullscreen', enabled),
    isFullscreen: () => ipcRenderer.invoke('window:isFullscreen'),
    setMiniPlayer: (enabled: boolean) => ipcRenderer.invoke('window:setMiniPlayer', enabled),
    setAlwaysOnTop: (enabled: boolean) => ipcRenderer.invoke('window:setAlwaysOnTop', enabled),
    onMaximizedChange: (cb: (maximized: boolean) => void) => {
      const listener = (_ev: Electron.IpcRendererEvent, maximized: boolean) => cb(maximized);
      ipcRenderer.on('window:maximizedChanged', listener);
      return () => ipcRenderer.removeListener('window:maximizedChanged', listener);
    },
    onFullscreenChange: (cb: (fullscreen: boolean) => void) => {
      const listener = (_ev: Electron.IpcRendererEvent, fullscreen: boolean) => cb(fullscreen);
      ipcRenderer.on('window:fullscreenChanged', listener);
      return () => ipcRenderer.removeListener('window:fullscreenChanged', listener);
    },
    onOpenExternalFile: (cb: (filePath: string) => void) => {
      const listener = (_ev: Electron.IpcRendererEvent, filePath: string) => cb(filePath);
      ipcRenderer.on('window:openExternalFile', listener);
      return () => ipcRenderer.removeListener('window:openExternalFile', listener);
    },
    consumePendingOpenFiles: () => ipcRenderer.invoke('window:consumePendingOpenFiles'),
    onTriggerSleepAction: (cb: (action: string) => void) => {
      const listener = (_ev: Electron.IpcRendererEvent, action: string) => cb(action);
      ipcRenderer.on('window:sleepAction', listener);
      return () => ipcRenderer.removeListener('window:sleepAction', listener);
    }
  },
  dialogs: {
    openFiles: () => ipcRenderer.invoke('dialogs:openFiles'),
    openFolder: () => ipcRenderer.invoke('dialogs:openFolder'),
    openSubtitleFile: () => ipcRenderer.invoke('dialogs:openSubtitleFile'),
    chooseScreenshotFolder: () => ipcRenderer.invoke('dialogs:chooseScreenshotFolder'),
    saveFile: (options) => ipcRenderer.invoke('dialogs:saveFile', options),
    openAnyFile: (options) => ipcRenderer.invoke('dialogs:openAnyFile', options)
  },
  playlists: {
    list: () => ipcRenderer.invoke('playlists:list'),
    create: (input) => ipcRenderer.invoke('playlists:create', input),
    rename: (id, name, description, color) => ipcRenderer.invoke('playlists:rename', id, name, description, color),
    remove: (id) => ipcRenderer.invoke('playlists:remove', id),
    clear: (playlistId) => ipcRenderer.invoke('playlists:clear', playlistId),
    getFolders: (playlistId) => ipcRenderer.invoke('playlists:getFolders', playlistId),
    createFolder: (playlistId, parentFolderId, name) => ipcRenderer.invoke('playlists:createFolder', playlistId, parentFolderId, name),
    renameFolder: (folderId, name) => ipcRenderer.invoke('playlists:renameFolder', folderId, name),
    removeFolder: (folderId) => ipcRenderer.invoke('playlists:removeFolder', folderId),
    getEntries: (playlistId) => ipcRenderer.invoke('playlists:getEntries', playlistId),
    importFilesToPlaylist: (playlistId, folderId, filePaths) =>
      ipcRenderer.invoke('playlists:importFilesToPlaylist', playlistId, folderId, filePaths),
    importFolderToPlaylist: (playlistId, parentFolderId, folderPath) =>
      ipcRenderer.invoke('playlists:importFolderToPlaylist', playlistId, parentFolderId, folderPath),
    reorderEntries: (playlistId, folderId, orderedEntryIds) =>
      ipcRenderer.invoke('playlists:reorderEntries', playlistId, folderId, orderedEntryIds),
    moveEntry: (entryId, targetPlaylistId, targetFolderId) =>
      ipcRenderer.invoke('playlists:moveEntry', entryId, targetPlaylistId, targetFolderId),
    copyEntry: (entryId, targetPlaylistId, targetFolderId) =>
      ipcRenderer.invoke('playlists:copyEntry', entryId, targetPlaylistId, targetFolderId),
    removeEntry: (entryId) => ipcRenderer.invoke('playlists:removeEntry', entryId),
    exportPlaylist: (playlistId, format) => ipcRenderer.invoke('playlists:exportPlaylist', playlistId, format),
    importPlaylistFile: () => ipcRenderer.invoke('playlists:importPlaylistFile')
  },
  queues: {
    listSaved: () => ipcRenderer.invoke('queues:listSaved'),
    saveQueue: (name, mediaIds) => ipcRenderer.invoke('queues:saveQueue', name, mediaIds),
    deleteSaved: (id) => ipcRenderer.invoke('queues:deleteSaved', id)
  },
  imports: {
    startFiles: (playlistId, folderId, filePaths) => ipcRenderer.invoke('imports:startFiles', playlistId, folderId, filePaths),
    startFolder: (playlistId, parentFolderId, folderPath) => ipcRenderer.invoke('imports:startFolder', playlistId, parentFolderId, folderPath),
    pause: () => ipcRenderer.invoke('imports:pause'),
    resume: () => ipcRenderer.invoke('imports:resume'),
    cancel: () => ipcRenderer.invoke('imports:cancel'),
    retryFailed: (playlistId) => ipcRenderer.invoke('imports:retryFailed', playlistId),
    getStatus: () => ipcRenderer.invoke('imports:getStatus'),
    listHistory: () => ipcRenderer.invoke('imports:listHistory'),
    clearHistory: () => ipcRenderer.invoke('imports:clearHistory'),
    onProgress: (cb: (state: ImportBatchState) => void) => {
      const listener = (_ev: Electron.IpcRendererEvent, st: ImportBatchState) => cb(st);
      ipcRenderer.on('imports:progress', listener);
      return () => ipcRenderer.removeListener('imports:progress', listener);
    }
  },
  backup: {
    backupDatabase: () => ipcRenderer.invoke('backup:backupDatabase'),
    restoreDatabase: () => ipcRenderer.invoke('backup:restoreDatabase'),
    exportSettingsFile: () => ipcRenderer.invoke('backup:exportSettingsFile'),
    importSettingsFile: () => ipcRenderer.invoke('backup:importSettingsFile')
  },
  library: {
    listAll: () => ipcRenderer.invoke('library:listAll'),
    listRecent: (limit) => ipcRenderer.invoke('library:listRecent', limit),
    listFavorites: () => ipcRenderer.invoke('library:listFavorites'),
    listHistory: (limit) => ipcRenderer.invoke('library:listHistory', limit),
    removeHistoryItem: (historyId) => ipcRenderer.invoke('library:removeHistoryItem', historyId),
    clearHistory: () => ipcRenderer.invoke('library:clearHistory'),
    deleteMedia: (mediaIds, mode) => ipcRenderer.invoke('library:deleteMedia', mediaIds, mode),
    findDuplicates: () => ipcRenderer.invoke('library:findDuplicates'),
    search: (query) => ipcRenderer.invoke('library:search', query),
    toggleFavorite: (mediaId) => ipcRenderer.invoke('library:toggleFavorite', mediaId),
    savePosition: (mediaId, positionSec, durationSec, recordHistory, playlistId) =>
      ipcRenderer.invoke('library:savePosition', mediaId, positionSec, durationSec, recordHistory, playlistId),
    listFolders: () => ipcRenderer.invoke('library:listFolders'),
    addLibraryFolder: (folderPath, autoScan) => ipcRenderer.invoke('library:addLibraryFolder', folderPath, autoScan),
    removeLibraryFolder: (id) => ipcRenderer.invoke('library:removeLibraryFolder', id),
    scanLibraryFolder: (folderPath) => ipcRenderer.invoke('library:scanLibraryFolder', folderPath),
    scanAllLibraryFolders: () => ipcRenderer.invoke('library:scanAllLibraryFolders'),
    verifyFilesExist: () => ipcRenderer.invoke('library:verifyFilesExist'),
    probeExternalMedia: (filePath) => ipcRenderer.invoke('library:probeExternalMedia', filePath),
    listBookmarks: (mediaId) => ipcRenderer.invoke('library:listBookmarks', mediaId),
    addBookmark: (mediaId, positionSec, label) => ipcRenderer.invoke('library:addBookmark', mediaId, positionSec, label),
    removeBookmark: (bookmarkId) => ipcRenderer.invoke('library:removeBookmark', bookmarkId),
    onScanProgress: (cb: (ev: ScanProgressEvent) => void) => {
      const listener = (_ev: Electron.IpcRendererEvent, data: ScanProgressEvent) => cb(data);
      ipcRenderer.on('library:scanProgress', listener);
      return () => ipcRenderer.removeListener('library:scanProgress', listener);
    }
  },
  playback: {
    getStreamSource: (input) => ipcRenderer.invoke('playback:getStreamSource', input),
    loadSubtitleCues: (input) => ipcRenderer.invoke('playback:loadSubtitleCues', input),
    saveScreenshot: (dataUrl, suggestedName, targetDir) =>
      ipcRenderer.invoke('playback:saveScreenshot', dataUrl, suggestedName, targetDir),
    revealInExplorer: (filePath) => ipcRenderer.invoke('playback:revealInExplorer', filePath),
    openWithVlc: (filePath) => ipcRenderer.invoke('playback:openWithVlc', filePath),
    getCapabilities: () => ipcRenderer.invoke('playback:getCapabilities'),
    scheduleSleepTimer: (minutes, action) => ipcRenderer.invoke('playback:scheduleSleepTimer', minutes, action),
    cancelSleepTimer: () => ipcRenderer.invoke('playback:cancelSleepTimer')
  },
  settings: {
    getAll: () => ipcRenderer.invoke('settings:getAll'),
    saveAll: (settings: AppSettings) => ipcRenderer.invoke('settings:saveAll', settings),
    resetDefaults: () => ipcRenderer.invoke('settings:resetDefaults')
  }
};

contextBridge.exposeInMainWorld('adbApi', api);
