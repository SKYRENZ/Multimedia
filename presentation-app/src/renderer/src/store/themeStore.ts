import { create } from 'zustand'
import type { SlideStyle, SlideTemplate, StylePreset } from '@shared/types'

export function createDefaultSlideStyle(): SlideStyle {
  return {
    fontFamily: 'Arial',
    fontSize: 72,
    fontWeight: 'normal',
    textColor: '#ffffff',
    horizontalAlign: 'center',
    verticalAlign: 'center',
    lineHeight: 1.25,
    textShadow: true,
    marginX: 96,
    marginY: 80,
    maxWidthPercent: 100,
    background: {
      type: 'solid',
      color: '#000000',
      imageAssetId: null,
      fit: 'cover',
      imageOpacity: 100,
      overlay: {
        enabled: false,
        color: '#000000',
        opacity: 0
      }
    }
  }
}

interface ThemeStoreState {
  presets: StylePreset[]
  templates: SlideTemplate[]
  defaultStyle: SlideStyle
  loaded: boolean
  loadThemes: () => Promise<void>
  savePreset: (name: string, style: SlideStyle) => Promise<void>
  renamePreset: (presetId: string, name: string) => Promise<void>
  deletePreset: (presetId: string) => Promise<void>
  setDefaultPreset: (presetId: string) => Promise<void>
  setDefaultStyle: (style: SlideStyle) => Promise<void>
  saveTemplate: (params: {
    name: string
    category: 'lyrics' | 'scripture'
    description?: string
    style: SlideStyle
    showReference?: boolean
    showTranslation?: boolean
  }) => Promise<void>
  deleteTemplate: (templateId: string) => Promise<void>
}

export const useThemeStore = create<ThemeStoreState>((set) => ({
  presets: [],
  templates: [],
  defaultStyle: createDefaultSlideStyle(),
  loaded: false,

  loadThemes: async () => {
    try {
      const catalog = await window.api.getThemeCatalog()
      set({
        presets: catalog.presets,
        templates: catalog.templates ?? [],
        defaultStyle: catalog.defaultStyle,
        loaded: true
      })
    } catch {
      set({ loaded: true })
    }
  },

  savePreset: async (name: string, style: SlideStyle) => {
    const catalog = await window.api.saveStylePreset(name, style)
    set({ presets: catalog.presets, defaultStyle: catalog.defaultStyle })
  },

  renamePreset: async (presetId: string, name: string) => {
    const catalog = await window.api.renameStylePreset(presetId, name)
    set({ presets: catalog.presets, defaultStyle: catalog.defaultStyle })
  },

  deletePreset: async (presetId: string) => {
    const catalog = await window.api.deleteStylePreset(presetId)
    set({ presets: catalog.presets, defaultStyle: catalog.defaultStyle })
  },

  setDefaultPreset: async (presetId: string) => {
    const catalog = await window.api.setDefaultStylePreset(presetId)
    set({ presets: catalog.presets, defaultStyle: catalog.defaultStyle })
  },

  setDefaultStyle: async (style: SlideStyle) => {
    const catalog = await window.api.setDefaultSlideStyle(style)
    set({
      presets: catalog.presets,
      templates: catalog.templates ?? [],
      defaultStyle: catalog.defaultStyle
    })
  },

  saveTemplate: async (params) => {
    const catalog = await window.api.saveSlideTemplate(params)
    set({
      presets: catalog.presets,
      templates: catalog.templates ?? [],
      defaultStyle: catalog.defaultStyle
    })
  },

  deleteTemplate: async (templateId: string) => {
    const catalog = await window.api.deleteSlideTemplate(templateId)
    set({
      presets: catalog.presets,
      templates: catalog.templates ?? [],
      defaultStyle: catalog.defaultStyle
    })
  }
}))
