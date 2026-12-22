import type { PresentationApi } from '../shared/ipc'

declare global {
  interface Window {
    api: PresentationApi
  }
}
