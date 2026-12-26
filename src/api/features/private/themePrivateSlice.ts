// src/api/features/private/themePrivateSlice.ts

import { TIZZYOS_API_BASE_URL } from '../../connections/snippet/apiBaseUrl';
import { API_ENDPOINTS } from '../../connections/snippet/apiEndpoints';
import { apiRequest } from '../../../core/utils/handler/apiClient';

// ============================================================
// TYPES
// ============================================================

export type ThemeMode = 'light' | 'dark' | 'system';

export interface ThemeColorState {
  theme: ThemeMode;
  color: string | null;
}

export interface ThemeColorResponse {
  success: boolean;
  theme?: ThemeMode;
  color?: string | null;
  message?: string;
  [key: string]: unknown;
}

export interface UpdateThemeColorPayload {
  theme?: ThemeMode;
  color?: string | null;
}

const ALLOWED_THEMES: readonly ThemeMode[] = ['light', 'dark', 'system'];
const MAX_COLOR_LENGTH = 50; // same as preferences.color maxlength in user.schema

function isValidTheme(value: unknown): value is ThemeMode {
  return (
    typeof value === 'string' &&
    ALLOWED_THEMES.includes(value as ThemeMode)
  );
}

function normalizeColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

// ============================================================
// 1. GET THEME + COLOR
// ============================================================

export const getThemeColor = async (): Promise<ThemeColorState | null> => {
  try {
    const data = await apiRequest<ThemeColorResponse>(
      `${TIZZYOS_API_BASE_URL}${API_ENDPOINTS.THEME_COLOR}`,
      { method: 'GET' },
    );

    if (!data.success) {
      return null;
    }

    return {
      theme: isValidTheme(data.theme) ? data.theme : 'system',
      color: normalizeColor(data.color),
    };
  } catch (error) {
    if (__DEV__) {
      console.error('❌ getThemeColor error:', error);
    }
    return null;
  }
};

// ============================================================
// 2. UPDATE THEME + COLOR
//    At least one of theme or color must be provided.
//    Send color: null to clear the accent color.
// ============================================================

export const updateThemeColor = async (
  payload: UpdateThemeColorPayload,
): Promise<ThemeColorState> => {
  if (
    !payload ||
    (payload.theme === undefined && payload.color === undefined)
  ) {
    throw new Error('Provide at least one of: theme, color.');
  }

  if (payload.theme !== undefined && !isValidTheme(payload.theme)) {
    throw new Error('Theme must be one of: light, dark, system.');
  }

  const body: UpdateThemeColorPayload = {};

  if (payload.theme !== undefined) {
    body.theme = payload.theme;
  }

  if (payload.color !== undefined) {
    if (payload.color !== null && typeof payload.color !== 'string') {
      throw new Error('Color must be a string or null.');
    }
    const color = normalizeColor(payload.color);
    if (color && color.length > MAX_COLOR_LENGTH) {
      throw new Error(
        `Color value cannot exceed ${MAX_COLOR_LENGTH} characters.`,
      );
    }
    body.color = color;
  }

  const data = await apiRequest<ThemeColorResponse>(
    `${TIZZYOS_API_BASE_URL}${API_ENDPOINTS.UPDATE_THEME_COLOR}`,
    {
      method: 'PUT',
      body: JSON.stringify(body),
    },
  );

  if (!data.success) {
    throw new Error(data.message || 'Theme/color update failed on server');
  }

  return {
    theme: isValidTheme(data.theme) ? data.theme : body.theme ?? 'system',
    color: 'color' in data ? normalizeColor(data.color) : body.color ?? null,
  };
};