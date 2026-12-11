// Types for SEQO's communityupload.js (vendored as it is: see README.md here). Only what seqoShare.ts uses.

export interface UploadSettings {
  communityShare?: boolean
  communityInstall?: string
}

export interface UploadStatus {
  share: boolean | undefined
  install: string
  last: number
  lastRecords: number
  lastKinds: Record<string, number>
  error: string
  waiting: number
}

export interface UploadRun {
  sent: number
  records: number
  error?: string
  skipped?: boolean
}

export interface Uploader {
  run(o?: { force?: boolean }): Promise<UploadRun>
  status(): UploadStatus
  preview(maxRecords?: number): { server: string; total: number; batches: number; kinds: Record<string, number>; sample: string }
  resetId(): string
  stop(): void
}

export function create(o: {
  dir: string | (() => string)
  getSettings: () => UploadSettings
  saveSettings: (patch: UploadSettings) => void
  server: string
  appVersion: string
  flush?: () => void
  fetchImpl?: typeof fetch
  now?: () => number
  log?: (message: string) => void
}): Uploader
